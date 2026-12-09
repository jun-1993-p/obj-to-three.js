// ott-plan의 레이아웃·사례·전역 기본값 부분(skill-build 16). 설치한 스킬 폴더에서 사용자가 하는 그대로 돌린다.
// 전역 폴더(~/.ott)는 OTT_HOME으로 임시 폴더를 가리킨다. AI의 판단(레이아웃 바꾼 점, 고른 사례)은 시험이 손으로 쓴 파일로 대신한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { filesUnder, fixtures, ott, ottHome, root, sha, tmp } from './helpers.mjs';

const skillSrc = path.join(root, 'skills', 'ott-plan');
const DEFAULT = path.join(root, 'core', 'screen-default');

// 셋업 직후의 의자 프로젝트(그룹 이름 '본체N', parts 비어 있음)
function newProject() {
  const dir = tmp('ott-plan-layout-');
  fs.cpSync(skillSrc, path.join(dir, '.claude', 'skills', 'ott-plan'), { recursive: true });
  fs.cpSync(path.join(root, 'core'), path.join(dir, 'core'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'obj'));
  let n = 0;
  const obj = fs.readFileSync(path.join(fixtures, 'chair', 'obj', 'test-chair.obj'), 'utf8').replace(/^g .*$/gm, () => `g 본체${++n}`);
  const objPath = path.join(dir, 'obj', 'chair.obj');
  fs.writeFileSync(objPath, obj);
  writeJson(dir, 'config.json', { item: { id: 'chair', name: 'chair' }, model: { obj: 'obj/chair.obj', hash: sha(objPath) }, parts: {} });
  return dir;
}
const plan = (dir, args, env = {}) => {
  const script = path.join(dir, '.claude', 'skills', 'ott-plan', 'scripts', 'plan.mjs');
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: dir, env: { ...process.env, ...env } });
  return { status: r.status, out: r.stdout + r.stderr, stdout: r.stdout };
};
function writeJson(dir, rel, v) {
  fs.writeFileSync(path.join(dir, rel), JSON.stringify(v, null, 2));
}
const readJson = (dir, rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));

// 파츠·슬라이더를 마친 프로젝트(check 통과, 미정 없음)
const roles = { 본체1: '좌판', 본체2: '등받이', 본체3: '다리 1', 본체4: '다리 2', 본체5: '다리 3', 본체6: '다리 4' };
const box = {
  본체1: [[-20, -20, 40], [20, 20, 44]], 본체2: [[-20, 16, 44], [20, 20, 85]],
  본체3: [[-20, -20, 0], [-16, -16, 40]], 본체4: [[16, -20, 0], [20, -16, 40]],
  본체5: [[-20, 16, 0], [-16, 20, 40]], 본체6: [[16, 16, 0], [20, 20, 40]],
};
function plannedProject() {
  const dir = newProject();
  writeJson(dir, 'guess.json', {
    instruction: '높이만 조절',
    model: { unit: 'cm', up: 'z', front: 0 },
    parts: Object.fromEntries(Object.entries(roles).map(([n, role]) => [n, { role, box: box[n] }])),
    bands: { height: { axis: 'z', range: [10, 30], grow: 'height', moves: 'after', label: '다리 가운데' } },
    builtins: [],
    sliders: { height: { label: '높이', measure: { axis: 'z', from: 0, to: 85 }, adjust: 'height', min: 700, max: 1100, step: 10 } },
    follows: {},
    rules: [],
    marks: {},
  });
  const r = plan(dir, ['merge', dir, 'guess.json']);
  assert.equal(r.status, 0, r.out);
  return dir;
}

const caseFiles = (name, { contract = 1, symptom = '다리가 비틀려 있음' } = {}) => ({
  [`cases/${name}/case.md`]: `---\nsymptom: ${symptom}\nfeatures: 비틀림, 다리\nsolution: 높이에 따라 회전각 보간\ncaveats: 세로축 비틀림만\ncontract: ${contract}\n---\n\n본문\n`,
  [`cases/${name}/transform.js`]: 'OTT.extension({ contract: 1, transform: function (p) { return p.positions; } });\n',
});
const page = '<!DOCTYPE html><html><body><div id="v"></div><!-- ott:core --><script src="mine.js"></script></body></html>\n';
const script = (n) => `OTT.start({ contract: ${n}, view: document.getElementById("v") });\n`;

