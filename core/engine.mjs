// 변형 엔진. Node와 브라우저가 같은 코드를 쓴다: import 없음, Node 내장 모듈도 쓰지 않는다.
//
// 늘이는 구간 { axis, range: [a, b], grow, moves }
//  - 구간 안 좌표는 선형으로 늘고, 밖 좌표는 위치만 따라간다.
//  - 폭이 0(a === b)이면 a 너머 좌표가 통째로 옮겨진다(면이 지나는 곳에는 두지 않는다: 검사기가 막는다).
//  - moves: 'after'는 b 너머가 밀려나고, 'before'는 a 앞이 밀려나고, 'both'는 양쪽이 반씩 밀려난다.
//  - 같은 grow 이름의 구간은 같은 양만큼 늘어난다.
// 슬라이더 { measure: { axis, from, to }, adjust, also: [{ measure, adjust }] }
//  - 값은 잰 치수(mm). 좌표와 늘이는 양은 OBJ 단위다.
//  - 모든 슬라이더를 함께 풀어 다른 슬라이더를 바꿔도 정한 치수가 유지된다.
//  - also(연동)는 슬라이더 값과 같은 비율로 맞춘다.
// 따라 바뀌는 치수 { measure } 는 풀이에 끼지 않고 늘이는 양에 따라 잰다.
// 한계(limits, clampValues)가 읽는 항목:
//  - 슬라이더 min, max(바깥 범위, mm), thickness(두께 슬라이더: min을 생략하면 원본이 하한)
//  - 파츠 hitboxes: 속 빈 파츠를 나눈 간섭용 상자 [[[x0,y0,z0],[x1,y1,z1]], ...](OBJ 단위). 없으면 파츠 전체 상자.
//  - rules: 부착 관계 [{ kind, ..., label }]. 종류는 RULE_KINDS.

export const AXES = { x: 0, y: 1, z: 2 };
export const MOVES = { after: 0, both: 0.5, before: 1 };
export const UNIT_MM = { mm: 1, cm: 10, m: 1000 };

const bandList = (config) => Object.values(config.bands ?? {});

// 한 축 좌표 v를 늘이는 양(grow 이름 → OBJ 단위 길이)에 따라 옮긴다.
function mapCoord(bands, axis, v, amounts) {
  let t = v;
  for (const b of bands) {
    if (b.axis !== axis) continue;
    const amt = amounts[b.grow] ?? 0;
    if (!amt) continue;
    const [lo, hi] = b.range;
    const u = hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : v > lo ? 1 : 0;
    t += amt * (u - MOVES[b.moves]);
  }
  return t;
}

const unitScale = (config) => UNIT_MM[config.model?.unit];

// 잰 치수 하나(mm). 단위가 미정이면 OBJ 단위 그대로.
export function measure(config, m, amounts = {}) {
  const bands = bandList(config);
  const d = mapCoord(bands, m.axis, m.to, amounts) - mapCoord(bands, m.axis, m.from, amounts);
  return d * (unitScale(config) ?? 1);
}

// 풀어야 할 식: 슬라이더와 연동마다 { measure, adjust, target }
function equations(config, values) {
  const eqs = [];
  for (const [id, s] of Object.entries(config.sliders ?? {})) {
    const d0 = measure(config, s.measure);
    const v = values && id in values ? values[id] : d0;
    eqs.push({ measure: s.measure, adjust: s.adjust, target: v });
    for (const o of s.also ?? []) eqs.push({ measure: o.measure, adjust: o.adjust, target: (measure(config, o.measure) * v) / d0 });
  }
  return eqs;
}

