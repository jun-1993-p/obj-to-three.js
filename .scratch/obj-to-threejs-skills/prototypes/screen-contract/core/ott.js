/* PROTOTYPE (버릴 코드): 고정 코드 흉내. 화면 파일은 start()가 돌려주는 ott 객체만 쓴다.
   모델과 한계 계산은 가짜다. */
(function () {
  const CONTRACT = 1;
  async function start({ contract, view }) {
    if (contract > CONTRACT) throw new Error(`화면 파일은 약속 ${contract}이 필요한데 고정 코드는 ${CONTRACT}이에요.`);
    const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js');
    const q = new URLSearchParams(location.search);
    const root = document.documentElement;
    root.dataset.ottTheme = q.get('theme') || 'light';
    root.style.setProperty('--ott-accent', q.get('accent') || '#2f6aa8');

    const S = [
      { id: 'w', name: '상판 폭', min: 80, max: 200, step: 1 },
      { id: 'd', name: '상판 깊이', min: 50, max: 110, step: 1 },
      { id: 'h', name: '높이', min: 40, max: 95, step: 1 },
      { id: 'l', name: '다리 두께', min: 4, max: 12, step: 0.5 },
    ];
    const FIN = [{ id: 'birch', name: '자작', color: '#d9bd8f' }, { id: 'walnut', name: '월넛', color: '#7a5234' }];
    let val = { w: 120, d: 70, h: 72, l: 6 }, finish = 'birch', active = 'w', exploded = false;
    const snap = () => JSON.stringify({ val, finish });
    let past = [snap()], at = 0;
    const subs = [];
    const brief = () => ({ values: val, active, finish, exploded, undo: at, redo: past.length - 1 - at });
    const log = call => parent !== window && parent.postMessage({ proto: 'log', call, state: brief() }, '*');
    const send = type => parent.postMessage({ type, version: 1, payload: { values: val, finish } }, '*');

    function limit(s) {
      let min = s.min, max = s.max, minWhy = '', maxWhy = '';
      if (s.id === 'w') { min = Math.max(min, 2 * val.l + 74); if (min > s.min) minWhy = '다리와 에이프런 간섭'; }
      if (s.id === 'd') { min = Math.max(min, 2 * val.l + 40); if (min > s.min) minWhy = '다리끼리 간섭'; }
      if (s.id === 'l') { const m = Math.min((val.d - 40) / 2, (val.w - 74) / 2); if (m < max) { max = m; maxWhy = '다리끼리 간섭'; } }
      return { min, max, minWhy, maxWhy };
    }

    /* ---- 3D: 화면 파일은 view 상자 하나만 내준다 ---- */
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 1, 3000);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f70, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(80, 200, 120); scene.add(sun);
    const model = new THREE.Group(), overlay = new THREE.Group(); scene.add(model, overlay);
    if (getComputedStyle(view).position === 'static') view.style.position = 'relative';
    view.style.overflow = 'hidden';
    renderer.domElement.style.cssText = 'position:absolute;inset:0;touch-action:none';
    const dimLayer = document.createElement('div'); dimLayer.className = 'ott-dims';
    dimLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    view.prepend(renderer.domElement, dimLayer);
    let yaw = 0.75, pitch = 0.45, insets = { top: 0, right: 0, bottom: 0, left: 0 }, drag = null;
    renderer.domElement.onpointerdown = e => { drag = [e.clientX, e.clientY]; renderer.domElement.setPointerCapture(e.pointerId); };
    renderer.domElement.onpointerup = () => { drag = null; };
    renderer.domElement.onpointermove = e => {
      if (!drag) return;
      yaw -= (e.clientX - drag[0]) / 150; pitch = Math.min(1.4, Math.max(0.05, pitch + (e.clientY - drag[1]) / 200));
      drag = [e.clientX, e.clientY]; frame();
    };

    function build() {
      model.clear();
      const { w, d, h, l } = val;
      const box = (sx, sy, sz, x, y, z) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshStandardMaterial({ color: FIN.find(f => f.id === finish).color }));
        m.position.set(x, y, z); model.add(m);
      };
      const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
      if (!exploded) {
        box(w, 2.4, d, 0, h - 1.2, 0);
        legs.forEach(([a, b]) => box(l, h - 2.4, l, a * (w / 2 - l), (h - 2.4) / 2, b * (d / 2 - l)));
      } else {
        box(w, 2.4, d, 0, 1.2, -d / 2);
        legs.forEach((_, i) => box(h - 2.4, l, l, 0, l / 2, 12 + i * (l + 6)));
      }
    }
    const dimEnds = () => {
      const { w, d, h, l } = val, V = (...a) => new THREE.Vector3(...a);
      return {
        w: [V(-w / 2, h + 5, d / 2), V(w / 2, h + 5, d / 2)],
        d: [V(w / 2, h + 5, d / 2), V(w / 2, h + 5, -d / 2)],
        h: [V(-w / 2 - 8, 0, d / 2), V(-w / 2 - 8, h, d / 2)],
        l: [V(w / 2 - 1.5 * l, -5, d / 2), V(w / 2 - l / 2, -5, d / 2)],
      };
    };

    /* 치수 이름표: 고정 코드가 만들고, 모양은 화면 CSS(.ott-dim), 보일 것·글자·클릭은 dimensions()로 */
    let dimOpt = { show: [], format: s => `${s.value} cm` };
    const dimEls = {};
    for (const s of S) {
      const b = document.createElement('button'); b.className = 'ott-dim'; b.dataset.slider = s.id;
      b.style.cssText = 'position:absolute;transform:translate(-50%,-50%);pointer-events:auto';
      b.onclick = () => { api.setActive(s.id); if (dimOpt.onClick) dimOpt.onClick(s.id); };
      dimEls[s.id] = b; dimLayer.append(b);
    }
    function frame() {
      const W = view.clientWidth, H = view.clientHeight; if (!W || !H) return;
      renderer.setSize(W, H); camera.aspect = W / H;
      const freeW = Math.max(1, W - insets.left - insets.right), freeH = Math.max(1, H - insets.top - insets.bottom);
      const R = (exploded ? 380 : 330) * Math.max(1, 1.2 / (freeW / freeH)) * (H / freeH), P = exploded ? 1.2 : pitch;
      camera.position.set(R * Math.sin(yaw) * Math.cos(P), R * Math.sin(P) + 35, R * Math.cos(yaw) * Math.cos(P));
      camera.lookAt(0, exploded ? 0 : 35, 0);
      camera.setViewOffset(W, H, (insets.right - insets.left) / 2, (insets.bottom - insets.top) / 2, W, H);
      camera.updateProjectionMatrix(); renderer.render(scene, camera);
      const ends = dimEnds();
      for (const s of api.state().sliders) {
        const b = dimEls[s.id], m = ends[s.id][0].clone().add(ends[s.id][1]).multiplyScalar(0.5).project(camera);
        b.hidden = exploded || !dimOpt.show.includes(s.id);
        b.style.display = b.hidden ? 'none' : '';
        b.style.left = (m.x + 1) / 2 * W + 'px'; b.style.top = (1 - m.y) / 2 * H + 'px';
        b.textContent = dimOpt.format(s); b.setAttribute('aria-pressed', s.id === active);
      }
    }
    function emit(call) { build(); frame(); const st = api.state(); subs.forEach(f => f(st)); log(call); }
    const travel = k => { if (!past[at + k]) return; at += k; ({ val, finish } = JSON.parse(past[at])); emit(k < 0 ? 'ott.undo()' : 'ott.redo()'); send('change'); };
    const commit = () => { if (snap() !== past[at]) { past.splice(at + 1); past.push(snap()); at++; } };

    const api = {
      contract: CONTRACT,
      /* 읽기 */
      state: () => ({
        sliders: S.map(s => ({ ...s, unit: 'cm', value: val[s.id], ...limit(s) })),
        size: { w: val.w, d: val.d, h: val.h }, finishes: FIN, finish, active, exploded,
        canUndo: at > 0, canRedo: at < past.length - 1,
      }),
      subscribe(f) { subs.push(f); f(api.state()); },
      /* 바꾸기 */
      set(id, v) {
        const s = S.find(x => x.id === id), L = limit(s); if (!Number.isFinite(v)) return val[id];
        val = { ...val, [id]: Math.min(L.max, Math.max(L.min, v)) }; active = id;
        emit(`ott.set('${id}', ${v}) → ${val[id]}`); send('change'); return val[id];
      },
      commit() { commit(); emit('ott.commit()'); },
      setActive(id) { active = id; emit(`ott.setActive('${id}')`); },
      setFinish(id) { finish = id; commit(); emit(`ott.setFinish('${id}')`); send('change'); },
      /* 버튼 동작 */
      undo: () => travel(-1), redo: () => travel(1),
      resetView() { yaw = 0.75; pitch = 0.45; emit('ott.resetView()'); },
      setExploded(on) { exploded = on; emit(`ott.setExploded(${on})`); },
      fullscreen() { if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen().catch(() => {}); log('ott.fullscreen()'); },
      share() { send('share'); log('ott.share()'); },
      submit() { send('submit'); log('ott.submit()'); },
      /* 3D 화면 */
      setInsets(i) { insets = { top: 0, right: 0, bottom: 0, left: 0, ...i }; frame(); log(`ott.setInsets(${JSON.stringify(i)})`); },
      dimensions(opt) { dimOpt = { ...dimOpt, ...opt }; frame(); },
      three: { THREE, overlay, camera, requestRender: () => frame() },
    };
    build(); new ResizeObserver(() => frame()).observe(view);
    window.__ott = api; /* 검사기용 */
    send('ready');
    return api;
  }
  window.OTT = { start };
})();
