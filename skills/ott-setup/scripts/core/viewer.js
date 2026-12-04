// 조절기 고정 코드(브라우저, classic 스크립트). 화면 파일과의 연결 약속 OTT.start를 낸다. 약속 문서: docs/screen.md.
// lib/index.html에서 three.min.js(THREE), engine.js(OTT_ENGINE) 다음, model.js(OTT_MODEL), config.js(OTT_CONFIG),
// ext/ 파일들보다 앞에 읽힌다. 화면 스크립트는 그 뒤에 OTT.start({ contract, view })를 부른다.
// fetch·모듈·외부 통신을 쓰지 않아 file://과 allow-same-origin 없는 sandbox iframe에서도 열린다.
// WebGL 2가 없으면 그리지 않고 안내만 보인다(지원하지 않는다).
// 3D 그리기·시점 조작·변형·한계·되돌리기·치수 이름표 위치는 여기서 하고, 화면은 ott 객체만 쓴다.
// 통로(postMessage)·시작값·테마 주소 인자도 여기서 한다. 형식 문서: docs/channel.md.
(function () {
  'use strict';
  var CONTRACT = 1; // 연결 약속 번호. 같은 번호 안에서는 추가만 하고, 이름을 지우거나 뜻을 바꾸면 올린다.
  var exts = {}; // 설정 extensions[].file → def
  var OTT = (window.OTT = window.OTT || {});
  OTT.contract = CONTRACT;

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
    d.setAttribute('role', 'alert');
    d.textContent = text;
    (el || document.body).appendChild(d);
  }

  // 알리고 멈춘다: 화면에 안내를 보이고 콘솔에 적은 뒤 예외를 던진다(화면 스크립트도 거기서 멈춘다).
  function fail(el, text) {
    notice(el, text);
    console.error('[ott] ' + text);
    throw new Error(text);
  }

  var r4 = function (v) { return Math.round(v * 1e4) / 1e4; };
  var started = false;
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  // ---- 주소 인자(# 뒤, k=v&k=v, 값은 encodeURIComponent) ----
  // origin(받는 쪽), values(시작값, 출력 values와 같은 JSON), finish(시작 마감 id), theme(light|dark), accent(#rgb|#rrggbb, # 생략 가능).
  // 부모가 조절기에 주는 것은 이것뿐이다. 열린 뒤 부모가 보내는 메시지는 받지 않는다(message 수신기를 두지 않는다).
  var params = (function () {
    var out = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      try {
        out[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
      } catch (e) { /* 잘못 인코딩된 인자는 무시한다 */ }
    });
    return out;
  })();

  // 테마와 강조색은 화면 스크립트가 돌기 전에 바로 건다(:root[data-ott-theme], --ott-accent).
  (function () {
    var root = document.documentElement;
    if (params.theme === 'dark' || params.theme === 'light') root.setAttribute('data-ott-theme', params.theme);
    var a = params.accent;
    if (a && /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(a)) root.style.setProperty('--ott-accent', a.charAt(0) === '#' ? a : '#' + a);
  })();

  // ---- 통로 ----
  // 메시지 { type, version, payload }. type: ready | change | share | submit. 형식 문서: docs/channel.md.
  var CHANNEL = 1; // 통로 version. 연결 약속 번호와 따로 센다. 같은 번호 안에서는 payload에 필드만 더한다.
  OTT.channel = CHANNEL;

  // 받는 쪽 origin 하나(https://host[:port])만 받아 정규화한다(대소문자·기본 포트). 경로·질의·#·계정이 붙었거나 '*'·'null'이면 null.
  function originOf(v) {
    if (!v) return null;
    var u;
    try { u = new URL(v); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol) || u.pathname !== '/' || u.search || u.hash || u.username || u.password) return null;
    return u.origin;
  }

  // 보낼 함수를 정한다. 단독으로 열면(parent === window) 자기 창에 보낸다. iframe 안인데 origin이 없거나 잘못되면
  // 아무 데도 보내지 않고('*'로 보내지 않는다) view 안에 안내를 두고 콘솔에 경고한다.
  function openChannel(view) {
    if (window.parent === window) {
      // '/'는 자기 origin에만 보낸다(file://에서도 자기 창에 닿는다). 단독으로 열면 origin=이 없어도 경고하지 않는다.
      return function (msg) { window.postMessage(msg, '/'); };
    }
    var target = originOf(params.origin);
    if (target) return function (msg) { window.parent.postMessage(msg, target); };
    var text = params.origin
      ? '받는 쪽 주소 origin=' + params.origin + '이 올바른 origin(예: https://example.com)이 아니라서 값을 보내지 않아요.'
      : '받는 쪽 주소(origin=)가 없어 값을 보내지 않아요. iframe 주소 끝에 #origin=https://받는-사이트 를 붙이세요.';
    var d = document.createElement('div');
    d.className = 'ott-notice';
    d.setAttribute('data-ott-hint', '');
    d.setAttribute('role', 'status');
    d.style.pointerEvents = 'none';
    d.textContent = text;
    view.appendChild(d);
    console.warn('[ott] ' + text);
    return function () {};
  }

  OTT.start = function (opt) {
    opt = opt || {};
    var view = opt.view;
    var where = view && view.nodeType === 1 ? view : null;
    if (started) fail(where, 'OTT.start를 두 번 불렀어요. 화면에서 한 번만 부르세요.');
    if (!Number.isInteger(opt.contract) || opt.contract < 1) {
      fail(where, 'OTT.start에 연결 약속 번호(contract: 1 이상의 정수)를 주세요.');
    }
    if (opt.contract > CONTRACT) {
      fail(where, '이 화면은 연결 약속 ' + opt.contract + '이 필요한데 고정 코드는 ' + CONTRACT + '이에요. 고정 코드를 갱신하세요(ott-setup).');
    }
    if (!where) fail(null, 'OTT.start의 view에 3D를 그릴 요소를 주세요.');
    started = true;

    var config = window.OTT_CONFIG, raw = window.OTT_MODEL, E = window.OTT_ENGINE;
    if (!config || !raw || !E || !window.THREE) fail(view, 'model.js나 config.js를 읽지 못했어요. lib/를 다시 만드세요.');
    if (config.item && config.item.name) document.title = config.item.name;

    var canvas = document.createElement('canvas');
    var gl = canvas.getContext('webgl2', { antialias: true, alpha: true });
    if (!gl) fail(view, '이 브라우저는 WebGL 2를 지원하지 않아 3D를 보여 줄 수 없어요. 최신 브라우저로 열어 주세요.');
    return run(config, expand(raw), E, view, canvas, gl);
  };

  function run(config, model, E, view, canvas, gl) {
    if (getComputedStyle(view).position === 'static') view.style.position = 'relative';
    view.style.overflow = 'hidden';
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
    var dimLayer = document.createElement('div');
    dimLayer.className = 'ott-dims';
    dimLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    view.prepend(canvas, dimLayer);

    // ---- 3D ----
    // r187 기준: 색 관리 켜짐, 출력 sRGB, 빛 세기는 물리 단위. 배경은 투명하고 view의 CSS 배경이 보인다.
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, context: gl, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.setClearColor(0x000000, 0);

    var scene = new THREE.Scene();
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
    var dimGroup = new THREE.Group(); // 치수선(월드 좌표)
    var overlay = new THREE.Group(); // 화면이 덧그리는 곳(ott.three.overlay)
    scene.add(turn, dimGroup, overlay);

    var BASE = { color: '#c9b79c', roughness: 0.72, metalness: 0 };
    var meshes = model.parts.map(function (p) {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.positions, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(E.faceNormals(p.positions), 3));
      var mat = new THREE.MeshStandardMaterial({ color: BASE.color, roughness: BASE.roughness, metalness: 0, side: THREE.DoubleSide });
      var mesh = new THREE.Mesh(g, mat);
      mesh.name = p.name;
      root.add(mesh);
      return mesh;
    });

    var camera = new THREE.PerspectiveCamera(35, 1, 0.01, 1000);
    var controls = new THREE.OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.addEventListener('change', render);
    // 사용자가 시점을 움직이면(돌리기·확대·옮기기) 크기·가림 영역이 바뀌어도 거리를 다시 잡지 않는다(시점 처음으로까지).
    var userMoved = false;
    controls.addEventListener('start', function () { userMoved = true; camMove = null; });
    var insets = { top: 0, right: 0, bottom: 0, left: 0 };
    var HOME = new THREE.Vector3(0.55, 0.5, 1).normalize();

    // 조립한 모양의 상자. 파츠 자리(분해로 옮긴 것)는 보지 않는다. local이면 turn 안 좌표(y 위, 정면 회전 전).
    // 파츠 하나의 형상 상자(turn 안 좌표). root 회전은 90도 단위라 상자가 정확하다.
    function partBox(m) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      return m.geometry.boundingBox.clone().applyMatrix4(root.matrix);
    }
    function assembledBox(local) {
      turn.updateMatrixWorld(true);
      var box = new THREE.Box3();
      meshes.forEach(function (m) { box.union(partBox(m)); });
      return local ? box : box.applyMatrix4(turn.matrixWorld);
    }
    // 시점이 맞출 상자: 분해 중이면 펼친 배치, 아니면 조립한 모양
    function viewBox() {
      if (exploded && layout) return layout.box.clone().applyMatrix4(turn.matrixWorld);
      return assembledBox(false);
    }

    // 상자 전체가 가림 영역 밖(보이는 곳)에 들어오는 카메라 자리 { pos, target, r }. d는 바라보는 쪽에서 카메라 쪽 방향.
    function aim(box, d) {
      var sphere = box.getBoundingSphere(new THREE.Sphere());
      var r = sphere.radius || 1;
      var W = view.clientWidth || 1, H = view.clientHeight || 1;
      var freeW = Math.max(1, W - insets.left - insets.right), freeH = Math.max(1, H - insets.top - insets.bottom);
      var t = Math.tan((camera.fov * Math.PI) / 360);
      var dist = (r / (t * (Math.min(freeW, freeH) / H))) * 1.08;
      if (d.lengthSq() < 1e-12) d = HOME.clone();
      return { pos: sphere.center.clone().add(d.clone().normalize().multiplyScalar(dist)), target: sphere.center.clone(), r: r };
    }
    // 물체 크기 r에 맞춰 카메라가 그리는 거리(near·far)와 빛 자리를 잡는다.
    function clipAndLights(r, center) {
      camera.near = r / 100;
      camera.far = r * 200;
      key.position.copy(center).add(new THREE.Vector3(1, 2, 1.5).multiplyScalar(2 * r));
      fill.position.copy(center).add(new THREE.Vector3(-1.5, 0.5, -1).multiplyScalar(2 * r));
    }

    // 물체 전체가 보이는 곳에 들어오게 거리를 잡는다. dir이 없으면 지금 방향을 지킨다.
    function frame(dir) {
      camMove = null;
      var a = aim(viewBox(), dir ? dir.clone() : camera.position.clone().sub(controls.target));
      clipAndLights(a.r, a.target);
      controls.target.copy(a.target);
      camera.position.copy(a.pos);
      lens();
      controls.update();
    }

    // 화면 크기와 가림 영역: 보이는 곳의 가운데가 그림의 가운데가 되게 시야를 민다.
    function lens() {
      var W = view.clientWidth || 1, H = view.clientHeight || 1;
      renderer.setSize(W, H, false);
      camera.aspect = W / H;
      camera.setViewOffset(W, H, (insets.right - insets.left) / 2, (insets.bottom - insets.top) / 2, W, H);
      camera.updateProjectionMatrix();
    }

    function render() {
      renderer.render(scene, camera);
      placeLabels();
    }

    // ---- 상태 ----
    var sliderCfg = config.sliders || {};
    var ids = Object.keys(sliderCfg);
    var scale = E.UNIT_MM[config.model && config.model.unit]; // 단위가 미정이면 undefined(값은 OBJ 단위)
    var original = {};
    ids.forEach(function (id) { original[id] = E.measure(config, sliderCfg[id].measure); });
    var finishes = (Array.isArray(config.finishes) ? config.finishes : [])
      .filter(function (f) { return f && f.id !== undefined && f.id !== null; })
      .map(function (f) {
        return { id: String(f.id), label: String(f.label || f.name || f.id), color: f.color || null, roughness: f.roughness, metalness: f.metalness };
      });
    var screenCfg = config.screen && typeof config.screen === 'object' ? config.screen : {};
    var options = { partList: screenCfg.partList === true, submit: screenCfg.submit !== false };
    var partInfo = config.parts || {};

    var values = copy(original);
    var finish = finishes.length ? finishes[0].id : null;
    seed();
    var active = null, exploded = false, highlighted = null;
    var canExplode = meshes.length > 1; // 합쳐진 바디(파츠 하나)는 분해하지 않는다
    var past = [snap()], at = 0;
    var lim = limitsNow();
    var limTimer = null;
    var lastSet = null; // 마지막으로 set한 슬라이더(다른 슬라이더로 넘어가면 미뤄 둔 한계를 먼저 잰다)
    var size = { w: 0, d: 0, h: 0 };

    function copy(o) { var c = {}; for (var k in o) c[k] = o[k]; return c; }

    // 시작값(주소 #values, #finish). 슬라이더 순서대로 그때의 한계 안으로 맞추고, 끝으로 한 번 더 모두 맞춘다
    // (뒤 슬라이더가 앞 슬라이더의 한계를 바꿀 수 있다). 모르는 id, 수가 아닌 값, 모르는 마감은 무시한다.
    function seed() {
      var given = null;
      if (params.values) {
        try { given = JSON.parse(params.values); } catch (e) { console.warn('[ott] 주소의 values가 JSON이 아니라 무시했어요: ' + params.values); }
      }
      if (given && typeof given === 'object' && !Array.isArray(given)) {
        var clamp = function (id, v) { var L = limitsNow()[id]; values[id] = Math.min(Math.max(v, L.min), L.max); };
        var ok = ids.filter(function (id) { return has(given, id) && typeof given[id] === 'number' && Number.isFinite(given[id]); });
        ok.forEach(function (id) { clamp(id, given[id]); });
        if (ok.length > 1) ok.forEach(function (id) { clamp(id, values[id]); });
      }
      if (finishes.some(function (f) { return f.id === params.finish; })) finish = params.finish;
    }
    function snap() { return { values: copy(values), finish: finish }; }
    function same(a, b) {
      if (a.finish !== b.finish) return false;
      return ids.every(function (id) { return a.values[id] === b.values[id]; });
    }

    // 슬라이더마다 { min, max, minWhy, maxWhy }. 계산할 수 없으면(단위 미정 등) 지금 값에 묶는다.
    function limitsNow() {
      try {
        return E.limits(config, model, values, exts);
      } catch (e) {
        console.error('[ott] 한계를 계산하지 못했어요: ' + (e && e.message ? e.message : String(e)));
        var out = {};
        ids.forEach(function (id) { out[id] = { value: values[id], min: values[id], max: values[id], minWhy: null, maxWhy: null }; });
        return out;
      }
    }
    // 드래그 중에는 다른 슬라이더의 한계를 조금 늦게 다시 잰다(끄는 슬라이더 자신의 한계는 그대로다).
    function laterLimits() {
      clearTimeout(limTimer);
      limTimer = setTimeout(function () { limTimer = null; lim = limitsNow(); emit(); }, 60);
    }
    function flushLimits() {
      if (limTimer === null) return;
      clearTimeout(limTimer);
      limTimer = null;
      lim = limitsNow();
    }

    // 값으로 변형해 그린다. 확장이 오류를 내면 false(마지막 멀쩡한 모양을 그대로 둔다).
    var deformed = null;
    function apply() {
      var out;
      try {
        out = E.deform(config, model, values, exts);
      } catch (e) {
        console.error('[ott] ' + (e && e.message ? e.message : String(e)));
        return false;
      }
      deformed = out;
      out.parts.forEach(function (p, i) {
        var g = meshes[i].geometry;
        g.getAttribute('position').copyArray(p.positions).needsUpdate = true;
        g.getAttribute('normal').copyArray(p.normals).needsUpdate = true;
        g.computeBoundingSphere();
        g.computeBoundingBox();
      });
      var s = assembledBox(false).getSize(new THREE.Vector3()).multiplyScalar(scale || 1);
      size = { w: r4(s.x), d: r4(s.z), h: r4(s.y) };
      if (exploded || spread > 0) { spreadOut(); arrange(); } // 분해 중 치수가 바뀌면 다시 펼친다
      return true;
    }

    // ---- 분해 ----
    // 엔진(explodeLayout)이 turn 안 좌표(y 위)의 파츠 상자로 배치를 정하고, 여기서는 그 자리로 옮기고 돌린다.
    // spread 0(조립)~1(분해)을 약 1.4초 동안 움직이고, 시점도 같은 시간에 위에서 내려다보는 곳으로 옮긴다.
    var DURATION = 1400;
    var layout = null; // { parts: [{ c, t, q }](turn 안: 조립한 가운데, 놓일 가운데, 회전), box }
    var spread = 0, spreadFrom = 0, spreadAt = 0;
    var camMove = null, savedView = null;
    var TOP = new THREE.Vector3(0, 1.35, 0.55).normalize(); // 분해 시점 방향(turn 안): 위에서 앞쪽으로 조금
    var ease = function (k) { return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };

    function spreadOut() {
      var boxes = meshes.map(partBox);
      var all = assembledBox(true);
      var cx = (all.min.x + all.max.x) / 2, cz = (all.min.z + all.max.z) / 2, floor = all.min.y;
      var L = E.explodeLayout(boxes.map(function (b) { var v = b.getSize(new THREE.Vector3()); return [v.x, v.y, v.z]; }));
      var top = 0;
      layout = {
        parts: L.items.map(function (it, i) {
          top = Math.max(top, it.size[1]);
          return {
            c: boxes[i].getCenter(new THREE.Vector3()),
            t: new THREE.Vector3(cx + it.at[0], floor + it.at[1], cz + it.at[2]),
            q: new THREE.Quaternion(it.turn[0], it.turn[1], it.turn[2], it.turn[3]),
          };
        }),
      };
      layout.box = new THREE.Box3(new THREE.Vector3(cx - L.width / 2, floor, cz - L.depth / 2), new THREE.Vector3(cx + L.width / 2, floor + top, cz + L.depth / 2));
    }

    // 파츠 자리: 조립 가운데 c를 놓일 가운데 t로 옮기며 c 둘레로 돌린다. 메시는 root 안이라 root 회전을 앞뒤로 감싼다.
    var NO_TURN = new THREE.Quaternion();
    function arrange() {
      var k = ease(spread);
      turn.updateMatrixWorld(true);
      var rootInv = root.matrix.clone().invert();
      meshes.forEach(function (m, i) {
        if (k <= 0 || !layout) {
          m.position.set(0, 0, 0);
          m.quaternion.identity();
          m.scale.set(1, 1, 1);
          return;
        }
        var p = layout.parts[i];
        var q = NO_TURN.clone().slerp(p.q, k);
        var at = p.c.clone().lerp(p.t, k);
        var M = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z)
          .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
          .multiply(new THREE.Matrix4().makeTranslation(-p.c.x, -p.c.y, -p.c.z))
          .multiply(root.matrix);
        rootInv.clone().multiply(M).decompose(m.position, m.quaternion, m.scale);
      });
    }

    function moveCamera(to) {
      camMove = { p0: camera.position.clone(), t0: controls.target.clone(), p1: to.pos.clone(), t1: to.target.clone(), at: performance.now() };
    }
    // 그리기 프레임이 멈춰도(숨은 탭·화면 밖 iframe) 정해진 시간 뒤에는 끝 자리에 닿게 한다.
    var landTimer = null;
    function landLater() {
      clearTimeout(landTimer);
      landTimer = setTimeout(function () {
        if (animate(performance.now() + DURATION)) render();
      }, DURATION + 50);
    }
    function topDir() {
      turn.updateMatrixWorld(true);
      return TOP.clone().applyQuaternion(turn.quaternion);
    }

    // 한 장면 진행. 움직였으면 true.
    function animate(now) {
      var moved = false;
      var goal = exploded ? 1 : 0;
      if (spread !== goal) {
        var k = Math.min(1, (now - spreadAt) / DURATION);
        spread = k >= 1 ? goal : spreadFrom + (goal - spreadFrom) * k;
        arrange();
        if (spread === 0) updateDims(); // 다 조립하면 치수선을 다시 보인다
        moved = true;
      }
      if (camMove) {
        var c = ease(Math.min(1, (now - camMove.at) / DURATION));
        camera.position.lerpVectors(camMove.p0, camMove.p1, c);
        controls.target.lerpVectors(camMove.t0, camMove.t1, c);
        camera.lookAt(controls.target);
        if (c >= 1) camMove = null;
        moved = true;
      }
      return moved;
    }

    // 알림을 잠깐 보인다(view 안 .ott-notice[data-ott-brief], 약 3초, 3D 조작을 막지 않는다). 같은 알림은 하나만 둔다.
    var flashEl = null, flashTimer = null;
    function flash(text) {
      if (!flashEl) {
        flashEl = document.createElement('div');
        flashEl.className = 'ott-notice';
        flashEl.setAttribute('data-ott-brief', '');
        flashEl.setAttribute('role', 'status');
        flashEl.style.pointerEvents = 'none';
      }
      flashEl.textContent = text;
      view.appendChild(flashEl);
      clearTimeout(flashTimer);
      flashTimer = setTimeout(function () { flashEl.remove(); }, 3000);
    }

    function setExploded(on) {
      on = !!on;
      if (on && !canExplode) {
        flash('파츠가 하나뿐이라 분해할 수 없어요. 파츠별로 보려면 OBJ의 그룹을 나눠 다시 내보내세요.');
        return false;
      }
      if (on === exploded) return false;
      exploded = on;
      spreadFrom = spread;
      spreadAt = performance.now();
      if (on) {
        if (!camMove) savedView = { pos: camera.position.clone(), target: controls.target.clone() };
        spreadOut();
        var to = aim(viewBox(), topDir());
        // 옮기는 동안 조립한 모양과 펼친 배치가 둘 다 잘리지 않게 큰 쪽(지금 far는 조립한 크기의 200배)에 맞춘다
        clipAndLights(Math.max(to.r, camera.far / 200), to.target);
        camera.updateProjectionMatrix();
        moveCamera(to);
      } else {
        moveCamera(savedView || aim(assembledBox(false), HOME));
      }
      landLater();
      emit();
      return true;
    }

    function paint() {
      var f = finishes.filter(function (x) { return x.id === finish; })[0];
      meshes.forEach(function (m) {
        var mat = m.material;
        mat.color.set((f && f.color) || BASE.color);
        mat.roughness = f && typeof f.roughness === 'number' ? f.roughness : BASE.roughness;
        mat.metalness = f && typeof f.metalness === 'number' ? f.metalness : BASE.metalness;
        if (m.name === highlighted) mat.emissive.set(accent()).multiplyScalar(0.35);
        else mat.emissive.set(0x000000);
      });
    }

    function accent() {
      var v = getComputedStyle(document.documentElement).getPropertyValue('--ott-accent').trim();
      return v || '#2f6aa8';
    }

    function state() {
      var p = payload();
      return {
        contract: CONTRACT,
        item: { id: p.itemId, name: (config.item && config.item.name) || '' },
        unit: p.unit,
        sliders: ids.map(function (id) {
          var s = sliderCfg[id], L = lim[id];
          return {
            id: id,
            label: String(s.label || id),
            value: p.values[id],
            step: s.step > 0 ? s.step : 1,
            outer: { min: r4(Number.isFinite(s.min) ? s.min : original[id]), max: r4(Number.isFinite(s.max) ? s.max : original[id]) },
            min: r4(L.min),
            max: r4(L.max),
            minWhy: L.minWhy ? { kind: L.minWhy.kind, label: L.minWhy.label } : null,
            maxWhy: L.maxWhy ? { kind: L.maxWhy.kind, label: L.maxWhy.label } : null,
          };
        }),
        size: p.size,
        finishes: finishes.map(function (f) { return { id: f.id, label: f.label, color: f.color }; }),
        finish: p.finish,
        parts: model.parts.map(function (p) {
          var info = partInfo[p.name];
          return { name: p.name, role: String((info && info.role) || p.name) };
        }),
        highlight: highlighted,
        active: active,
        exploded: exploded,
        canExplode: canExplode,
        canUndo: at > 0,
        canRedo: at < past.length - 1,
        fullscreen: !!document.fullscreenElement,
        options: { partList: options.partList, submit: options.submit },
      };
    }

    var subs = [];
    function emit() {
      paint();
      updateDims();
      render();
      if (!subs.length) return;
      var st = state();
      subs.slice().forEach(function (f) {
        try { f(st); } catch (e) { console.error('[ott] 화면의 subscribe 함수가 오류를 냈어요: ' + (e && e.message ? e.message : String(e))); }
      });
    }

    function restore(s) {
      var prev = values;
      values = copy(s.values);
      finish = s.finish;
      if (!apply()) values = prev;
      clearTimeout(limTimer);
      limTimer = null;
      lim = limitsNow();
    }

    function travel(k) {
      if (at + k < 0 || at + k >= past.length) return false;
      flushLimits();
      at += k;
      restore(past[at]);
      emit();
      post('change');
      return true;
    }

    function record() {
      var s = snap();
      if (same(s, past[at])) return false;
      past.splice(at + 1);
      past.push(s);
      at = past.length - 1;
      return true;
    }

    // 통로와 state()가 함께 쓰는 값(물체ID, 단위, 전체 치수)은 여기서만 만든다.
    function payload() {
      var v = {};
      ids.forEach(function (id) { v[id] = r4(values[id]); });
      return { itemId: (config.item && config.item.id) || '', unit: scale ? 'mm' : null, values: v, finish: finish, size: { w: size.w, d: size.d, h: size.h } };
    }

    var send = openChannel(view);
    // 보내고, 같은 값의 새 payload를 돌려준다(화면이 고쳐도 보낸 메시지에 닿지 않게).
    function post(type) {
      send({ type: type, version: CHANNEL, payload: payload() });
      return payload();
    }

    // ---- 치수선과 치수 이름표 ----
    // 치수: 전체 치수 size.w(폭)·size.d(깊이)·size.h(높이)와 슬라이더마다 하나(id = 슬라이더 id).
    var SIZE_DIMS = [['size.w', '폭', 'w'], ['size.d', '깊이', 'd'], ['size.h', '높이', 'h']];
    var dimOpt = {
      show: ['size.w', 'size.d', 'size.h'],
      text: function (d) { return String(Math.round(d.value)); },
      onClick: null,
    };
    var dimEls = {};
    var dimEnds = {}; // id → [THREE.Vector3, THREE.Vector3](월드)
    function dimList() {
      var out = SIZE_DIMS.map(function (x) { return { id: x[0], kind: 'size', label: x[1], value: size[x[2]], active: false }; });
      ids.forEach(function (id) {
        out.push({ id: id, kind: 'slider', label: String(sliderCfg[id].label || id), value: r4(values[id]), active: id === active });
      });
      return out;
    }
    function labelFor(d) {
      var el = dimEls[d.id];
      if (el) return el;
      el = dimEls[d.id] = document.createElement('button');
      el.type = 'button';
      el.className = 'ott-dim';
      el.setAttribute('data-ott-dim', d.id);
      el.style.cssText = 'position:absolute;left:0;top:0;transform:translate(-50%,-50%);pointer-events:auto;white-space:nowrap';
      el.addEventListener('click', function () {
        var cur = dimList().filter(function (x) { return x.id === d.id; })[0];
        if (dimOpt.onClick) {
          try { dimOpt.onClick(cur, state()); } catch (e) { console.error('[ott] dimensions onClick: ' + e.message); }
        } else if (cur.kind === 'slider') api.setActive(cur.id);
      });
      dimLayer.appendChild(el);
      return el;
    }
    function shown(d, st) {
      if (exploded || spread > 0) return false;
      if (typeof dimOpt.show === 'function') {
        try { return !!dimOpt.show(d, st); } catch (e) { console.error('[ott] dimensions show: ' + e.message); return false; }
      }
      return Array.isArray(dimOpt.show) && dimOpt.show.indexOf(d.id) >= 0;
    }

    // 치수선 자리(월드 좌표, y 위). 전체 치수는 아래 앞(폭)·아래 오른쪽(깊이)·왼쪽 앞(높이) 모서리 바깥,
    // 슬라이더 치수는 잰 곳의 두 끝을 그 축 방향으로 두고 위 앞·위 오른쪽·오른쪽 앞 모서리 바깥에 둔다.
    function placeDims() {
      var B = assembledBox(false);
      var m = B.getSize(new THREE.Vector3()).length() * 0.04 || 1;
      var lo = B.min, hi = B.max, V = function (x, y, z) { return new THREE.Vector3(x, y, z); };
      dimEnds['size.w'] = [V(lo.x, lo.y, hi.z + m), V(hi.x, lo.y, hi.z + m)];
      dimEnds['size.d'] = [V(hi.x + m, lo.y, lo.z), V(hi.x + m, lo.y, hi.z)];
      dimEnds['size.h'] = [V(lo.x - m, lo.y, hi.z + m), V(lo.x - m, hi.y, hi.z + m)];
      var amounts = deformed ? deformed.amounts : {};
      root.updateMatrixWorld(true);
      var c = B.getCenter(new THREE.Vector3());
      var local = root.worldToLocal(c.clone());
      ids.forEach(function (id) {
        var ms = sliderCfg[id].measure, a = 'xyz'.indexOf(ms.axis);
        var e = E.measureEnds(config, ms, amounts);
        var p = [local.clone(), local.clone()];
        p[0].setComponent(a, e[0]);
        p[1].setComponent(a, e[1]);
        p = p.map(function (q) { return root.localToWorld(q); });
        var dir = p[1].clone().sub(p[0]);
        var k = Math.abs(dir.x) >= Math.abs(dir.y) && Math.abs(dir.x) >= Math.abs(dir.z) ? 'x' : Math.abs(dir.y) >= Math.abs(dir.z) ? 'y' : 'z';
        var s0 = p[0][k], s1 = p[1][k];
        if (k === 'x') dimEnds[id] = [V(s0, hi.y + m, hi.z), V(s1, hi.y + m, hi.z)];
        else if (k === 'z') dimEnds[id] = [V(hi.x + m, hi.y, s0), V(hi.x + m, hi.y, s1)];
        else dimEnds[id] = [V(hi.x + m, s0, hi.z + m), V(hi.x + m, s1, hi.z + m)];
      });
      return m;
    }

    function updateDims() {
      var m = placeDims();
      var st = state();
      dimGroup.children.slice().forEach(function (l) { l.geometry.dispose(); l.material.dispose(); });
      dimGroup.clear();
      dimList().forEach(function (d) {
        var el = labelFor(d);
        var on = shown(d, st);
        el.hidden = !on;
        el.style.display = on ? '' : 'none';
        el.setAttribute('aria-pressed', d.active ? 'true' : 'false');
        el.toggleAttribute('data-active', d.active);
        if (!on) return;
        var txt;
        try { txt = String(dimOpt.text(d, st)); } catch (e) { txt = String(Math.round(d.value)); }
        el.textContent = txt;
        el.setAttribute('aria-label', d.label + ' ' + txt);
        var ends = dimEnds[d.id], a = ends[0], b = ends[1];
        var along = b.clone().sub(a);
        var tick = Math.abs(along.y) > Math.max(Math.abs(along.x), Math.abs(along.z)) ? new THREE.Vector3(m * 0.4, 0, 0) : new THREE.Vector3(0, m * 0.4, 0);
        var pts = [a, b, a.clone().sub(tick), a.clone().add(tick), b.clone().sub(tick), b.clone().add(tick)];
        var g = new THREE.BufferGeometry().setFromPoints(pts);
        var color = getComputedStyle(el).color || accent();
        var line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color().setStyle(color), depthTest: false, transparent: true }));
        line.renderOrder = 10;
        dimGroup.add(line);
      });
    }

    // 이름표 위치: 치수선 가운데를 화면에 투영한다(가림 영역을 반영한 카메라 그대로).
    function placeLabels() {
      var W = view.clientWidth, H = view.clientHeight;
      for (var id in dimEls) {
        var el = dimEls[id];
        if (el.hidden || !dimEnds[id]) continue;
        var p = dimEnds[id][0].clone().add(dimEnds[id][1]).multiplyScalar(0.5).project(camera);
        var behind = p.z > 1;
        el.style.visibility = behind ? 'hidden' : '';
        el.style.left = ((p.x + 1) / 2) * W + 'px';
        el.style.top = ((1 - p.y) / 2) * H + 'px';
      }
    }

    // ---- ott 객체(연결 약속 1) ----
    var api = {
      contract: CONTRACT,
      // 읽기
      state: state,
      subscribe: function (f) {
        if (typeof f !== 'function') return function () {};
        subs.push(f);
        try { f(state()); } catch (e) { console.error('[ott] 화면의 subscribe 함수가 오류를 냈어요: ' + e.message); }
        return function () { var i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); };
      },
      // 바꾸기
      set: function (id, v) {
        if (!Object.prototype.hasOwnProperty.call(sliderCfg, id)) return undefined;
        if (typeof v !== 'number' || !Number.isFinite(v)) return r4(values[id]);
        if (limTimer !== null && lastSet !== id) flushLimits();
        lastSet = id;
        var L = lim[id];
        var c = Math.min(Math.max(v, L.min), L.max);
        active = id;
        if (c !== values[id]) {
          var prev = values;
          values = copy(values);
          values[id] = c;
          if (apply()) laterLimits();
          else values = prev;
        }
        emit();
        return r4(values[id]);
      },
      commit: function () {
        flushLimits();
        var changed = record();
        emit();
        if (changed) post('change'); // 드래그 중(set)에는 보내지 않고 조작이 끝날 때만
        return changed;
      },
      setActive: function (id) {
        active = id !== null && Object.prototype.hasOwnProperty.call(sliderCfg, id) ? id : null;
        emit();
      },
      setFinish: function (id) {
        if (!finishes.some(function (f) { return f.id === id; }) || id === finish) return false;
        finish = id;
        record();
        emit();
        post('change');
        return true;
      },
      highlight: function (name) {
        highlighted = model.parts.some(function (p) { return p.name === name; }) ? name : null;
        emit();
      },
      // 버튼 동작
      undo: function () { return travel(-1); },
      redo: function () { return travel(1); },
      resetView: function () {
        userMoved = false;
        frame(exploded ? topDir() : HOME);
        render();
      },
      setExploded: setExploded,
      fullscreen: function () {
        var d = document;
        var p = d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen && d.documentElement.requestFullscreen();
        if (p && p.catch) p.catch(function () {});
      },
      share: function () { return post('share'); },
      submit: function () { return options.submit ? post('submit') : null; },
      // 3D
      setInsets: function (i) {
        i = i || {};
        var n = function (v) { return typeof v === 'number' && v > 0 ? v : 0; };
        var next = { top: n(i.top), right: n(i.right), bottom: n(i.bottom), left: n(i.left) };
        if (next.top === insets.top && next.right === insets.right && next.bottom === insets.bottom && next.left === insets.left) return;
        insets = next;
        refit();
      },
      dimensions: function (o) {
        o = o || {};
        if ('show' in o) dimOpt.show = o.show;
        if (typeof o.text === 'function') dimOpt.text = o.text;
        if ('onClick' in o) dimOpt.onClick = typeof o.onClick === 'function' ? o.onClick : null;
        updateDims();
        render();
      },
      three: { THREE: THREE, scene: scene, camera: camera, overlay: overlay, render: function () { render(); } },
    };

    document.addEventListener('fullscreenchange', emit);
    // 크기·가림 영역이 바뀌면: 사용자가 시점을 움직이기 전에는 물체가 보이는 곳에 다시 맞추고, 그 뒤에는 시야만 고친다.
    // 분해·조립으로 시점이 옮겨 가는 중이면 그 이동을 끊지 않고 시야만 고친다.
    function refit() {
      if (userMoved || camMove) lens();
      else frame();
      render();
    }
    if (window.ResizeObserver) new ResizeObserver(refit).observe(view);
    else window.addEventListener('resize', refit);
    (function loop(now) {
      var moved = animate(now || performance.now());
      if (controls.update() || moved) render();
      requestAnimationFrame(loop);
    })();
    // 시작값으로 그리지 못하면(확장 오류) 원본 치수로 연다. ready는 실제로 그린 값을 싣는다.
    if (!apply() && !same(snap(), { values: original, finish: finish })) {
      console.warn('[ott] 주소의 시작값으로 모양을 만들지 못해 원래 치수로 열었어요.');
      values = copy(original);
      past = [snap()];
      lim = limitsNow();
      apply();
    }
    paint();
    frame(HOME);
    updateDims();
    render();
    post('ready');
    return api;
  }
})();