// 슬라이더 값(id → mm, 없는 id는 원본)을 모두 지키는 늘이는 양을 푼다.
// 잰 치수는 늘이는 양에 선형이라 한 번의 연립방정식으로 풀린다.
// 결과: { amounts: { grow 이름: OBJ 단위 }, ok }. ok가 false면 슬라이더끼리 같은 치수를 정해 풀 수 없다.
export function solve(config, values = {}) {
  if (Object.keys(values).length && unitScale(config) === undefined) {
    throw new Error('단위가 미정이라 슬라이더 값(mm)을 풀 수 없어요.');
  }
  const eqs = equations(config, values);
  const names = eqs.map((e) => e.adjust);
  const n = names.length;
  const zero = Object.fromEntries(names.map((k) => [k, 0]));
  const amounts = { ...zero };
  if (new Set(names).size !== n) return { amounts, ok: false };
  // M[i] = [∂잰 치수_i/∂양_0, ..., 목표 - 원본]
  const M = eqs.map((e) => {
    const base = measure(config, e.measure, zero);
    return [...names.map((k) => measure(config, e.measure, { ...zero, [k]: 1 }) - base), e.target - base];
  });
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return { amounts, ok: false };
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  names.forEach((k, i) => { amounts[k] = M[i][n] / M[i][i]; });
  return { amounts, ok: true };
}

// 늘이는 양에서 잰 슬라이더 치수와 따라 바뀌는 치수(mm).
export function dimensions(config, amounts) {
  const of = (obj) => Object.fromEntries(Object.entries(obj ?? {}).map(([id, d]) => [id, measure(config, d.measure, amounts)]));
  return { sliders: of(config.sliders), follows: of(config.follows) };
}

// 파츠 좌표를 늘이는 양대로 옮긴다. positions는 [x,y,z, ...] 펼친 배열이고 원본은 바꾸지 않는다.
export function deformPositions(config, positions, amounts) {
  const bands = bandList(config);
  const out = new Array(positions.length);
  for (let i = 0; i < positions.length; i++) out[i] = mapCoord(bands, 'xyz'[i % 3], positions[i], amounts);
  return out;
}

// 슬라이더 값으로 모델 전체를 변형한다. 결과: { parts: [{ name, positions }], amounts, ok }
export function deform(config, model, values = {}) {
  const { amounts, ok } = solve(config, values);
  const parts = model.parts.map((p) => ({ name: p.name, positions: deformPositions(config, p.positions, amounts) }));
  return { parts, amounts, ok };
}

// ---- 한계 ----
// 한계 = 슬라이더가 지금(다른 슬라이더는 그대로) 갈 수 있는 최솟값·최댓값과 막은 원인.
// 원인 { kind, label }: range(바깥 범위), thickness(최소 두께), band(구간 소진),
//   hit(간섭), rule(부착 관계), solve(풀 수 없음).
// 지금 값에서 바깥 범위 끝까지 걸음으로 나눠 가 보고, 처음 막힌 곳과 그 앞 사이를 반으로 좁혀 찾는다.
// 걸음 수는 SAMPLES 이상이고, 얇은 파츠를 건너뛰지 않을 만큼(최대 MAX_STEPS) 늘린다.
const SAMPLES = 256;
const MAX_STEPS = 20000;
const BISECT = 60;

// 슬라이더의 바깥 범위(mm). 두께 슬라이더는 min을 생략하면 원본이 하한이다.
// 범위를 안 적은 쪽은 원본에서 움직이지 않는다(검사기가 적으라고 막는다).
function outerRange(config, s) {
  const d0 = measure(config, s.measure);
  const lo = Number.isFinite(s.min) ? s.min : d0;
  const hi = Number.isFinite(s.max) ? s.max : d0;
  const range = { kind: 'range', label: '바깥 범위' };
  const loWhy = s.thickness ? { kind: 'thickness', label: '최소 두께' } : range;
  return { lo, hi, loWhy, hiWhy: range };
}

