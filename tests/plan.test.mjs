// ott-plan 스크립트: 셋업을 마친 프로젝트에 복사해 설치한 스킬 폴더에서 사용자가 하는 그대로 돌린다.
// AI가 하는 추측(역할 이름, 구간, 슬라이더)은 시험이 손으로 쓴 guess.json으로 대신한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { browser, dumpDom, fileUrl, fixtures, ott, root, sha, tmp } from './helpers.mjs';

const skillSrc = path.join(root, 'skills', 'ott-plan');

// 셋업 직후의 프로젝트: 의자 OBJ의 그룹 이름을 '본체N'으로 바꾸고 parts는 비어 있다.
function newProject() {
  const dir = tmp('ott-plan-');
  fs.cpSync(skillSrc, path.join(dir, '.claude', 'skills', 'ott-plan'), { recursive: true });
  fs.cpSync(path.join(root, 'core'), path.join(dir, 'core'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'obj'));
  let n = 0;
  const obj = fs.readFileSync(path.join(fixtures, 'chair', 'obj', 'test-chair.obj'), 'utf8')
    .replace(/^g .*$/gm, () => `g 본체${++n}`);
  const objPath = path.join(dir, 'obj', 'chair.obj');
  fs.writeFileSync(objPath, obj);
  writeJson(dir, 'config.json', { item: { id: 'chair', name: 'chair' }, model: { obj: 'obj/chair.obj', hash: sha(objPath) }, parts: {} });
  return dir;
}

const plan = (dir, ...args) => {
  const script = path.join(dir, '.claude', 'skills', 'ott-plan', 'scripts', 'plan.mjs');
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: dir });
  return { status: r.status, out: r.stdout + r.stderr, stdout: r.stdout };
};
function writeJson(dir, rel, v) {
  fs.writeFileSync(path.join(dir, rel), JSON.stringify(v, null, 2));
}
const readJson = (dir, rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));

test('facts: 파츠의 원래 이름·상자·크기와 전체 크기를 JSON으로 알리고 아무것도 쓰지 않는다', () => {
  const dir = newProject();
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  const r = plan(dir, 'facts', dir);
  assert.equal(r.status, 0, r.out);
  const f = JSON.parse(r.stdout);
  assert.deepEqual(f.parts.map((p) => p.name), ['본체1', '본체2', '본체3', '본체4', '본체5', '본체6']);
  // 의자 좌판: x·y -20~20, z 40~44 (make-fixtures.mjs)
  assert.deepEqual(f.parts[0].box, [[-20, -20, 40], [20, 20, 44]]);
  assert.deepEqual(f.parts[0].size, [40, 40, 4]);
  assert.deepEqual(f.box, [[-20, -20, 0], [20, 20, 85]]);
  assert.equal(f.unit, null);
  assert.deepEqual(f.marks, { user: [], open: [] });
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), before);
});

// AI 추측 대신: 역할 이름·높이 구간·높이 슬라이더. 등받이 이름과 단위는 미정이다.
const box = {
  본체1: [[-20, -20, 40], [20, 20, 44]], 본체2: [[-20, 16, 44], [20, 20, 85]],
  본체3: [[-20, -20, 0], [-16, -16, 40]], 본체4: [[16, -20, 0], [20, -16, 40]],
  본체5: [[-20, 16, 0], [-16, 20, 40]], 본체6: [[16, 16, 0], [20, 20, 40]],
};
const roles = { 본체1: '좌판', 본체2: '등받이', 본체3: '다리 1', 본체4: '다리 2', 본체5: '다리 3', 본체6: '다리 4' };
const guess = () => ({
  instruction: '높이만 조절',
  model: { unit: 'cm', up: 'z', front: 0 },
  parts: Object.fromEntries(Object.entries(roles).map(([n, role]) => [n, { role, box: box[n] }])),
  bands: { height: { axis: 'z', range: [10, 30], grow: 'height', moves: 'after', label: '다리 가운데' } },
  sliders: { height: { label: '높이', measure: { axis: 'z', from: 0, to: 85 }, adjust: 'height', min: 700, max: 1100, step: 10 } },
  marks: {
    '/parts/본체2/role': { open: '판이 세워져 있어 등받이로 봤어요.', options: ['등받이', '칸막이'] },
    '/model/unit': { open: '높이 85가 cm면 의자 높이로 맞아요.', options: ['cm', 'mm'] },
  },
});

