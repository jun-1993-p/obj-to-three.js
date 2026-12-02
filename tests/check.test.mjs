// `node core/ott.mjs check`를 통해서만 보는 시험: 출력 문장과 종료 상태.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ott = path.join(root, 'core', 'ott.mjs');
const fixtures = path.join(root, 'tests', 'fixtures');

const check = (dir) => {
  const r = spawnSync(process.execPath, [ott, 'check', dir], { encoding: 'utf8' });
  return { status: r.status, lines: r.stdout.split('\n').filter(Boolean), out: r.stdout, err: r.stderr };
};

// 정상 쌍을 임시 폴더에 복사하고 고치는 함수를 적용한다.
function project(fixture, edit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-'));
  fs.cpSync(path.join(fixtures, fixture), dir, { recursive: true });
  const cfgPath = path.join(dir, 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const objPath = path.join(dir, cfg.model.obj);
  const ctx = {
    cfg,
    obj: fs.readFileSync(objPath, 'utf8'),
  };
  edit?.(ctx);
  fs.writeFileSync(cfgPath, JSON.stringify(ctx.cfg, null, 2));
  fs.writeFileSync(objPath, ctx.obj);
  return dir;
}

const findings = (r) => r.lines.filter((l) => l.startsWith('['));

for (const name of ['table', 'chair']) {
  test(`정상 쌍(${name})은 오류 0개이고 종료 상태 0`, () => {
    const r = check(path.join(fixtures, name));
    assert.deepEqual(findings(r), []);
    assert.match(r.out, /오류 0개/);
    assert.equal(r.status, 0);
  });
}

test('필수 항목이 빠지면 경로가 적힌 [오류]', () => {
  const dir = project('table', ({ cfg }) => { delete cfg.item; delete cfg.parts; });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.ok(r.lines.includes('[오류] /item: 필수 항목이 없어요. 추가하세요.'));
  assert.ok(r.lines.includes('[오류] /parts: 필수 항목이 없어요. 추가하세요.'));
});

test('파츠 이름이 OBJ와 다르면 양쪽 모두 경로가 적힌 [오류]', () => {
  const dir = project('table', ({ cfg }) => {
    cfg.parts['다리 9'] = cfg.parts['다리 4'];
    delete cfg.parts['다리 4'];
  });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.ok(findings(r).some((l) => l.startsWith("[오류] /parts: OBJ의 파츠 '다리 4'이 빠졌어요")));
  assert.ok(findings(r).some((l) => l.startsWith("[오류] /parts/다리 9: OBJ에 '다리 9'이 없어요")));
});

test('바운딩박스가 OBJ와 어긋나면 고칠 값을 알려 준다', () => {
  const dir = project('table', ({ cfg }) => { cfg.parts['상판'].box[1][0] = 50; });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.ok(findings(r).some((l) => l.startsWith('[오류] /parts/상판/box: OBJ와 어긋나요. [[-45,-30,67],[45,30,70]]로 적으세요')));
});

test('역할 이름이 겹치면 [오류]', () => {
  const dir = project('table', ({ cfg }) => { cfg.parts['다리 2'].role = cfg.parts['다리 1'].role; });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.ok(findings(r).some((l) => l.startsWith('[오류] /parts/다리 2/role:')));
});

test('marks가 없는 경로를 가리키면 [오류], 있는 경로면 통과', () => {
  const bad = check(project('table', ({ cfg }) => { cfg.marks = { '/parts/없는 파츠/role': { open: '이유' } }; }));
  assert.equal(bad.status, 1);
  assert.ok(findings(bad).some((l) => l.startsWith('[오류] /marks/~1parts~1없는 파츠~1role: 가리키는 항목')));

  const good = check(project('table', ({ cfg }) => { cfg.marks = { '/parts/상판/role': { user: '상판으로 확정' } }; }));
  assert.deepEqual(findings(good), []);
  assert.equal(good.status, 0);
});

test('config.json이 없거나 JSON이 아니면 [오류]로 멈춘다', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-'));
  assert.equal(check(empty).status, 1);
  assert.match(check(empty).out, /\[오류\] \/: config\.json: 파일이 없어요/);

  fs.writeFileSync(path.join(empty, 'config.json'), '{ 깨진');
  assert.match(check(empty).out, /\[오류\] \/: config\.json: JSON으로 읽을 수 없어요/);
});

test('OBJ 파일이 없으면 [오류]', () => {
  const dir = project('table', ({ cfg }) => { cfg.model.obj = 'obj/없음.obj'; });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] \/model\/obj: OBJ 'obj\/없음\.obj'를 읽을 수 없어요/);
});

// ---- 파서 보강 3건: 예외 없이 읽히고 설정과 맞는다 ----

