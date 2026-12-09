// ott-plan의 계획 페이지(page.mjs): 셋업·계획을 마친 프로젝트에 복사해 설치한 스킬 폴더에서 사용자가 하는 그대로 돌린다.
// 사람이 페이지에서 하는 일(결과 복사 JSON)은 시험이 손으로 쓴 result.json으로 대신하고, 페이지 자체는 헤드리스로 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { browser, drewSomething, dumpDom, fileUrl, project, root, screenshot, sha } from './helpers.mjs';

const skillSrc = path.join(root, 'skills', 'ott-plan');

// 계획을 마친 의자 프로젝트: 높이 구간·슬라이더, 등받이 이름과 높이 상한이 미정, 좌판 이름은 사람이 정함.
function newProject(edit) {
  const dir = project('chair', ({ cfg }) => {
    cfg.instruction = '높이만 조절';
    cfg.bands = { height: { axis: 'z', range: [10, 30], grow: 'height', moves: 'after', label: '다리 가운데' } };
    cfg.sliders = { height: { label: '높이', measure: { axis: 'z', from: 0, to: 85 }, adjust: 'height', min: 700, max: 1100, step: 10 } };
    cfg.behaviors = ['높이를 최대로 해도 등받이가 좌판 위에 붙어 있다.'];
    cfg.marks = {
      '/parts/등받이/role': { open: '판이 세워져 있어 등받이로 봤어요.', options: ['등받이', '칸막이'] },
      '/sliders/height/max': { open: '의자 높이로 흔한 상한이에요.', options: [1100, 1000] },
      '/parts/좌판/role': { user: { q: "'좌판'은 어떤 파츠예요?", a: '좌판이요' } },
    };
    edit?.(cfg);
  });
  fs.cpSync(skillSrc, path.join(dir, '.claude', 'skills', 'ott-plan'), { recursive: true });
  return dir;
}

const page = (dir, ...args) => {
  const script = path.join(dir, '.claude', 'skills', 'ott-plan', 'scripts', 'page.mjs');
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: dir });
  return { status: r.status, out: r.stdout + r.stderr };
};
const readJson = (dir, rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
const writeJson = (dir, rel, v) => fs.writeFileSync(path.join(dir, rel), JSON.stringify(v, null, 2));
const configHash = (dir) => sha(path.join(dir, 'config.json'));
// plan-page.html 안의 페이지 자료(<script id="page-data" type="application/json">)
const pageData = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'plan-page.html'), 'utf8')
  .match(/<script id="page-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);

test('bake: config.json과 모델(lib/model.js와 같은 것)·three.js를 한 HTML에 굽는다(밖의 파일을 읽지 않음)', () => {
  const dir = newProject();
  const r = page(dir, 'bake', dir);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /plan-page\.html/);
  const html = fs.readFileSync(path.join(dir, 'plan-page.html'), 'utf8');
  assert.ok(!/<script[^>]+src=|<link[^>]+href=/.test(html), '옆 파일을 읽어요'); // 서버·인터넷·옆 파일 없이 열린다
  assert.ok(html.includes(fs.readFileSync(path.join(root, 'core', 'three.min.js'), 'utf8').trim()));
  const d = pageData(dir);
  assert.equal(d.base, configHash(dir));
  assert.equal(d.item, 'test-chair');
  assert.deepEqual(d.config, readJson(dir, 'config.json'));
  // 모델은 lib/model.js와 같은 classic 스크립트(window.OTT_MODEL): 파츠별 꼭짓점과 면 인덱스. 의자 좌판 상자 8꼭짓점.
  const model = JSON.parse(html.match(/window\.OTT_MODEL = (.*);\n/)[1]);
  const seat = model.parts.find((p) => p.name === '좌판');
  assert.equal(seat.vertices.length, 8 * 3);
  assert.equal(seat.faces.length, 12 * 3);
  // 미정 카드: 미정마다 하나, 강조할 파츠와 치수선
  assert.deepEqual(d.cards.map((c) => c.path), ['/parts/등받이/role', '/sliders/height/max']);
  assert.deepEqual(d.cards[0].parts, ['등받이']);
  assert.deepEqual(d.cards[1].dims, [{ axis: 'z', from: 0, to: 85, label: '높이' }]);
  assert.deepEqual(d.cards[1].parts, ['다리 1', '다리 2', '다리 3', '다리 4']);
});