test('merge: 추측을 config.json에 쓰고 item·model.obj·model.hash는 그대로 두며 check를 통과한다', () => {
  const dir = newProject();
  const setupCfg = readJson(dir, 'config.json');
  writeJson(dir, 'guess.json', guess());
  const r = plan(dir, 'merge', dir, 'guess.json');
  assert.equal(r.status, 0, r.out);
  const cfg = readJson(dir, 'config.json');
  assert.deepEqual(cfg.item, setupCfg.item);
  assert.equal(cfg.model.obj, setupCfg.model.obj);
  assert.equal(cfg.model.hash, setupCfg.model.hash);
  assert.equal(cfg.parts.본체2.role, '등받이');
  assert.deepEqual(Object.keys(cfg.marks).sort(), ['/model/unit', '/parts/본체2/role']);
  const c = ott('check', dir);
  assert.equal(c.status, 0, c.out);
  assert.match(r.out, /오류 0개/); // merge가 마지막에 check를 돌려 보여 준다
});

const configHash = (dir) => sha(path.join(dir, 'config.json'));

test('answer: 답한 경로만 marks에서 open → user(질문과 답 원문)로 바뀌고, 값이 있으면 그 값을 쓴다', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  plan(dir, 'merge', dir, 'guess.json');
  writeJson(dir, 'answers.json', {
    ott: 'plan-answers',
    base: configHash(dir),
    answers: [{ path: '/parts/본체2/role', q: "'본체2'는 어떤 파츠예요?", a: '칸막이', value: '칸막이' }],
  });
  const r = plan(dir, 'answer', dir, 'answers.json');
  assert.equal(r.status, 0, r.out);
  const cfg = readJson(dir, 'config.json');
  assert.equal(cfg.parts.본체2.role, '칸막이');
  assert.deepEqual(cfg.marks['/parts/본체2/role'], { user: { q: "'본체2'는 어떤 파츠예요?", a: '칸막이' } });
  assert.equal(cfg.marks['/model/unit'].open, guess().marks['/model/unit'].open); // 답하지 않은 미정은 그대로
  assert.match(r.out, /미정 1개가 남았어요/);
});

test('answer: "그대로 둬"는 값을 두고 user로만 바꾸며, base가 다르면 알리고도 반영한다', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  plan(dir, 'merge', dir, 'guess.json');
  writeJson(dir, 'answers.json', {
    ott: 'plan-answers',
    base: 'old',
    answers: [{ path: '/model/unit', q: '단위가 뭐예요?', a: '그대로 둬' }],
  });
  const r = plan(dir, 'answer', dir, 'answers.json');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /\[알림\].*config\.json이 바뀌었어요/);
  const cfg = readJson(dir, 'config.json');
  assert.equal(cfg.model.unit, 'cm');
  assert.deepEqual(cfg.marks['/model/unit'], { user: { q: '단위가 뭐예요?', a: '그대로 둬' } });
  assert.match(r.out, /미정 1개가 남았어요: \/parts\/본체2\/role/);
});

test('answer: 없는 경로나 모양이 틀린 답이면 아무것도 쓰지 않는다', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  plan(dir, 'merge', dir, 'guess.json');
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  writeJson(dir, 'answers.json', { ott: 'plan-answers', base: configHash(dir), answers: [{ path: '/parts/없음/role', q: 'q', a: 'a', value: 'x' }] });
  const r = plan(dir, 'answer', dir, 'answers.json');
  assert.equal(r.status, 1);
  assert.match(r.out, /\/parts\/없음\/role/);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), before);
});

