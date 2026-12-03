// 화면 파일(screen/)과 ott 연결 약속을 보는 시험.
// Node: `node core/ott.mjs build`가 기본 레이아웃을 복사하는지, lib/를 화면 파일로 조립하는지.
// 브라우저(있을 때만): lib/에 시험용 프로브 스크립트를 더해 --dump-dom으로 결과를 읽고, 스크린샷을 찍는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, project, ott, filesUnder, browser, dumpDom, fileUrl, screenshot, drewSomething } from './helpers.mjs';

const DEFAULT = path.join(root, 'core', 'screen-default');

test('build: screen/이 없으면 기본 레이아웃을 복사하고 알린다', () => {
  const dir = project('table');
  assert.ok(!fs.existsSync(path.join(dir, 'screen')));
  const r = ott('build', dir);
  assert.equal(r.status, 0, r.out);
  assert.ok(r.lines.some((l) => l.startsWith('[알림] screen/:') && l.includes('기본 레이아웃')), r.out);
  assert.deepEqual(filesUnder(path.join(dir, 'screen')).sort(), filesUnder(DEFAULT).sort());
  for (const f of filesUnder(DEFAULT)) {
    assert.equal(fs.readFileSync(path.join(dir, 'screen', f), 'utf8'), fs.readFileSync(path.join(DEFAULT, f), 'utf8'), f);
  }
});

test('build: screen/이 있으면 건드리지 않고 알림도 없다', () => {
  const page = '<!DOCTYPE html><html><body><div id="v"></div><!-- ott:core --><script src="mine.js"></script></body></html>\n';
  const dir = project('table', (c) => {
    c.files['screen/index.html'] = page;
    c.files['screen/mine.js'] = 'OTT.start({ contract: 1, view: document.getElementById("v") });\n';
  });
  const r = ott('build', dir);
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /기본 레이아웃/);
  assert.deepEqual(filesUnder(path.join(dir, 'screen')).sort(), ['index.html', 'mine.js']);
  assert.equal(fs.readFileSync(path.join(dir, 'screen', 'index.html'), 'utf8'), page);
});