test('apply: 답한 미정 경로만 marks에서 open → user로 바뀌고, 고친 값은 user로 남으며 답하지 않은 미정은 그대로다', () => {
  const dir = newProject();
  page(dir, 'bake', dir);
  const base = pageData(dir).base;
  writeJson(dir, 'result.json', {
    ott: 'plan-page', item: 'test-chair', base,
    changes: [
      { path: '/parts/등받이/role', op: 'set', value: '칸막이', answer: '칸막이' },
      { path: '/sliders/height/min', op: 'set', value: 650 },
    ],
  });
  const r = page(dir, 'apply', dir, 'result.json');
  assert.equal(r.status, 0, r.out);
  const cfg = readJson(dir, 'config.json');
  assert.equal(cfg.parts.등받이.role, '칸막이');
  assert.deepEqual(cfg.marks['/parts/등받이/role'], { user: { q: "'등받이'는 어떤 파츠예요?", a: '칸막이' } });
  assert.equal(cfg.sliders.height.min, 650);
  assert.equal(cfg.marks['/sliders/height/min'].user.a, '650');
  assert.equal(cfg.marks['/sliders/height/max'].open, '의자 높이로 흔한 상한이에요.'); // 답하지 않은 미정
  assert.deepEqual(cfg.marks['/parts/좌판/role'], { user: { q: "'좌판'은 어떤 파츠예요?", a: '좌판이요' } });
  assert.doesNotMatch(r.out, /\[알림\] \/: /); // base가 같으면 바뀜 알림이 없다
  assert.match(r.out, /미정 1개가 남았어요: \/sliders\/height\/max/);
});

test('apply: "그대로 둬"(confirm)는 값을 두고 표시만 user로 바꾸며, base가 지금 config.json과 다르면 알린다', () => {
  const dir = newProject();
  page(dir, 'bake', dir);
  writeJson(dir, 'result.json', {
    ott: 'plan-page', item: 'test-chair', base: 'f'.repeat(64),
    changes: [{ path: '/sliders/height/max', op: 'confirm', answer: '그대로 둬' }],
  });
  const r = page(dir, 'apply', dir, 'result.json');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /\[알림\] \/: 페이지를 구운 뒤 config\.json이 바뀌었어요/);
  const cfg = readJson(dir, 'config.json');
  assert.equal(cfg.sliders.height.max, 1100);
  assert.deepEqual(cfg.marks['/sliders/height/max'], { user: { q: "슬라이더 '높이'의 최댓값(mm)은 이대로 둘까요?", a: '그대로 둬' } });
});

test('apply: 내부값(구간 좌표 등)을 set하면 오류로 아무것도 쓰지 않고, request로 적은 것은 config.json을 바꾸지 않고 AI에게 넘긴다', () => {
  const dir = newProject();
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  writeJson(dir, 'result.json', {
    ott: 'plan-page', item: 'test-chair', base: configHash(dir),
    changes: [
      { path: '/sliders/height/max', op: 'set', value: 1000 },
      { path: '/bands/height/range', op: 'set', value: [5, 35] },
    ],
  });
  let r = page(dir, 'apply', dir, 'result.json');
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] \/bands\/height\/range: 내부값이라 직접 고치지 않아요\. 어떻게 바꿀지 request\(글로 요청\)로 적으세요\./);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), before);

  writeJson(dir, 'result.json', {
    ott: 'plan-page', item: 'test-chair', base: configHash(dir),
    changes: [
      { path: '/bands/height', op: 'request', value: '다리 가운데 구간을 5~35로 넓혀 주세요' },
      { path: '/', op: 'request', value: '팔걸이 높이도 조절하고 싶어요' },
    ],
  });
  r = page(dir, 'apply', dir, 'result.json');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /- \/bands\/height: 다리 가운데 구간을 5~35로 넓혀 주세요/);
  assert.match(r.out, /- \/: 팔걸이 높이도 조절하고 싶어요/);
  assert.deepEqual(readJson(dir, 'config.json'), JSON.parse(before));
});

