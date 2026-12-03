// 뷰어 뼈대(브라우저, classic 스크립트). lib/index.html이 three.min.js(THREE), engine.js(OTT_ENGINE) 다음에 읽고,
// 그 뒤에 model.js(OTT_MODEL), config.js(OTT_CONFIG), ext/ 파일들이 온다. 문서를 다 읽으면 그린다.
// fetch·모듈·외부 통신을 쓰지 않아 file://과 allow-same-origin 없는 sandbox iframe에서도 열린다.
// WebGL 2가 없으면 그리지 않고 안내만 보인다(지원하지 않는다).
// 화면 파일 연결 약속(OTT.start)은 다음 티켓의 몫이고, 여기서는 3D·시점 조작·슬라이더에 따른 변형만 한다.
(function () {
  'use strict';
  var exts = {}; // 설정 extensions[].file → def
  var OTT = (window.OTT = window.OTT || {});

  // 확장 파일(ext/<이름>.js)이 부른다. 파일 경로는 그 <script src>로 안다(lib/ 기준 = 설정의 file).
  OTT.extension = function (def) {
    var s = document.currentScript;
    var file = s ? s.getAttribute('src') : '';
    if (file in exts) {
      console.error('[ott] ' + file + ': OTT.extension을 두 번 불렀어요. 한 파일에서 한 번만 등록하세요.');
      return;
    }
    exts[file] = def;
  };

  // model.js의 파츠별 꼭짓점·면 인덱스를 엔진이 쓰는 펼친 삼각형 좌표로 바꾼다.
  function expand(m) {
    return {
      parts: m.parts.map(function (p) {
        var v = p.vertices, f = p.faces, out = new Array(f.length * 3);
        for (var i = 0; i < f.length; i++) {
          out[3 * i] = v[3 * f[i]];
          out[3 * i + 1] = v[3 * f[i] + 1];
          out[3 * i + 2] = v[3 * f[i] + 2];
        }
        var part = { name: p.name, positions: out };
        if (p.candidate) part.candidate = true;
        return part;
      }),
    };
  }

  function notice(el, text) {
    var d = document.createElement('div');
    d.className = 'ott-notice';
    d.textContent = text;
    el.appendChild(d);
  }

  function boot() {
    var view = document.getElementById('ott-view');
    var panel = document.getElementById('ott-panel');
    var config = window.OTT_CONFIG, raw = window.OTT_MODEL;
    if (!config || !raw) return notice(view, 'model.js나 config.js를 읽지 못했어요. lib/를 다시 만드세요.');
    if (config.item && config.item.name) document.title = config.item.name;

    var canvas = document.createElement('canvas');
    var gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl) return notice(view, '이 브라우저는 WebGL 2를 지원하지 않아 3D를 보여 줄 수 없어요. 최신 브라우저로 열어 주세요.');
    view.appendChild(canvas);

    var model = expand(raw);
    var E = window.OTT_ENGINE;

    // r187 기준: 색 관리 켜짐, 출력 sRGB, 빛 세기는 물리 단위(칸델라). 아래 값은 이 기준으로 맞춘 것이다.
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, context: gl, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf3f2ef);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b2a8, 1.6));
    var key = new THREE.DirectionalLight(0xffffff, 2.2);
    var fill = new THREE.DirectionalLight(0xffffff, 0.6);
    scene.add(key, fill);

    // OBJ 좌표 → three.js(y 위). 위 축이 z면 x축으로 -90도, x면 z축으로 90도 돌린다. 정면 각도(도)는 위 축 둘레로 돈다.
    var root = new THREE.Group();
    var up = (config.model && config.model.up) || 'z';
    if (up === 'z') root.rotation.x = -Math.PI / 2;
    else if (up === 'x') root.rotation.z = Math.PI / 2;
    var turn = new THREE.Group();
    turn.rotation.y = (((config.model && config.model.front) || 0) * Math.PI) / 180;
    turn.add(root);
    scene.add(turn);

    var material = new THREE.MeshStandardMaterial({ color: 0xc9b79c, roughness: 0.72, metalness: 0, side: THREE.DoubleSide });
    var meshes = model.parts.map(function (p) {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.positions, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(E.faceNormals(p.positions), 3));
      var mesh = new THREE.Mesh(g, material);
      mesh.name = p.name;
      root.add(mesh);
      return mesh;
    });

    var camera = new THREE.PerspectiveCamera(35, 1, 0.01, 1000);
    var controls = new THREE.OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.addEventListener('change', render);

    // 물체 전체가 보이게 시점을 잡는다(비스듬히 앞 위에서).
    function frame() {
      turn.updateMatrixWorld(true);
      var box = new THREE.Box3().setFromObject(turn);
      var size = box.getSize(new THREE.Vector3()).length() || 1;
      var center = box.getCenter(new THREE.Vector3());
      var dist = size / (2 * Math.tan((camera.fov * Math.PI) / 360)) * 1.15;
      camera.near = size / 100;
      camera.far = size * 100;
      camera.position.copy(center).add(new THREE.Vector3(0.55, 0.5, 1).normalize().multiplyScalar(dist));
      camera.updateProjectionMatrix();
      controls.target.copy(center);
      key.position.copy(center).add(new THREE.Vector3(1, 2, 1.5).multiplyScalar(size));
      fill.position.copy(center).add(new THREE.Vector3(-1.5, 0.5, -1).multiplyScalar(size));
      controls.update();
    }

    function resize() {
      var w = view.clientWidth || 1, h = view.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      render();
    }

    function render() {
      renderer.render(scene, camera);
    }

    // 슬라이더 값(id → mm)으로 변형해 그린다. 확장이 오류를 내면 마지막 멀쩡한 모양을 그대로 둔다.
    var values = {};
    function apply() {
      var out;
      try {
        out = E.deform(config, model, values, exts);
      } catch (e) {
        console.error('[ott] ' + (e && e.message ? e.message : String(e)));
        return false;
      }
      out.parts.forEach(function (p, i) {
        var g = meshes[i].geometry;
        g.getAttribute('position').copyArray(p.positions).needsUpdate = true;
        g.getAttribute('normal').copyArray(p.normals).needsUpdate = true;
        g.computeBoundingSphere();
      });
      render();
      return true;
    }

    // 뼈대 슬라이더: 설정의 슬라이더마다 하나. 한계 안으로 맞춘 값만 쓴다.
    var sliders = config.sliders || {};
    var show = function (v) { return String(Math.round(v * 10) / 10); };
    Object.keys(sliders).forEach(function (id) {
      var s = sliders[id];
      var start = E.measure(config, s.measure); // 원본 잰 치수(mm)
      var row = document.createElement('label');
      row.className = 'ott-row';
      var name = document.createElement('span');
      name.textContent = s.label || id;
      var input = document.createElement('input');
      input.type = 'range';
      input.min = String(Number.isFinite(s.min) ? s.min : start);
      input.max = String(Number.isFinite(s.max) ? s.max : start);
      input.step = String(s.step || 1);
      input.value = String(start);
      input.dataset.ottSlider = id;
      var shown = document.createElement('output');
      shown.setAttribute('data-ott-value', id);
      shown.textContent = show(start);
      input.addEventListener('input', function () {
        var want = {};
        for (var k in values) want[k] = values[k];
        want[id] = +input.value;
        var next = E.clampValues(config, model, want, exts);
        var prev = values;
        values = next;
        if (!apply()) values = prev;
        var v = id in values ? values[id] : start;
        input.value = String(v);
        shown.textContent = show(v);
      });
      row.append(name, input, shown);
      panel.appendChild(row);
    });

    window.addEventListener('resize', resize);
    (function loop() {
      if (controls.update()) render();
      requestAnimationFrame(loop);
    })();
    frame();
    resize();
    apply();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
