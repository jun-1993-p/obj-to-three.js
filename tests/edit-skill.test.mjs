// ott-edit 스크립트: 리뷰까지 마친 탁자 프로젝트에 설치한 스킬에서 사용자가 하는 그대로 돌린다.
// 사람이 말한 고칠 것은 시험이 손으로 쓴 changes.json으로 대신한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { builtProject, filesUnder, ott, reviewedProject, root, runSkill, workItems } from './helpers.mjs';
import { reviewMarkProblem } from '../core/lib.mjs';
import { planDoneProblem } from '../core/plan-gate.mjs';
import { jsonDiff, readBlock } from '../core/spec.mjs';

const SKILLS = ['ott-setup', 'ott-spec', 'ott-build', 'ott-review', 'ott-edit'];
const edit = (dir, ...args) => runSkill(dir, 'ott-edit', 'edit.mjs', [args[0], dir, ...args.slice(1)]);
const readJson = (dir, rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
const writeJson = (dir, rel, v) => fs.writeFileSync(path.join(dir, rel), JSON.stringify(v, null, 2));
const snapshot = (dir) => Object.fromEntries(filesUnder(dir).filter((f) => !f.startsWith('.claude') && f !== 'changes.json').map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));

// 리뷰를 통과한 탁자에 화면 상수(상판 두께 선택지·시작값)를 둔 프로젝트
async function editedProject() {
  const dir = await reviewedProject(SKILLS);
  fs.writeFileSync(path.join(dir, 'screen', 'consts.js'), 'SCREEN_CONSTS = { "top": [20, 30, 40], "start": { "label": "기본" } };\n');
  assert.equal(ott('build', dir).status, 0);
  for (const cmd of ['start', 'run', 'finish']) assert.equal(runSkill(dir, 'ott-review', 'review.mjs', [cmd, dir]).status, 0, cmd);
  assert.equal(reviewMarkProblem(dir), null);
  return dir;
}