test('apply: 미정 항목에는 AI가 낸 후보 값이면 내부값도 set할 수 있다(후보 밖의 값은 request로)', () => {
  const dir = newProject((cfg) => {
    cfg.sliders.height.also = [];
    cfg.marks['/sliders/height/also'] = { open: '함께 바뀔 치수가 없어 보여요.', options: [{ label: '따로', value: [] }] };
  });
  writeJson(dir, 'result.json', { changes: [{ path: '/sliders/height/also', op: 'set', value: [{ adjust: 'x' }] }] });
  assert.equal(page(dir, 'apply', dir, 'result.json').status, 1);
  writeJson(dir, 'result.json', { changes: [{ path: '/sliders/height/also', op: 'set', value: [], answer: '따로' }] });
  const r = page(dir, 'apply', dir, 'result.json');
  assert.equal(r.status, 0, r.out);
  assert.equal(readJson(dir, 'config.json').marks['/sliders/height/also'].user.a, '따로');
});

test('apply: 끝에 check와 부수 효과 표를 찍고, 다음은 같은 ott-plan 흐름(merge·라운드·finish)이라고 안내하며 다른 스킬을 부르지 않는다', () => {
  const dir = newProject();
  writeJson(dir, 'result.json', { changes: [{ path: '/sliders/height/step', op: 'set', value: 5 }] });
  const r = page(dir, 'apply', dir, 'result.json');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /부수 효과 표/);
  assert.match(r.out, /다음: ott-plan을 이어 가세요.*finish/);
  assert.doesNotMatch(r.out, /ott-spec|ott-build/);
  assert.equal(fs.existsSync(path.join(dir, 'spec.md')), false); // 자동 실행 없음
});

test('apply: 레이아웃·사례·계획 기록(/plan)은 페이지 결과로 고치지 않는다', () => {
  const dir = newProject();
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  writeJson(dir, 'result.json', { changes: [{ path: '/plan/done', op: 'set', value: 'x' }] });
  const r = page(dir, 'apply', dir, 'result.json');
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] \/plan\/done: /);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), before);
});

test('apply: 슬라이더를 지우면 그 아래 marks도 지우고, 더하면 사람이 정한 이름·범위·간격은 user로, 재는 곳·늘이는 곳은 미정으로 남긴다', () => {
  const dir = newProject();
  writeJson(dir, 'result.json', {
    changes: [
      { path: '/sliders/height', op: 'remove' },
      { path: '/sliders/seat', op: 'add', value: { label: '좌판 높이', min: 400, max: 500, step: 10, what: '바닥에서 좌판 윗면까지' } },
    ],
  });
  const r = page(dir, 'apply', dir, 'result.json');
  const cfg = readJson(dir, 'config.json');
  assert.equal(cfg.sliders.height, undefined);
  assert.equal(cfg.marks['/sliders/height/max'], undefined);
  assert.deepEqual(cfg.sliders.seat, { label: '좌판 높이', min: 400, max: 500, step: 10 });
  for (const k of ['label', 'min', 'max', 'step']) assert.ok(cfg.marks[`/sliders/seat/${k}`].user, k);
  assert.match(cfg.marks['/sliders/seat'].open, /바닥에서 좌판 윗면까지/);
  // 재는 곳·늘이는 곳이 없어 check가 막는다: AI가 채운다고 알린다
  assert.equal(r.status, 1);
  assert.match(r.out, /더한 슬라이더 1개\(재는 곳·늘이는 곳은 AI가 정하세요\):\n- \/sliders\/seat: 좌판 높이 — 바닥에서 좌판 윗면까지/);
  assert.match(r.out, /\[오류\] \/sliders\/seat\/measure/);

  // 없는 슬라이더를 지우거나 있는 id로 더하면 아무것도 쓰지 않는다
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  writeJson(dir, 'result.json', { changes: [{ path: '/sliders/none', op: 'remove' }, { path: '/sliders/seat', op: 'add', value: { label: 'x', min: 1, max: 2 } }] });
  const bad = page(dir, 'apply', dir, 'result.json');
  assert.equal(bad.status, 1);
  assert.match(bad.out, /\[오류\] \/sliders\/none: /);
  assert.match(bad.out, /\[오류\] \/sliders\/seat: /);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), before);
});

