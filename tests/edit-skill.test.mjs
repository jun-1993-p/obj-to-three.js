// ott-edit 스크립트: 리뷰까지 마친 탁자 프로젝트에 설치한 스킬에서 사용자가 하는 그대로 돌린다.
// 사람이 말한 고칠 것은 시험이 손으로 쓴 changes.json으로 대신한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { builtProject, filesUnder, ott, reviewedProject, root, runSkill } from './helpers.mjs';
import { reviewMarkProblem } from '../core/lib.mjs';

const SKILLS = ['ott-setup', 'ott-spec', 'ott-build', 'ott-review', 'ott-edit'];
const edit = (dir, ...args) => runSkill(dir, 'ott-edit', 'edit.mjs', [args[0], dir, ...args.slice(1)]);
const writeJson = (dir, rel, v) => fs.writeFileSync(path.join(dir, rel), JSON.stringify(v, null, 2));
const snapshot = (dir) => Object.fromEntries(filesUnder(dir).filter((f) => !f.startsWith('.claude') && f !== 'changes.json').map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
const constsText = (dir) => fs.readFileSync(path.join(dir, 'screen', 'consts.js'), 'utf8');

// 리뷰를 통과한 탁자에 화면 상수(상판 두께 선택지·시작값)를 둔 프로젝트
async function editedProject() {
  const dir = await reviewedProject(SKILLS);
  fs.writeFileSync(path.join(dir, 'screen', 'consts.js'), 'SCREEN_CONSTS = { "top": [20, 30, 40], "start": { "label": "기본" } };\n');
  assert.equal(ott('build', dir).status, 0);
  for (const cmd of ['start', 'run', 'finish']) assert.equal(runSkill(dir, 'ott-review', 'review.mjs', [cmd, dir]).status, 0, cmd);
  assert.equal(reviewMarkProblem(dir), null);
  return dir;
}

test('show: 화면 상수의 지금 값을 `경로 = 값` 줄로 알리고 config.json 값은 내지 않으며 아무것도 쓰지 않는다', async () => {
  const dir = await editedProject();
  const before = snapshot(dir);
  const r = edit(dir, 'show');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /^screen\/consts\.js#\/top = \[20,30,40\]/m);
  assert.match(r.out, /^screen\/consts\.js#\/start\/label = "기본"/m);
  assert.doesNotMatch(r.out, /^\/sliders\//m);
  assert.deepEqual(snapshot(dir), before);
});

test('set: consts.js만 고치고 리뷰 통과 표시를 지운 뒤 ott-review로 자동으로 넘긴다(빌드·리뷰는 돌리지 않는다)', async () => {
  const dir = await editedProject();
  const before = snapshot(dir);
  writeJson(dir, 'changes.json', {
    changes: [
      { path: 'screen/consts.js#/top', value: [20, 25, 30, 50], a: '25랑 50도 넣어 줘' },
      { path: 'screen/consts.js#/start/label', value: '기본{1}', a: '이름 바꿔' },
    ],
  });
  const r = edit(dir, 'set', 'changes.json');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /\[고침\] screen\/consts\.js#\/top: \[20,30,40\] → \[20,25,30,50\]/);
  assert.match(r.out, /다음 단계: 자동 — ott-review/);
  assert.match(constsText(dir), /^SCREEN_CONSTS = \{\n {2}"top": \[\n {4}20,/);
  assert.match(constsText(dir), /"기본\{1\}"/);
  // consts.js 말고는 그대로다(config.json·spec.md·lib/)
  const after = snapshot(dir);
  for (const f of Object.keys(before)) if (f !== 'screen/consts.js' && f !== 'lib/ott-build.json') assert.equal(after[f], before[f], f);
  assert.match(reviewMarkProblem(dir), /리뷰 통과 표시가 없어요/);
});

test('set: config.json 경로·없는 화면 상수·종류가 다른 값·목록 안의 객체는 거절하고 아무것도 쓰지 않는다', async () => {
  const dir = await editedProject();
  const before = snapshot(dir);
  writeJson(dir, 'changes.json', {
    changes: [
      { path: '/sliders/top/max', value: 50, a: '최대 50' },
      { path: 'screen/consts.js#/new', value: 1, a: '새 값' },
      { path: 'screen/consts.js#/top', value: '20', a: '글로' },
      { path: 'screen/consts.js#/top', value: [20, { v: 30 }], a: '객체로' },
      { path: 'screen/consts.js#/start/label', value: 'x' },
    ],
  });
  const r = edit(dir, 'set', 'changes.json');
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] \/sliders\/top\/max: .*ott-plan/);
  assert.match(r.out, /\[오류\] screen\/consts\.js#\/new: 화면 상수에 없는 값이에요/);
  assert.match(r.out, /\[오류\] screen\/consts\.js#\/top: 지금 값과 종류가 달라요/);
  assert.match(r.out, /\[오류\] screen\/consts\.js#\/top: 객체가 아닌 값/);
  assert.match(r.out, /\[오류\] screen\/consts\.js#\/start\/label: a\(사람이 한 말 그대로\)/);
  assert.deepEqual(snapshot(dir), before);
  assert.equal(reviewMarkProblem(dir), null);
});

test('screen/consts.js가 없으면 ott-build가 만들어야 한다고 하고 멈춘다', async () => {
  const dir = await reviewedProject(SKILLS);
  fs.rmSync(path.join(dir, 'screen', 'consts.js'), { force: true });
  const r = edit(dir, 'show');
  assert.equal(r.status, 1);
  assert.match(r.out, /consts\.js.*ott-build/);
});

test('구현 전이면(lib/ 없음) 값은 ott-plan에서 고치라고 하고 멈춘다', async () => {
  const dir = await builtProject(SKILLS);
  fs.rmSync(path.join(dir, 'lib'), { recursive: true });
  const r = edit(dir, 'show');
  assert.equal(r.status, 1);
  assert.match(r.out, /구현 전이에요.*ott-plan/);
});

test('SKILL.md(ott-edit): 표준 앞머리와 모델 호출 금지, consts.js만 고치고 끝에 ott-review로 자동으로 넘긴다', () => {
  const md = fs.readFileSync(path.join(root, 'skills', 'ott-edit', 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(md, /^---\nname: ott-edit\ndescription: .+\ndisable-model-invocation: true\n---\n/);
  assert.match(md, /scripts\/edit\.mjs show/);
  assert.match(md, /scripts\/edit\.mjs set/);
  assert.match(md, /`screen\/consts\.js` 하나뿐/);
  assert.match(md, /다음 단계: 자동 — `ott-review`/);
});
