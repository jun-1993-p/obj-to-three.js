// ott-setup 스크립트: 프로젝트 안에 복사해 설치한 스킬 폴더에서 사용자가 하는 그대로 돌린다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { filesUnder, fixtures, root, sha, tmp } from './helpers.mjs';

const skillSrc = path.join(root, 'skills', 'ott-setup');
const chairObj = path.join(fixtures, 'chair', 'obj', 'test-chair.obj');

// 빈 프로젝트 폴더 + .claude/skills/ott-setup(복사 설치)
function newProject() {
  const dir = tmp('ott-setup-');
  fs.cpSync(skillSrc, path.join(dir, '.claude', 'skills', 'ott-setup'), { recursive: true });
  return dir;
}

const setup = (dir, ...args) => {
  const script = path.join(dir, '.claude', 'skills', 'ott-setup', 'scripts', 'setup.mjs');
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: dir });
  return { status: r.status, out: r.stdout + r.stderr };
};
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const exists = (dir, rel) => fs.existsSync(path.join(dir, rel));

test('빈 폴더에 설치하면 obj/·core/(+MANIFEST)·config.json·기록 문서·AGENTS.md 블록이 생기고 check가 돈다', () => {
  const dir = newProject();
  fs.mkdirSync(path.join(dir, 'obj'));
  fs.copyFileSync(chairObj, path.join(dir, 'obj', 'test-chair.obj'));

  const r = setup(dir, 'install', dir, '--obj', 'obj/test-chair.obj', '--item', 'test-chair');
  assert.equal(r.status, 0, r.out);

  assert.ok(exists(dir, 'core/ott.mjs'));
  assert.match(read(dir, 'core/MANIFEST'), /^[0-9a-f]{64} {2}ott\.mjs$/m);
  const cfg = JSON.parse(read(dir, 'config.json'));
  assert.deepEqual(cfg.item, { id: 'test-chair', name: 'test-chair' });
  assert.equal(cfg.model.obj, 'obj/test-chair.obj');
  assert.equal(cfg.model.hash, sha(chairObj));
  assert.deepEqual(cfg.parts, {});
  assert.match(read(dir, 'docs/agents/obj-configurator.md'), /obj\/test-chair\.obj/);
  const agents = read(dir, 'AGENTS.md');
  assert.match(agents, /^## OBJ 조절기 스킬$/m);
  assert.match(agents, /\.claude\/skills\/ott-setup\/SKILL\.md/);
  assert.match(read(dir, 'CLAUDE.md'), /@AGENTS\.md/);
  assert.match(read(dir, '.gitignore'), /^core\.bak\/$/m);
  // check는 돌고, 파츠가 비어 있어 ott-plan이 채울 오류를 그대로 보여 준다
  assert.match(r.out, /\[오류\] \/parts: OBJ의 파츠 '좌판'이 빠졌어요/);
});

test('스킬 안 core/ 사본이 저장소 core/와 같다(다르면 npm run skill)', () => {
  const a = filesUnder(path.join(root, 'core')).filter((f) => f !== 'MANIFEST').sort();
  const b = filesUnder(path.join(skillSrc, 'scripts', 'core')).sort();
  assert.deepEqual(b, a);
  for (const f of a) assert.equal(sha(path.join(skillSrc, 'scripts', 'core', f)), sha(path.join(root, 'core', f)), f);
});

test('Node 20 미만이면 설치 안내 문장, 20 이상이면 null', async () => {
  const { nodeProblem } = await import(pathToFileURL(path.join(skillSrc, 'scripts', 'node-check.mjs')).href);
  assert.match(nodeProblem('18.19.1'), /Node 20 이상.*18\.19\.1.*nodejs\.org/s);
  assert.equal(nodeProblem('20.0.0'), null);
  assert.equal(nodeProblem('22.11.0'), null);
});

test('이 스킬이 만들지 않은 core/·lib/·config.json이 있으면 덮어쓰지 않고 빈 폴더를 안내한다', () => {
  for (const foreign of ['core/ott.mjs', 'lib/index.html', 'config.json']) {
    const dir = newProject();
    fs.mkdirSync(path.join(dir, 'obj'));
    fs.copyFileSync(chairObj, path.join(dir, 'obj', 'test-chair.obj'));
    fs.mkdirSync(path.dirname(path.join(dir, foreign)), { recursive: true });
    fs.writeFileSync(path.join(dir, foreign), 'mine');
    const before = filesUnder(dir).sort();

    const r = setup(dir, 'install', dir, '--obj', 'obj/test-chair.obj', '--item', 'test-chair');
    assert.notEqual(r.status, 0, foreign);
    assert.match(r.out, /빈 폴더/, foreign);
    assert.deepEqual(filesUnder(dir).sort(), before, foreign);
    assert.equal(read(dir, foreign), 'mine');
  }
});

test('밖의 OBJ는 --copy면 obj/로 복사하고(원본 그대로), 아니면 그 경로를 config.json에 적는다', () => {
  const outside = path.join(tmp('ott-outside-'), 'Test Chair.obj');
  fs.copyFileSync(chairObj, outside);
  const original = fs.readFileSync(outside, 'utf8');

  const a = newProject();
  assert.equal(setup(a, 'install', a, '--obj', outside, '--item', 'test-chair', '--copy').status, 0);
  assert.equal(JSON.parse(read(a, 'config.json')).model.obj, 'obj/Test Chair.obj');
  assert.equal(read(a, 'obj/Test Chair.obj'), original);
  assert.equal(fs.readFileSync(outside, 'utf8'), original);

  const b = newProject();
  assert.equal(setup(b, 'install', b, '--obj', outside, '--item', 'test-chair').status, 0);
  assert.equal(JSON.parse(read(b, 'config.json')).model.obj, outside.split(path.sep).join('/'));
  assert.ok(exists(b, 'obj'));
});

test('OBJ가 없거나 물체ID에 쓸 수 없는 글자가 있으면 아무것도 만들지 않는다', () => {
  for (const args of [['--obj', 'obj/none.obj', '--item', 'x'], ['--obj', 'obj/test-chair.obj', '--item', 'Test Chair'], ['--obj', 'obj/test-chair.obj']]) {
    const dir = newProject();
    fs.mkdirSync(path.join(dir, 'obj'));
    fs.copyFileSync(chairObj, path.join(dir, 'obj', 'test-chair.obj'));
    const before = filesUnder(dir).sort();
    const r = setup(dir, 'install', dir, ...args);
    assert.notEqual(r.status, 0, args.join(' '));
    assert.deepEqual(filesUnder(dir).sort(), before, args.join(' '));
  }
});

// 셋업을 마치고 ott-plan·ott-build가 쓴 흔적(config.json의 파츠, spec.md, lib/)이 있는 프로젝트
function setUpProject() {
  const dir = newProject();
  fs.mkdirSync(path.join(dir, 'obj'));
  fs.copyFileSync(chairObj, path.join(dir, 'obj', 'test-chair.obj'));
  assert.equal(setup(dir, 'install', dir, '--obj', 'obj/test-chair.obj', '--item', 'test-chair').status, 0);
  const cfg = JSON.parse(read(dir, 'config.json'));
  cfg.parts = { 좌판: { role: '좌판' } };
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  fs.writeFileSync(path.join(dir, 'spec.md'), '# spec');
  fs.mkdirSync(path.join(dir, 'lib'));
  fs.writeFileSync(path.join(dir, 'lib', 'index.html'), 'built');
  return dir;
}
const snapshot = (dir) => Object.fromEntries(filesUnder(dir).sort().map((f) => [f, sha(path.join(dir, f))]));

test('셋업한 프로젝트에서 같은 OBJ로 다시 실행하면 설정·명세·결과를 건드리지 않는다', () => {
  const dir = setUpProject();
  const cfg = read(dir, 'config.json');
  const r = setup(dir, 'install', dir, '--obj', 'obj/test-chair.obj', '--item', 'test-chair');
  assert.equal(r.status, 0, r.out);
  assert.equal(read(dir, 'config.json'), cfg);
  assert.equal(read(dir, 'spec.md'), '# spec');
  assert.equal(read(dir, 'lib/index.html'), 'built');
  assert.equal(read(dir, 'AGENTS.md').match(/^## OBJ 조절기 스킬$/gm).length, 1);
});

test('OBJ가 바뀐 프로젝트에서 다시 실행하면 지워질 것을 경고하고, --reset 없이는 아무것도 안 바뀐다', () => {
  const dir = setUpProject();
  fs.appendFileSync(path.join(dir, 'obj', 'test-chair.obj'), '\nv 0 0 0\n');
  const before = snapshot(dir);

  const r = setup(dir, 'install', dir, '--obj', 'obj/test-chair.obj', '--item', 'test-chair');
  assert.notEqual(r.status, 0);
  assert.match(r.out, /OBJ가 바뀌었어요/);
  assert.match(r.out, /config\.json.*spec\.md.*lib\//s);
  assert.deepEqual(snapshot(dir), before);

  const ok = setup(dir, 'install', dir, '--obj', 'obj/test-chair.obj', '--item', 'test-chair', '--reset');
  assert.equal(ok.status, 0, ok.out);
  assert.ok(!exists(dir, 'spec.md') && !exists(dir, 'lib'));
  const cfg = JSON.parse(read(dir, 'config.json'));
  assert.deepEqual(cfg.parts, {});
  assert.equal(cfg.model.hash, sha(path.join(dir, 'obj', 'test-chair.obj')));
});

test('물체ID는 첫 구현(lib/ott-build.json) 전까지만 바꿀 수 있다', () => {
  const dir = setUpProject();
  assert.equal(setup(dir, 'install', dir, '--obj', 'obj/test-chair.obj', '--item', 'my-chair').status, 0);
  assert.equal(JSON.parse(read(dir, 'config.json')).item.id, 'my-chair');

  fs.writeFileSync(path.join(dir, 'lib', 'ott-build.json'), '{}');
  const before = snapshot(dir);
  const r = setup(dir, 'install', dir, '--obj', 'obj/test-chair.obj', '--item', 'other-chair');
  assert.notEqual(r.status, 0);
  assert.match(r.out, /물체ID/);
  assert.deepEqual(snapshot(dir), before);
});

// 스킬 쪽 core/를 바꿔 "스킬을 갱신한" 상황을 만든다
function updateSkill(dir) {
  const core = path.join(dir, '.claude', 'skills', 'ott-setup', 'scripts', 'core');
  fs.appendFileSync(path.join(core, 'obj.mjs'), '\n// 갱신\n');
  fs.writeFileSync(path.join(core, 'new.mjs'), '// 새 파일\n');
  fs.rmSync(path.join(core, 'analyze.mjs'));
}

test('update: core/가 같으면 아무것도 안 하고, 다르면 목록만 보여 주고 --yes 뒤에만 교체한다', () => {
  const dir = setUpProject();
  fs.mkdirSync(path.join(dir, 'ext'));
  fs.writeFileSync(path.join(dir, 'ext', 'a.mjs'), '// ext');
  const same = setup(dir, 'update', dir);
  assert.equal(same.status, 0);
  assert.match(same.out, /같아요/);

  updateSkill(dir);
  const before = snapshot(dir);
  const list = setup(dir, 'update', dir);
  assert.equal(list.status, 3);
  assert.match(list.out, /바뀜\s+obj\.mjs/);
  assert.match(list.out, /새 파일\s+new\.mjs/);
  assert.match(list.out, /없어짐\s+analyze\.mjs/);
  assert.deepEqual(snapshot(dir), before);

  const oldObj = read(dir, 'core/obj.mjs');
  const keep = Object.fromEntries(['config.json', 'spec.md', 'ext/a.mjs', 'obj/test-chair.obj'].map((f) => [f, read(dir, f)]));
  const r = setup(dir, 'update', dir, '--yes');
  assert.equal(r.status, 0, r.out);
  assert.match(read(dir, 'core/obj.mjs'), /\/\/ 갱신/);
  assert.ok(exists(dir, 'core/new.mjs') && !exists(dir, 'core/analyze.mjs'));
  assert.match(read(dir, 'core/MANIFEST'), / {2}new\.mjs$/m);
  assert.equal(read(dir, 'core.bak/obj.mjs'), oldObj);
  for (const [f, text] of Object.entries(keep)) assert.equal(read(dir, f), text, f);
  assert.match(r.out, /node core\/ott\.mjs check/);
});

test('update를 두 번 하면 core.bak/에는 바로 앞의 core/ 한 칸만 남는다', () => {
  const dir = setUpProject();
  updateSkill(dir);
  assert.equal(setup(dir, 'update', dir, '--yes').status, 0);
  const middle = read(dir, 'core/obj.mjs');
  fs.appendFileSync(path.join(dir, '.claude', 'skills', 'ott-setup', 'scripts', 'core', 'obj.mjs'), '// 또 갱신\n');
  assert.equal(setup(dir, 'update', dir, '--yes').status, 0);
  assert.equal(read(dir, 'core.bak/obj.mjs'), middle);
  assert.ok(exists(dir, 'core.bak/new.mjs'));
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('core')).sort(), ['core', 'core.bak']);
});

const inspect = (dir, env = {}) => {
  const script = path.join(dir, '.claude', 'skills', 'ott-setup', 'scripts', 'setup.mjs');
  const r = spawnSync(process.execPath, [script, 'inspect', dir], { encoding: 'utf8', env: { ...process.env, ...env } });
  return { status: r.status, out: r.stdout + r.stderr };
};

test('inspect: OBJ 목록과 물체ID 제안, 브라우저 없음 알림을 보여 주고 아무것도 쓰지 않는다', () => {
  const dir = newProject();
  fs.mkdirSync(path.join(dir, 'obj'));
  fs.copyFileSync(chairObj, path.join(dir, 'obj', 'Ostrich-Table.obj'));
  fs.copyFileSync(chairObj, path.join(dir, 'obj', '의자.obj'));
  fs.copyFileSync(chairObj, path.join(dir, 'loose.obj'));
  const before = snapshot(dir);

  const r = inspect(dir, { OTT_BROWSER: path.join(dir, 'no-browser.exe') });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Node .*괜찮아요/);
  assert.match(r.out, /헤드리스 브라우저.*없어요/);
  assert.match(r.out, /obj\/Ostrich-Table\.obj.*물체ID 제안: ostrich-table/);
  assert.match(r.out, /obj\/의자\.obj.*영문 이름/);
  assert.match(r.out, /loose\.obj.*obj\/ 밖/);
  assert.match(r.out, /OBJ가 3개/);
  assert.match(r.out, /새 프로젝트/);
  assert.deepEqual(snapshot(dir), before);
});

test('inspect: 셋업한 프로젝트에서 OBJ가 바뀌었는지와 core/ 차이를 알린다', () => {
  const dir = setUpProject();
  fs.appendFileSync(path.join(dir, 'obj', 'test-chair.obj'), '\nv 0 0 0\n');
  updateSkill(dir);
  const r = inspect(dir);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /ott-setup이 셋업한 프로젝트/);
  assert.match(r.out, /OBJ가 바뀌었어요/);
  assert.match(r.out, /core\/.*3개 파일/);
});