// 사람 대신 페이지를 조작하는 프로브. 결과는 <pre id="probe">에 base64 JSON으로 적는다.
async function probePage(dir, body) {
  const file = path.join(dir, 'plan-page.html');
  const probe = `<script>(async function () {
    var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var q = function (s, root) { return (root || document).querySelector(s); };
    var qa = function (s, root) { return [].slice.call((root || document).querySelectorAll(s)); };
    var card = function (p) { return q('#cards [data-path="' + p + '"]'); };
    var row = function (p) { return q('#all [data-path="' + p + '"]'); };
    var type = function (input, v) { input.value = String(v); input.dispatchEvent(new Event('change', { bubbles: true })); };
    var button = function (root, text) { return qa('button', root).find(function (b) { return b.textContent === text; }); };
    var out = {};
    try { await sleep(300); ${body} } catch (e) { out.error = String(e && e.stack || e); }
    var pre = document.createElement('pre'); pre.id = 'probe'; pre.textContent = btoa(unescape(encodeURIComponent(JSON.stringify(out))));
    document.body.appendChild(pre);
  })();</script>`;
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/<\/body>(?![\s\S]*<\/body>)/, probe + '</body>'));
  const dom = await dumpDom(fileUrl(file), [1280, 900]);
  return JSON.parse(Buffer.from(dom.match(/<pre id="probe">([^<]*)<\/pre>/)[1], 'base64').toString('utf8'));
}

test('계획 페이지: file://로 열려 3D가 그려지고, 미정 카드가 먼저 보이며 전체 항목은 접혀 있다', { skip: !browser && '헤드리스 브라우저 없음' }, async () => {
  const dir = newProject();
  page(dir, 'bake', dir);
  const file = path.join(dir, 'plan-page.html');
  assert.ok(drewSomething(await screenshot(fileUrl(file), [1000, 800])) > 0.02, '3D가 비었어요');
  const out = await probePage(dir, `
    out.view = document.body.getAttribute('data-view');
    out.cards = qa('#cards .card').map(function (c) { return { path: c.getAttribute('data-path'), open: c.classList.contains('open'), shown: c.getBoundingClientRect().height > 0 }; });
    out.cardColor = getComputedStyle(q('#cards .card .state')).color;
    out.allOpen = q('#all').open;
    // 3D 가운데를 누르면 그 파츠가 강조된다
    var cv = q('#view canvas'), r = cv.getBoundingClientRect();
    var at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, pointerId: 1, button: 0 };
    cv.dispatchEvent(new PointerEvent('pointerdown', at)); cv.dispatchEvent(new PointerEvent('pointerup', at)); await sleep(50);
    out.picked = q('#legend').textContent;
    // 카드를 누르면 강조할 파츠와 치수선
    card('/sliders/height/max').click(); await sleep(50);
    out.legend = q('#legend').textContent;
    out.dims = qa('#labels .dim').map(function (d) { return d.textContent; });
    // 사람이 정한 값은 초록 "내가 정함"
    q('#all').open = true; await sleep(50);
    out.userTag = row('/parts/좌판/role').querySelector('.state').textContent;
    out.userColor = getComputedStyle(row('/parts/좌판/role').querySelector('.state')).color;
    out.behaviors = qa('#behaviors li').map(function (li) { return li.textContent; });
  `);
  assert.equal(out.error, undefined, out.error);
  assert.equal(out.view, 'ready');
  assert.deepEqual(out.cards, [
    { path: '/parts/등받이/role', open: true, shown: true },
    { path: '/sliders/height/max', open: true, shown: true },
  ]);
  assert.equal(out.cardColor, 'rgb(217, 130, 43)'); // 주황
  assert.equal(out.allOpen, false);
  assert.match(out.picked, /^강조: (좌판|등받이)/);
  assert.match(out.legend, /다리 1/);
  assert.deepEqual(out.dims, ['높이 85 cm']);
  assert.equal(out.userTag, '내가 정함');
  assert.equal(out.userColor, 'rgb(47, 143, 78)'); // 초록
  assert.deepEqual(out.behaviors, ['높이를 최대로 해도 등받이가 좌판 위에 붙어 있다.']);
});

