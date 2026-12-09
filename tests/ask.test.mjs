// ott-ask 스크립트와 스킬 목록: 프로젝트에 복사 설치한 스킬에서 사용자가 하는 그대로 돌린다.
// 상태마다 프로젝트 파일을 손으로 만들어(설정·명세·리뷰 표시) 다음 스킬이 맞는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { builtProject, filesUnder, planDone, project, reviewedProject, root, runSkill, skillsIn, tmp } from './helpers.mjs';

const ALL = ['ott-ask', 'ott-build', 'ott-edit', 'ott-embed', 'ott-plan', 'ott-review', 'ott-setup', 'ott-spec'];
const install = (dir, names = ['ott-ask']) => {
  for (const s of names) fs.cpSync(path.join(root, 'skills', s), path.join(skillsIn(dir), s), { recursive: true });
  return dir;
};
const ask = (dir) => runSkill(dir, 'ott-ask', 'ask.mjs', [dir]);
const next = (out) => /^다음: (\S+)/m.exec(out)?.[1];
const editConfig = (dir, f) => {
  const file = path.join(dir, 'config.json');
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  f(cfg);
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
};
const snapshot = (dir) => Object.fromEntries(filesUnder(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));

test('셋업 전이면 ott-setup을 먼저 권하고, 흐름 지도에 지금 단계가 없다', () => {
  const r = ask(install(tmp('ott-ask-')));
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /^흐름: ott-setup → ott-plan → ott-spec → ott-build → ott-review → \(ott-edit\) → ott-embed$/m);
  assert.match(r.out, /^지금: 셋업 전$/m);
  assert.equal(next(r.out), 'ott-setup');
});

test('셋업 직후(파츠 없음)는 ott-plan, 미정이 남았거나 완료 관문을 통과하지 않았으면 ott-plan을 추천한다', () => {
  const dir = install(project('sized-table', ({ cfg }) => { cfg.parts = {}; }));
  assert.equal(next(ask(dir).out), 'ott-plan');
  assert.match(ask(dir).out, /^흐름: .*\[ott-plan\]/m);

  editConfig(dir, (cfg) => {
    cfg.parts = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'fixtures', 'sized-table', 'config.json'), 'utf8')).parts;
    cfg.marks = { '/model/unit': { open: '단위를 몰라요' } };
  });
  const r = ask(dir);
  assert.equal(next(r.out), 'ott-plan');
  assert.match(r.out, /미정이 1개/);
  assert.match(r.out, /미정 \/model\/unit: 단위를 몰라요/);

  editConfig(dir, (cfg) => { delete cfg.marks; });
  const undone = ask(dir);
  assert.equal(next(undone.out), 'ott-plan');
  assert.match(undone.out, /계획을 마치지 않았어요/);
});

test('명세 전 → ott-spec, 구현 중 → ott-build, 구현 뒤 리뷰 전 → ott-review, 리뷰 통과 → ott-embed', async () => {
  const fresh = install(project('sized-table', (ctx) => { ctx.cfg.instruction = '지시대로 조절'; planDone(ctx.cfg); }));
  assert.equal(next(ask(fresh).out), 'ott-spec');

  const dir = install(await builtProject());
  assert.equal(next(ask(dir).out), 'ott-review');
  assert.match(ask(dir).out, /리뷰를 통과하지 않았어요/);

  // 체크를 하나 풀면 구현 중
  const md = fs.readFileSync(path.join(dir, 'spec.md'), 'utf8');
  fs.writeFileSync(path.join(dir, 'spec.md'), md.replace(/^- \[x\] /m, '- [ ] '));
  const building = ask(dir);
  assert.equal(next(building.out), 'ott-build');
  assert.match(building.out, /구현 중이에요/);
  fs.writeFileSync(path.join(dir, 'spec.md'), md);

  const done = install(await reviewedProject());
  const r = ask(done);
  assert.equal(next(r.out), 'ott-embed');
  assert.match(r.out, /^흐름: .*\[ott-embed\]$/m);
});