test('facts: 레이아웃을 아직 안 정했으면 처음 실행으로 알리고, 전역 화면과 사례 색인을 읽는다', () => {
  const dir = newProject();
  const home = ottHome({
    'screen/index.html': page, 'screen/mine.js': script(1),
    'cases/INDEX.md': '# 사례\n\n- twist-leg: 비틀린 다리\n- old-one: 옛 약속\n- gone: case.md가 없음\n',
    ...caseFiles('twist-leg'),
    ...caseFiles('old-one', { contract: 9 }),
  });
  const r = plan(dir, ['facts', dir], { OTT_HOME: home });
  assert.equal(r.status, 0, r.out);
  const f = JSON.parse(r.stdout);
  assert.equal(f.layout.first, true);
  assert.equal(f.layout.current, null);
  assert.equal(f.layout.screen, false);
  assert.deepEqual(f.layout.global, { usable: true, problem: null });
  assert.deepEqual(f.cases.list.map((c) => [c.name, c.usable]), [['twist-leg', true], ['old-one', false]]);
  const twist = f.cases.list[0];
  assert.equal(twist.line, '비틀린 다리');
  assert.equal(twist.symptom, '다리가 비틀려 있음');
  assert.equal(twist.solution, '높이에 따라 회전각 보간');
  assert.equal(twist.caveats, '세로축 비틀림만');
  assert.deepEqual(twist.features, ['비틀림', '다리']);
  assert.ok(f.cases.notes.some((n) => n.includes('gone')), JSON.stringify(f.cases.notes));
  assert.deepEqual(f.cases.chosen, {});
});

test('facts: 전역 폴더가 없거나 색인이 깨졌으면 빈 기본값으로 진행한다', () => {
  const dir = newProject();
  let f = JSON.parse(plan(dir, ['facts', dir], { OTT_HOME: path.join(tmp('x-'), 'none') }).stdout);
  assert.equal(f.layout.global, null);
  assert.deepEqual(f.cases.list, []);
  f = JSON.parse(plan(dir, ['facts', dir], { OTT_HOME: ottHome({ 'cases/INDEX.md': '\u0000\u0000 깨짐', 'screen/x.txt': '' }) }).stdout);
  assert.deepEqual(f.cases.list, []);
  assert.equal(f.layout.global.usable, false);
  assert.match(f.layout.global.problem, /index\.html/);
});

// 미리보기 폴더에 든 화면 파일(조립이 넣는 고정 코드·모델·설정을 뺀 것)
const PREVIEW_BUILT = ['three.min.js', 'engine.js', 'viewer.js', 'model.js', 'config.js', 'ott-build.json'];
const previewScreen = (dir) => filesUnder(path.join(dir, 'plan-preview')).filter((f) => !PREVIEW_BUILT.includes(f)).sort();

test('preview: screen/이 없으면 기본 레이아웃을 복사하지 않고 그대로 plan-preview/에 굽는다(screen/·lib/는 만들지 않는다)', () => {
  const dir = plannedProject();
  const r = plan(dir, ['preview', dir]);
  assert.equal(r.status, 0, r.out);
  assert.ok(!fs.existsSync(path.join(dir, 'screen')));
  assert.deepEqual(previewScreen(dir), filesUnder(DEFAULT).sort());
  const html = fs.readFileSync(path.join(dir, 'plan-preview', 'index.html'), 'utf8');
  assert.match(html, /<script src="viewer\.js"/);
  assert.ok(fs.existsSync(path.join(dir, 'plan-preview', 'model.js')));
  assert.ok(!fs.existsSync(path.join(dir, 'lib')));
  assert.ok(r.out.includes(path.join(dir, 'plan-preview', 'index.html')), r.out);
});