test('다시 실행: 사람이 정한 값과 그 표시는 그대로이고 AI 추측만 새 추측으로 바뀐다', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  plan(dir, 'merge', dir, 'guess.json');
  writeJson(dir, 'answers.json', {
    ott: 'plan-answers', base: configHash(dir),
    answers: [
      { path: '/parts/본체2/role', q: 'q1', a: '칸막이', value: '칸막이' },
      { path: '/sliders/height/max', q: 'q2', a: '1000', value: 1000 },
    ],
  });
  plan(dir, 'answer', dir, 'answers.json');
  // 새 추측: 등받이로 다시 추측하고 좌판 이름을 바꾸며, 높이 슬라이더를 빼고 다른 슬라이더를 넣었다
  const g = guess();
  g.parts.본체1.role = '앉는 판';
  g.marks = { '/parts/본체2/role': { open: '다시 추측' }, '/model/unit': { open: '다시 추측', options: ['cm'] } };
  writeJson(dir, 'guess.json', g);
  const r = plan(dir, 'merge', dir, 'guess.json');
  assert.equal(r.status, 0, r.out);
  const cfg = readJson(dir, 'config.json');
  assert.equal(cfg.parts.본체1.role, '앉는 판');
  assert.equal(cfg.parts.본체2.role, '칸막이');
  assert.deepEqual(cfg.marks['/parts/본체2/role'], { user: { q: 'q1', a: '칸막이' } });
  assert.equal(cfg.sliders.height.max, 1000);
  assert.deepEqual(cfg.marks['/model/unit'], { open: '다시 추측', options: ['cm'] });
  assert.match(r.out, /사람이 정한 값 2개를 지켰어요/);
});

test('facts: spec.md 작업 목록의 어긋남 표시를 알린다(ott-plan이 먼저 읽는다)', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  plan(dir, 'merge', dir, 'guess.json');
  assert.equal(ott('spec', dir).status, 0);
  const specPath = path.join(dir, 'spec.md');
  const md = fs.readFileSync(specPath, 'utf8');
  fs.writeFileSync(specPath, md.replace(/^(- \[ \] .*)$/m, '$1 (어긋남: 높이 범위가 의자에 안 맞음)'));
  const f = JSON.parse(plan(dir, 'facts', dir).stdout);
  assert.equal(f.specMismatch.length, 1);
  assert.equal(f.specMismatch[0].n, 1);
  assert.equal(f.specMismatch[0].reason, '높이 범위가 의자에 안 맞음');
  assert.deepEqual(f.marks.open.sort(), ['/model/unit', '/parts/본체2/role']);
});

// plan-cards.html 안의 카드 자료(<script id="plan-data" type="application/json">)
const cardData = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'plan-cards.html'), 'utf8')
  .match(/<script id="plan-data" type="application\/json">([\s\S]*?)<\/script>/)[1].replace(/\u003c/g, '<'));

