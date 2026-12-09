// ott-build 스크립트: 명세까지 마친 프로젝트에 복사해 설치한 스킬 폴더에서 사용자가 하는 그대로 돌린다.
// AI가 하는 일(확장 파일 쓰기, 고침 JSON 쓰기, lib/ 만들기 명령)은 시험이 손으로 한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ott, planDone, project, root } from './helpers.mjs';

const skills = (dir) => path.join(dir, '.claude', 'skills');

// 명세까지 마친 프로젝트(기본 탁자, spec.md는 ott-spec 스크립트로 쓴다). edit(cfg, files): 설정과 프로젝트 파일.
// withReview: ott-review도 나란히 설치.
function newProject(edit, { withReview = false, fixture = 'sized-table' } = {}) {
  const dir = project(fixture, ({ cfg, files }) => {
    cfg.instruction = '지시대로 조절';
    cfg.layout = { from: 'skill', changes: [] };
    edit?.(cfg, files);
    planDone(cfg);
  });
  for (const s of ['ott-spec', 'ott-build']) fs.cpSync(path.join(root, 'skills', s), path.join(skills(dir), s), { recursive: true });
  if (withReview) {
    fs.mkdirSync(path.join(skills(dir), 'ott-review'), { recursive: true });
    fs.writeFileSync(path.join(skills(dir), 'ott-review', 'SKILL.md'), '---\nname: ott-review\ndescription: 시험용\n---\n');
  }
  fs.writeFileSync(path.join(dir, 'p.json'), '{}');
  const r = run(dir, 'ott-spec', 'spec.mjs', 'write', dir, 'p.json');
  assert.equal(r.status, 0, r.out);
  return dir;
}

function run(dir, skill, script, ...args) {
  const r = spawnSync(process.execPath, [path.join(skills(dir), skill, 'scripts', script), ...args], { encoding: 'utf8', cwd: dir });
  return { status: r.status, out: r.stdout + r.stderr };
}
const build = (dir, ...args) => run(dir, 'ott-build', 'build.mjs', args[0], dir, ...args.slice(1));
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const readJson = (dir, rel) => JSON.parse(read(dir, rel));
const writeJson = (dir, rel, v) => fs.writeFileSync(path.join(dir, rel), JSON.stringify(v, null, 2));
const blockOf = (dir) => JSON.parse(read(dir, 'spec.md').split('## 11. 설정 블록')[1].match(/```json\n([\s\S]*?)\n```/)[1]);
const items = (dir) => read(dir, 'spec.md').split('## 10. 작업 목록')[1].split('## 11.')[0].split('\n').filter((l) => /^- \[[ x]\] /.test(l));
const checked = (dir) => items(dir).map((l) => l.startsWith('- [x]'));

test('spec.md가 없으면 실행되지 않고 ott-spec을 안내한다(아무것도 만들지 않음)', () => {
  const dir = newProject();
  fs.rmSync(path.join(dir, 'spec.md'));
  const r = build(dir, 'start');
  assert.equal(r.status, 1);
  assert.match(r.out, /spec\.md가 없어요\. ott-spec을 먼저/);
  assert.ok(!fs.existsSync(path.join(dir, 'screen')));
  assert.ok(!fs.existsSync(path.join(dir, 'lib')));
  for (const cmd of [['verify', '1'], ['tick', '1'], ['stop', '1', '이유']]) assert.match(build(dir, ...cmd).out, /ott-spec을 먼저/);
});

test('OBJ 해시가 어긋나면 멈추고 ott-setup을 안내한다(config.json·spec.md 그대로)', () => {
  const dir = newProject();
  fs.appendFileSync(path.join(dir, 'obj', 'test-sized-table.obj'), '\nv 0 0 0\n');
  const cfg = read(dir, 'config.json');
  const md = read(dir, 'spec.md');
  const r = build(dir, 'start');
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] \/model\/hash: .*ott-setup부터/);
  assert.equal(read(dir, 'config.json'), cfg);
  assert.equal(read(dir, 'spec.md'), md);
  assert.ok(!fs.existsSync(path.join(dir, 'screen')));
});