test('build: lib/는 화면 파일을 바로 아래에 두고, index.html은 ott:core 자리에 고정 코드를 넣은 screen/index.html이다', () => {
  const page = '<!DOCTYPE html><html><body><div id="v"></div>\n<!-- ott:core -->\n<script src="mine.js"></script></body></html>\n';
  const dir = project('table', (c) => {
    c.files['screen/index.html'] = page;
    c.files['screen/mine.js'] = '// 내 화면\n';
    c.files['screen/img/logo.svg'] = '<svg xmlns="http://www.w3.org/2000/svg"/>\n';
  });
  assert.equal(ott('build', dir).status, 0);
  const lib = path.join(dir, 'lib');
  assert.equal(fs.readFileSync(path.join(lib, 'mine.js'), 'utf8'), '// 내 화면\n');
  assert.ok(fs.existsSync(path.join(lib, 'img', 'logo.svg')));
  const html = fs.readFileSync(path.join(lib, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /ott:core/);
  const srcs = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(srcs, ['three.min.js', 'engine.js', 'viewer.js', 'model.js', 'config.js', 'mine.js']);
  assert.ok(html.startsWith('<!DOCTYPE html><html><body><div id="v"></div>'));
});

test('build: screen/index.html에 ott:core 자리가 없거나 고정 코드 이름을 쓰면 오류로 멈춘다', () => {
  const noMark = project('table', (c) => {
    c.files['screen/index.html'] = '<!DOCTYPE html><script src="mine.js"></script>\n';
  });
  let r = ott('build', noMark);
  assert.equal(r.status, 1, r.out);
  assert.ok(r.lines.some((l) => l.startsWith('[오류] screen/index.html:') && l.includes('<!-- ott:core -->')), r.out);
  assert.ok(!fs.existsSync(path.join(noMark, 'lib')));

  const clash = project('table', (c) => {
    c.files['screen/index.html'] = '<!-- ott:core -->\n';
    c.files['screen/model.js'] = '// 고정 코드 이름\n';
  });
  r = ott('build', clash);
  assert.equal(r.status, 1, r.out);
  assert.ok(r.lines.some((l) => l.startsWith('[오류] screen/model.js:')), r.out);
});

test('기본 레이아웃은 ott 객체만 쓴다(고정 코드 전역·three.js·통신을 직접 쓰지 않는다)', () => {
  const js = fs.readFileSync(path.join(DEFAULT, 'screen.js'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.equal(js.match(/\bOTT\b/g).length, 1, 'OTT는 OTT.start 한 번만');
  assert.match(js, /OTT\.start\(\{ contract: 1,/);
  for (const bad of [/OTT_(ENGINE|CONFIG|MODEL)/, /\bTHREE\b/, /ott\.three\b/, /postMessage|fetch\(|XMLHttpRequest|WebSocket|import\(/, /\.ott-dims|data-ott-dim/]) {
    assert.doesNotMatch(js, bad);
  }
  const html = fs.readFileSync(path.join(DEFAULT, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /https?:\/\/|<link[^>]+\/\//);
  assert.equal(html.split('<!-- ott:core -->').length, 2);
  assert.ok(html.indexOf('<!-- ott:core -->') < html.indexOf('screen.js'));
});

// ---- 브라우저(있을 때만) ----
// lib/를 만들고, lib/index.html 끝에 시험용 프로브를 넣고, 정해진 크기의 iframe에 연 부모 페이지를 만든다.
// 프로브는 화면을 사람처럼 조작하고(입력·클릭) 결과 out을 부모에게 보낸다. 부모는 그것을 DOM에 적는다(--dump-dom으로 읽음).
// 헤드리스 창은 폭이 500보다 좁아지지 않으므로 360×600은 iframe 크기로 맞춘다.
const PROBE_HEAD = `(async function () {
  var out = { errors: [] };
  window.addEventListener('error', function (e) { out.errors.push(String(e.message)); });
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var q = function (s) { return document.querySelector(s); };
  var rect = function (el) { var r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  var val = function (id) { var e = q('[data-ott-value="' + id + '"]'); return e ? e.textContent : null; };
  var why = function (id) { return q('#ott-slider-' + id).closest('.slider').querySelector('.why').textContent; };
  var dims = function () {
    return [].slice.call(document.querySelectorAll('.ott-dim')).filter(function (e) { return !e.hidden; })
      .map(function (e) { return { id: e.getAttribute('data-ott-dim'), text: e.textContent, active: e.hasAttribute('data-active'), r: rect(e) }; });
  };
  var drag = async function (id, v) {
    var r = q('#ott-slider-' + id);
    r.focus();
    r.value = String(v);
    r.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(150);
    r.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(50);
  };
  var press = async function (label) { q('#menu [aria-label="' + label + '"]').click(); await sleep(150); };
  await sleep(300);
  try {
`;
const PROBE_TAIL = `
  } catch (e) { out.errors.push('probe: ' + e.message); }
  var s = JSON.stringify(out);
  parent.postMessage({ probe: btoa(unescape(encodeURIComponent(s))) }, '*');
})();
`;

async function runProbe(dir, body, [w, h] = [1280, 800], budget = 6000) {
  const lib = path.join(dir, 'lib');
  fs.writeFileSync(path.join(lib, 'probe.js'), PROBE_HEAD + body + PROBE_TAIL);
  const index = path.join(lib, 'index.html');
  fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace('</body>', '<script src="probe.js"></script>\n</body>'));
  fs.writeFileSync(path.join(dir, 'host.html'), `<!DOCTYPE html><html><body style="margin:0">
<iframe src="lib/index.html" style="border:0;display:block;width:${w}px;height:${h}px"></iframe><pre id="out"></pre>
<script>addEventListener('message', function (e) { if (e.data && e.data.probe) document.getElementById('out').textContent = e.data.probe; });</script>
</body></html>`);
  const html = await dumpDom(fileUrl(path.join(dir, 'host.html')), [Math.max(w, 500), h + 40], budget);
  const m = /<pre id="out">([A-Za-z0-9+/=]*)<\/pre>/.exec(html);
  assert.ok(m && m[1], '프로브 결과가 없어요(페이지가 멈췄을 수 있어요)');
  return JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'));
}

const noBrowser = !browser && '헤드리스 브라우저가 없어 건너뜀';

test('브라우저: 슬라이더를 끌면 값·한계·막은 원인이 화면에 반영되고 되돌리기·다시 하기가 동작한다', { skip: noBrowser }, async () => {
  // 폭 슬라이더의 바깥 범위를 넓혀, 줄일 때는 구간 소진이 먼저 막게 한다
  const dir = project('sized-table', (c) => { c.cfg.sliders.width.min = 100; });
  assert.equal(ott('build', dir).status, 0);
  const out = await runProbe(dir, `
    out.start = { width: val('width'), height: val('height'), top: val('top'), why: why('width') };
    out.undoDisabled = q('#menu [aria-label="되돌리기"]').disabled;
    await drag('width', 5000);
    out.big = { width: val('width'), why: why('width'), size: q('#size').textContent };
    await drag('width', 1000);
    out.mid = { width: val('width'), why: why('width') };
    await drag('width', 0);
    out.small = { width: val('width'), why: why('width') };
    await press('되돌리기');
    out.undo1 = val('width');
    await press('되돌리기');
    out.undo2 = val('width');
    await press('다시 하기');
    out.redo = val('width');
    out.redoDisabled = q('#menu [aria-label="다시 하기"]').disabled;
  `);
  assert.deepEqual(out.errors, []);
  assert.deepEqual(out.start, { width: '900', height: '700', top: '30', why: '' });
  assert.equal(out.undoDisabled, true);
  assert.deepEqual({ width: out.big.width, why: out.big.why }, { width: '1400', why: '가장 큰 치수예요' });
  assert.match(out.big.size, /^폭 1400 × 깊이 933\.3 × 높이 700 mm$/);
  assert.deepEqual(out.mid, { width: '1000', why: '' });
  // 폭 구간(60cm)이 다 줄면 300mm에서 막히고, 원인은 그 구간 라벨이다(연동한 깊이 구간이 같이 다 줄 수 있다)
  assert.equal(out.small.width, '300');
  assert.match(out.small.why, /^더 줄일 수 없어요: (상판·에이프런 가운데|상판 깊이 가운데)$/);
  assert.equal(out.undo1, '1000');
  assert.equal(out.undo2, '1400');
  assert.equal(out.redo, '1000');
  assert.equal(out.redoDisabled, false);
});

test('브라우저: 치수 이름표는 고정 코드가 만들고, 기본 레이아웃은 전체 치수와 지금 조절하는 치수를 보인다', { skip: noBrowser }, async () => {
  const dir = project('sized-table');
  assert.equal(ott('build', dir).status, 0);
  const out = await runProbe(dir, `
    out.before = dims();
    q('#ott-slider-height').focus();
    await sleep(100);
    out.focused = dims();
    q('.ott-dim[data-ott-dim="size.w"]').click();
    await sleep(50);
    out.inLayer = [].slice.call(document.querySelectorAll('.ott-dim')).every(function (e) { return e.parentNode.className === 'ott-dims'; });
  `);
  assert.deepEqual(out.errors, []);
  assert.deepEqual(out.before.map((d) => [d.id, d.text]), [['size.w', '900'], ['size.d', '600'], ['size.h', '700']]);
  assert.deepEqual(out.focused.map((d) => [d.id, d.text, d.active]),
    [['size.w', '900', false], ['size.d', '600', false], ['size.h', '700', false], ['height', '높이 700', true]]);
  for (const d of out.focused) assert.ok(d.r.x > 0 && d.r.y > 0 && d.r.x + d.r.w < 1280 - 300 && d.r.y + d.r.h < 800, `${d.id} 이름표가 3D 보이는 곳 밖에 있어요`);
  assert.equal(out.inLayer, true);
});

// 레이아웃 기하: 화면 밖으로 나가거나 버튼과 패널이 겹치거나 가로 스크롤이 생기면 깨진 것이다.
const LAYOUT = `
  out.viewport = { w: innerWidth, h: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight };
  out.canvas = !!q('#view canvas');
  out.rects = {};
  ['view', 'menu', 'panel', 'submit'].forEach(function (id) { var e = document.getElementById(id); if (e && !e.hidden) out.rects[id] = rect(e); });
  out.menuButtons = [].slice.call(document.querySelectorAll('#menu button')).filter(function (b) { return b.offsetParent; }).map(function (b) { return rect(b); });
  out.panelOverflowX = q('#panel').scrollWidth - q('#panel').clientWidth;
  out.values = Object.keys(window.OTT_CONFIG.sliders).map(function (id) { return [id, val(id)]; });
  out.dims = dims();
`;
const inside = (r, vp) => r.x >= 0 && r.y >= 0 && r.x + r.w <= vp.w + 0.5 && r.y + r.h <= vp.h + 0.5;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

for (const [w, h] of [[360, 600], [1280, 800]]) {
  test(`브라우저: ${w}×${h}에서 기본 레이아웃이 깨지지 않는다(마감·파츠 목록 켬)`, { skip: noBrowser }, async () => {
    const dir = project('sized-table', (c) => {
      c.cfg.finishes = [{ id: 'oak', label: '오크', color: '#c9a77c' }, { id: 'walnut', label: '월넛', color: '#6b4a33' }];
      c.cfg.screen = { partList: true };
    });
    assert.equal(ott('build', dir).status, 0);
    const out = await runProbe(dir, LAYOUT, [w, h]);
    assert.deepEqual(out.errors, []);
    const vp = out.viewport;
    assert.deepEqual([vp.w, vp.h], [w, h]);
    assert.ok(vp.sw <= w && vp.sh <= h, `스크롤이 생겨요: ${JSON.stringify(vp)}`);
    assert.equal(out.canvas, true);
    for (const [id, r] of Object.entries(out.rects)) assert.ok(inside(r, vp), `${id}가 화면 밖: ${JSON.stringify(r)}`);
    assert.ok(!overlap(out.rects.menu, out.rects.panel), '버튼과 패널이 겹쳐요');
    assert.ok(out.panelOverflowX <= 0, '패널에 가로 넘침이 있어요');
    assert.ok(out.menuButtons.length >= 6 && out.menuButtons.every((r) => inside(r, vp) && r.w >= 32 && r.h >= 32), '버튼이 잘리거나 너무 작아요');
    assert.deepEqual(out.values, [['width', '900'], ['height', '700'], ['top', '30']]);
    // 3D가 보이는 곳: 패널·버튼이 덮지 않는 영역이 화면의 3할 넘게 남는다
    const free = w > 720 ? (w - out.rects.panel.w - 32) * h : (out.rects.panel.y - (out.rects.menu.y + out.rects.menu.h)) * w;
    assert.ok(free / (w * h) > 0.3, `3D 영역이 ${(free / (w * h) * 100).toFixed(0)}%뿐이에요`);
    for (const d of out.dims) assert.ok(inside(d.r, vp) && !overlap(d.r, out.rects.panel), `${d.id} 이름표가 패널에 가리거나 화면 밖이에요`);
    // 스크린샷: 3D가 그려졌다(부모 페이지 위쪽, iframe 크기)
    const png = await screenshot(fileUrl(path.join(dir, 'host.html')), [Math.max(w, 500), h + 40]);
    assert.ok(drewSomething(png) > 0.02, '3D가 그려지지 않았어요');
  });
}

test('브라우저: 마감이 없으면 마감 선택이, 설정에서 끄면 보내기 버튼이 없고 파츠 목록은 기본으로 숨는다', { skip: noBrowser }, async () => {
  const dir = project('sized-table', (c) => { c.cfg.screen = { submit: false }; });
  assert.equal(ott('build', dir).status, 0);
  const out = await runProbe(dir, `
    out.finishes = q('#finishes').hidden;
    out.parts = q('#parts').hidden;
    out.submit = q('#submit').hidden;
  `);
  assert.deepEqual(out, { errors: [], finishes: true, parts: true, submit: true });
});

test('브라우저: 화면이 더 높은 약속 번호를 요구하면 알리고 멈춘다(3D를 그리지 않는다)', { skip: noBrowser }, async () => {
  const dir = project('table', (c) => {
    c.files['screen/index.html'] = '<!DOCTYPE html><html><body><div id="v" style="height:300px"></div>\n<!-- ott:core -->\n<script src="mine.js"></script></body></html>\n';
    c.files['screen/mine.js'] = 'var ott = OTT.start({ contract: 2, view: document.getElementById("v") });\nwindow.afterStart = true;\n';
  });
  assert.equal(ott('build', dir).status, 0);
  const out = await runProbe(dir, `
    out.notice = [].slice.call(document.querySelectorAll('.ott-notice')).map(function (n) { return n.textContent; });
    out.canvas = !!document.querySelector('canvas');
    out.afterStart = !!window.afterStart;
    out.coreContract = OTT.contract;
  `);
  assert.equal(out.canvas, false);
  assert.equal(out.afterStart, false);
  assert.equal(out.coreContract, 1);
  assert.equal(out.notice.length, 1);
  // 화면에 <meta charset>가 없어도 고정 코드의 안내는 깨지지 않는다
  assert.match(out.notice[0], /연결 약속 2.*고정 코드는 1/);
});

// ---- 분해(skill-build 11) ----
// 화면이 ott를 window에 두어 프로브가 3D(ott.three)를 읽게 한다. 정면을 90도 돌려 위 축·정면 회전을 거쳐도 맞는지 본다.
const EXPLODE_SCREEN = {
  'screen/index.html': '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0"><div id="v" style="width:100vw;height:100vh"></div>\n<!-- ott:core -->\n<script src="mine.js"></script></body></html>\n',
  'screen/mine.js': 'window.ott = OTT.start({ contract: 1, view: document.getElementById("v") });\n',
};
const EXPLODE_PROBE = `
  var ott = window.ott, T = ott.three.THREE;
  var meshes = [];
  ott.three.scene.traverse(function (o) { if (o.isMesh) meshes.push(o); });
  var boxes = function () {
    return meshes.map(function (m) { var b = new T.Box3().setFromObject(m, true); return { name: m.name, min: b.min.toArray(), max: b.max.toArray() }; });
  };
  var cam = function () {
    var dir = new T.Vector3(); ott.three.camera.getWorldDirection(dir);
    return { pos: ott.three.camera.position.toArray(), dir: dir.toArray() };
  };
  var shownDims = function () { return [].slice.call(document.querySelectorAll('.ott-dim')).filter(function (e) { return !e.hidden; }).length; };
`;
const close = (a, b, eps) => a.every((v, i) => Math.abs(v - b[i]) < eps);
function apartOnFloor(boxes, msg) {
  const floor = Math.min(...boxes.map((b) => b.min[1]));
  for (const b of boxes) assert.ok(Math.abs(b.min[1] - floor) < 1e-3, `${msg}: ${b.name}가 바닥에 놓이지 않았어요`);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [p, q] = [boxes[i], boxes[j]];
      const apart = [0, 2].some((a) => p.max[a] <= q.min[a] + 1e-3 || q.max[a] <= p.min[a] + 1e-3);
      assert.ok(apart, `${msg}: ${p.name}와 ${q.name}가 겹쳐요`);
    }
  }
}

test('브라우저: 분해는 파츠를 바닥에 겹치지 않게 펼치고 위에서 내려다보며, 조립하면 파츠와 시점이 돌아온다', { skip: noBrowser }, async () => {
  const dir = project('sized-table', (c) => { c.cfg.model.front = 90; Object.assign(c.files, EXPLODE_SCREEN); });
  assert.equal(ott('build', dir).status, 0);
  const out = await runProbe(dir, EXPLODE_PROBE + `
    out.canExplode = ott.state().canExplode;
    out.before = { boxes: boxes(), cam: cam(), dims: shownDims() };
    out.result = ott.setExploded(true);
    out.stateOn = ott.state().exploded;
    await sleep(1700);
    out.flat = { boxes: boxes(), cam: cam(), dims: shownDims() };
    ott.set('width', 1300);
    ott.commit();
    await sleep(200);
    out.wider = { boxes: boxes(), size: ott.state().size };
    ott.undo();
    await sleep(100);
    ott.setExploded(false);
    out.stateOff = ott.state().exploded;
    await sleep(1700);
    out.after = { boxes: boxes(), cam: cam(), dims: shownDims() };
  `, [1280, 800], 12000);
  assert.deepEqual(out.errors, []);
  assert.equal(out.canExplode, true);
  assert.equal(out.result, true);
  assert.equal(out.stateOn, true);
  assert.equal(out.stateOff, false);
  // 펼친 뒤: 바닥에 겹치지 않고, 치수선이 숨고, 시점이 위에서 내려다본다
  apartOnFloor(out.flat.boxes, '분해');
  assert.equal(out.before.dims, 3);
  assert.equal(out.flat.dims, 0);
  assert.ok(out.flat.cam.dir[1] < -0.7, `위에서 내려다보지 않아요: ${out.flat.cam.dir}`);
  // 분해 중 치수를 바꾸면 다시 펼친다. 전체 치수는 펼친 자리가 아니라 조립한 모양 기준이다(정면 90도라 폭이 화면 깊이).
  apartOnFloor(out.wider.boxes, '분해 중 폭 변경');
  assert.equal(out.wider.size.d, 1300);
  assert.notDeepEqual(out.wider.boxes, out.flat.boxes);
  // 조립하면 파츠와 시점이 돌아오고 치수선이 다시 보인다
  out.before.boxes.forEach((b, i) => {
    assert.ok(close(b.min, out.after.boxes[i].min, 1e-3) && close(b.max, out.after.boxes[i].max, 1e-3), `${b.name}가 제자리로 돌아오지 않았어요`);
  });
  assert.ok(close(out.before.cam.pos, out.after.cam.pos, 1e-3), '시점이 돌아오지 않았어요');
  assert.equal(out.after.dims, 3);
});

test('브라우저: 합쳐진 바디(파츠 하나)에서는 분해 버튼이 알림과 함께 동작을 막는다', { skip: noBrowser }, async () => {
  const dir = project('irregular/single-group');
  assert.equal(ott('build', dir).status, 0);
  const out = await runProbe(dir, `
    var b = q('#menu [aria-label="분해"]');
    out.disabledLook = b.getAttribute('aria-disabled');
    b.click();
    await sleep(150);
    out.notice = [].slice.call(document.querySelectorAll('.ott-notice')).map(function (n) { return n.textContent; });
    out.label = b.getAttribute('aria-label');
    out.pressed = b.getAttribute('aria-pressed');
    out.dims = [].slice.call(document.querySelectorAll('.ott-dim')).filter(function (e) { return !e.hidden; }).length;
  `);
  assert.deepEqual(out.errors, []);
  assert.equal(out.disabledLook, 'true');
  assert.equal(out.notice.length, 1);
  assert.match(out.notice[0], /파츠가 하나/);
  assert.equal(out.label, '분해');
  assert.equal(out.pressed, 'false');
  assert.equal(out.dims, 3);
});
