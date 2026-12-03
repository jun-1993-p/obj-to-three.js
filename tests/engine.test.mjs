// 엔진(core/engine.mjs) 시험. 브라우저도 같은 모듈을 쓰므로 공개 함수(solve, dimensions, deform)만 본다.
// 기대값은 합성 탁자의 손으로 계산한 치수다. 원본: 폭 900, 깊이 600, 높이 700, 상판 두께 30, 에이프런 780(mm).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseObj } from '../core/obj.mjs';
import { solve, dimensions, deform } from '../core/engine.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'sized-table');
const config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
const model = parseObj(fs.readFileSync(path.join(dir, config.model.obj), 'utf8'));

const near = (got, want, msg) => {
  for (const k of Object.keys(want)) assert.ok(Math.abs(got[k] - want[k]) < 1e-6, `${msg ?? ''} ${k}: ${got[k]} ≠ ${want[k]}`);
};
const dims = (values) => {
  const { amounts, ok } = solve(config, values);
  assert.ok(ok);
  return dimensions(config, amounts);
};

test('값을 안 주면 원본 치수 그대로', () => {
  const d = dims({});
  near(d.sliders, { width: 900, height: 700, top: 30 });
  near(d.follows, { apron: 780 });
});

test('폭 슬라이더를 바꾸면 폭만 그 값이 되고 높이·두께는 유지된다', () => {
  near(dims({ width: 1200 }).sliders, { width: 1200, height: 700, top: 30 });
});

test('상판 두께 구간이 높이 치수 안에 있어도 함께 풀어 정한 높이를 지킨다', () => {
  near(dims({ top: 50 }).sliders, { width: 900, height: 700, top: 50 });
  near(dims({ top: 50, height: 800 }).sliders, { width: 900, height: 800, top: 50 });
});

test('연동 슬라이더: 폭을 바꾸면 깊이가 같은 비율로 바뀐다', () => {
  const { amounts } = solve(config, { width: 1200 });
  // 폭 900 → 1200(+300mm = 30cm), 깊이 600 → 800(+20cm)
  near(amounts, { width: 30, depth: 20, height: 0, top: 0 });
});

test('따라 바뀌는 치수: 에이프런 길이가 폭을 따라간다', () => {
  near(dims({ width: 1200 }).follows, { apron: 1080 });
  near(dims({ height: 600, top: 40 }).follows, { apron: 780 });
});

test('변형된 파츠: 다리는 바닥에 남고 상판 윗면은 정한 높이에 온다', () => {
  const { parts } = deform(config, model, { width: 1200, height: 800, top: 50 });
  const box = (name) => {
    const p = parts.find((q) => q.name === name).positions;
    const zs = p.filter((_, i) => i % 3 === 2);
    const xs = p.filter((_, i) => i % 3 === 0);
    return { xmin: Math.min(...xs), xmax: Math.max(...xs), zmin: Math.min(...zs), zmax: Math.max(...zs) };
  };
  near(box('상판'), { xmin: -60, xmax: 60, zmin: 75, zmax: 80 });
  near(box('다리 1'), { xmin: -60, xmax: -54, zmin: 0, zmax: 75 });
  near(box('에이프런 1'), { xmin: -54, xmax: 54, zmin: 68, zmax: 75 });
});

// ---- 꼭짓점 단위: 구간 안은 선형, 밖은 위치만 따라감 ----

// x 위의 점들로 된 막대 파츠 하나(모든 점의 y, z는 0)
const rod = (xs) => ({ parts: [{ name: '막대', positions: xs.flatMap((x) => [x, 0, 0]) }] });
const xsOf = (r) => r.parts[0].positions.filter((_, i) => i % 3 === 0);
const single = (band) => ({
  model: { unit: 'mm' },
  bands: { b: { axis: 'x', grow: 'g', label: '시험', ...band } },
  sliders: { s: { label: '길이', measure: { axis: 'x', from: -10, to: 10 }, adjust: 'g' } },
});

test('after: 구간 안은 선형으로 늘고, 앞은 그대로, 뒤는 늘어난 만큼 옮겨진다', () => {
  const r = deform(single({ range: [0, 4], moves: 'after' }), rod([-10, -1, 0, 1, 2, 4, 5, 10]), { s: 24 });
  // 20 → 24: 구간 [0,4]가 4 → 8로 늘어난다
  assert.deepEqual(xsOf(r), [-10, -1, 0, 2, 4, 8, 9, 14]);
});

test('before: 구간 앞쪽이 밀려난다', () => {
  const r = deform(single({ range: [0, 4], moves: 'before' }), rod([-10, 0, 2, 4, 10]), { s: 24 });
  assert.deepEqual(xsOf(r), [-14, -4, 0, 4, 10]);
});

test('both: 양쪽이 반씩 밀려난다', () => {
  const r = deform(single({ range: [-2, 2], moves: 'both' }), rod([-10, -2, -1, 0, 1, 2, 10]), { s: 24 });
  assert.deepEqual(xsOf(r), [-12, -4, -2, 0, 2, 4, 12]);
});

test('폭 0 구간: 그 위치 너머가 통째로 옮겨지고 앞은 그대로다', () => {
  const r = deform(single({ range: [0, 0], moves: 'after' }), rod([-10, -1, 1, 10]), { s: 24 });
  assert.deepEqual(xsOf(r), [-10, -1, 5, 14]);
});

test('같은 grow 이름의 구간은 같은 양만큼 늘어난다', () => {
  const cfg = {
    model: { unit: 'mm' },
    bands: {
      left: { axis: 'x', range: [-8, -6], grow: 'g', moves: 'before', label: '왼쪽' },
      right: { axis: 'x', range: [6, 8], grow: 'g', moves: 'after', label: '오른쪽' },
    },
    sliders: { s: { label: '길이', measure: { axis: 'x', from: -10, to: 10 }, adjust: 'g' } },
  };
  // 20 → 26: 양쪽 구간이 3씩
  const r = deform(cfg, rod([-10, -7, 0, 7, 10]), { s: 26 });
  assert.deepEqual(xsOf(r), [-13, -8.5, 0, 8.5, 13]);
});

test('같은 치수를 두 슬라이더가 정하면 풀 수 없다고 알린다', () => {
  const cfg = {
    model: { unit: 'mm' },
    bands: {
      a: { axis: 'x', range: [-4, -2], grow: 'a', moves: 'before', label: 'a' },
      b: { axis: 'x', range: [2, 4], grow: 'b', moves: 'after', label: 'b' },
    },
    sliders: {
      s: { label: '길이', measure: { axis: 'x', from: -10, to: 10 }, adjust: 'a' },
      t: { label: '같은 길이', measure: { axis: 'x', from: -10, to: 10 }, adjust: 'b' },
    },
  };
  assert.equal(solve(cfg, { s: 30 }).ok, false);
});

test('단위가 미정이면 mm 값을 풀지 않고 멈춘다', () => {
  const cfg = { ...single({ range: [0, 4], moves: 'after' }), model: { unit: null } };
  assert.throws(() => solve(cfg, { s: 24 }), /단위가 미정/);
});