test('start: config.json이 설정 블록과 다르면 블록으로 덮어쓰고 이전 값을 알린다', () => {
  const dir = newProject();
  const cfg = readJson(dir, 'config.json');
  cfg.sliders.height.max = 1200;
  cfg.extra = true;
  writeJson(dir, 'config.json', cfg);
  // 덮어쓰기 전에는 확인을 돌리지 않는다
  assert.match(build(dir, 'verify', '1').out, /start를 먼저/);
  const r = build(dir, 'start');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /\[덮어씀\] \/sliders\/height\/max: 이전 1200 → 블록 900/);
  assert.match(r.out, /\[덮어씀\] \/extra: 이전 true → 블록 없음/);
  assert.deepEqual(readJson(dir, 'config.json'), blockOf(dir));
  assert.match(r.out, /화면 파일이 없어 기본 레이아웃을 복사했어요/);
  assert.match(r.out, /작업 8개 중 0개 끝남\. 다음: 1번/);
});

test('tick: 위에서부터만, 확인을 통과한 직후에만 체크한다', () => {
  const dir = newProject();
  build(dir, 'start');
  // 위 항목이 남았으면 거절
  const early = build(dir, 'tick', '3');
  assert.equal(early.status, 1);
  assert.match(early.out, /1번이 아직 체크되지 않았어요/);
  assert.deepEqual(checked(dir), Array(8).fill(false));

  for (const n of [1, 2, 3, 4, 5, 6, 7]) assert.equal(build(dir, 'tick', String(n)).status, 0, `작업 ${n}`);
  // 마지막 항목: lib/를 만들기 전에는 통과하지 못해 체크되지 않는다
  const before = build(dir, 'tick', '8');
  assert.equal(before.status, 1);
  assert.match(before.out, /\[오류\] lib\/: .*node core\/ott\.mjs build/);
  assert.equal(checked(dir)[7], false);

  assert.equal(ott('build', dir).status, 0);
  const after = build(dir, 'tick', '8');
  assert.equal(after.status, 0, after.out);
  assert.deepEqual(checked(dir), Array(8).fill(true));
  // lib/가 만들어진 뒤 설정 검사·값·형상 검사도 통과한다
  assert.equal(ott('check', dir).status, 0);
});

test('통과하지 못하는 슬라이더 항목은 체크되지 않고, stop이 (멈춤: 이유)를 붙이며 다시 부르면 그 항목부터다', () => {
  // 상판을 높이 값만큼 들어 올리는 확장: 설정 검사(원본 값에서 두 번 실행)는 통과하지만, 슬라이더 세 점에서
  // 형상에서 잰 높이가 슬라이더 값과 다르다
  const lift = 'OTT.extension({ contract: 1, transform: function (part, ctx) { var d = (ctx.values.height - ctx.defaults.height) / 100;'
    + ' return ctx.base.map(function (v, i) { return i % 3 === 2 ? v + d : v; }); } });\n';
  const dir = newProject((cfg, files) => {
    cfg.extensions = [{ file: 'ext/lift.js', parts: ['상판'] }];
    files['ext/lift.js'] = lift;
  });
  build(dir, 'start');
  for (const n of [1, 2, 3]) assert.equal(build(dir, 'tick', String(n)).status, 0, `작업 ${n}`);
  const r = build(dir, 'tick', '4');
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /\[오류\] \/sliders\/height\/measure: .*형상에서 잰 치수가/);
  assert.match(r.out, /체크하지 않았어요/);
  assert.equal(checked(dir)[3], false);

  const s = build(dir, 'stop', '4', '상판이', '높이를 따라 들려요');
  assert.equal(s.status, 0, s.out);
  assert.match(items(dir)[3], /^- \[ \] 슬라이더 '높이'\(height\).* \(멈춤: 상판이 높이를 따라 들려요\)$/);
  // 끊겼다가 다시: 체크 안 된 첫 항목부터
  assert.match(build(dir, 'start').out, /4\. \[ \] .*\(멈춤: 상판이 높이를 따라 들려요\)\n[\s\S]*다음: 4번/);
  // 고쳐서 통과하면 체크하고 상태 표시를 지운다
  fs.writeFileSync(path.join(dir, 'ext', 'lift.js'), 'OTT.extension({ contract: 1, transform: function (part, ctx) { return ctx.base; } });\n');
  assert.equal(build(dir, 'tick', '4').status, 0);
  assert.match(items(dir)[3], /^- \[x\] 슬라이더 '높이'\(height\)[^(]*mm[^(]*\.$/);
});

test('edit: 슬라이더 구성·범위·파츠 이름·marks·내장 변형 종류·사람이 정한 값은 고치지 못하고 멈춘다', () => {
  const dir = newProject((cfg) => {
    cfg.marks = { '/bands/height/range': { user: { q: '다리 어디를 늘일까요?', a: '가운데만' } } };
  });
  build(dir, 'start');
  const cfg = read(dir, 'config.json');
  const md = read(dir, 'spec.md');
  const bands = readJson(dir, 'config.json').bands;
  for (const [patch, want] of [
    [{ sliders: {} }, /\/sliders: ott-build는 구간/],
    [{ parts: {} }, /\/parts: /],
    [{ marks: {} }, /\/marks: /],
    [{ follows: {} }, /\/follows: /],
    [{ bands: { ...bands, height: { ...bands.height, range: [12, 30] } } }, /\/bands\/height\/range: 사람이 정한 값/],
  ]) {
    writeJson(dir, 'e.json', patch);
    const r = build(dir, 'edit', 'e.json');
    assert.equal(r.status, 1, JSON.stringify(patch));
    assert.match(r.out, want);
    assert.match(r.out, /아무것도 쓰지 않았어요/);
    assert.equal(read(dir, 'config.json'), cfg);
    assert.equal(read(dir, 'spec.md'), md);
  }
});

test('따라 바뀌는 치수 항목: 어느 슬라이더로도 바뀌지 않거나 하한 밑으로 가면 통과하지 못한다', () => {
  // 에이프런 높이(z 60~67)는 어느 구간도 지나지 않는다
  const still = newProject((cfg) => { cfg.follows.apron.measure = { axis: 'z', from: 60, to: 67 }; });
  build(still, 'start');
  const r = build(still, 'verify', '6');
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /\[오류\] \/follows\/apron: 어느 슬라이더를 움직여도 바뀌지 않아요/);

  // 폭 최솟값(600mm)에서 에이프런이 하한 700mm보다 짧아진다
  const short = newProject((cfg) => { cfg.follows.apron.min = 700; });
  build(short, 'start');
  const s = build(short, 'verify', '6');
  assert.equal(s.status, 1, s.out);
  assert.match(s.out, /\[오류\] \/follows\/apron: 슬라이더 'width' .*하한 700mm보다 짧아요/);

  const ok = newProject();
  build(ok, 'start');
  assert.equal(build(ok, 'verify', '6').status, 0);
});