// 폭이 있는 구간이 다 줄어 좌표 순서가 뒤집히면 그 구간을 돌려준다.
// 축마다 구간 끝점으로 나눈 칸의 기울기(1 + Σ 양/폭)가 음수면 뒤집힌 것이다.
// 폭 0 구간은 줄어도 소진이 아니다: 빈 곳이 좁아질 뿐이고, 파츠가 닿으면 간섭이 막는다.
function foldedBand(config, amounts) {
  const bands = Object.values(config.bands ?? {}).filter((b) => b.range[1] > b.range[0]);
  for (const axis of Object.keys(AXES)) {
    const on = bands.filter((b) => b.axis === axis && amounts[b.grow]);
    const cuts = [...new Set(on.flatMap((b) => b.range))].sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [p, q] = [cuts[i], cuts[i + 1]];
      const covering = on.filter((b) => b.range[0] <= p && b.range[1] >= q);
      const rates = covering.map((b) => amounts[b.grow] / (b.range[1] - b.range[0]));
      if (1 + rates.reduce((a, r) => a + r, 0) < -1e-12) return covering[rates.indexOf(Math.min(...rates))];
    }
  }
  return null;
}

const HIT_EPS = 1e-9; // 이만큼도 안 겹치면 닿은 것이지 겹친 것이 아니다(OBJ 단위)
// 설정에 적은 상자와 OBJ 좌표를 견줄 때의 여유(OBJ 단위). 검사기도 같은 값을 쓴다.
export const BOX_TOLERANCE = 0.005;

// 꼭짓점 positions[i..i+2]가 상자 [[x0,y0,z0],[x1,y1,z1]] 안(여유 포함)에 있는가
export const inBox = (box, positions, i) =>
  [0, 1, 2].every((a) => positions[i + a] >= box[0][a] - BOX_TOLERANCE && positions[i + a] <= box[1][a] + BOX_TOLERANCE);

// 상자 하나: 고른 꼭짓점들을 축마다 폭 0 구간으로 나눈 칸별 최솟값·최댓값만 남긴다.
// 구간만으로 옮길 때 칸 안에서는 좌표 순서가 유지되므로(구간 소진 전) 이 끝값만 옮기면 옮긴 상자가 정확하다.
function boxProbe(planes, positions, inside) {
  const axes = [[], [], []];
  for (let a = 0; a < 3; a++) {
    const lo = new Map();
    const hi = new Map();
    for (let i = 0; i < positions.length; i += 3) {
      if (inside && !inside(positions, i)) continue;
      const v = positions[i + a];
      const r = planes[a].filter((c) => v > c).length;
      if (!lo.has(r) || v < lo.get(r)) lo.set(r, v);
      if (!hi.has(r) || v > hi.get(r)) hi.set(r, v);
    }
    axes[a] = [...lo.values(), ...hi.values()];
  }
  return axes;
}

// 옮긴 상자 [[x0,y0,z0],[x1,y1,z1]]
function movedBox(config, axes, amounts) {
  const bands = bandList(config);
  const mn = [];
  const mx = [];
  axes.forEach((coords, a) => {
    const t = coords.map((v) => mapCoord(bands, 'xyz'[a], v, amounts));
    mn[a] = Math.min(...t);
    mx[a] = Math.max(...t);
  });
  return [mn, mx];
}

const boxesOverlap = (p, q) => [0, 1, 2].every((a) => p[0][a] < q[1][a] - HIT_EPS && q[0][a] < p[1][a] - HIT_EPS);