test('계획 페이지: 카드 답·범위 수정·슬라이더 추가·삭제·요청을 "결과 복사"하면 바꾼 것만 담기고 apply가 반영한다', { skip: !browser && '헤드리스 브라우저 없음' }, async () => {
  const dir = newProject((cfg) => {
    cfg.bands.depth = { axis: 'y', range: [-10, 10], grow: 'depth', moves: 'after', label: '좌판 가운데' };
    cfg.sliders.depth = { label: '깊이', measure: { axis: 'y', from: -20, to: 20 }, adjust: 'depth', min: 300, max: 600, step: 10 };
  });
  page(dir, 'bake', dir);
  const out = await probePage(dir, `
    button(card('/parts/등받이/role'), '칸막이').click(); await sleep(20);
    out.answered = card('/parts/등받이/role').querySelector('.state').textContent;
    button(card('/sliders/height/max'), '그대로 둬').click(); await sleep(20);
    q('#all').open = true; await sleep(20);
    type(row('/sliders/height').querySelector('[data-field="min"]'), 650); await sleep(20);
    button(row('/sliders/depth'), '삭제').click(); await sleep(20);
    var add = q('#add-slider');
    type(add.querySelector('[name="id"]'), 'seat');
    type(add.querySelector('[name="label"]'), '좌판 높이');
    type(add.querySelector('[name="min"]'), 400);
    type(add.querySelector('[name="max"]'), 500);
    type(add.querySelector('[name="step"]'), 10);
    type(add.querySelector('[name="what"]'), '바닥에서 좌판 윗면까지');
    button(add, '슬라이더 추가').click(); await sleep(20);
    // 내부값은 입력칸이 없고 글로 요청한다
    var band = row('/bands/height');
    out.bandInputs = band.querySelectorAll('input[type="number"]').length;
    type(band.querySelector('input'), '다리 가운데 구간을 5~35로'); button(band, '요청').click(); await sleep(20);
    type(q('#free textarea'), '팔걸이도 조절하고 싶어요'); button(q('#free'), '요청 추가').click(); await sleep(20);
    out.count = q('#copy').textContent;
    q('#copy').click(); await sleep(20);
    out.result = q('#result').value;
  `);
  assert.equal(out.error, undefined, out.error);
  assert.equal(out.answered, '내가 정함');
  assert.equal(out.bandInputs, 0);
  const res = JSON.parse(out.result);
  assert.equal(res.ott, 'plan-page');
  assert.equal(res.item, 'test-chair');
  assert.equal(res.base, configHash(dir));
  assert.equal(res.format, undefined);
  assert.deepEqual(res.changes, [
    { path: '/parts/등받이/role', op: 'set', value: '칸막이', answer: '칸막이' },
    { path: '/sliders/height/max', op: 'confirm', answer: '그대로 둬' },
    { path: '/sliders/height/min', op: 'set', value: 650, answer: '650' },
    { path: '/sliders/depth', op: 'remove' },
    { path: '/sliders/seat', op: 'add', value: { label: '좌판 높이', min: 400, max: 500, step: 10, what: '바닥에서 좌판 윗면까지' } },
    { path: '/bands/height', op: 'request', value: '다리 가운데 구간을 5~35로' },
    { path: '/', op: 'request', value: '팔걸이도 조절하고 싶어요' },
  ]);
  assert.match(out.count, /7/);
  fs.writeFileSync(path.join(dir, 'result.json'), out.result);
  const r = page(dir, 'apply', dir, 'result.json');
  assert.doesNotMatch(r.out, /config\.json을 고치지 않았어요/, r.out);
  const cfg = readJson(dir, 'config.json');
  assert.equal(cfg.parts.등받이.role, '칸막이');
  assert.ok(cfg.marks['/sliders/height/max'].user);
  assert.equal(cfg.sliders.height.min, 650);
  assert.equal(cfg.sliders.depth, undefined);
  assert.equal(cfg.sliders.seat.label, '좌판 높이');
});

test('SKILL.md(ott-plan): 계획 페이지 굽기·반영과, 반영 뒤 같은 흐름으로 관문까지 가는 안내가 있다', () => {
  const md = fs.readFileSync(path.join(skillSrc, 'SKILL.md'), 'utf8');
  assert.match(md, /scripts\/page\.mjs bake/);
  assert.match(md, /scripts\/page\.mjs apply/);
  assert.match(md, /plan-page\.html/);
  assert.doesNotMatch(md, /plan\.mjs cards|plan-cards/);
});

test('bake·apply: core/가 없으면 ott-setup부터 하라고 하고 아무것도 쓰지 않는다', () => {
  const dir = newProject();
  fs.rmSync(path.join(dir, 'core'), { recursive: true });
  const r = page(dir, 'bake', dir);
  assert.equal(r.status, 1);
  assert.match(r.out, /ott-setup/);
  assert.equal(fs.existsSync(path.join(dir, 'plan-page.html')), false);
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  writeJson(dir, 'result.json', { changes: [{ path: '/sliders/height/step', op: 'set', value: 5 }] });
  const a = page(dir, 'apply', dir, 'result.json');
  assert.equal(a.status, 1);
  assert.match(a.out, /ott-setup/);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), before);
});

