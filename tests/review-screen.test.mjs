// `node core/ott.mjs review`의 화면 검사(skill-build 13): 출력 문장과 종료 상태만 본다.
// 정적 검사(브라우저 없이 화면 파일을 읽음)는 [알림], 브라우저 검사(조절기를 실제로 열어 조작)는 통과·실패·확인 못 함.
// 브라우저가 없는 경우는 OTT_BROWSER에 없는 경로를 줘서 만든다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { project, filesUnder, sha, browser } from './helpers.mjs';

const NO_BROWSER = path.join(path.parse(process.cwd()).root, 'no-such-browser', 'chrome.exe');

// project()에 ott-setup처럼 MANIFEST를 넣고, build: true면 lib/를 만든다
function made(fixture, edit, { build = true } = {}) {
  const dir = project(fixture, edit);
  const core = path.join(dir, 'core');
  fs.writeFileSync(path.join(core, 'MANIFEST'), filesUnder(core).sort().map((f) => `${sha(path.join(core, f))}  ${f}`).join('\n') + '\n');
  if (build) {
    const r = spawnSync(process.execPath, [path.join(core, 'ott.mjs'), 'build', dir], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  }
  return dir;
}

function review(dir, { noBrowser = false } = {}) {
  const env = { ...process.env, ...(noBrowser ? { OTT_BROWSER: NO_BROWSER } : {}) };
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), 'review', dir], { encoding: 'utf8', env, timeout: 300000 });
  const lines = r.stdout.split('\n').filter(Boolean);
  const item = (name) => lines.find((l) => l.startsWith(`화면 ${name}: `))?.slice(`화면 ${name}: `.length);
  return { status: r.status, lines, out: r.stdout + r.stderr, item, errors: lines.filter((l) => l.startsWith('[오류]')) };
}

// 기본 레이아웃 index.html을 쓰고 화면 스크립트만 바꾼 화면
const screenWith = (js, html) => ({
  'screen/index.html': html ?? '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0">\n<div id="v" style="width:100vw;height:70vh"></div><div id="vals"></div>\n<!-- ott:core -->\n<script src="mine.js"></script>\n</body></html>\n',
  'screen/mine.js': js,
});

// ---- 정적 검사(브라우저 없이) ----

test('정적 검사: 기본 레이아웃은 화면 알림이 없다', () => {
  const r = review(made('sized-table'), { noBrowser: true });
  assert.deepEqual(r.lines.filter((l) => /^\[알림\] screen\/[^:]+\.(js|html|css):/.test(l)), [], r.out);
});

test('정적 검사: ott 밖의 것, three.overlay 밖의 장면 변경, 외부 통신은 파일·줄과 함께 [알림]이고 종료 상태는 실패가 아니다', () => {
  const js = [
    'var ott = OTT.start({ contract: 1, view: document.getElementById("v") });',
    '// OTT_CONFIG는 주석이라 알리지 않는다',
    'var cfg = window.OTT_CONFIG;',
    'ott.three.scene.add(new ott.three.THREE.Object3D());',
    'fetch("https://example.com/log");',
    '',
  ].join('\n');
  const html = '<!DOCTYPE html><html><head><script src="https://cdn.example.com/x.js"></script></head><body><div id="v"></div>\n<!-- ott:core -->\n<script src="mine.js"></script></body></html>\n';
  const dir = made('sized-table', (c) => {
    Object.assign(c.files, screenWith(js, html));
    c.files['screen/screen.css'] = 'body { background: url(//img.example.com/bg.png); }\n';
  }, { build: false });
  const r = review(dir, { noBrowser: true });
  const notes = r.lines.filter((l) => l.startsWith('[알림] screen/'));
  const has = (file, re) => notes.some((l) => l.startsWith(`[알림] screen/${file}: `) && re.test(l));
  assert.ok(has('mine.js', /3번째 줄.*ott 밖의 것\(OTT_CONFIG\)/), r.out);
  assert.ok(!notes.some((l) => l.includes('2번째 줄')), r.out);
  assert.ok(has('mine.js', /4번째 줄.*three\.overlay 밖/), r.out);
  assert.ok(has('mine.js', /5번째 줄.*외부 통신\(fetch\)/), r.out);
  assert.ok(has('index.html', /외부 통신.*cdn\.example\.com/), r.out);
  assert.ok(has('screen.css', /외부 통신.*img\.example\.com/), r.out);
  assert.deepEqual(r.errors, [], r.out);
  assert.equal(r.status, 0, r.out);
});

// ---- 브라우저 검사 ----
const ITEMS = ['값 표시', '값·통로', '360×600', '넓은 화면'];