test('show: 슬라이더·마감·화면 상수의 지금 값을 `경로 = 값` 줄로 알리고 아무것도 쓰지 않는다', async () => {
  const dir = await editedProject();
  const before = snapshot(dir);
  const r = edit(dir, 'show');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /^\/sliders\/top\/step = 1 {2}— 슬라이더 '.+'의 간격\(mm\)$/m);
  assert.match(r.out, /^\/sliders\/width\/label = ".+"/m);
  assert.match(r.out, /^screen\/consts\.js#\/top = \[20,30,40\]/m);
  assert.match(r.out, /^screen\/consts\.js#\/start\/label = "기본"/m);
  assert.deepEqual(snapshot(dir), before);
});

test('set: 리터럴을 고치면 config.json·consts.js·spec.md·lib/를 함께 바꾸고 리뷰를 돌려, 체크·완료 표시·리뷰 통과 표시를 지킨다', async () => {
  const dir = await editedProject();
  const items = workItems(dir);
  writeJson(dir, 'changes.json', {
    changes: [
      { path: '/sliders/top/label', value: '상판', a: '이름을 상판으로' },
      { path: '/sliders/top/max', value: 50, a: '최대 50까지만' },
      { path: 'screen/consts.js#/top', value: [20, 25, 30, 50], a: '25랑 50도 넣어 줘' },
    ],
  });
  const r = edit(dir, 'set', 'changes.json');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /\[고침\] \/sliders\/top\/max: 60 → 50/);
  assert.match(r.out, /리뷰 통과 표시가 있어서 다시 남겼어요/);
  const cfg = readJson(dir, 'config.json');
  assert.equal(cfg.sliders.top.label, '상판');
  assert.equal(cfg.sliders.top.max, 50);
  assert.deepEqual(cfg.marks['/sliders/top/max'].user, { q: 'ott-edit으로 /sliders/top/max를 60에서 바꿔 달라고 했어요.', a: '최대 50까지만', by: 'ott-edit' });
  assert.equal(planDoneProblem(cfg), null); // 리터럴은 완료 표시를 흔들지 않는다
  assert.match(fs.readFileSync(path.join(dir, 'screen', 'consts.js'), 'utf8'), /^SCREEN_CONSTS = \{\n {2}"top": \[\n {4}20,/);
  assert.match(fs.readFileSync(path.join(dir, 'lib', 'consts.js'), 'utf8'), /25/);
  assert.match(fs.readFileSync(path.join(dir, 'lib', 'config.js'), 'utf8'), /상판/);
  // 명세의 설정 블록이 config.json과 같고, 작업 목록 체크는 그대로다
  assert.deepEqual(jsonDiff(readBlock(fs.readFileSync(path.join(dir, 'spec.md'), 'utf8')).config, cfg), []);
  assert.equal(workItems(dir).length, items.length);
  assert.ok(workItems(dir).every((l) => l.startsWith('- [x] ')), workItems(dir).join(' | '));
  assert.equal(reviewMarkProblem(dir), null);
});

test('set: 선택지가 바깥 범위 밖이 되면 lib/를 만들지 못하고 모든 파일을 고치기 전으로 되돌린다', async () => {
  const dir = await editedProject();
  const before = snapshot(dir);
  writeJson(dir, 'changes.json', { changes: [{ path: '/sliders/top/max', value: 35, a: '최대 35' }] }); // 선택지 40이 범위 밖
  const r = edit(dir, 'set', 'changes.json');
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] screen\/consts\.js#\/top: .*40/);
  assert.match(r.out, /고치기 전으로 되돌렸어요/);
  assert.deepEqual(snapshot(dir), before);
  assert.equal(reviewMarkProblem(dir), null);
});

test('set: 구조 경로·없는 화면 상수·종류가 다른 값은 거절하고 아무것도 쓰지 않는다', async () => {
  const dir = await editedProject();
  const before = snapshot(dir);
  writeJson(dir, 'changes.json', {
    changes: [
      { path: '/sliders/top/measure', value: { axis: 'z', from: 0, to: 70 }, a: '재는 곳 바꿔' },
      { path: 'screen/consts.js#/new', value: 1, a: '새 값' },
      { path: 'screen/consts.js#/top', value: '20', a: '글로' },
      { path: '/sliders/top/step', value: 2 },
    ],
  });
  const r = edit(dir, 'set', 'changes.json');
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] \/sliders\/top\/measure: ott-edit이 고치는 리터럴이 아니에요\. 구조.*ott-plan/);
  assert.match(r.out, /\[오류\] screen\/consts\.js#\/new: 화면 상수에 없는 값이에요/);
  assert.match(r.out, /\[오류\] screen\/consts\.js#\/top: 지금 값과 종류가 달라요/);
  assert.match(r.out, /\[오류\] \/sliders\/top\/step: a\(사람이 한 말 그대로\)/);
  assert.deepEqual(snapshot(dir), before);
});

test('구현 전이면(lib/ 없음) 값은 ott-plan에서 고치라고 하고 멈춘다', async () => {
  const dir = await builtProject(SKILLS);
  fs.rmSync(path.join(dir, 'lib'), { recursive: true });
  const r = edit(dir, 'show');
  assert.equal(r.status, 1);
  assert.match(r.out, /구현 전이에요.*ott-plan/);
});

test('SKILL.md(ott-edit): 표준 앞머리와 모델 호출 금지, 두 파일만 고치고 구조는 ott-plan으로 보낸다', () => {
  const md = fs.readFileSync(path.join(root, 'skills', 'ott-edit', 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(md, /^---\nname: ott-edit\ndescription: .+\ndisable-model-invocation: true\n---\n/);
  assert.match(md, /scripts\/edit\.mjs show/);
  assert.match(md, /scripts\/edit\.mjs set/);
  assert.match(md, /`config\.json`과 `screen\/consts\.js` 둘뿐/);
  assert.match(md, /다음 단계: 사람 호출/);
});