test('bake: OBJ가 config.json의 해시와 다르면 굽지 않는다', () => {
  const dir = newProject();
  fs.appendFileSync(path.join(dir, 'obj', 'test-chair.obj'), '\nv 0 0 0\n');
  const r = page(dir, 'bake', dir);
  assert.equal(r.status, 1);
  assert.match(r.out, /OBJ가 바뀌었어요.*ott-setup/);
  assert.equal(fs.existsSync(path.join(dir, 'plan-page.html')), false);
});

test('apply: 앞의 바뀐 것을 반영한 상태로 다음 것을 검사한다(지운 슬라이더를 고치거나 같은 id를 두 번 더하면 오류)', () => {
  const dir = newProject();
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  writeJson(dir, 'result.json', {
    changes: [
      { path: '/sliders/height', op: 'remove' },
      { path: '/sliders/height/min', op: 'set', value: 600 },
      { path: '/sliders/seat', op: 'add', value: { label: 'a', min: 1, max: 2 } },
      { path: '/sliders/seat', op: 'add', value: { label: 'b', min: 1, max: 2 } },
    ],
  });
  const r = page(dir, 'apply', dir, 'result.json');
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /\[오류\] \/sliders\/height\/min: /);
  assert.match(r.out, /\[오류\] \/sliders\/seat: 이미 있는 슬라이더/);
  assert.doesNotMatch(r.out, /TypeError/);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), before);
});

test('계획 페이지: 내부값 미정 카드의 직접 입력은 글 요청이 되고, 요청이나 값 없는 "그대로 둬"는 "내가 정함"으로 보이지 않는다', { skip: !browser && '헤드리스 브라우저 없음' }, async () => {
  const dir = newProject((cfg) => {
    cfg.model.unit = null;
    cfg.marks['/model/unit'] = { open: '높이 85가 cm면 맞아요.', options: ['cm', 'mm'] };
    cfg.marks['/bands/height/range'] = { open: '다리 가운데로 잡았어요.', options: [] };
  });
  page(dir, 'bake', dir);
  const out = await probePage(dir, `
    var band = card('/bands/height/range');
    out.keepUnit = !!button(card('/model/unit'), '그대로 둬');
    band.querySelector('.own').value = '5~35로';
    button(band, '입력').click(); await sleep(20);
    band = card('/bands/height/range');
    out.bandState = band.querySelector('.state').textContent;
    band.querySelector('.own').value = '10~30 그대로, 위로 조금';
    button(band, '입력').click(); await sleep(20);
    // 입력하던 글은 다른 것을 눌러도 남는다
    card('/parts/등받이/role').querySelector('.own').value = '등판';
    card('/parts/등받이/role').querySelector('.own').dispatchEvent(new Event('input', { bubbles: true }));
    button(card('/sliders/height/max'), '1000').click(); await sleep(20);
    out.draft = card('/parts/등받이/role').querySelector('.own').value;
    q('#copy').click(); await sleep(20);
    out.result = q('#result').value;
  `);
  assert.equal(out.error, undefined, out.error);
  assert.equal(out.keepUnit, false); // 값이 없는 단위에는 "그대로 둬"가 없다
  assert.equal(out.bandState, '요청함');
  assert.equal(out.draft, '등판');
  const res = JSON.parse(out.result);
  assert.deepEqual(res.changes, [
    { path: '/bands/height/range', op: 'request', value: '10~30 그대로, 위로 조금' }, // 같은 카드의 요청은 마지막 것만
    { path: '/sliders/height/max', op: 'set', value: 1000, answer: '1000' },
  ]);
  fs.writeFileSync(path.join(dir, 'result.json'), out.result);
  assert.doesNotMatch(page(dir, 'apply', dir, 'result.json').out, /\[오류\]/);
});