test('cards: 미정마다 카드(질문·이유·후보 1~3개·지금 값·강조할 파츠·치수선)를 만들고, group이 같은 미정은 카드 하나로 묶는다', () => {
  const dir = newProject();
  const g = guess();
  g.parts.본체3.role = '다리 1';
  for (const n of ['본체3', '본체4', '본체5', '본체6']) g.marks[`/parts/${n}/role`] = { open: '네 귀퉁이 기둥이라 다리로 봤어요.', options: ['다리', '기둥'], group: 'legs' };
  g.marks['/sliders/height/max'] = { open: '의자 높이로 흔한 상한이에요.', options: [1100, 1000, 900, 800] };
  writeJson(dir, 'guess.json', g);
  plan(dir, 'merge', dir, 'guess.json');
  const r = plan(dir, 'cards', dir);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /plan-cards\.html/);
  const d = cardData(dir);
  assert.equal(d.base, configHash(dir));
  assert.equal(d.cards.length, 4); // 등받이, 다리 묶음, 단위, 높이 상한
  const legs = d.cards.find((c) => c.members);
  assert.deepEqual(legs.members.map((m) => m.path), ['/parts/본체3/role', '/parts/본체4/role', '/parts/본체5/role', '/parts/본체6/role']);
  assert.deepEqual(legs.parts, ['본체3', '본체4', '본체5', '본체6']);
  assert.deepEqual(legs.options, ['다리', '기둥']);
  const back = d.cards.find((c) => c.path === '/parts/본체2/role');
  assert.deepEqual(back.parts, ['본체2']);
  assert.equal(back.current, '등받이');
  assert.equal(back.why, guess().marks['/parts/본체2/role'].open);
  const max = d.cards.find((c) => c.path === '/sliders/height/max');
  assert.equal(max.options.length, 3); // 후보는 3개까지
  assert.deepEqual(max.dims, [{ axis: 'z', from: 0, to: 85, label: '높이' }]);
  assert.deepEqual(max.parts, ['본체3', '본체4', '본체5', '본체6']); // 높이 구간(z 10~30)이 지나는 파츠
  assert.ok(d.model.parts.본체1.length > 0);
});

test('cards: 미정이 없으면 카드 페이지를 만들지 않는다', () => {
  const dir = newProject();
  const g = guess();
  delete g.marks;
  writeJson(dir, 'guess.json', g);
  plan(dir, 'merge', dir, 'guess.json');
  const r = plan(dir, 'cards', dir);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /미정이 없어요/);
  assert.equal(fs.existsSync(path.join(dir, 'plan-cards.html')), false);
});

test('카드 페이지: 파일로 열려 답을 고르고 "결과 복사"로 나온 JSON을 answer가 반영한다(묶음은 번호를 붙여 펼침)', { skip: !browser && '헤드리스 브라우저 없음' }, async () => {
  const dir = newProject();
  const g = guess();
  for (const n of ['본체3', '본체4', '본체5', '본체6']) g.marks[`/parts/${n}/role`] = { open: '기둥이라 다리로 봤어요.', options: ['다리', '기둥'], group: 'legs' };
  g.sliders.height.also = [];
  g.marks['/sliders/height/also'] = { open: '함께 바뀔 치수가 없어 보여요.', options: [{ label: '따로', value: [] }] };
  writeJson(dir, 'guess.json', g);
  plan(dir, 'merge', dir, 'guess.json');
  plan(dir, 'cards', dir);
  // 사람 대신 누르는 프로브: 다리 묶음에서 본체6을 빼내 '그대로 둬'(다리 4), 남은 묶음은 '다리'(4는 이미 쓰여 1~3),
  // 연동은 후보 '따로', 단위는 직접 입력 'cm'
  const probe = `<script>(async function () {
    var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var card = function (id) { return document.querySelector('[data-card="' + id + '"]'); };
    var out = {};
    try {
      card('group:legs').querySelectorAll('.split')[3].click(); await sleep(20);
      [].find.call(card('group:legs').querySelectorAll('.opt'), function (b) { return b.textContent === '다리'; }).click(); await sleep(20);
      [].find.call(card('/sliders/height/also').querySelectorAll('.opt'), function (b) { return b.textContent === '따로'; }).click(); await sleep(20);
      card('/parts/본체6/role').querySelector('.keep').click(); await sleep(20);
      card('/model/unit').querySelector('.own').value = 'cm';
      card('/model/unit').querySelector('.apply').click(); await sleep(20);
      out.hot = document.getElementById('legend').textContent;
      document.getElementById('copy').click(); await sleep(20);
      out.result = document.getElementById('result').value;
    } catch (e) { out.error = String(e); }
    var pre = document.createElement('pre'); pre.id = 'probe'; pre.textContent = btoa(unescape(encodeURIComponent(JSON.stringify(out))));
    document.body.appendChild(pre);
  })();</script>`;
  const page = path.join(dir, 'plan-cards.html');
  fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace('</body>', probe + '</body>'));
  const dom = await dumpDom(fileUrl(page));
  const out = JSON.parse(Buffer.from(dom.match(/<pre id="probe">([^<]*)<\/pre>/)[1], 'base64').toString('utf8'));
  assert.equal(out.error, undefined, out.error);
  assert.match(out.hot, /^$|치수선/); // 마지막에 고른 카드(단위)는 파츠 강조 없이 치수선
  fs.writeFileSync(path.join(dir, 'answers.json'), out.result);
  const r = plan(dir, 'answer', dir, 'answers.json');
  assert.equal(r.status, 0, r.out);
  const cfg = readJson(dir, 'config.json');
  assert.deepEqual(['본체3', '본체4', '본체5', '본체6'].map((n) => cfg.parts[n].role), ['다리 1', '다리 2', '다리 3', '다리 4']);
  assert.equal(cfg.model.unit, 'cm');
  assert.deepEqual(cfg.marks['/model/unit'], { user: { q: 'OBJ 좌표의 단위가 뭐예요?', a: 'cm' } });
  assert.deepEqual(cfg.marks['/parts/본체6/role'], { user: { q: "'본체6'는 어떤 파츠예요?", a: '그대로 둬' } });
  assert.equal(cfg.marks['/parts/본체3/role'].user.a, '다리');
  assert.deepEqual(cfg.sliders.height.also, []);
  assert.deepEqual(cfg.marks['/sliders/height/also'], { user: { q: "슬라이더 '높이'의 연동은 이대로 둘까요?", a: '따로' } });
  assert.equal(cfg.marks['/parts/본체2/role'].open, guess().marks['/parts/본체2/role'].open); // 안 고른 카드는 미정 그대로
});

