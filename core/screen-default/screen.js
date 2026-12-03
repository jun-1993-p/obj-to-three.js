// 기본 레이아웃(D안)의 화면 동작. 고정 코드와는 OTT.start가 돌려주는 ott 객체로만 이야기한다(연결 약속 1).
// 값을 보여 주는 곳에는 data-ott-value="<슬라이더 id>"를 붙인다(ott-review가 비교에 쓴다).
(function () {
  'use strict';
  var ott = OTT.start({ contract: 1, view: document.getElementById('view') });
  var $ = function (id) { return document.getElementById(id); };
  var narrow = window.matchMedia('(max-width: 720px)');

  function el(tag, props, kids) {
    var n = document.createElement(tag);
    for (var k in props || {}) {
      if (k === 'attrs') for (var a in props.attrs) n.setAttribute(a, props.attrs[a]);
      else n[k] = props[k];
    }
    (kids || []).forEach(function (c) { n.append(c); });
    return n;
  }
  var num = function (v) { return String(Math.round(v * 10) / 10); };

  // ---- 왼쪽 버튼 ----
  var ICON = {
    undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
    redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
    view: 'M12 3a9 9 0 1 0 9 9M21 3v6h-6M12 8v4l3 2',
    explode: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    share: 'M8 12h8M15 6l5 6-5 6M4 5v14',
    panel: 'M4 5h16v14H4zM4 13h16',
  };
  function tool(name, label, onclick, extra) {
    var b = el('button', { type: 'button', title: label, onclick: onclick, className: extra || '', attrs: { 'aria-label': label } });
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON[name] + '"/></svg>';
    $('menu').append(b);
    return b;
  }
  var bUndo = tool('undo', '되돌리기', function () { ott.undo(); });
  var bRedo = tool('redo', '다시 하기', function () { ott.redo(); });
  tool('view', '시점 처음으로', function () { ott.resetView(); });
  var bExplode = tool('explode', '분해', function () { ott.setExploded(!ott.state().exploded); });
  var bFull = tool('full', '전체 화면', function () { ott.fullscreen(); });
  tool('share', '공유', function () { ott.share(); });
  var bPanel = tool('panel', '패널 접기', function () {
    $('panel').hidden = !$('panel').hidden;
    insets();
  }, 'only-narrow');

  // ---- 오른쪽 패널 ----
  var first = ott.state();
  $('name').textContent = first.item.name;
  var unit = first.unit || '';

  var rows = first.sliders.map(function (s) {
    var inputId = 'ott-slider-' + s.id;
    var out = el('output', { attrs: { 'data-ott-value': s.id, for: inputId } });
    var range = el('input', { type: 'range', id: inputId, min: s.outer.min, max: s.outer.max, step: s.step });
    var why = el('span', { className: 'why', attrs: { 'aria-live': 'polite' } });
    var span = el('span', { className: 'span' });
    var row = el('div', { className: 'slider' }, [
      el('div', { className: 'head' }, [el('label', { textContent: s.label, htmlFor: inputId }), el('span', { className: 'num' }, [out, el('span', { textContent: unit })])]),
      range,
      el('div', { className: 'foot' }, [why, span]),
    ]);
    range.addEventListener('input', function () { range.value = ott.set(s.id, +range.value); });
    range.addEventListener('change', function () { ott.commit(); });
    range.addEventListener('focus', function () { ott.setActive(s.id); });
    range.addEventListener('pointerdown', function () { ott.setActive(s.id); });
    $('sliders').append(row);
    return { id: s.id, row: row, out: out, range: range, why: why, span: span };
  });

  var chips = first.finishes.map(function (f) {
    var b = el('button', { type: 'button', onclick: function () { ott.setFinish(f.id); } }, [el('i'), f.label]);
    if (f.color) b.querySelector('i').style.background = f.color;
    else b.querySelector('i').remove();
    $('finishes').querySelector('.chips').append(b);
    return { id: f.id, b: b };
  });
  $('finishes').hidden = chips.length === 0;

  var parts = first.options.partList ? first.parts.map(function (p) {
    var b = el('button', { type: 'button', textContent: p.role });
    b.addEventListener('mouseenter', function () { ott.highlight(p.name); });
    b.addEventListener('mouseleave', function () { ott.highlight(null); });
    b.addEventListener('click', function () { ott.highlight(ott.state().highlight === p.name ? null : p.name); });
    $('parts').querySelector('ul').append(el('li', {}, [b]));
    return { name: p.name, b: b };
  }) : [];
  $('parts').hidden = parts.length === 0;

  $('submit').hidden = !first.options.submit;
  $('submit').addEventListener('click', function () { ott.submit(); });

  // 막은 원인: 값이 한계에 닿았을 때만. 바깥 범위는 상품이 정한 끝이라 원인 대신 끝이라고만 알린다.
  function whyText(s) {
    var eps = 1e-6;
    if (s.value <= s.min + eps && s.minWhy) return s.minWhy.kind === 'range' ? '가장 작은 치수예요' : '더 줄일 수 없어요: ' + s.minWhy.label;
    if (s.value >= s.max - eps && s.maxWhy) return s.maxWhy.kind === 'range' ? '가장 큰 치수예요' : '더 늘릴 수 없어요: ' + s.maxWhy.label;
    return '';
  }

  ott.subscribe(function (st) {
    $('size').textContent = '폭 ' + num(st.size.w) + ' × 깊이 ' + num(st.size.d) + ' × 높이 ' + num(st.size.h) + (unit ? ' ' + unit : '');
    st.sliders.forEach(function (s, i) {
      var r = rows[i];
      r.out.textContent = num(s.value);
      if (document.activeElement !== r.range || +r.range.value !== s.value) r.range.value = s.value;
      r.why.textContent = whyText(s);
      r.span.textContent = num(s.min) + '–' + num(s.max);
      r.row.classList.toggle('active', st.active === s.id);
    });
    chips.forEach(function (c) { c.b.setAttribute('aria-pressed', String(st.finish === c.id)); });
    parts.forEach(function (p) { p.b.setAttribute('aria-pressed', String(st.highlight === p.name)); });
    bUndo.disabled = !st.canUndo;
    bRedo.disabled = !st.canRedo;
    // 파츠가 하나면 쓸 수 없는 모양으로 두되 누를 수는 있다(누르면 고정 코드가 알린다)
    bExplode.setAttribute('aria-pressed', String(st.exploded));
    bExplode.setAttribute('aria-disabled', String(!st.canExplode));
    bExplode.setAttribute('aria-label', st.exploded ? '조립' : '분해');
    bExplode.title = st.canExplode ? bExplode.getAttribute('aria-label') : '분해(파츠가 하나라 쓸 수 없어요)';
    bFull.setAttribute('aria-pressed', String(st.fullscreen));
  });

  // 치수선: 전체 치수 셋과 지금 조절하는 치수. 이름표를 누르면 그 슬라이더로 간다.
  ott.dimensions({
    show: function (d, st) { return d.kind === 'size' || d.id === st.active; },
    text: function (d) { return d.kind === 'slider' ? d.label + ' ' + num(d.value) : num(d.value); },
    onClick: function (d) {
      if (d.kind !== 'slider') return;
      var r = rows.filter(function (x) { return x.id === d.id; })[0];
      if (r) r.range.focus();
    },
  });

  // 3D 가림 영역: 패널과 버튼이 덮는 곳을 알려 물체가 보이는 곳 가운데에 오게 한다.
  function insets() {
    var p = $('panel'), m = $('menu');
    bPanel.setAttribute('aria-pressed', String(p.hidden));
    if (narrow.matches) {
      ott.setInsets({ top: m.offsetTop + m.offsetHeight, bottom: p.hidden ? 0 : p.offsetHeight + 8 });
    } else {
      $('panel').hidden = false;
      ott.setInsets({ left: m.offsetLeft + m.offsetWidth, right: p.offsetWidth + 16 });
    }
  }
  if (window.ResizeObserver) new ResizeObserver(insets).observe($('panel'));
  window.addEventListener('resize', insets);
  insets();
})();