test('bake: 첫 후보부터 3개까지, group이 같은 미정은 카드 하나(members)로 묶고, 묶음 전체 경로(/follows)의 질문도 만든다', () => {
  const dir = newProject((cfg) => {
    for (const n of ['다리 1', '다리 2', '다리 3', '다리 4']) cfg.marks[`/parts/${n}/role`] = { open: '네 귀퉁이 기둥이라 다리로 봤어요.', options: ['다리', '기둥'], group: 'legs' };
    cfg.marks['/sliders/height/max'].options = [1100, 1000, 900, 800];
    cfg.follows = {};
    cfg.marks['/follows'] = { open: '함께 바뀌는 치수가 없어 보여요.', options: [{ label: '표시 안 함', value: {} }] };
  });
  assert.equal(page(dir, 'bake', dir).status, 0);
  const d = pageData(dir);
  const legs = d.cards.find((c) => c.members);
  assert.equal(legs.id, 'group:legs');
  assert.deepEqual(legs.members.map((m) => m.path), ['/parts/다리 1/role', '/parts/다리 2/role', '/parts/다리 3/role', '/parts/다리 4/role']);
  assert.deepEqual(legs.parts, ['다리 1', '다리 2', '다리 3', '다리 4']);
  assert.equal(legs.members[0].q, "'다리 1'는 어떤 파츠예요?");
  assert.equal(d.cards.find((c) => c.path === '/sliders/height/max').options.length, 3);
  assert.equal(d.cards.find((c) => c.path === '/follows').q, '따라 바뀌는 치수(슬라이더를 움직이면 함께 바뀌는 길이)를 화면에 이대로 보일까요?');
});

test('계획 페이지: 첫 후보는 추천으로 보이고, 묶음 카드는 "따로" 빼낼 수 있으며 역할 이름에 번호를 붙여 펼친다', { skip: !browser && '헤드리스 브라우저 없음' }, async () => {
  const dir = newProject((cfg) => {
    for (const n of ['다리 1', '다리 2', '다리 3', '다리 4']) cfg.marks[`/parts/${n}/role`] = { open: '기둥이라 다리로 봤어요.', options: ['다리', '기둥'], group: 'legs' };
  });
  page(dir, 'bake', dir);
  // 다리 묶음에서 '다리 4'를 빼내 '그대로 둬', 남은 묶음은 '기둥'(번호 1~3), 높이 상한은 추천 후보
  const out = await probePage(dir, `
    var opts = qa('.opt', card('group:legs'));
    out.rec = opts.map(function (b) { return b.classList.contains('rec'); });
    out.recMark = getComputedStyle(opts[0], '::after').content;
    out.recBg = [getComputedStyle(opts[0]).backgroundColor, getComputedStyle(opts[1]).backgroundColor];
    qa('.split', card('group:legs'))[3].click(); await sleep(20);
    button(card('group:legs'), '기둥').click(); await sleep(20);
    out.groupState = card('group:legs').querySelector('.state').textContent;
    button(card('/parts/다리 4/role'), '그대로 둬').click(); await sleep(20);
    button(card('/sliders/height/max'), '1100').click(); await sleep(20);
    out.count = q('#copy').textContent;
    q('#copy').click(); await sleep(20);
    out.result = q('#result').value;
  `);
  assert.equal(out.error, undefined, out.error);
  assert.deepEqual(out.rec, [true, false]); // 첫 후보만 추천
  assert.match(out.recMark, /추천/); // 색만이 아니라 글자로도
  assert.notEqual(out.recBg[0], out.recBg[1]);
  assert.equal(out.groupState, '내가 정함');
  assert.match(out.count, /\(5\)/);
  const res = JSON.parse(out.result);
  assert.deepEqual(res.changes, [
    { path: '/parts/다리 1/role', op: 'set', value: '기둥 1', answer: '기둥' },
    { path: '/parts/다리 2/role', op: 'set', value: '기둥 2', answer: '기둥' },
    { path: '/parts/다리 3/role', op: 'set', value: '기둥 3', answer: '기둥' },
    { path: '/parts/다리 4/role', op: 'confirm', answer: '그대로 둬' },
    { path: '/sliders/height/max', op: 'set', value: 1100, answer: '1100' },
  ]);
  fs.writeFileSync(path.join(dir, 'result.json'), out.result);
  const r = page(dir, 'apply', dir, 'result.json');
  assert.doesNotMatch(r.out, /config\.json을 고치지 않았어요/, r.out);
  const cfg = readJson(dir, 'config.json');
  assert.deepEqual(['다리 1', '다리 2', '다리 3', '다리 4'].map((n) => cfg.parts[n].role), ['기둥 1', '기둥 2', '기둥 3', '다리 4']);
  assert.deepEqual(cfg.marks['/parts/다리 1/role'], { user: { q: "'다리 1'는 어떤 파츠예요?", a: '기둥' } });
  assert.deepEqual(cfg.marks['/parts/다리 4/role'], { user: { q: "'다리 4'는 어떤 파츠예요?", a: '그대로 둬' } });
});