test('SKILL.md: 표준 앞머리와 모델 호출 금지, 지시 요청·"알아서 해" 문구·ott-attr-edit 안내가 있고 가이드에 출처 상품명이 없다', () => {
  const md = fs.readFileSync(path.join(skillSrc, 'SKILL.md'), 'utf8');
  assert.match(md, /^---\nname: ott-plan\ndescription: .+\ndisable-model-invocation: true\n---\n/);
  assert.match(md, /원하는 결과를 얻으려면 지시를 해야 해요\. AI가 임의로 고른 결과는 책임지지 않아요\./);
  assert.match(md, /슬라이더를 만들지 말고 지시를 요청한다/);
  assert.match(md, /ott-attr-edit/);
  assert.match(md, /다음 단계: 사람 호출/);
  const guide = fs.readFileSync(path.join(skillSrc, 'references', 'guide.md'), 'utf8');
  const rules = guide.split('\n').filter((l) => /^- /.test(l)).length;
  const whys = guide.split('\n').filter((l) => /^ {2}- 왜: /.test(l)).length;
  assert.equal(whys, rules); // 규칙마다 "왜" 한 줄
  // 사례 자료의 상품명이 가이드에 없다(examples/는 로컬 전용이라 있을 때만 본다)
  const ex = path.join(root, 'examples');
  for (const f of fs.existsSync(ex) ? fs.readdirSync(ex) : []) {
    const name = path.parse(f).name;
    if (name.length > 2) assert.ok(!guide.includes(name), name);
  }
});

test('merge: 가리키는 곳이 옛 설정에 없는 user 표시는 버리고 멈추지 않는다', () => {
  const dir = newProject();
  const cfg = readJson(dir, 'config.json');
  cfg.marks = { '/sliders/top/min': { user: { q: 'q', a: '15' } } }; // 옛 설정에 sliders가 없다
  writeJson(dir, 'config.json', cfg);
  const g = guess();
  writeJson(dir, 'guess.json', g); // 추측에도 top 슬라이더가 없다
  const r = plan(dir, 'merge', dir, 'guess.json');
  assert.equal(r.status, 0, r.out);
  assert.equal(readJson(dir, 'config.json').marks['/sliders/top/min'], undefined);
  assert.match(r.out, /가리키는 값이 없는 사람 표시를 버렸어요: \/sliders\/top\/min/);
});

