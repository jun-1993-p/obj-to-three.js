// 형상 유지, 내장 변형(사분면 아핀), 노멀 보정, 곡면 특징 후보 시험. 엔진 공개 함수만 본다.
// 단위는 mm라 좌표 차이가 곧 슬라이더 값이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deform, limits } from '../core/engine.mjs';
import { curveFeatures } from '../core/analyze.mjs';

// 상자 하나의 삼각형 좌표(12개 면, 바깥쪽이 앞면)
function cuboid([x0, y0, z0], [x1, y1, z1]) {
  const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  return [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
    .flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(v));
}
const near = (got, want, msg, eps = 1e-6) => assert.ok(Math.abs(got - want) < eps, `${msg ?? ''} ${got} ≠ ${want}`);
const points = (pos) => Array.from({ length: pos.length / 3 }, (_, i) => pos.slice(3 * i, 3 * i + 3));
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
// 닫힌 삼각형 면의 부피(발산 정리)
const volume = (pos) => {
  let s = 0;
  for (let i = 0; i < pos.length; i += 9) {
    const [a, b, c] = points(pos.slice(i, i + 9));
    s += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return s / 6;
};

// ---- 형상 유지 ----

// x 0~10의 판(늘이는 구간 0~10 전체)과 그 위의 손잡이(x 6~8). 판 길이 슬라이더가 구간을 늘인다.
const panel = (knob = {}) => ({
  config: {
    model: { unit: 'mm' },
    parts: { 판: { role: '판' }, 손잡이: { role: '손잡이', ...knob } },
    bands: { len: { axis: 'x', range: [0, 10], grow: 'len', moves: 'after', label: '판 가운데' } },
    sliders: { len: { label: '판 길이', measure: { axis: 'x', from: 0, to: 10 }, adjust: 'len', min: 1, max: 40 } },
  },
  model: {
    parts: [
      { name: '판', positions: cuboid([0, 0, 0], [10, 4, 1]) },
      { name: '손잡이', positions: cuboid([6, 1, 1], [8, 3, 3]) },
    ],
  },
});
const partOf = (r, name) => r.parts.find((p) => p.name === name);

test('형상 유지: 값을 바꿔도 손잡이의 부피와 꼭짓점 간 거리가 그대로이고, 손잡이 가운데는 구간을 따라간다', () => {
  const { config, model } = panel({ keep: 'xyz' });
  const before = points(model.parts[1].positions);
  for (const v of [3, 20, 37]) {
    const knob = partOf(deform(config, model, { len: v }), '손잡이').positions;
    near(volume(knob), 8, `부피(${v})`);
    const after = points(knob);
    for (let i = 0; i < after.length; i++) {
      for (let j = i + 1; j < after.length; j++) near(dist(after[i], after[j]), dist(before[i], before[j]), `거리(${v})`);
    }
    // 원래 가운데 x=7은 구간 0~10의 7/10 위치다
    const xs = after.map((p) => p[0]);
    near((Math.min(...xs) + Math.max(...xs)) / 2, (7 * v) / 10, `가운데(${v})`);
  }
});

test('형상 유지 표시가 없으면 손잡이도 구간을 따라 늘어난다', () => {
  const { config, model } = panel();
  near(volume(partOf(deform(config, model, { len: 20 }), '손잡이').positions), 16, '부피');
});

test('형상 유지: 적은 축만 유지하고, 기준점(anchor)을 적으면 그 점이 구간을 따라간다', () => {
  const { config, model } = panel({ keep: 'x', anchor: [6, 2, 2] });
  config.bands.h = { axis: 'z', range: [1, 3], grow: 'h', moves: 'after', label: '손잡이 높이' };
  config.sliders.h = { label: '높이', measure: { axis: 'z', from: 0, to: 3 }, adjust: 'h', min: 1, max: 10 };
  const knob = points(partOf(deform(config, model, { len: 20, h: 5 }), '손잡이').positions);
  const xs = knob.map((p) => p[0]);
  const zs = knob.map((p) => p[2]);
  near(Math.min(...xs), 12, 'x 시작(기준점 6 → 12)');
  near(Math.max(...xs), 14, 'x 끝(폭 2 유지)');
  near(Math.max(...zs) - Math.min(...zs), 4, 'z는 늘어난다(2 → 4)');
});

test('형상 유지 파츠는 늘지 않고 옮겨지므로, 그만큼 일찍 옆 파츠와 간섭한다', () => {
  // 구간 밖(x 10~11)의 벽. 구간을 줄이면 유지된 손잡이(폭 2)가 벽에 닿는다: 7L/10 + 1 = L → L = 10/3
  const make = (knob) => {
    const { config, model } = panel(knob);
    config.parts.벽 = { role: '벽' };
    model.parts.push({ name: '벽', positions: cuboid([10, 1, 1], [11, 3, 3]) });
    return limits(config, model).len;
  };
  const kept = make({ keep: 'xyz' });
  near(kept.min, 10 / 3, 'min', 1e-6);
  assert.equal(kept.minWhy.label, '간섭: 손잡이 ↔ 벽');
  const plain = make({});
  near(plain.min, 1, 'min');
  assert.equal(plain.minWhy.kind, 'range');
});

// ---- 노멀 보정 ----

const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];

