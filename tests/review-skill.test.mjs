// ott-review 스크립트: ott-build까지 마친 프로젝트에 스킬을 설치해 사용자가 하는 그대로 돌린다.
// AI가 하는 일(ext/·screen/ 고치기, 사례 JSON 쓰기)은 시험이 손으로 한다. 브라우저는 일부러 없앤다(OTT_BROWSER).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { filesUnder, ott, ottHome, planDone, project, root } from './helpers.mjs';
import { writeManifest } from '../core/manifest.mjs';

const skills = (dir) => path.join(dir, '.claude', 'skills');
const NO_BROWSER = path.join(root, 'tests', 'no-such-browser.exe');
const SAME = 'OTT.extension({ contract: 1, transform: function (part, ctx) { return ctx.base; } });\n';
// 상판을 높이 값만큼 들어 올린다: 슬라이더 세 점에서 형상에서 잰 높이가 슬라이더 값과 달라진다
const LIFT = 'OTT.extension({ contract: 1, transform: function (part, ctx) { var d = (ctx.values.height - ctx.defaults.height) / 100;'
  + ' return ctx.base.map(function (v, i) { return i % 3 === 2 ? v + d : v; }); } });\n';

function run(dir, skill, script, args, env = {}) {
  const r = spawnSync(process.execPath, [path.join(skills(dir), skill, 'scripts', script), ...args], {
    encoding: 'utf8', cwd: dir, env: { ...process.env, OTT_BROWSER: NO_BROWSER, ...env },
  });
  return { status: r.status, out: r.stdout + r.stderr };
}
const build = (dir, cmd, ...args) => run(dir, 'ott-build', 'build.mjs', [cmd, dir, ...args]);
const review = (dir, cmd, ...args) => {
  const env = args.length && typeof args[args.length - 1] === 'object' ? args.pop() : {};
  return run(dir, 'ott-review', 'review.mjs', [cmd, dir, ...args], env);
};
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const readJson = (dir, rel) => JSON.parse(read(dir, rel));
const writeJson = (dir, rel, v) => fs.writeFileSync(path.join(dir, rel), JSON.stringify(v, null, 2));
const items = (dir) => read(dir, 'spec.md').split('## 10. 작업 목록')[1].split('## 11.')[0].split('\n').filter((l) => /^- \[[ x]\] /.test(l));
const withoutMarks = (md) => md.replace(/^- \[[ x]\] (.*?)(?: \((?:멈춤|리뷰 실패|확인 못 함|어긋남): .*\))?$/gm, '- $1');

// ott-build까지 마친 프로젝트(기본 탁자). ext: 확장 변형 파일 글(없으면 확장 없음)
function builtProject({ ext } = {}) {
  const dir = project('sized-table', ({ cfg, files }) => {
    cfg.instruction = '지시대로 조절';
    cfg.layout = { from: 'skill', changes: [] };
    if (ext) {
      cfg.extensions = [{ file: 'ext/same.js', parts: ['상판'] }];
      files['ext/same.js'] = ext;
    }
    planDone(cfg);
  });
  writeManifest(path.join(dir, 'core')); // ott-setup이 설치할 때처럼
  for (const s of ['ott-setup', 'ott-spec', 'ott-build', 'ott-review']) fs.cpSync(path.join(root, 'skills', s), path.join(skills(dir), s), { recursive: true });
  fs.writeFileSync(path.join(dir, 'p.json'), '{}');
  assert.equal(run(dir, 'ott-spec', 'spec.mjs', ['write', dir, 'p.json']).status, 0);
  assert.equal(build(dir, 'start').status, 0);
  const n = items(dir).length;
  for (let k = 1; k < n; k++) assert.equal(build(dir, 'tick', String(k)).status, 0, `작업 ${k}`);
  assert.equal(ott('build', dir).status, 0);
  assert.equal(build(dir, 'tick', String(n)).status, 0);
  return dir;
}

const screenItem = (dir) => items(dir).findIndex((l) => l.includes('화면 파일(screen/)')) + 1;
const caseJson = (dir) => writeJson(dir, 'review-case.json', {
  cases: [{
    file: 'ext/same.js', name: 'flat-top', summary: '상판을 그대로 두는 확장',
    symptom: '상판이 구간을 따라 늘어나면 안 됨', features: ['상판', '평면'], solution: '기본 결과를 그대로 돌려줌',
    caveats: '상판이 평면일 때만', body: '시험용 사례.',
  }],
});