test('preview: 전역 화면이 쓸 수 있으면 그것을, 약속 번호가 다르면 알린 뒤 스킬 기본값을 굽는다(복사 없음)', () => {
  let dir = plannedProject();
  let r = plan(dir, ['preview', dir], { OTT_HOME: ottHome({ 'screen/index.html': page, 'screen/mine.js': script(1) }) });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(previewScreen(dir), ['index.html', 'mine.js']);
  assert.ok(!fs.existsSync(path.join(dir, 'screen')));
  dir = plannedProject();
  r = plan(dir, ['preview', dir], { OTT_HOME: ottHome({ 'screen/index.html': page, 'screen/mine.js': script(7) }) });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(previewScreen(dir), filesUnder(DEFAULT).sort());
  assert.ok(!fs.existsSync(path.join(dir, 'screen')));
  assert.match(r.out, /\[알림\].*약속 7/);
});

test('preview: 설정 검사에 오류가 있거나 화면 파일이 깨졌으면 굽지 않는다', () => {
  let dir = newProject(); // 파츠가 비어 있는 셋업 직후
  writeJson(dir, 'config.json', { ...readJson(dir, 'config.json'), sliders: { x: { label: 'x' } } });
  let r = plan(dir, ['preview', dir]);
  assert.notEqual(r.status, 0, r.out);
  assert.ok(!fs.existsSync(path.join(dir, 'plan-preview')));
  dir = plannedProject();
  fs.mkdirSync(path.join(dir, 'screen'));
  fs.writeFileSync(path.join(dir, 'screen', 'index.html'), '<html></html>');
  r = plan(dir, ['preview', dir]);
  assert.notEqual(r.status, 0, r.out);
  assert.match(r.out, /\[오류\] screen\/index\.html/);
  assert.ok(!fs.existsSync(path.join(dir, 'plan-preview')));
});

const withoutKeys = (cfg, keys) => Object.fromEntries(Object.entries(cfg).filter(([k]) => !keys.includes(k)));

test('layout: 기본값을 그대로 둬도 미정 없이 config.json의 layout에 기록하고, 다른 항목은 바꾸지 않는다', () => {
  const dir = plannedProject();
  const before = readJson(dir, 'config.json');
  writeJson(dir, 'layout.json', { layout: { from: 'skill', changes: [] } });
  const r = plan(dir, ['layout', dir, 'layout.json']);
  assert.equal(r.status, 0, r.out);
  const cfg = readJson(dir, 'config.json');
  assert.deepEqual(cfg.layout, { from: 'skill', changes: [] });
  assert.deepEqual(withoutKeys(cfg, ['layout']), before);
  assert.ok(!Object.keys(cfg.marks ?? {}).some((p) => p.startsWith('/layout')));
  assert.match(r.out, /오류 0개/);
  const f = JSON.parse(plan(dir, ['facts', dir]).stdout);
  assert.equal(f.layout.first, false);
  assert.deepEqual(f.layout.current, { from: 'skill', changes: [] });
});

test('layout: 화면만 바꾸는 호출은 layout·screen만 쓰고 parts·sliders는 그대로다. 다른 항목이 있으면 아무것도 쓰지 않는다', () => {
  const dir = plannedProject();
  plan(dir, ['layout', dir, 'layout.json']);
  writeJson(dir, 'layout.json', { layout: { from: 'skill', changes: ['슬라이더 패널을 왼쪽에 둔다.'] }, screen: { partList: true } });
  const before = readJson(dir, 'config.json');
  let r = plan(dir, ['layout', dir, 'layout.json']);
  assert.equal(r.status, 0, r.out);
  let cfg = readJson(dir, 'config.json');
  assert.deepEqual(cfg.layout.changes, ['슬라이더 패널을 왼쪽에 둔다.']);
  assert.deepEqual(cfg.screen, { partList: true });
  assert.deepEqual(withoutKeys(cfg, ['layout', 'screen']), withoutKeys(before, ['layout', 'screen']));

  const now = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  writeJson(dir, 'layout.json', { layout: { from: 'skill', changes: [] }, sliders: {} });
  r = plan(dir, ['layout', dir, 'layout.json']);
  assert.notEqual(r.status, 0, r.out);
  assert.match(r.out, /sliders/);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), now);
  writeJson(dir, 'layout.json', { screen: { submit: false } });
  r = plan(dir, ['layout', dir, 'layout.json']);
  assert.notEqual(r.status, 0, r.out);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), now);
});