test('SKILL.md는 name·description이 있고 사용자가 부를 때만 쓰인다', () => {
  const md = fs.readFileSync(path.join(skillSrc, 'SKILL.md'), 'utf8');
  const front = /^---\n([\s\S]*?)\n---\n/.exec(md)?.[1] ?? '';
  assert.match(front, /^name: ott-setup$/m);
  assert.match(front, /^description: .*부를 때만/m);
  assert.match(front, /^disable-model-invocation: true$/m);
});

test('CRLF로 된 AGENTS.md에서도 다시 실행하면 블록이 하나만 남는다', () => {
  const dir = newProject();
  fs.mkdirSync(path.join(dir, 'obj'));
  fs.copyFileSync(chairObj, path.join(dir, 'obj', 'test-chair.obj'));
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# 내 프로젝트\r\n\r\n## 다른 절\r\n내용\r\n');
  const args = ['install', dir, '--obj', 'obj/test-chair.obj', '--item', 'test-chair'];
  assert.equal(setup(dir, ...args).status, 0);
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), read(dir, 'AGENTS.md').replace(/\r?\n/g, '\r\n'));
  assert.equal(setup(dir, ...args).status, 0);
  const text = read(dir, 'AGENTS.md');
  assert.equal(text.match(/^## OBJ 조절기 스킬\r?$/gm).length, 1);
  assert.match(text, /## 다른 절\r?\n내용/);
});

test('같은 내용의 OBJ를 다른 경로로 다시 셋업하면 지우지 않고 경로만 고친다', () => {
  const dir = setUpProject();
  const outside = path.join(tmp('ott-outside-'), 'chair.obj');
  fs.copyFileSync(chairObj, outside);
  const r = setup(dir, 'install', dir, '--obj', outside, '--item', 'test-chair');
  assert.equal(r.status, 0, r.out);
  assert.equal(read(dir, 'spec.md'), '# spec');
  const cfg = JSON.parse(read(dir, 'config.json'));
  assert.equal(cfg.model.obj, outside.split(path.sep).join('/'));
  assert.deepEqual(cfg.parts, { 좌판: { role: '좌판' } });
});

test('셋업한 프로젝트의 config.json을 읽을 수 없으면 그렇게 알리고 --reset 없이는 안 바꾼다', () => {
  const dir = setUpProject();
  fs.writeFileSync(path.join(dir, 'config.json'), '{ broken');
  const before = snapshot(dir);
  const r = setup(dir, 'install', dir, '--obj', 'obj/test-chair.obj', '--item', 'test-chair');
  assert.equal(r.status, 3);
  assert.match(r.out, /config\.json을 읽을 수 없어요/);
  assert.doesNotMatch(r.out, /OBJ가 바뀌었어요/);
  assert.deepEqual(snapshot(dir), before);
});

test('--copy할 때 obj/에 이름이 같고 내용이 다른 MTL이 있으면 아무것도 만들지 않는다', () => {
  const src = tmp('ott-outside-');
  fs.writeFileSync(path.join(src, 'c.obj'), 'mtllib c.mtl\n' + fs.readFileSync(chairObj, 'utf8'));
  fs.writeFileSync(path.join(src, 'c.mtl'), 'newmtl a\n');
  const dir = newProject();
  fs.mkdirSync(path.join(dir, 'obj'));
  fs.writeFileSync(path.join(dir, 'obj', 'c.mtl'), 'newmtl other\n');
  const before = snapshot(dir);
  const r = setup(dir, 'install', dir, '--obj', path.join(src, 'c.obj'), '--item', 'c', '--copy');
  assert.equal(r.status, 1);
  assert.match(r.out, /c\.mtl/);
  assert.deepEqual(snapshot(dir), before);
});

test('모르는 옵션은 아무것도 하지 않고 사용법으로 멈춘다', () => {
  const dir = setUpProject();
  updateSkill(dir);
  const before = snapshot(dir);
  const r = setup(dir, 'update', dir, '--yse');
  assert.equal(r.status, 2);
  assert.match(r.out, /--yse/);
  assert.deepEqual(snapshot(dir), before);
});
