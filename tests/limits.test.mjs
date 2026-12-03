// 한계 자동 계산 시험. 엔진 공개 함수 limits, clampValues만 본다.
// 모델은 상자로 만든 합성 파츠이고 단위는 mm라 좌표 차이가 곧 슬라이더 값이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { limits, clampValues } from '../core/engine.mjs';

// 상자 하나의 삼각형 좌표(12개 면)
function cuboid([x0, y0, z0], [x1, y1, z1]) {
  const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  return [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
    .flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(v));
}
// 파츠 이름 → 상자 목록
const modelOf = (parts) => ({
  parts: Object.entries(parts).map(([name, boxes]) => ({ name, positions: boxes.flatMap(([mn, mx]) => cuboid(mn, mx)) })),
});
const near = (got, want, msg) => assert.ok(Math.abs(got - want) < 1e-6, `${msg ?? ''} ${got} ≠ ${want}`);

test('구간 소진: 구간이 0까지 줄면 최솟값이 막히고 원인은 구간 라벨', () => {
  const config = {
    model: { unit: 'mm' },
    parts: { 막대: { role: '막대' } },
    bands: { mid: { axis: 'x', range: [0, 4], grow: 'g', moves: 'after', label: '막대 가운데' } },
    sliders: { len: { label: '길이', measure: { axis: 'x', from: -10, to: 10 }, adjust: 'g', min: 5, max: 40 } },
  };
  const model = modelOf({ 막대: [[[-10, 0, 0], [10, 1, 1]]] });
  const l = limits(config, model).len;
  near(l.min, 16, 'min');
  assert.equal(l.minWhy.kind, 'band');
  assert.equal(l.minWhy.label, '막대 가운데');
  near(l.max, 40, 'max');
  assert.equal(l.maxWhy.kind, 'range');
});

// 판 하나(두께 z 0~18)와 두께 구간
const board = (slider) => ({
  config: {
    model: { unit: 'mm' },
    parts: { 판: { role: '판' } },
    bands: { t: { axis: 'z', range: [1, 17], grow: 't', moves: 'after', label: '판 두께 가운데' } },
    sliders: { t: { label: '판 두께', measure: { axis: 'z', from: 0, to: 18 }, adjust: 't', thickness: true, max: 30, ...slider } },
  },
  model: modelOf({ 판: [[[0, 0, 0], [100, 50, 18]]] }),
});

// 빈 곳(x=5)의 폭 0 구간을 줄이면 오른쪽 파츠가 왼쪽으로 다가간다
const gap = (parts, rest = {}) => ({
  model: { unit: 'mm' },
  parts,
  bands: { gap: { axis: 'x', range: [5, 5], grow: 'gap', moves: 'after', label: '사이' } },
  sliders: { len: { label: '길이', measure: { axis: 'x', from: 0, to: 10 }, adjust: 'gap', min: 1, max: 20 } },
  ...rest,
});

test('간섭: 원래 떨어져 있던 파츠가 닿으면 막히고 원인에 두 파츠의 역할 이름이 있다', () => {
  const config = gap({ A: { role: '왼쪽 판' }, B: { role: '오른쪽 판' } });
  const model = modelOf({ A: [[[0, 0, 0], [4, 1, 1]]], B: [[[6, 0, 0], [10, 1, 1]]] });
  const l = limits(config, model).len;
  near(l.min, 8, 'min');
  assert.deepEqual(l.minWhy, { kind: 'hit', label: '간섭: 왼쪽 판 ↔ 오른쪽 판' });
  near(l.max, 20, 'max');
});

// 오른쪽(+x)이 열린 ㄷ자 틀과, 그 입구 앞의 막대. x=12의 폭 0 구간을 줄이면 막대가 틀 안으로 들어간다.
const WALLS = [[[0, 0, 0], [1, 10, 1]], [[0, 9, 0], [10, 10, 1]], [[0, 0, 0], [10, 1, 1]]];
const hollow = (hitboxes) => ({
  config: {
    model: { unit: 'mm' },
    parts: { 틀: { role: '틀', ...(hitboxes && { hitboxes }) }, 막대: { role: '막대' } },
    bands: { gap: { axis: 'x', range: [12, 12], grow: 'gap', moves: 'after', label: '사이' } },
    sliders: { len: { label: '길이', measure: { axis: 'x', from: 0, to: 16 }, adjust: 'gap', min: 0, max: 30 } },
  },
  model: modelOf({ 틀: WALLS, 막대: [[[14, 4, 0], [16, 6, 1]]] }),
});

test('간섭: 멀리서 오는 얇은 파츠가 얇은 벽을 한 걸음에 지나쳐도 놓치지 않는다', () => {
  // 벽(x 400~401)과 판(x 1000~1001). 1001 → 1을 256걸음(3.9mm)으로 나누면 둘이 겹치는 길이 400~402를 건너뛴다.
  const config = {
    model: { unit: 'mm' },
    parts: { 벽: { role: '벽' }, 판: { role: '판' } },
    bands: { gap: { axis: 'x', range: [700, 700], grow: 'gap', moves: 'after', label: '사이' } },
    sliders: { len: { label: '길이', measure: { axis: 'x', from: 0, to: 1001 }, adjust: 'gap', min: 1, max: 2000 } },
  };
  const model = modelOf({ 벽: [[[400, 0, 0], [401, 1, 1]]], 판: [[[1000, 0, 0], [1001, 1, 1]]] });
  const l = limits(config, model).len;
  near(l.min, 402, 'min'); // 판 왼쪽 1000 → 벽 끝 401
  assert.equal(l.minWhy.label, '간섭: 벽 ↔ 판');
});