test('리뷰 중·어긋남·리뷰 실패·명세 뒤 바뀐 설정을 구분하고, 아무 파일도 쓰지 않는다', async () => {
  const dir = install(await reviewedProject());
  const before = snapshot(dir);
  ask(dir);
  assert.deepEqual(snapshot(dir), before); // 진행 파일을 따로 두지 않는다

  const md = fs.readFileSync(path.join(dir, 'spec.md'), 'utf8');
  const mark = (status) => fs.writeFileSync(path.join(dir, 'spec.md'), md.replace(/^- \[x\] (.*)$/m, `- [ ] $1 (${status})`));
  mark('어긋남: 범위가 모순');
  let r = ask(dir);
  assert.equal(next(r.out), 'ott-plan');
  assert.match(r.out, /\(어긋남: 범위가 모순\)/);
  mark('리뷰 실패: 값이 틀림');
  assert.equal(next(ask(dir).out), 'ott-review');
  fs.writeFileSync(path.join(dir, 'spec.md'), md);

  fs.writeFileSync(path.join(dir, '.ott-review.json'), '{}');
  r = ask(dir);
  assert.equal(next(r.out), 'ott-review');
  assert.match(r.out, /리뷰가 열려 있어요/);
  fs.rmSync(path.join(dir, '.ott-review.json'));

  editConfig(dir, (cfg) => { cfg.item.name = '바뀐 이름'; });
  r = ask(dir);
  assert.equal(next(r.out), 'ott-spec');
  assert.match(r.out, /설정 블록과 달라요/);
});

test('셋업이 AGENTS.md에 적는 스킬 목록(이름·설명·경로)이 모든 스킬을 가리킨다', () => {
  const dir = install(tmp('ott-agents-'), ALL);
  fs.mkdirSync(path.join(dir, 'obj'));
  fs.copyFileSync(path.join(root, 'tests', 'fixtures', 'chair', 'obj', 'test-chair.obj'), path.join(dir, 'obj', 'test-chair.obj'));
  const r = runSkill(dir, 'ott-setup', 'setup.mjs', ['install', dir, '--obj', 'obj/test-chair.obj', '--item', 'test-chair']);
  assert.equal(r.status, 0, r.out);
  const agents = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
  for (const name of ALL) {
    const row = new RegExp(`^- \`${name}\` — .+ \\(\`\\.claude/skills/${name}/SKILL\\.md\`\\)$`, 'm');
    assert.match(agents, row, name);
  }
  // 저장소의 스킬 폴더가 모두 이 목록에 있다
  const inRepo = fs.readdirSync(path.join(root, 'skills'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  assert.deepEqual(inRepo, ALL);
});

test('SKILL.md(ott-embed, ott-ask): 표준 앞머리와 모델 호출 금지, 참고 파일이 있고 끝에 다음 단계가 있다', () => {
  for (const name of ['ott-embed', 'ott-ask']) {
    const src = path.join(root, 'skills', name);
    const md = fs.readFileSync(path.join(src, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
    assert.match(md, new RegExp(`^---\\nname: ${name}\\ndescription: .+\\ndisable-model-invocation: true\\n---`));
    for (const ref of md.matchAll(/\]\((references\/[^)]+)\)/g)) assert.ok(fs.existsSync(path.join(src, ref[1])), ref[1]);
    assert.match(md, /다음 단계: /);
  }
});

test('ott-ask 스크립트는 셋업 전에도 core/ 없이 돈다(스킬 폴더만 복사해도 된다)', () => {
  const dir = install(tmp('ott-ask-'));
  const r = spawnSync(process.execPath, [path.join(skillsIn(dir), 'ott-ask', 'scripts', 'ask.mjs')], { encoding: 'utf8', cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^다음: ott-setup/m);
});