test('config.json에 적힌 OBJ 해시가 어긋나도 멈추고 ott-setup을 안내한다', () => {
  const dir = newProject();
  const cfg = readJson(dir, 'config.json');
  cfg.model.hash = '0'.repeat(64);
  writeJson(dir, 'config.json', cfg);
  const r = build(dir, 'start');
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] \/model\/hash: config\.json: .*ott-setup부터/);
  assert.equal(readJson(dir, 'config.json').model.hash, '0'.repeat(64));
});

test('edit: 구간의 늘이는 양 이름(grow)을 바꾸거나 더하지 못한다(슬라이더 구성)', () => {
  const dir = newProject();
  build(dir, 'start');
  const bands = readJson(dir, 'config.json').bands;
  for (const next of [
    { ...bands, height: { ...bands.height, grow: 'width' } },
    { ...bands, extra: { axis: 'z', range: [5, 6], grow: 'extra', moves: 'after', label: '새' } },
  ]) {
    writeJson(dir, 'e.json', { bands: next });
    const r = build(dir, 'edit', 'e.json');
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /\/bands: 늘이는 양 이름\(grow\)/);
  }
});

test('edit: 내장 변형은 기준점(points)만 고칠 수 있다', () => {
  const dir = newProject(undefined, { fixture: 'stool' });
  assert.equal(build(dir, 'start').status, 0);
  const [b0] = readJson(dir, 'config.json').builtins;
  for (const [patch, want] of [
    [[{ ...b0, use: 'other' }], /\/builtins\/0: 기준점\(points\) 말고는/],
    [[{ ...b0, part: '다리 1' }], /\/builtins\/0: 기준점\(points\) 말고는/],
    [[b0, b0], /\/builtins: 내장 변형을 더하거나 빼지 못해요/],
  ]) {
    writeJson(dir, 'e.json', { builtins: patch });
    const r = build(dir, 'edit', 'e.json');
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, want);
  }
  const points = b0.points.map((q, i) => (i === 0 ? { ...q, a: [-1, -14, 42] } : q));
  writeJson(dir, 'e.json', { builtins: [{ ...b0, points }] });
  const r = build(dir, 'edit', 'e.json');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /\[고침\] \/builtins\/0\/points\/0\/a\/1: -15 → -14/);
  assert.deepEqual(blockOf(dir).builtins[0].points[0].a, [-1, -14, 42]);
});