test('간섭: 나눈 상자끼리는 같은 파츠라도 원래 떨어져 있었으면 막힌다', () => {
  // 한 파츠의 떨어진 두 토막(x 0~2, 8~10). x=5의 폭 0 구간이 오른쪽 토막을 끌어온다.
  const A = [[[0, 0, 0], [2, 1, 1]], [[8, 0, 0], [10, 1, 1]]];
  const config = gap({ A: { role: 'A', hitboxes: A } });
  const l = limits(config, modelOf({ A })).len;
  near(l.min, 4, 'min');
  assert.equal(l.minWhy.label, '간섭: A ↔ A');
});

test('상자 분할: 속 빈 파츠를 통상자로 보면 입구에서 막히고, 벽마다 나누면 안쪽 벽에서야 막힌다', () => {
  const whole = hollow();
  const a = limits(whole.config, whole.model).len;
  near(a.min, 12, '통상자 min'); // 막대 왼쪽 14 → 틀 상자 끝 10
  assert.equal(a.minWhy.label, '간섭: 틀 ↔ 막대');

  const split = hollow(WALLS);
  const b = limits(split.config, split.model).len;
  near(b.min, 3, '나눈 상자 min'); // 막대 왼쪽 14 → 안쪽 벽 1
  assert.equal(b.minWhy.label, '간섭: 틀 ↔ 막대');
});

test('원래 겹쳐 있던 파츠는 간섭으로 보지 않는다', () => {
  // A는 떨어진 두 토막(x 0~2, 8~10)이고 C(x 4~6)는 A의 상자 안에 있다. x=7의 폭 0 구간이 A의 오른쪽 토막을 끌어온다.
  const A = [[[0, 0, 0], [2, 1, 1]], [[8, 0, 0], [10, 1, 1]]];
  const parts = (hitboxes) => ({ A: { role: 'A', ...(hitboxes && { hitboxes }) }, C: { role: 'C' } });
  const cfg = (hitboxes) => ({ ...gap(parts(hitboxes)), bands: { gap: { axis: 'x', range: [7, 7], grow: 'gap', moves: 'after', label: '사이' } } });
  const model = modelOf({ A, C: [[[4, 0, 0], [6, 1, 1]]] });

  const whole = limits(cfg(), model).len;
  near(whole.min, 1, '통상자 min');
  assert.equal(whole.minWhy.kind, 'range');

  // 토막마다 상자를 나누면 오른쪽 토막과 C는 원래 떨어져 있었으므로 닿는 곳에서 막힌다
  const split = limits(cfg(A), model).len;
  near(split.min, 8, '나눈 상자 min');
  assert.equal(split.minWhy.label, '간섭: A ↔ C');
});

test('부착 관계: 손잡이가 선반 안쪽에 있어야 하면 선반 끝이 손잡이에 닿을 때 막힌다', () => {
  // 선반은 두 토막(x 0~2, 8~10), 손잡이(x 4~6)는 그 사이. x=7의 폭 0 구간이 선반 오른쪽 토막을 끌어온다.
  const parts = { 선반: { role: '선반' }, 손잡이: { role: '손잡이' } };
  const config = {
    ...gap(parts),
    bands: { gap: { axis: 'x', range: [7, 7], grow: 'gap', moves: 'after', label: '사이' } },
    rules: [{ kind: 'inside', part: '손잡이', of: '선반', axis: 'x' }],
  };
  const model = modelOf({ 선반: [[[0, 0, 0], [2, 1, 1]], [[8, 0, 0], [10, 1, 1]]], 손잡이: [[[4, 0, 0], [6, 1, 1]]] });
  const l = limits(config, model).len;
  near(l.min, 6, 'min'); // 선반 끝 10 → 손잡이 끝 6
  assert.deepEqual(l.minWhy, { kind: 'rule', label: '부착: 손잡이가 선반 안쪽(x)' });

  // 라벨을 적으면 그 라벨이 원인이다
  config.rules[0].label = '손잡이는 선반 밖으로 못 나감';
  assert.equal(limits(config, model).len.minWhy.label, '손잡이는 선반 밖으로 못 나감');
});

test('한계 밖의 값은 가까운 한계로 맞추고, 모르는 슬라이더와 숫자가 아닌 값은 버린다', () => {
  const config = gap({ A: { role: '왼쪽 판' }, B: { role: '오른쪽 판' } });
  const model = modelOf({ A: [[[0, 0, 0], [4, 1, 1]]], B: [[[6, 0, 0], [10, 1, 1]]] });
  near(clampValues(config, model, { len: 3 }).len, 8, '간섭 한계');
  near(clampValues(config, model, { len: 50 }).len, 20, '바깥 범위');
  assert.deepEqual(clampValues(config, model, { len: 12 }), { len: 12 });
  assert.deepEqual(clampValues(config, model, { 없음: 5, len: 'abc' }), {});
});

test('최소 두께: 두께 슬라이더가 min을 생략하면 원본 두께가 하한이다', () => {
  const { config, model } = board({});
  const l = limits(config, model).t;
  near(l.min, 18, 'min');
  assert.deepEqual(l.minWhy, { kind: 'thickness', label: '최소 두께' });
});

test('최소 두께: 사람이 낮춘 min이 있으면 그 값이 하한이다', () => {
  const { config, model } = board({ min: 12 });
  const l = limits(config, model, { t: 20 }).t;
  near(l.min, 12, 'min');
  assert.equal(l.minWhy.kind, 'thickness');
});