// 한계 계산에 매번 쓰는 것을 한 번 준비한다: 간섭용 상자, 검사할 상자 쌍, 부착 관계용 파츠 상자.
function limitContext(config, model) {
  if (unitScale(config) === undefined) throw new Error('단위가 미정이라 슬라이더 한계(mm)를 계산할 수 없어요.');
  const planes = [0, 1, 2].map((a) =>
    [...new Set(bandList(config).filter((b) => AXES[b.axis] === a && b.range[0] === b.range[1]).map((b) => b.range[0]))]);
  const roleOf = (name) => config.parts?.[name]?.role ?? name;
  const boxes = [];
  for (const p of model.parts) {
    if (p.name === '') continue;
    const hit = config.parts?.[p.name]?.hitboxes;
    const list = Array.isArray(hit) && hit.length ? hit : [null];
    for (const hb of list) {
      const inside = hb && ((pos, i) => inBox(hb, pos, i));
      boxes.push({ part: p.name, axes: boxProbe(planes, p.positions, inside) });
    }
  }
  // 원래 떨어져 있던 상자 쌍만 본다. 원래 겹쳐 있던 것은 간섭이 아니다.
  // 같은 파츠라도 나눈 상자끼리 원래 떨어져 있었으면 본다(속 빈 파츠의 벽끼리).
  const start = boxes.map((b) => movedBox(config, b.axes, {}));
  const pairs = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (!boxesOverlap(start[i], start[j])) pairs.push([i, j]);
    }
  }
  // 가장 얇은 상자 두께(0인 축은 겹칠 수 없으니 뺀다): 탐색 걸음이 이보다 크면 얇은 파츠를 지나칠 수 있다
  const extents = start.flatMap(([mn, mx]) => [0, 1, 2].map((a) => mx[a] - mn[a])).filter((e) => e > HIT_EPS);
  const thinnest = extents.length ? Math.min(...extents) : Infinity;
  // 부착 관계는 파츠 전체의 상자로 본다
  const wholes = new Map(model.parts.filter((p) => p.name !== '').map((p) => [p.name, boxProbe(planes, p.positions)]));
  return { boxes, pairs, roleOf, wholes, thinnest };
}

// 부착 관계의 종류. 종류는 아직 정하지 않았으므로(스펙 범위 밖) 최소 형태 하나만 둔다.
// 새 종류는 여기에 { parts, axis, holds(rule, box), label(rule, roleOf) }를 더한다.
//  - parts: 파츠 원래 이름을 담는 항목 이름들, axis: 축 항목이 있는지(검사기가 이것으로 모양을 본다)
//  - box(파츠 이름)는 옮긴 파츠 상자 [[x0,y0,z0],[x1,y1,z1]]이다.
export const RULE_KINDS = {
  // part의 상자가 of의 상자 안쪽에 있다(axis 한 축에서)
  inside: {
    parts: ['part', 'of'],
    axis: true,
    holds: (r, box) => {
      const a = AXES[r.axis];
      const [p, o] = [box(r.part), box(r.of)];
      return p[0][a] >= o[0][a] - HIT_EPS && p[1][a] <= o[1][a] + HIT_EPS;
    },
    label: (r, roleOf) => `부착: ${roleOf(r.part)}가 ${roleOf(r.of)} 안쪽(${r.axis})`,
  },
};

// 지키지 못한 첫 부착 관계. 모두 지키면 null.
function brokenRule(config, ctx, amounts) {
  const cache = new Map();
  const box = (name) => {
    if (!cache.has(name)) cache.set(name, movedBox(config, ctx.wholes.get(name), amounts));
    return cache.get(name);
  };
  for (const r of config.rules ?? []) {
    const kind = Object.hasOwn(RULE_KINDS, r.kind) ? RULE_KINDS[r.kind] : null;
    if (!kind) continue; // 모르는 종류는 검사기가 막는다
    if (!kind.holds(r, box)) return { kind: 'rule', label: r.label || kind.label(r, ctx.roleOf) };
  }
  return null;
}

// 슬라이더 값 묶음에서 막은 원인. 막히지 않으면 null.
function blockedBy(config, ctx, values) {
  const { amounts, ok } = solve(config, values);
  if (!ok) return { kind: 'solve', label: '슬라이더끼리 같은 치수를 정해 풀 수 없음' };
  const band = foldedBand(config, amounts);
  if (band) return { kind: 'band', label: band.label };
  const moved = ctx.boxes.map((b) => movedBox(config, b.axes, amounts));
  for (const [i, j] of ctx.pairs) {
    if (boxesOverlap(moved[i], moved[j])) {
      return { kind: 'hit', label: `간섭: ${ctx.roleOf(ctx.boxes[i].part)} ↔ ${ctx.roleOf(ctx.boxes[j].part)}` };
    }
  }
  return brokenRule(config, ctx, amounts);
}