test('merge: 추측이 적은 user 표시는 쓰지 않는다(사람만 정한다)', () => {
  const dir = newProject();
  const g = guess();
  g.marks['/sliders/height/min'] = { user: { q: 'q', a: 'a' } };
  writeJson(dir, 'guess.json', g);
  const r = plan(dir, 'merge', dir, 'guess.json');
  assert.equal(r.status, 0, r.out);
  assert.equal(readJson(dir, 'config.json').marks['/sliders/height/min'], undefined);
  assert.match(r.out, /추측의 user 표시는 쓰지 않았어요: \/sliders\/height\/min/);
});

test('merge: 연동·따라 바뀌는 치수를 "안 함"으로 추측해도 빈 값에 단 미정은 남는다', () => {
  const dir = newProject();
  const g = guess();
  g.sliders.height.also = [];
  g.follows = {};
  g.marks['/sliders/height/also'] = { open: '함께 바뀔 치수가 없어 보여요.', options: [{ label: '따로', value: [] }] };
  g.marks['/follows'] = { open: '따라 바뀌는 치수가 없어 보여요.' };
  writeJson(dir, 'guess.json', g);
  const r = plan(dir, 'merge', dir, 'guess.json');
  assert.equal(r.status, 0, r.out);
  const cfg = readJson(dir, 'config.json');
  assert.ok(cfg.marks['/sliders/height/also'].open);
  assert.ok(cfg.marks['/follows'].open);
});

test('answer: ott-setup 몫(item·model.obj·model.hash)은 답으로 고치지 않는다', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  plan(dir, 'merge', dir, 'guess.json');
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  writeJson(dir, 'answers.json', { answers: [{ path: '/model/obj', q: 'q', a: 'a', value: 'x.obj' }, { path: '/item/id', q: 'q', a: 'a', value: 'x' }] });
  const r = plan(dir, 'answer', dir, 'answers.json');
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] \/model\/obj: /);
  assert.match(r.out, /\[오류\] \/item\/id: /);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), before);
});

test('answer: base 없는 답(채팅으로 받은 답)은 바뀜 알림을 내지 않는다', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  plan(dir, 'merge', dir, 'guess.json');
  writeJson(dir, 'answers.json', { answers: [{ path: '/parts/본체2/role', q: 'q', a: '등받이요', value: '등받이' }] });
  const r = plan(dir, 'answer', dir, 'answers.json');
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /바뀌었어요/);
});

test('answer: 값이 없는 단위에 "그대로 둬"는 미정으로 남긴다', () => {
  const dir = newProject();
  const g = guess();
  g.model.unit = null;
  delete g.sliders;
  delete g.bands;
  writeJson(dir, 'guess.json', g);
  plan(dir, 'merge', dir, 'guess.json');
  writeJson(dir, 'answers.json', { answers: [{ path: '/model/unit', q: '단위?', a: '그대로 둬' }] });
  const r = plan(dir, 'answer', dir, 'answers.json');
  assert.equal(r.status, 0, r.out);
  assert.ok(readJson(dir, 'config.json').marks['/model/unit'].open);
  assert.match(r.out, /값이 없어 미정으로 남겼어요: \/model\/unit/);
});

test('answer: 글로만 한 답(free)은 값과 표시를 두고 AI가 반영하도록 알린다', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  plan(dir, 'merge', dir, 'guess.json');
  const before = readJson(dir, 'config.json');
  writeJson(dir, 'answers.json', { answers: [{ path: '/sliders/height', q: '높이를 이대로?', a: '좌판 높이만 바꿔 주세요', free: true }] });
  const r = plan(dir, 'answer', dir, 'answers.json');
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(readJson(dir, 'config.json'), before);
  assert.match(r.out, /글로 답한 항목 1개: \/sliders\/height — 좌판 높이만 바꿔 주세요/);
});
