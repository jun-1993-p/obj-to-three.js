// ott-plan 스크립트: 셋업을 마친 프로젝트에 복사해 설치한 스킬 폴더에서 사용자가 하는 그대로 돌린다.
// AI가 하는 추측(역할 이름, 구간, 슬라이더)은 시험이 손으로 쓴 guess.json으로 대신한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { fixtures, ott, root, sha, tmp } from './helpers.mjs';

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

test('merge·answer·effects: 부수 효과 표(파츠 × 슬라이더)와 지문을 찍는다', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  const r = plan(dir, 'merge', dir, 'guess.json');
  assert.match(r.out, /부수 효과\(지문 [0-9a-f]{16}\)/);
  assert.match(r.out, /\| 본체3\(다리 1\) \| 크기 z \|/);
  const e = plan(dir, 'effects', dir);
  assert.equal(e.status, 0);
  assert.equal(/지문 ([0-9a-f]{16})/.exec(e.out)[1], /지문 ([0-9a-f]{16})/.exec(r.out)[1]);
});

// 완료 관문을 통과할 만큼 답한 계획: 모든 필수 경로에 사람의 답, 지시 줄 반영, 표 확인, 레이아웃
function answeredPlan(dir) {
  const g = guess();
  g.marks = {};
  g.sliders.height.also = [];
  g.follows = {};
  g.plan = { lines: [{ text: '높이만 조절', where: '슬라이더 height(다리 가운데 구간)' }] };
  writeJson(dir, 'guess.json', g);
  plan(dir, 'merge', dir, 'guess.json');
  const print = /지문 ([0-9a-f]{16})/.exec(plan(dir, 'effects', dir).out)[1];
  const paths = ['/model/unit', '/model/up', '/model/front', ...Object.keys(roles).map((n) => `/parts/${n}/role`),
    '/sliders/height/measure', '/sliders/height/min', '/sliders/height/max', '/sliders/height/also', '/follows', '/plan/lines/0'];
  writeJson(dir, 'answers.json', { answers: [
    ...paths.map((p) => ({ path: p, q: `${p}?`, a: '네' })),
    { path: '/plan/effects', q: '이 표대로 움직여도 될까요?', a: '네', value: print },
  ] });
  const a = plan(dir, 'answer', dir, 'answers.json');
  assert.equal(a.status, 0, a.out);
  const cfg = readJson(dir, 'config.json');
  cfg.layout = { from: 'skill', changes: [] };
  writeJson(dir, 'config.json', cfg);
}

test('finish: 남은 것(미정, 답 없는 필수 경로, 지시 줄, 표 확인, 레이아웃)을 나열하고 1로 끝나며 완료 표시를 쓰지 않는다', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  plan(dir, 'merge', dir, 'guess.json');
  const r = plan(dir, 'finish', dir);
  assert.equal(r.status, 1, r.out);
  for (const re of [/\[남음\] \/parts\/본체2\/role: 미정/, /\[남음\] \/model\/up: 위 축에 사람의 답이 없어요/, /\[남음\] \/sliders\/height\/also: .*적지 않았어요/,
    /\[남음\] \/follows: /, /\[남음\] \/plan\/lines: /, /\[남음\] \/layout: /, /\[남음\] \/plan\/effects: 부수 효과 표\(지문 [0-9a-f]{16}\)를 사람이 확인하지 않았어요/]) {
    assert.match(r.out, re);
  }
  assert.equal(readJson(dir, 'config.json').plan, undefined);
});

test('finish: 모두 답했으면 plan.done을 쓰고, 그 뒤 표가 바뀌면 다시 확인받으라고 한다', () => {
  const dir = newProject();
  answeredPlan(dir);
  const r = plan(dir, 'finish', dir);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /계획을 마쳤다고/);
  assert.match(readJson(dir, 'config.json').plan.done, /^[0-9a-f]{16}$/);
  // 구간을 좌판까지 옮기면 반응이 바뀐다: 확인한 지문과 달라 관문이 다시 막는다
  const cfg = readJson(dir, 'config.json');
  cfg.bands.height.range = [41, 43];
  writeJson(dir, 'config.json', cfg);
  const again = plan(dir, 'finish', dir);
  assert.equal(again.status, 1, again.out);
  assert.match(again.out, /\[남음\] \/plan\/effects: 사람이 확인한 표\(지문 [0-9a-f]{16}\)가 지금 표/);
});

test('answer: 완료 표시(plan.done)는 답으로 쓰지 못한다', () => {
  const dir = newProject();
  writeJson(dir, 'guess.json', guess());
  plan(dir, 'merge', dir, 'guess.json');
  writeJson(dir, 'answers.json', { answers: [{ path: '/plan/done', q: 'q', a: 'a', value: '0123456789abcdef' }] });
  const r = plan(dir, 'answer', dir, 'answers.json');
  assert.equal(r.status, 1);
  assert.match(r.out, /완료 표시는 finish만 써요/);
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

test('SKILL.md: 표준 앞머리와 모델 호출 금지, 지시 요청·"알아서 해" 문구·완료 관문이 있고 가이드에 출처 상품명이 없다', () => {
  const md = fs.readFileSync(path.join(skillSrc, 'SKILL.md'), 'utf8');
  assert.match(md, /^---\nname: ott-plan\ndescription: .+\ndisable-model-invocation: true\n---\n/);
  assert.match(md, /원하는 결과를 얻으려면 지시를 해야 해요\. AI가 임의로 고른 결과는 책임지지 않아요\./);
  assert.match(md, /슬라이더를 만들지 말고 지시를 요청한다/);
  assert.match(md, /plan\.mjs finish/);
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

test('facts: 이미 있는 기능과 지금 화면에 보이는지를 알린다', () => {
  const dir = newProject();
  const read = () => {
    const r = plan(dir, 'facts', dir);
    assert.equal(r.status, 0, r.out);
    return JSON.parse(r.stdout).builtin;
  };
  const skill = read();
  assert.equal(skill.screen.from, 'skill');
  assert.deepEqual(skill.features.filter((f) => f.onScreen === false), []); // 기본 화면은 전부 보여 준다
  assert.ok(skill.features.find((f) => f.name === '분해·조립').aka.includes('펼쳐 배치'));

  fs.mkdirSync(path.join(dir, 'screen'));
  fs.writeFileSync(path.join(dir, 'screen', 'screen.js'), 'ott.setExploded(true);');
  const own = read();
  assert.equal(own.screen.from, 'project');
  const on = Object.fromEntries(own.features.map((f) => [f.name, f.onScreen]));
  assert.equal(on['분해·조립'], true);
  assert.equal(on['마감 선택'], false);
  assert.equal(on['돌려 보기'], 'always');
});

test('이미 있는 기능 목록은 ott 객체의 동작을 빠짐없이 담는다', async () => {
  const { FEATURES } = await import(pathToFileURL(path.join(skillSrc, 'scripts', 'features.mjs')).href);
  const viewer = fs.readFileSync(path.join(root, 'core', 'viewer.js'), 'utf8');
  const body = /var api = \{([\s\S]*?)\r?\n    \};/.exec(viewer)[1];
  const names = [...body.matchAll(/^      (\w+):/gm)].map((m) => m[1]);
  // 사람이 지시하는 기능이 아니라 화면 코드의 연결용
  const plumbing = ['contract', 'state', 'subscribe', 'commit', 'setInsets', 'three'];
  const listed = FEATURES.flatMap((f) => f.api ?? []);
  assert.deepEqual(names.filter((n) => !plumbing.includes(n) && !listed.includes(n)), []);
});
