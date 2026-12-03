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
