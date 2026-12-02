// 예외적인 OBJ(이름 없는 그룹, 그룹 0개, 한 덩이로 합쳐진 모델, 단위 미정, 면 없음)가 정해진 알림/오류로 나온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import { parseObj } from '../core/obj.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirOf = (name) => path.join(root, 'tests', 'fixtures', 'irregular', name);
const check = (name) => {
  const r = spawnSync(process.execPath, [path.join(root, 'core', 'ott.mjs'), 'check', dirOf(name)], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout, found: r.stdout.split('\n').filter((l) => l.startsWith('[')) };
};

test('이름 없는 그룹의 면은 파츠가 되지 않고 [알림]', () => {
  const r = check('unnamed-group');
  assert.equal(r.status, 0, r.out);
  assert.ok(r.found.some((l) => l.startsWith('[알림] /parts: OBJ에 이름 없는 그룹')));
  assert.ok(!r.found.some((l) => l.startsWith('[오류]')));
  const m = parseObj(fs.readFileSync(path.join(dirOf('unnamed-group'), 'obj', 'unnamed-group.obj'), 'utf8'));
  assert.deepEqual(m.parts.map((p) => p.name), ['', '상자']);
});

test('그룹 0개 + 면 묶음 2개: 조각 후보가 결정적으로 나오고 모두 미정', () => {
  const text = fs.readFileSync(path.join(dirOf('no-group-two-pieces'), 'obj', 'no-group-two-pieces.obj'), 'utf8');
  const a = parseObj(text);
  assert.deepEqual(a.parts.map((p) => p.name), ['조각 1', '조각 2']);
  assert.ok(a.parts.every((p) => p.candidate));
  assert.deepEqual(parseObj(text), a);
  const r = check('no-group-two-pieces');
  assert.equal(r.status, 0, r.out);
  assert.equal(r.found.filter((l) => l.includes('미정이에요') && l.startsWith('[알림] /parts/조각')).length, 2);
});

test('그룹 0개 + 면 묶음 1개: 파츠 하나, 쓸 수 없는 기능 [알림], 쪼개지 않음', () => {
  const r = check('no-group-one-piece');
  assert.equal(r.status, 0, r.out);
  assert.ok(r.found.some((l) => l.startsWith('[알림] /parts: 파츠가') && l.includes('분해 보기') && l.includes('자동으로 쪼개지 않아요')));
});

test('그룹이 하나뿐이면 파츠 하나로 처리하고 [알림]', () => {
  const r = check('single-group');
  assert.equal(r.status, 0, r.out);
  assert.equal(r.found.length, 1);
  assert.ok(r.found[0].includes("'몸통' 하나뿐") && r.found[0].includes('파츠별 두께 하한'));
});

test('단위가 미정이면 [알림]이고 좌표는 변환되지 않는다', () => {
  const r = check('no-unit');
  assert.equal(r.status, 0, r.out);
  assert.ok(r.found.some((l) => l.startsWith('[알림] /model/unit: 단위가 미정이에요')));
  assert.ok(!r.found.some((l) => l.includes('어긋나요'))); // box는 OBJ 원래 값 그대로 맞는다
});

test('면이 하나도 없으면 [오류]로 멈춘다', () => {
  const r = check('no-faces');
  assert.equal(r.status, 1);
  assert.ok(r.found.includes('[오류] /model/obj: OBJ에 면이 하나도 없어요. 면이 있는 OBJ를 쓰세요.'));
});

test('단위가 null이어도, 필드가 없어도 같은 [알림]', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-'));
  fs.cpSync(dirOf('no-unit'), dir, { recursive: true });
  const cfgPath = path.join(dir, 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  assert.equal(cfg.model.unit, null);
  delete cfg.model.unit;
  fs.writeFileSync(cfgPath, JSON.stringify(cfg));
  const r = spawnSync(process.execPath, [path.join(root, 'core', 'ott.mjs'), 'check', dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  assert.ok(r.stdout.includes('[알림] /model/unit: 단위가 미정이에요'));
});

test('덩어리 1개 후보는 알림이 겹치지 않는다(파츠 하나 알림만)', () => {
  const r = check('no-group-one-piece');
  assert.equal(r.found.length, 1, r.out);
});

test('이름 있는 그룹 하나 + 이름 없는 그룹: 이름 없는 면은 파츠가 아니고 두 알림이 모두 나온다', () => {
  const r = check('unnamed-group');
  assert.ok(r.found.some((l) => l.includes('이름 없는 그룹')));
  assert.ok(r.found.some((l) => l.includes("'상자' 하나뿐")));
});

test('이름 있는 그룹의 면이 0개면 이름 없는 면만 조각 후보로 나온다', () => {
  const m = parseObj('g 빈것\nv 0 0 0\nv 1 0 0\nv 0 1 0\ng\nf 1 2 3\n');
  assert.deepEqual(m.parts.map((p) => p.name), ['조각 1']);
});