// from → to로 갈 때 걸음 수. 한 걸음에 상자가 움직이는 거리가 가장 얇은 상자 두께의 절반을 넘지 않게 한다.
// 구간만 있을 때 좌표는 슬라이더 값에 선형이라 양 끝에서 잰 이동 거리를 고르게 나누면 된다.
function stepsFor(config, ctx, values, id, from, to) {
  const a = solve(config, { ...values, [id]: from });
  const b = solve(config, { ...values, [id]: to });
  if (!a.ok || !b.ok || !Number.isFinite(ctx.thinnest)) return SAMPLES;
  let far = 0;
  for (const box of ctx.boxes) {
    const [p, q] = [movedBox(config, box.axes, a.amounts), movedBox(config, box.axes, b.amounts)];
    for (let k = 0; k < 3; k++) far = Math.max(far, Math.abs(q[0][k] - p[0][k]), Math.abs(q[1][k] - p[1][k]));
  }
  return Math.min(MAX_STEPS, Math.max(SAMPLES, Math.ceil((2 * far) / ctx.thinnest)));
}

// 지금 값 from에서 끝 to(막는 원인 toWhy)까지 steps걸음으로 가며 처음 막히기 직전 값을 찾는다.
function reach(blocked, from, to, toWhy, steps) {
  const here = blocked(from);
  if (here) return { at: from, why: here };
  let good = from;
  for (let i = 1; i <= steps; i++) {
    const v = from + ((to - from) * i) / steps;
    const why = blocked(v);
    if (!why) { good = v; continue; }
    let bad = v;
    let badWhy = why;
    for (let k = 0; k < BISECT; k++) {
      const m = (good + bad) / 2;
      const w = blocked(m);
      if (w) { bad = m; badWhy = w; } else good = m;
    }
    return { at: good, why: badWhy };
  }
  return { at: to, why: toWhy };
}

// 슬라이더마다 { value, min, max, minWhy, maxWhy }(mm). values에 없는 슬라이더는 원본 값이다.
export function limits(config, model, values = {}) {
  const ctx = limitContext(config, model);
  return Object.fromEntries(Object.keys(config.sliders ?? {}).map((id) => [id, sliderLimit(config, ctx, values, id)]));
}

function sliderLimit(config, ctx, values, id) {
  const s = config.sliders[id];
  const value = id in values ? values[id] : measure(config, s.measure);
  const { lo, hi, loWhy, hiWhy } = outerRange(config, s);
  const blocked = (v) => blockedBy(config, ctx, { ...values, [id]: v });
  const from = Math.min(Math.max(value, lo), hi);
  const down = reach(blocked, from, lo, loWhy, stepsFor(config, ctx, values, id, from, lo));
  const up = reach(blocked, from, hi, hiWhy, stepsFor(config, ctx, values, id, from, hi));
  return { value, min: down.at, max: up.at, minWhy: down.why, maxWhy: up.why };
}

// 슬라이더 값(시작값 등)을 한계 안으로 맞춘다. 설정의 슬라이더 순서대로 하나씩 맞추며,
// 앞에서 맞춘 값이 뒤 슬라이더의 한계에 반영된다(아직 안 맞춘 뒤 슬라이더는 원본 값이다).
// 그래서 결과는 늘 막히지 않는 값이지만, 순서에 따라 가장 가까운 값보다 덜 갈 수 있다.
// 모르는 id와 숫자가 아닌 값은 버린다.
export function clampValues(config, model, values) {
  const ctx = limitContext(config, model);
  const out = {};
  for (const id of Object.keys(config.sliders ?? {})) {
    const v = values[id];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const { min, max } = sliderLimit(config, ctx, out, id);
    out[id] = Math.min(Math.max(v, min), max);
  }
  return out;
}