test('브라우저가 없으면 화면 항목이 모두 확인 못 함이고, [알림]만 내며 종료 상태는 실패가 아니다', () => {
  const r = review(made('sized-table'), { noBrowser: true });
  for (const name of ITEMS) assert.match(r.item(name) ?? '', /^확인 못 함\(.*브라우저/, `${name}\n${r.out}`);
  assert.ok(r.lines.some((l) => l.startsWith('[알림] screen/: ') && l.includes('브라우저')), r.out);
  assert.deepEqual(r.errors, [], r.out);
  assert.equal(r.status, 0, r.out);
});

test('lib/가 없으면 브라우저 검사는 확인 못 함이고 ott-build를 안내한다', () => {
  const r = review(made('sized-table', null, { build: false }));
  for (const name of ITEMS) assert.match(r.item(name) ?? '', /^확인 못 함\(/, `${name}\n${r.out}`);
  assert.ok(r.lines.some((l) => l.startsWith('[알림] lib/: ') && l.includes('ott-build')), r.out);
  assert.equal(r.status, 0, r.out);
});

const noBrowser = !browser && '헤드리스 브라우저가 없어 건너뜀';

test('브라우저: 기본 레이아웃은 화면 항목이 모두 통과이고 최솟값·최댓값 스크린샷을 두 크기로 내보낸다', { skip: noBrowser }, async () => {
  const r = review(made('sized-table'));
  for (const name of ITEMS) assert.equal(r.item(name), '통과', `${name}\n${r.out}`);
  const shots = r.lines.filter((l) => l.startsWith('스크린샷 '));
  assert.deepEqual(shots.map((l) => l.split(':')[0]).sort(), [
    '스크린샷 최댓값 1280×800', '스크린샷 최댓값 360×600(왼쪽 360px)', '스크린샷 최솟값 1280×800', '스크린샷 최솟값 360×600(왼쪽 360px)',
  ]);
  for (const l of shots) {
    const file = l.slice(l.indexOf(': ') + 2);
    assert.ok(fs.readFileSync(file).subarray(1, 4).toString() === 'PNG', file);
  }
  assert.deepEqual(r.errors, [], r.out);
  assert.equal(r.status, 0, r.out);
});

// 값을 보여 주는 작은 화면. show(id, s)가 슬라이더 하나의 표시 HTML을 돌려준다.
const tinyScreen = (show, css = '') => screenWith(`var ott = OTT.start({ contract: 1, view: document.getElementById("v") });
var box = document.getElementById("vals");
ott.subscribe(function (st) { box.innerHTML = st.sliders.map(function (s) { return ${show}; }).join(""); });
${css ? `document.head.insertAdjacentHTML("beforeend", "<style>${css}</style>");` : ''}
`);
const OK_SHOW = `'<span data-ott-value="' + s.id + '">' + Math.round(s.value) + '</span>'`;

test('브라우저: 정상인 작은 화면(값을 정수로 보임)은 모두 통과', { skip: noBrowser }, async () => {
  const r = review(made('sized-table', (c) => Object.assign(c.files, tinyScreen(OK_SHOW))));
  for (const name of ITEMS) assert.equal(r.item(name), '통과', `${name}\n${r.out}`);
  assert.equal(r.status, 0, r.out);
});

test('브라우저: 값 표시(data-ott-value)가 빠진 슬라이더가 있으면 값 표시 실패, 종료 상태 1', { skip: noBrowser }, async () => {
  const show = `s.id === "height" ? "<span>" + s.value + "</span>" : ${OK_SHOW}`;
  const r = review(made('sized-table', (c) => Object.assign(c.files, tinyScreen(show))));
  assert.equal(r.item('값 표시'), '실패', r.out);
  assert.ok(r.errors.some((l) => l.startsWith('[오류] screen/: ') && l.includes(`data-ott-value="height"`) && l.includes('없어요')), r.out);
  assert.ok(!r.errors.some((l) => l.includes(`"width"`)), r.out);
  assert.equal(r.status, 1, r.out);
});

test('브라우저: 화면이 값을 틀리게 보이면(코드만 읽어서는 모름) 값·통로 실패', { skip: noBrowser }, async () => {
  // 처음 값만 보이고 바뀐 값을 따라가지 않는 화면
  const show = `'<span data-ott-value="' + s.id + '">' + Math.round(window.first && window.first[s.id] || (window.first = window.first || {}, window.first[s.id] = s.value)) + '</span>'`;
  const r = review(made('sized-table', (c) => Object.assign(c.files, tinyScreen(show))));
  assert.equal(r.item('값 표시'), '통과', r.out);
  assert.equal(r.item('값·통로'), '실패', r.out);
  assert.ok(r.errors.some((l) => l.startsWith('[오류] screen/: ') && l.includes("슬라이더 'width' 최솟값") && l.includes('600여야')), r.out);
  assert.equal(r.status, 1, r.out);
});

test('브라우저: 360×600에서만 가로로 넘치고 값 표시가 숨는 화면은 360×600과 값 표시만 실패', { skip: noBrowser }, async () => {
  const css = '@media (max-width: 500px) { #vals { width: 800px; height: 20px; } #vals span { display: none; } }';
  const r = review(made('sized-table', (c) => Object.assign(c.files, tinyScreen(OK_SHOW, css))));
  assert.equal(r.item('360×600'), '실패', r.out);
  assert.equal(r.item('넓은 화면'), '통과', r.out);
  assert.equal(r.item('값 표시'), '실패', r.out);
  assert.ok(r.errors.some((l) => l.startsWith('[오류] screen/: 360×600에서 가로로 넘쳐')), r.out);
  assert.ok(r.errors.some((l) => l.startsWith('[오류] screen/: 360×600에서') && l.includes('보이지 않아요')), r.out);
  assert.ok(!r.errors.some((l) => l.includes('1280×800')), r.out);
});

test('브라우저: 외부 요청을 하는 화면은 정적 검사 [알림]이고, 화면이 멈추면(더 높은 약속 번호) 실패', { skip: noBrowser }, async () => {
  const js = 'fetch("https://example.com/x").catch(function () {});\nvar ott = OTT.start({ contract: 2, view: document.getElementById("v") });\n';
  const r = review(made('sized-table', (c) => Object.assign(c.files, screenWith(js))));
  assert.ok(r.lines.some((l) => l.startsWith('[알림] screen/mine.js: 1번째 줄') && l.includes('외부 통신(fetch)')), r.out);
  assert.equal(r.item('넓은 화면'), '실패', r.out);
  assert.equal(r.item('값·통로'), '실패', r.out);
  assert.ok(r.errors.some((l) => l.includes('고정 코드가 멈췄어요') && l.includes('연결 약속 2')), r.out);
  assert.equal(r.status, 1, r.out);
});