test('보강1: g보다 앞의 면은 예외 없이 읽히고 [알림]만 낸다', () => {
  const dir = project('table');
  const base = fs.readFileSync(path.join(fixtures, 'table', 'obj', 'test-table.obj'), 'utf8');
  // 맨 앞에 꼭짓점 3개와 그룹 없는 면을 두고, 뒤 면 번호를 3씩 민다
  const shifted = base.replace(/^f (.*)$/gm, (_, nums) => 'f ' + nums.split(' ').map((n) => +n + 3).join(' '));
  fs.writeFileSync(path.join(dir, 'obj', 'test-table.obj'), 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n' + shifted);
  const r = check(dir);
  assert.equal(r.status, 0, r.out);
  assert.ok(findings(r).every((l) => l.startsWith('[알림]')));
  assert.ok(findings(r).some((l) => l.includes('이름 없는 그룹')));
});

test('보강2: `\\` 줄 이음으로 이어진 면을 읽는다', () => {
  const dir = project('table');
  const base = fs.readFileSync(path.join(fixtures, 'table', 'obj', 'test-table.obj'), 'utf8');
  fs.writeFileSync(path.join(dir, 'obj', 'test-table.obj'), base.replace(/^f (\d+) (\d+) (\d+) (\d+)$/gm, 'f $1 $2 \\\n  $3 $4'));
  const r = check(dir);
  assert.deepEqual(findings(r), []);
  assert.equal(r.status, 0);
});

test('보강3: 범위 밖 꼭짓점 번호는 예외 없이 그 면만 건너뛰고 [알림]', () => {
  const dir = project('table');
  const base = fs.readFileSync(path.join(fixtures, 'table', 'obj', 'test-table.obj'), 'utf8');
  fs.writeFileSync(path.join(dir, 'obj', 'test-table.obj'), base + 'f 1 2 9999\nf -9999 1 2\n');
  const r = check(dir);
  assert.equal(r.status, 0, r.out);
  assert.ok(findings(r).some((l) => l === '[알림] /model/obj: 범위 밖 꼭짓점 번호나 3개 미만 꼭짓점 때문에 읽지 못한 면이 2개 있어요.'));
});

// ---- 같은 이름 합침, 음수 인덱스 ----

test('같은 이름 그룹은 하나의 파츠로 합쳐져 바운딩박스가 둘을 아우른다', () => {
  const dir = project('table', ({ cfg }) => { cfg.parts['다리 1'].box = [[-45, -30, 0], [-39, -20, 67]]; });
  const base = fs.readFileSync(path.join(fixtures, 'table', 'obj', 'test-table.obj'), 'utf8');
  // 다리 1 뒤에 같은 이름 그룹이 다시 나온다(y를 -24 → -20까지 늘리는 상자)
  const extra = 'g 다리 1\nv -45 -24 0\nv -39 -24 0\nv -39 -20 0\nf -3 -2 -1\n';
  fs.writeFileSync(path.join(dir, 'obj', 'test-table.obj'), base + extra);
  const r = check(dir);
  assert.deepEqual(findings(r), []);
  assert.equal(r.status, 0);
});

test('음수 인덱스는 지금까지 나온 꼭짓점 기준으로 읽는다', () => {
  const dir = project('table');
  const base = fs.readFileSync(path.join(fixtures, 'table', 'obj', 'test-table.obj'), 'utf8');
  // 상판 상자를 음수 인덱스로 다시 쓴다: 첫 상자 꼭짓점 8개를 지우고 새로 만든다
  const lines = base.split('\n');
  const i0 = lines.findIndex((l) => l === 'g 상판');
  const fEnd = lines.findIndex((l, i) => i > i0 && l.startsWith('g '));
  const box = [[-45, -30, 67], [45, 30, 70]];
  const v = [];
  for (const z of [box[0][2], box[1][2]]) for (const [x, y] of [[-45, -30], [45, -30], [45, 30], [-45, 30]]) v.push(`v ${x} ${y} ${z}`);
  // 음수 인덱스는 파일 끝(다리들 뒤)에서 센다. 이 파일에서 그룹 순서를 바꿔 상판을 마지막에 둔다.
  const withoutTop = [...lines.slice(0, i0), ...lines.slice(fEnd)];
  const maxV = withoutTop.filter((l) => l.startsWith('v ')).length;
  // 다리의 면 번호는 상판 꼭짓점 8개가 앞에 있었으므로 8씩 당긴다
  const shifted = withoutTop.map((l) => (l.startsWith('f ') ? 'f ' + l.slice(2).split(' ').map((n) => +n - 8).join(' ') : l));
  assert.equal(maxV, 32);
  const top = ['g 상판', ...v, 'f -8 -7 -6 -5', 'f -4 -3 -2 -1', 'f -8 -7 -3 -4', 'f -7 -6 -2 -3', 'f -6 -5 -1 -2', 'f -5 -8 -4 -1'];
  fs.writeFileSync(path.join(dir, 'obj', 'test-table.obj'), [...shifted, ...top].join('\n') + '\n');
  const r = check(dir);
  assert.deepEqual(findings(r), []);
  assert.equal(r.status, 0);
});