// 변형된 좌표와 노멀이 맞는지: 삼각형마다 노멀이 단위 길이이고, 두 변에 수직이며, 파츠 가운데에서 바깥을 본다.
function assertNormalsMatch(part, center) {
  assert.equal(part.normals.length, part.positions.length);
  for (let i = 0; i < part.positions.length; i += 9) {
    const [a, b, c] = points(part.positions.slice(i, i + 9));
    const ns = points(part.normals.slice(i, i + 9));
    for (const n of ns) {
      near(Math.hypot(...n), 1, '길이');
      near(dot(n, sub(b, a)), 0, '변 ab에 수직');
      near(dot(n, sub(c, a)), 0, '변 ac에 수직');
      assert.ok(dot(n, sub(a, center)) > 0, '바깥을 본다');
    }
  }
}

test('노멀: 변형 뒤 다시 계산되어 늘어난 면의 좌표와 맞는다', () => {
  const { config, model } = panel({ keep: 'xyz' });
  const r = deform(config, model, { len: 25 });
  assertNormalsMatch(partOf(r, '판'), [12.5, 2, 0.5]);
  assertNormalsMatch(partOf(r, '손잡이'), [17.5, 2, 2]);
});

// ---- 내장 변형: 사분면 아핀 ----
// 가운데(0,0)를 기준으로 사분면이 나뉘는 판(z 0~1). x·y 모두 2~8 / -8~-2 구간이 같은 양(arm)만큼 늘어난다.
// 판 한 변 슬라이더는 x -10~10을 잰다: 20 → 30이면 arm = 5.
// 사분면마다 기준점 c(안쪽 모서리), a·b(바깥 변의 두 점). (+,+) 사분면은 a=(1,10), b=(10,1), c=(1,1).
const quadRefs = (sx, sy, a = [1, 10], b = [10, 1]) => ({
  a: [sx * a[0], sy * a[1], 1],
  b: [sx * b[0], sy * b[1], 1],
  c: [sx, sy, 1],
});
const seat = (tris, refs) => ({
  config: {
    model: { unit: 'mm', up: 'z' },
    parts: { 좌판: { role: '좌판' } },
    bands: {
      xp: { axis: 'x', range: [2, 8], grow: 'arm', moves: 'after', label: '가로대' },
      xm: { axis: 'x', range: [-8, -2], grow: 'arm', moves: 'before', label: '가로대' },
      yp: { axis: 'y', range: [2, 8], grow: 'arm', moves: 'after', label: '가로대' },
      ym: { axis: 'y', range: [-8, -2], grow: 'arm', moves: 'before', label: '가로대' },
    },
    builtins: [{ use: 'quadrant-affine', part: '좌판', points: refs ?? [quadRefs(-1, -1), quadRefs(1, -1), quadRefs(1, 1), quadRefs(-1, 1)] }],
    sliders: { side: { label: '판 한 변', measure: { axis: 'x', from: -10, to: 10 }, adjust: 'arm', min: 5, max: 60 } },
  },
  model: { parts: [{ name: '좌판', positions: tris.flat(2) }] },
});
const moved = (s, values) => points(deform(s.config, s.model, values).parts[0].positions);
const nearPt = (got, want, msg) => want.forEach((w, a) => near(got[a], w, `${msg} ${'xyz'[a]}`));

test('사분면 아핀: 기준점은 구간대로 옮겨지고, 사분면 안의 점은 기준점 세 개가 정한 아핀으로 옮겨진다', () => {
  // 사분면 (+,+)의 점 (4,7,1), 가운데 십자(|x| < 1)의 점 (0.5,6,0), 기준점 a·b·c
  const s = seat([[[4, 7, 1], [0.5, 6, 0], [1, 1, 1]], [[1, 10, 1], [10, 1, 1], [1, 1, 0]]]);
  const [p, cross, c, a, b] = moved(s, { side: 30 });
  nearPt(c, [1, 1, 1], 'c');
  nearPt(a, [1, 15, 1], 'a'); // y 10은 구간 너머라 arm만큼
  nearPt(b, [15, 1, 1], 'b');
  // a-c, b-c가 9 → 14로 늘었으니 c를 중심으로 14/9배: (1 + 3·14/9, 1 + 6·14/9)
  nearPt(p, [1 + 14 / 3, 1 + 28 / 3, 1], '사분면 안');
  // 가운데 십자는 구간대로: y 6 → 6 + 5·4/6
  nearPt(cross, [0.5, 6 + 10 / 3, 0], '십자');
});

