/* PROTOTYPE: 기본 레이아웃도 약속만 쓰는 화면 파일 */
OTT.start({ contract: 1, view: document.getElementById('view') }).then(ott => {
  const $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

  const buttons = [
    ['패널', () => { $('panel').hidden = !$('panel').hidden; inset(); }],
    ['되돌리기', () => ott.undo(), s => !s.canUndo],
    ['다시', () => ott.redo(), s => !s.canRedo],
    ['시점', () => ott.resetView()],
    ['전체', () => ott.fullscreen()],
    ['공유', () => ott.share()],
    ['분해', () => ott.setExploded(!ott.state().exploded)],
  ].map(([text, onclick, off]) => { const b = el('button', { textContent: text, onclick }); $('menu').append(b); return { b, off, text }; });

  const rows = ott.state().sliders.map(s => {
    const out = el('b'); out.dataset.ottValue = s.id;
    const range = el('input', { type: 'range', step: s.step, min: s.min, max: s.max });
    range.oninput = () => ott.set(s.id, +range.value);
    range.onchange = () => ott.commit();
    const why = el('small');
    $('sliders').append(el('div', {}, s.name + ' ', out, ' ' + s.unit, range, why));
    return { id: s.id, out, range, why };
  });
  const fins = ott.state().finishes.map(f => {
    const b = el('button', { textContent: f.name, onclick: () => ott.setFinish(f.id) });
    $('finishes').append(b); return { b, id: f.id };
  });
  $('submit').onclick = () => ott.submit();

  ott.subscribe(st => {
    $('total').textContent = `${st.size.w} × ${st.size.d} × ${st.size.h} cm`;
    for (const r of rows) {
      const s = st.sliders.find(x => x.id === r.id);
      r.out.textContent = s.value; r.range.value = s.value;
      r.why.textContent = s.value <= s.min && s.minWhy ? '더 줄일 수 없어요: ' + s.minWhy
        : s.value >= s.max && s.maxWhy ? '더 늘릴 수 없어요: ' + s.maxWhy : '';
    }
    for (const x of buttons) {
      if (x.off) x.b.disabled = x.off(st);
      if (x.text === '분해') x.b.textContent = st.exploded ? '조립' : '분해';
    }
    for (const f of fins) f.b.disabled = st.finish === f.id;
  });

  ott.dimensions({ show: ['w', 'd', 'h'] });

  function inset() {
    const p = $('panel');
    ott.setInsets(p.hidden ? {} : innerWidth > 700 ? { right: p.offsetWidth + 16 } : { bottom: p.offsetHeight + 8 });
  }
  addEventListener('resize', inset); inset();
}).catch(e => document.body.append(e.message));