test('브라우저가 없으면 화면 항목에 (확인 못 함: 브라우저 없음)이 붙고 실패가 아니며, 확장이 없으면 사례를 쓰지 않는다', () => {
  const dir = builtProject();
  const home = ottHome();
  assert.equal(review(dir, 'start').status, 0);
  const r = review(dir, 'run');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /브라우저가 없어/);
  const n = screenItem(dir);
  assert.match(items(dir)[n - 1], /^- \[x\] .* \(확인 못 함: 브라우저 없음\)$/);
  assert.ok(items(dir).every((l) => l.startsWith('- [x]')));

  const f = review(dir, 'finish', { OTT_HOME: home });
  assert.equal(f.status, 0, f.out);
  assert.match(f.out, /확장 변형이 없어 사례를 남기지 않았어요/);
  assert.ok(!fs.existsSync(path.join(dir, 'cases')));
  assert.deepEqual(fs.readdirSync(home), []);
  assert.ok(!fs.existsSync(path.join(dir, '.ott-review.json')));
});

test('어긋난 ext/는 체크가 풀리고 (리뷰 실패: 이유)가 붙으며, 고쳐서 다시 검사하면 통과해 표시가 지워진다', () => {
  const dir = builtProject({ ext: SAME });
  const n = items(dir).findIndex((l) => l.includes('(height)')) + 1;
  fs.writeFileSync(path.join(dir, 'ext', 'same.js'), LIFT);
  assert.equal(review(dir, 'start').status, 0);
  const r = review(dir, 'run');
  assert.equal(r.status, 1, r.out);
  assert.match(items(dir)[n - 1], /^- \[ \] 슬라이더 '높이'\(height\).* \(리뷰 실패: \/sliders\/height\/measure .*형상에서 잰 치수가.*\)$/);
  assert.match(r.out, /검사 1\/4번째/);
  // lib/는 바뀐 ext/로 다시 조립했다
  assert.equal(read(dir, 'lib/ext/same.js'), LIFT);

  fs.writeFileSync(path.join(dir, 'ext', 'same.js'), SAME);
  const r2 = review(dir, 'run');
  assert.equal(r2.status, 0, r2.out);
  assert.match(items(dir)[n - 1], /^- \[x\] 슬라이더 '높이'\(height\)[^(]*mm[^(]*\.$/);
  assert.match(r2.out, /검사 2\/4번째/);
});

test('고쳐도 안 되면 검사는 4번(고치기 3번)까지만 돌고 남은 항목을 보고하라고 하며, 그때는 사례를 남기지 않는다', () => {
  const dir = builtProject({ ext: SAME });
  const home = ottHome();
  fs.writeFileSync(path.join(dir, 'ext', 'same.js'), LIFT);
  review(dir, 'start');
  for (const k of [1, 2, 3]) assert.equal(review(dir, 'run').status, 1, `검사 ${k}`);
  const last = review(dir, 'run');
  assert.match(last.out, /3번 고쳐도 남았어요/);
  const over = review(dir, 'run');
  assert.equal(over.status, 1);
  assert.match(over.out, /더 돌지 않아요/);

  caseJson(dir);
  const f = review(dir, 'finish', 'review-case.json', { OTT_HOME: home });
  assert.equal(f.status, 0, f.out);
  assert.match(f.out, /통과하지 못해 사례를 남기지 않았어요/);
  assert.ok(!fs.existsSync(path.join(dir, 'cases')));
  assert.deepEqual(fs.readdirSync(home), []);
});

test('통과하면 확장 변형마다 사례(case.md 다섯 항목 + transform.js + 색인 한 줄)를 프로젝트 cases/와 전역 cases/에 남긴다', () => {
  const dir = builtProject({ ext: SAME });
  const home = ottHome();
  review(dir, 'start');
  assert.equal(review(dir, 'run').status, 0);
  // 사례 JSON 없이 끝내려 하면 무엇을 써야 하는지 알린다(아무것도 쓰지 않음)
  const need = review(dir, 'finish', { OTT_HOME: home });
  assert.equal(need.status, 1);
  assert.match(need.out, /ext\/same\.js/);
  assert.ok(!fs.existsSync(path.join(dir, 'cases')));

  caseJson(dir);
  const f = review(dir, 'finish', 'review-case.json', { OTT_HOME: home });
  assert.equal(f.status, 0, f.out);
  for (const base of [path.join(dir, 'cases'), path.join(home, 'cases')]) {
    assert.equal(fs.readFileSync(path.join(base, 'flat-top', 'transform.js'), 'utf8'), SAME);
    const md = fs.readFileSync(path.join(base, 'flat-top', 'case.md'), 'utf8');
    assert.match(md, /^---\nsymptom: 상판이 구간을 따라 늘어나면 안 됨\nfeatures: 상판, 평면\nsolution: 기본 결과를 그대로 돌려줌\ncaveats: 상판이 평면일 때만\ncontract: 1\n---\n/);
    assert.match(md, /시험용 사례\./);
    assert.equal(fs.readFileSync(path.join(base, 'INDEX.md'), 'utf8').split('\n').filter((l) => l.startsWith('- ')).join('\n'), '- flat-top: 상판을 그대로 두는 확장');
  }
  // 스킬 폴더에는 아무것도 쓰지 않았다
  for (const s of ['ott-review', 'ott-build']) {
    assert.deepEqual(filesUnder(path.join(skills(dir), s)).sort(), filesUnder(path.join(root, 'skills', s)).sort());
  }
  assert.ok(!fs.existsSync(path.join(dir, 'review-case.json')));

  // 같은 사례를 다시 남겨도 색인 줄이 늘지 않는다. 같은 이름의 다른 사례는 거절한다.
  review(dir, 'start');
  review(dir, 'run');
  caseJson(dir);
  assert.equal(review(dir, 'finish', 'review-case.json', { OTT_HOME: home }).status, 0);
  assert.equal(fs.readFileSync(path.join(home, 'cases', 'INDEX.md'), 'utf8').split('\n').filter((l) => l.startsWith('- ')).length, 1);
  fs.writeFileSync(path.join(home, 'cases', 'flat-top', 'transform.js'), '// 다른 상품의 사례\n');
  review(dir, 'start');
  review(dir, 'run');
  caseJson(dir);
  const clash = review(dir, 'finish', 'review-case.json', { OTT_HOME: home });
  assert.equal(clash.status, 1);
  assert.match(clash.out, /flat-top.*이미 있어요/);
});

test('config.json·spec.md·lib/model.js는 고치지 않는다: 리뷰 도중 바뀌면 검사를 거절하고, 끝까지 돌아도 그대로다', () => {
  const dir = builtProject({ ext: SAME });
  const cfg = read(dir, 'config.json');
  const md = withoutMarks(read(dir, 'spec.md'));
  const model = read(dir, 'lib/model.js');
  fs.writeFileSync(path.join(dir, 'ext', 'same.js'), LIFT);
  review(dir, 'start');
  review(dir, 'run');
  fs.writeFileSync(path.join(dir, 'ext', 'same.js'), SAME);
  review(dir, 'run');
  assert.equal(read(dir, 'config.json'), cfg);
  assert.equal(withoutMarks(read(dir, 'spec.md')), md);
  assert.equal(read(dir, 'lib/model.js'), model);

  const c = readJson(dir, 'config.json');
  c.sliders.height.max = 1200;
  writeJson(dir, 'config.json', c);
  const r = review(dir, 'run');
  assert.equal(r.status, 1);
  assert.match(r.out, /config\.json이 바뀌었어요.*ott-review는 config\.json을 고치지 않아요/);
});

test('start: config.json이 설정 블록과 다르면 고치지 않고 (어긋남: config.json이 블록과 다름)을 붙인다', () => {
  const dir = builtProject();
  const c = readJson(dir, 'config.json');
  c.sliders.height.max = 1200;
  writeJson(dir, 'config.json', c);
  const before = read(dir, 'config.json');
  const r = review(dir, 'start');
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /ott-build를 다시 부르면 블록으로 덮어써요/);
  assert.equal(read(dir, 'config.json'), before);
  const slider = items(dir).find((l) => l.includes('(height)'));
  assert.match(slider, /^- \[ \] .* \(어긋남: config\.json이 블록과 다름\)$/);
  assert.match(review(dir, 'run').out, /start/);
});

test('mismatch: spec.md 자체의 문제는 체크를 풀고 (어긋남: 이유)를 붙여 ott-plan으로 보낸다', () => {
  const dir = builtProject();
  review(dir, 'start');
  const r = review(dir, 'mismatch', '3', '확인할', '동작과', '범위가', '부딪힘');
  assert.equal(r.status, 0, r.out);
  assert.match(items(dir)[2], /^- \[ \] .* \(어긋남: 확인할 동작과 범위가 부딪힘\)$/);
  assert.match(r.out, /ott-plan/);
});

test('start: 고친 core/ 파일은 ott-setup의 원본으로 복원한다', () => {
  const dir = builtProject();
  const file = path.join(dir, 'core', 'engine.js');
  const original = fs.readFileSync(file, 'utf8');
  fs.appendFileSync(file, '\n// 고침\n');
  const r = review(dir, 'start');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /\[복원\] core\/engine\.js/);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.equal(ott('check', dir).status, 0);

  // 리뷰를 연 뒤 core/가 바뀌면 그 core/로 lib/를 다시 만들지 않고 검사를 거절한다
  fs.appendFileSync(file, '\n// 또 고침\n');
  const r2 = review(dir, 'run');
  assert.equal(r2.status, 1);
  assert.match(r2.out, /core\/가 리뷰를 연 뒤 바뀌었어요.*start를 다시/);
});

test('SKILL.md: 표준 앞머리와 모델 호출 금지, 끝에 다음 단계가 있다', () => {
  const src = path.join(root, 'skills', 'ott-review');
  const md = fs.readFileSync(path.join(src, 'SKILL.md'), 'utf8');
  for (const ref of md.matchAll(/\]\((references\/[^)]+)\)/g)) assert.ok(fs.existsSync(path.join(src, ref[1])), ref[1]);
  assert.match(md, /^---\nname: ott-review\ndescription: .+\ndisable-model-invocation: true\n---/);
  assert.match(md, /다음 단계: /);
});