test('사분면 아핀: 돌아간 판의 바깥 변은 곧게 남고, 기준점 좌표만으로 정해진다', () => {
  // 기준점이 축에 나란하지 않은 판: (+,+)의 a=(1,10), b=(10,3). 바깥 변 a-b 위의 점 셋
  const refs = [quadRefs(-1, -1, [1, 10], [10, 3]), quadRefs(1, -1, [1, 10], [10, 3]), quadRefs(1, 1, [1, 10], [10, 3]), quadRefs(-1, 1, [1, 10], [10, 3])];
  const on = (t) => [1 + 9 * t, 10 - 7 * t, 1];
  const s = seat([[on(0), on(0.25), on(1)], [on(0.5), on(0.75), [1, 1, 1]]], refs);
  const [a, q1, b, mid, q3] = moved(s, { side: 30 });
  nearPt(a, [1, 15, 1], 'a');
  nearPt(b, [15, 3 + 5 / 6, 1], 'b'); // y 3은 구간 2~8의 1/6 위치
  for (const [got, t] of [[q1, 0.25], [mid, 0.5], [q3, 0.75]]) {
    nearPt(got, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1], `변 위 ${t}`);
  }
});

test('사분면 아핀: 비스듬해진 면의 노멀도 다시 계산된다', () => {
  // 사분면 안의 기울어진 삼각형: 아핀이 x·y를 늘이면 노멀 방향이 바뀐다
  const tri = [[3, 3, 0], [6, 3, 0], [3, 6, 1]];
  const s = seat([tri]);
  const r = deform(s.config, s.model, { side: 40 });
  const [a, b, c] = points(r.parts[0].positions);
  const n = cross(sub(b, a), sub(c, a));
  const len = Math.hypot(...n);
  points(r.parts[0].normals).forEach((m) => nearPt(m, n.map((v) => v / len), '노멀'));
  const before = cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]));
  assert.ok(Math.abs(dot(points(r.parts[0].normals)[0], before) / Math.hypot(...before) - 1) > 1e-3, '원래 노멀과 다르다');
});

test('사분면 아핀 파츠도 한계 계산에 들어간다', () => {
  // 판 바깥(x 16~17)의 기둥은 원래 떨어져 있다. 구간 너머라 판과 같이 옮겨져 닿지 않고, 줄이면 구간 소진에서 막힌다.
  const s = seat([[[1, 10, 1], [10, 1, 1], [1, 1, 0]], [[1, 1, 1], [4, 7, 1], [10, 1, 0]]]);
  s.config.parts.기둥 = { role: '기둥' };
  s.model.parts.push({ name: '기둥', positions: cuboid([16, 0, 0], [17, 1, 1]) });
  const l = limits(s.config, s.model).side;
  near(l.min, 8, 'min'); // 구간 6 두 개가 0이 되면 20 - 12
  assert.equal(l.minWhy.kind, 'band');
  near(l.max, 60, 'max');
});

// ---- 곡면 특징 후보 ----

// 반지름 10mm 사분원을 8토막으로 나눈 띠(y 0~20). x와 z에 좌표가 촘촘히 모인다.
function arcStrip() {
  const pt = (k) => [10 * Math.cos((k * Math.PI) / 16), 10 * Math.sin((k * Math.PI) / 16)];
  const out = [];
  for (let k = 0; k < 8; k++) {
    const [[x0, z0], [x1, z1]] = [pt(k), pt(k + 1)];
    out.push(x0, 0, z0, x1, 0, z1, x1, 20, z1, x0, 0, z0, x1, 20, z1, x0, 20, z0);
  }
  return out;
}
const curvy = () => ({
  config: { model: { unit: 'mm' }, parts: { 판: { role: '판' }, 곡면: { role: '곡면' } } },
  model: { parts: [{ name: '판', positions: cuboid([0, 0, 0], [100, 50, 18]) }, { name: '곡면', positions: arcStrip() }] },
});

test('곡면 특징 후보: 좌표가 좁은 범위에 촘촘히 모인 축과 범위를 같은 입력에 같은 순서로 낸다', () => {
  const { config, model } = curvy();
  const want = [
    { part: '곡면', axis: 'x', range: [0, 10] },
    { part: '곡면', axis: 'z', range: [0, 10] },
  ];
  assert.deepEqual(curveFeatures(config, model), want);
  assert.deepEqual(curveFeatures(config, model), want);
});

test('곡면 특징 후보: 모이는 정도는 mm로 재므로, 띄엄띄엄한 좌표는 후보가 아니다', () => {
  const { config, model } = curvy();
  // 단위가 cm면 같은 좌표가 반지름 100mm 사분원이라 20mm 안에 좌표 다섯 개가 모이지 않는다
  config.model.unit = 'cm';
  assert.deepEqual(curveFeatures(config, model), []);
});