test('edit: 구간을 고치면 config.json과 설정 블록이 함께 바뀌고, 더는 통과하지 않는 항목부터 체크가 풀린다', () => {
  const dir = newProject();
  build(dir, 'start');
  for (const n of [1, 2, 3, 4, 5, 6, 7]) build(dir, 'tick', String(n));
  assert.equal(ott('build', dir).status, 0);
  assert.equal(build(dir, 'tick', '8').status, 0);

  // 라벨만 바꾼다: 슬라이더 항목은 그대로 통과하지만 lib/는 옛 설정이라 마지막 항목이 풀린다
  const bands = readJson(dir, 'config.json').bands;
  writeJson(dir, 'e.json', { bands: { ...bands, height: { ...bands.height, label: '다리 중간' } } });
  const r = build(dir, 'edit', 'e.json');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /\[고침\] \/bands\/height\/label: "다리 가운데" → "다리 중간"/);
  assert.equal(readJson(dir, 'config.json').bands.height.label, '다리 중간');
  assert.deepEqual(blockOf(dir), readJson(dir, 'config.json'));
  assert.deepEqual(checked(dir), [true, true, true, true, true, true, true, false]);
  assert.match(r.out, /작업 8번이 더는 통과하지 않아/);

  // 다리 면이 지나는 곳에 폭 0 구간을 두면 구간 항목부터 통과하지 않아 그 아래가 모두 풀린다
  writeJson(dir, 'e.json', { bands: { ...bands, height: { ...bands.height, range: [66, 66] } } });
  const r2 = build(dir, 'edit', 'e.json');
  assert.equal(r2.status, 0, r2.out);
  assert.match(r2.out, /\[오류\] \/bands\/height/);
  assert.deepEqual(checked(dir), [true, false, false, false, false, false, false, false]);
  assert.match(r2.out, /다음: 2번/);
});

test('edit: 확장을 더하면 작업 목록에 확장 항목이 생기고 파일이 있어야 통과한다', () => {
  const dir = newProject();
  build(dir, 'start');
  fs.mkdirSync(path.join(dir, 'ext'));
  fs.writeFileSync(path.join(dir, 'ext', 'same.js'), 'OTT.extension({ contract: 1, transform: function (part, ctx) { return ctx.base; } });\n');
  writeJson(dir, 'e.json', { extensions: [{ file: 'ext/same.js', parts: ['상판'] }] });
  const r = build(dir, 'edit', 'e.json');
  assert.equal(r.status, 0, r.out);
  const list = items(dir);
  assert.equal(list.length, 9);
  const n = list.findIndex((l) => l.includes('확장 변형 ext/same.js')) + 1;
  assert.ok(n > 0);
  for (let k = 1; k <= n; k++) assert.equal(build(dir, 'tick', String(k)).status, 0, `작업 ${k}`);

  // 파일이 망가지면 그 항목은 통과하지 못한다
  fs.writeFileSync(path.join(dir, 'ext', 'same.js'), 'OTT.extension({ contract: 1, transform: function () { throw new Error("x"); } });\n');
  const v = build(dir, 'verify', String(n));
  assert.equal(v.status, 1);
  assert.match(v.out, /\[오류\] \/extensions\/0/);
});

test('마지막 항목을 체크하면 ott-review로 이어 가고, 못 찾으면 이어 가지 않고 부르라고 안내한다', () => {
  const finish = (dir) => {
    build(dir, 'start');
    for (const n of [1, 2, 3, 4, 5, 6, 7]) build(dir, 'tick', String(n));
    ott('build', dir);
    return build(dir, 'tick', '8');
  };
  const alone = finish(newProject());
  assert.equal(alone.status, 0, alone.out);
  assert.match(alone.out, /ott-review 스킬을 찾지 못했어요.*이어 가지 말고 사람에게 ott-review를 부르라고/);

  const dir = newProject(undefined, { withReview: true });
  const next = finish(dir);
  assert.match(next.out, /다음 단계: 자동 — ott-review로 이어 가세요\./);
  assert.ok(next.out.includes(path.join(skills(dir), 'ott-review', 'SKILL.md')));
});

test('SKILL.md: 표준 앞머리와 모델 호출 금지, 끝에 다음 단계, 참고 문서가 있다', () => {
  const src = path.join(root, 'skills', 'ott-build');
  const md = fs.readFileSync(path.join(src, 'SKILL.md'), 'utf8');
  assert.match(md, /^---\nname: ott-build\ndescription: .+\ndisable-model-invocation: true\n---/);
  assert.match(md, /다음 단계: 자동 — `ott-review`/);
  for (const ref of md.matchAll(/\]\((references\/[^)]+)\)/g)) assert.ok(fs.existsSync(path.join(src, ref[1])), ref[1]);
});
