// 파서를 three.js OBJLoader(시험 기준)와 대조한다. OBJLoader는 시험에만 쓰고 고정 코드는 의존하지 않는다.
// `npm install`(devDependencies의 three)이 없으면 대조 시험만 건너뛴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseObj } from '../core/obj.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureObjs = ['table/obj/test-table.obj', 'chair/obj/test-chair.obj'].map((p) => path.join(here, 'fixtures', p));

let OBJLoader = null;
try {
  ({ OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js'));
} catch {
  // 설치 안 됨: 아래 대조 시험은 건너뛴다
}
const skip = OBJLoader ? false : 'three가 설치돼 있지 않아요(npm install 필요)';

// OBJLoader 결과를 이름별로 합친 {name: Float32 좌표들}로 바꾼다(같은 이름은 합침).
function loaderGroups(text) {
  const root = new OBJLoader().parse(text);
  const out = new Map();
  for (const mesh of root.children) {
    if (!mesh.geometry) continue;
    const pos = mesh.geometry.getAttribute('position').array;
    out.set(mesh.name, [...(out.get(mesh.name) ?? []), ...pos]);
  }
  return out;
}

function assertSame(text) {
  const mine = parseObj(text).parts;
  const theirs = loaderGroups(text);
  assert.deepEqual(mine.map((p) => p.name), [...theirs.keys()], '그룹 수·이름·순서');
  for (const p of mine) {
    const ref = theirs.get(p.name);
    assert.equal(p.positions.length, ref.length, `${p.name}: 꼭짓점 수`);
    let maxDiff = 0;
    for (let i = 0; i < ref.length; i++) maxDiff = Math.max(maxDiff, Math.abs(p.positions[i] - ref[i]));
    assert.ok(maxDiff < 1e-5, `${p.name}: 좌표 차이 ${maxDiff}`); // Float32 반올림 수준
  }
}

for (const file of fixtureObjs) {
  test(`OBJLoader와 같다: ${path.basename(file)}`, { skip }, () => {
    assertSame(fs.readFileSync(file, 'utf8'));
  });
}

test('OBJLoader와 같다: 같은 이름 그룹 합침 + 음수 인덱스 + 5각형', { skip }, () => {
  assertSame(
    [
      'v 0 0 0', 'v 1 0 0', 'v 1 1 0', 'v 0 1 0', 'v 0.5 1.5 0',
      'g A', 'f 1 2 3 4 5',
      'g B', 'f 1 2 3',
      'g A', 'usemtl m2', 'f -3 -2 -1',
    ].join('\n'),
  );
});

test('OBJLoader와 같다: 공백 있는 이름, CRLF, `\\` 줄 이음', { skip }, () => {
  assertSame('v 0 0 0\r\nv 1 0 0\r\nv 1 1 0\r\nv 0 1 0\r\ng left leg 1\r\nf 1 2 \\\r\n 3 4\r\n'.replace(/\\\r\n/, '\\\n'));
});

// ---- OBJLoader 없이도 도는 시험 ----

test('4각형 이상 면은 첫 꼭짓점 기준 부채꼴 삼각형으로 쪼갠다', () => {
  const { parts } = parseObj('v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0 2 0\ng A\nf 1 2 3 4 5\n');
  assert.deepEqual(parts[0].positions, [
    0, 0, 0, 1, 0, 0, 1, 1, 0,
    0, 0, 0, 1, 1, 0, 0, 1, 0,
    0, 0, 0, 0, 1, 0, 0, 2, 0,
  ]);
});

test('같은 이름 그룹은 하나로 합치고 처음 나온 순서를 지킨다', () => {
  const { parts } = parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\ng A\nf 1 2 3\ng B\nf 1 2 3\ng A\nf 3 2 1\n');
  assert.deepEqual(parts.map((p) => [p.name, p.positions.length / 3]), [['A', 6], ['B', 3]]);
});

test('음수 인덱스는 그 줄까지 나온 꼭짓점 기준이다', () => {
  const { parts } = parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\ng A\nf -3 -2 -1\nv 9 9 9\nf -1 -2 -3\n');
  assert.deepEqual(parts[0].positions, [0, 0, 0, 1, 0, 0, 0, 1, 0, 9, 9, 9, 0, 1, 0, 1, 0, 0]);
});

test('보강: 범위 밖 인덱스와 g 앞의 면은 예외 없이 읽는다', () => {
  const r = parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\ng A\nf 1 2 99\nf 1 2 3\n');
  assert.deepEqual(r.parts.map((p) => p.name), ['', 'A']);
  assert.equal(r.parts[1].positions.length, 9);
  assert.equal(r.warnings.length, 1);
});
