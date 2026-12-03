// 분해 배치(core/engine.mjs의 explodeLayout) 시험. 브라우저 뷰어도 같은 함수를 쓴다.
// 입력은 파츠마다 y가 위인 좌표의 상자 크기 [x, y, z], 출력은 바닥(y=0)에 눕힌 자리다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseObj } from '../core/obj.mjs';
import { explodeLayout } from '../core/engine.mjs';
import { fixtures } from './helpers.mjs';

// 합성 모델(위 축 z)의 파츠 상자 크기를 y가 위인 [x, y, z]로
function partSizes(fixture) {
  const cfg = JSON.parse(fs.readFileSync(path.join(fixtures, fixture, 'config.json'), 'utf8'));
  assert.equal(cfg.model.up, 'z');
  const model = parseObj(fs.readFileSync(path.join(fixtures, fixture, cfg.model.obj), 'utf8'));
  return model.parts.map((p) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.positions.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], p.positions[i]);
      hi[i % 3] = Math.max(hi[i % 3], p.positions[i]);
    }
    const s = hi.map((h, a) => h - lo[a]);
    return [s[0], s[2], s[1]];
  });
}

// 쿼터니언 [x, y, z, w]로 벡터를 돌린다(배치 함수와 따로 쓴 계산)
function rotate([x, y, z, w], v) {
  const m = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
  return m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
}

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

function checkLayout(fixture, sizes) {
  const { items } = explodeLayout(sizes);
  assert.equal(items.length, sizes.length);
  items.forEach((it, i) => {
    // 돌린 원래 상자가 보고한 크기와 같다(축만 바뀐다)
    const turned = rotate(it.turn, sizes[i]).map(Math.abs);
    turned.forEach((v, a) => assert.ok(near(v, it.size[a], 1e-6), `${fixture} 파츠 ${i} 축 ${a}: ${v} ≠ ${it.size[a]}`));
    // 가장 얇은 쪽이 위를 본다, 긴 쪽이 가로(x)
    assert.ok(near(it.size[1], Math.min(...sizes[i])), `${fixture} 파츠 ${i}가 납작하지 않아요`);
    assert.ok(it.size[0] >= it.size[2]);
    // 바닥에 놓인다
    assert.ok(near(it.at[1] - it.size[1] / 2, 0));
  });
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const [p, q] = [items[i], items[j]];
      const apart = [0, 2].some((a) => Math.abs(p.at[a] - q.at[a]) >= (p.size[a] + q.size[a]) / 2);
      assert.ok(apart, `${fixture}: 파츠 ${i}와 ${j}의 상자가 겹쳐요`);
    }
  }
}

for (const fixture of ['sized-table', 'chair', 'table']) {
  test(`${fixture}: 파츠마다 가장 납작하게 눕혀 바닥에 겹치지 않게 늘어놓는다`, () => checkLayout(fixture, partSizes(fixture)));
}

// 가장 얇은 축이 x·y·z인 판, 세운 판, 정육면체, 같은 크기 여럿, 아주 긴 막대
const MIXED = [[2, 50, 30], [40, 60, 3], [80, 2, 20], [10, 10, 10], [10, 10, 10], [5, 5, 300], [30, 30, 1], [1, 30, 30], [0, 4, 4]];

test('어느 축이 가장 얇아도 눕히고, 같은 크기 파츠도 겹치지 않는다', () => checkLayout('mixed', MIXED));

test('같은 입력에 같은 배치가 나온다', () => {
  assert.deepEqual(explodeLayout(MIXED), explodeLayout(MIXED.map((s) => s.slice())));
  const sizes = partSizes('chair');
  assert.deepEqual(explodeLayout(sizes), explodeLayout(sizes));
});

test('세운 판은 눕히고 이미 누운 판은 그대로 둔다', () => {
  const [standing, lying] = explodeLayout([[40, 60, 3], [60, 3, 40]]).items;
  assert.deepEqual(standing.size.map((v) => Math.round(v * 1e9) / 1e9), [60, 3, 40]);
  assert.deepEqual(lying.turn, [0, 0, 0, 1]);
  assert.deepEqual(lying.size, [60, 3, 40]);
});