test('merge: 다시 추측해도 레이아웃·화면 항목·사례 선택은 그대로다(추측에 있어도 쓰지 않는다)', () => {
  const dir = plannedProject();
  writeJson(dir, 'layout.json', { layout: { from: 'skill', changes: ['어두운 배경'] }, screen: { submit: false } });
  plan(dir, ['layout', dir, 'layout.json']);
  const cfg = readJson(dir, 'config.json');
  cfg.cases = { 'twist-leg': 'refer' };
  cfg.marks = { ...(cfg.marks ?? {}), '/cases/twist-leg': { user: { q: '그대로 쓸까요?', a: '참고만' } } };
  writeJson(dir, 'config.json', cfg);
  const guess = withoutKeys(cfg, ['item', 'cases']);
  guess.layout = { from: 'skill', changes: [] };
  guess.screen = {};
  guess.cases = { 'twist-leg': 'use' };
  guess.marks = {};
  writeJson(dir, 'guess.json', guess);
  const r = plan(dir, ['merge', dir, 'guess.json']);
  assert.equal(r.status, 0, r.out);
  const after = readJson(dir, 'config.json');
  assert.deepEqual(after.layout, { from: 'skill', changes: ['어두운 배경'] });
  assert.deepEqual(after.screen, { submit: false });
  assert.deepEqual(after.cases, { 'twist-leg': 'refer' });
  assert.deepEqual(after.marks['/cases/twist-leg'], { user: { q: '그대로 쓸까요?', a: '참고만' } });
  assert.match(r.out, /layout/);
});

test('case: 고른 결과(그대로/참고만/안 씀)를 cases와 marks에 사람이 정한 값으로 적는다', () => {
  const dir = plannedProject();
  const home = ottHome({ 'cases/INDEX.md': '- twist-leg: 비틀린 다리\n- bent: 굽은 가로대\n', ...caseFiles('twist-leg'), ...caseFiles('bent') });
  writeJson(dir, 'case.json', {
    choices: [
      { name: 'twist-leg', choice: 'use', q: '사례 twist-leg을 그대로 쓸까요?', a: '네' },
      { name: 'bent', choice: 'refer', q: '사례 bent를 그대로 쓸까요?', a: '참고만 해' },
    ],
  });
  const r = plan(dir, ['case', dir, 'case.json'], { OTT_HOME: home });
  assert.equal(r.status, 0, r.out);
  const cfg = readJson(dir, 'config.json');
  assert.deepEqual(cfg.cases, { 'twist-leg': 'use', bent: 'refer' });
  assert.deepEqual(cfg.marks['/cases/twist-leg'], { user: { q: '사례 twist-leg을 그대로 쓸까요?', a: '네' } });
  assert.deepEqual(cfg.marks['/cases/bent'], { user: { q: '사례 bent를 그대로 쓸까요?', a: '참고만 해' } });
  assert.match(r.out, /오류 0개/);
  const f = JSON.parse(plan(dir, ['facts', dir], { OTT_HOME: home }).stdout);
  assert.deepEqual(f.cases.chosen, { 'twist-leg': 'use', bent: 'refer' });
});

