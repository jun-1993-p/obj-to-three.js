/* PROTOTYPE: 같은 약속으로 만든 전혀 다른 화면 — 한 단계에 치수 하나 + 3D 덧그리기 */
OTT.start({ contract: 1, view: document.getElementById('view') }).then(ott => {
  const $ = id => document.getElementById(id);
  const ids = ott.state().sliders.map(s => s.id);
  let i = 0, ready = false;
  const cur = () => ott.state().sliders.find(s => s.id === ott.state().active);
  const go = k => {
    i = (i + k + ids.length + 1) % (ids.length + 1);
    if (i < ids.length) ott.setActive(ids[i]); else render(ott.state());
  };
  const bump = k => { const s = cur(); ott.set(s.id, s.value + k * s.step); ott.commit(); };
  $('prev').onclick = () => go(-1);
  $('next').onclick = () => (i === ids.length ? ott.submit() : go(1));
  $('minus').onclick = () => bump(-1);
  $('plus').onclick = () => bump(1);
  $('reset').onclick = () => ott.resetView();

  function render(st) {
    /* 치수 이름표를 눌러 active가 바뀌면 그 단계로 간다 */
    if (ready && ids.indexOf(st.active) !== i && i < ids.length) i = ids.indexOf(st.active);
    const done = i === ids.length;
    const s = st.sliders[done ? 0 : i];
    $('step').textContent = done ? '마지막 확인' : `${i + 1} / ${ids.length} 단계`;
    $('name').textContent = done ? '이대로 보낼까요?' : s.name;
    $('value').dataset.ottValue = done ? '' : s.id;
    $('value').textContent = done ? `${st.size.w}×${st.size.d}×${st.size.h}` : s.value;
    $('range').textContent = done ? '' : (s.value <= s.min && s.minWhy) || (s.value >= s.max && s.maxWhy) || `${s.min} – ${s.max} ${s.unit}`;
    $('minus').hidden = $('plus').hidden = done;
    $('next').textContent = done ? '보내기' : '다음';
  }
  ott.subscribe(render); ready = true;
  ott.dimensions({ show: ids, format: s => `${s.name} ${s.value}`, onClick: id => { i = ids.indexOf(id); render(ott.state()); } });

  const { THREE, overlay, requestRender } = ott.three;
  overlay.add(new THREE.GridHelper(260, 13, 0x6f8f7d, 0x2f4a3c));
  requestRender();
}).catch(e => document.body.append(e.message));