test('case: 색인에 없는 사례, 모르는 선택, 약속 번호가 다른 사례의 그대로 쓰기는 아무것도 쓰지 않는다', () => {
  const dir = plannedProject();
  const home = ottHome({ 'cases/INDEX.md': '- twist-leg: 비틀린 다리\n- old: 옛 약속\n', ...caseFiles('twist-leg'), ...caseFiles('old', { contract: 9 }) });
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  for (const choice of [
    { name: 'nope', choice: 'use', q: 'q', a: 'a' },
    { name: 'twist-leg', choice: '그대로', q: 'q', a: 'a' },
    { name: 'old', choice: 'use', q: 'q', a: 'a' },
    { name: 'twist-leg', choice: 'use' },
  ]) {
    writeJson(dir, 'case.json', { choices: [choice] });
    const r = plan(dir, ['case', dir, 'case.json'], { OTT_HOME: home });
    assert.notEqual(r.status, 0, r.out);
    assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), before, JSON.stringify(choice));
  }
  writeJson(dir, 'case.json', { choices: [{ name: 'old', choice: 'refer', q: 'q', a: '참고만' }] });
  assert.equal(plan(dir, ['case', dir, 'case.json'], { OTT_HOME: home }).status, 0);
});

// 전역 화면 저장은 ott-build의 몫이다(화면 파일을 반영한 뒤에만 저장할 화면이 있다)
const buildSkill = (dir, args, env = {}) => {
  fs.cpSync(path.join(root, 'skills', 'ott-build'), path.join(dir, '.claude', 'skills', 'ott-build'), { recursive: true });
  const r = spawnSync(process.execPath, [path.join(dir, '.claude', 'skills', 'ott-build', 'scripts', 'build.mjs'), ...args], { encoding: 'utf8', cwd: dir, env: { ...process.env, ...env } });
  return { status: r.status, out: r.stdout + r.stderr };
};

test('ott-plan에는 save-screen이 없다(화면 코드를 내보내지 않는다)', () => {
  const dir = plannedProject();
  assert.equal(plan(dir, ['save-screen', dir]).status, 2);
});

test('save-screen(ott-build): 프로젝트 screen/을 전역 ~/.ott/screen/으로 통째로 저장하고, 다음 프로젝트의 build가 그것을 쓴다', () => {
  const dir = plannedProject();
  const home = ottHome({ 'screen/old.css': 'x' });
  fs.mkdirSync(path.join(dir, 'screen'));
  fs.writeFileSync(path.join(dir, 'screen', 'index.html'), page);
  fs.writeFileSync(path.join(dir, 'screen', 'mine.js'), script(1));
  const r = buildSkill(dir, ['save-screen', dir], { OTT_HOME: home });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(filesUnder(path.join(home, 'screen')).sort(), ['index.html', 'mine.js']);
  const next = plannedProject();
  const b = ott('build', next, { OTT_HOME: home });
  assert.equal(b.status, 0, b.out);
  assert.deepEqual(filesUnder(path.join(next, 'screen')).sort(), ['index.html', 'mine.js']);
});

test('save-screen(ott-build): screen/이 없거나 다른 프로젝트에서 쓸 수 없으면(약속 번호가 다름) 저장하지 않는다', () => {
  const home = ottHome({ 'screen/index.html': page, 'screen/mine.js': script(1) });
  let dir = plannedProject();
  let r = buildSkill(dir, ['save-screen', dir], { OTT_HOME: home });
  assert.notEqual(r.status, 0, r.out);
  dir = plannedProject();
  fs.mkdirSync(path.join(dir, 'screen'));
  fs.writeFileSync(path.join(dir, 'screen', 'index.html'), page);
  fs.writeFileSync(path.join(dir, 'screen', 'mine.js'), script(3));
  r = buildSkill(dir, ['save-screen', dir], { OTT_HOME: home });
  assert.notEqual(r.status, 0, r.out);
  assert.match(r.out, /약속 3/);
  assert.equal(fs.readFileSync(path.join(home, 'screen', 'mine.js'), 'utf8'), script(1));
});

test('ott-plan은 화면 파일을 고치지 않아 화면 연결 약속 문서를 갖지 않는다', () => {
  for (const doc of ['screen.md', 'channel.md']) assert.ok(!fs.existsSync(path.join(skillSrc, 'references', doc)), doc);
  const skill = fs.readFileSync(path.join(skillSrc, 'SKILL.md'), 'utf8');
  assert.doesNotMatch(skill, /references\/screen\.md|OTT\.start/);
});
