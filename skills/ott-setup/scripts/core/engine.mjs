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
// 변형 순서: 늘이는 구간 → 파츠마다 형상 유지(parts[이름].keep, anchor) 또는 내장 변형(builtins)
//  → 확장 변형(extensions, 아래 '확장 변형·확장 검사') → 노멀 다시 계산.
//  잰 치수는 구간만으로 잰다(형상 유지·내장 변형·확장 변형은 재는 곳을 바꾸지 않는다).
// 한계(limits, clampValues)가 읽는 항목:
//  - 슬라이더 min, max(바깥 범위, mm), thickness(두께 슬라이더: min을 생략하면 원본이 하한)
//  - 파츠 hitboxes: 속 빈 파츠를 나눈 간섭용 상자 [[[x0,y0,z0],[x1,y1,z1]], ...](OBJ 단위). 없으면 파츠 전체 상자.
//  - rules: 부착 관계 [{ kind, ..., label }]. 종류는 RULE_KINDS.

export const AXES = { x: 0, y: 1, z: 2 };
export const MOVES = { after: 0, both: 0.5, before: 1 };
export const UNIT_MM = { mm: 1, cm: 10, m: 1000 };

const bandList = (config) => Object.values(config.bands ?? {});

// 내장 변형의 종류. 새 종류는 여기에 { prepare(config, entry) → (amounts) → (x, y, z) → [x', y', z'] }를 더한다.
// 모양 검사는 검사기(config-check.mjs)의 같은 이름 항목이 한다.
export const BUILTINS = {
  // 사분면 아핀: 가운데를 기준으로 사분면이 나뉘는 판. 판은 위 축(model.up, 기본 z)에 수직이다.
  // { use: 'quadrant-affine', part, points: [{ a, b, c } × 4] }
  //  - 사분면마다 기준점 c(가운데 쪽 안쪽 모서리)와 a·b(바깥 변의 두 점). 가운데는 c 네 개의 평균.
  //  - 가운데에서 보아 c보다 바깥(두 축 모두)에 있는 점은 그 사분면의 아핀으로 옮긴다:
  //    a, b, c를 구간대로 옮긴 세 점이 아핀을 정한다. 그래서 바깥 변이 곧게 남는다.
  //  - 그 밖(가운데 십자)의 점과 위 축 좌표는 구간대로 옮긴다.
  'quadrant-affine': {
    prepare(config, entry) {
      const bands = bandList(config);
      const regions = quadrantRegions(config, entry.points);
      const [i, j] = regions.axes;
      // 사분면마다 기준 변 u1 = a - c, u2 = b - c와 그 행렬식(점을 c + s·u1 + t·u2로 풀 때 쓴다)
      const frames = entry.points.map((q) => {
        const u1 = [q.a[i] - q.c[i], q.a[j] - q.c[j]];
        const u2 = [q.b[i] - q.c[i], q.b[j] - q.c[j]];
        return { c: q.c, u1, u2, det: u1[0] * u2[1] - u2[0] * u1[1] };
      });
      return (amounts) => {
        const moveAxis = (p, a) => mapCoord(bands, 'xyz'[a], p[a], amounts);
        // 구간대로 옮긴 a, b, c(판의 두 축만)
        const movedRefs = entry.points.map((q) => [q.a, q.b, q.c].map((p) => [moveAxis(p, i), moveAxis(p, j)]));
        return (x, y, z) => {
          const p = [x, y, z];
          const out = [moveAxis(p, 0), moveAxis(p, 1), moveAxis(p, 2)];
          const k = regions.quadrantOf(p);
          if (k < 0) return out;
          const { c, u1, u2, det } = frames[k];
          const [A, B, C] = movedRefs[k];
          const dx = p[i] - c[i];
          const dy = p[j] - c[j];
          const s = (dx * u2[1] - u2[0] * dy) / det;
          const t = (u1[0] * dy - dx * u1[1]) / det;
          out[i] = C[0] + s * (A[0] - C[0]) + t * (B[0] - C[0]);
          out[j] = C[1] + s * (A[1] - C[1]) + t * (B[1] - C[1]);
          return out;
        };
      };
    },
  },
};

// 판이 놓인 두 축(위 축을 뺀 나머지). 위 축은 model.up, 없으면 z.
export const planeAxes = (config) => {
  const up = Object.hasOwn(AXES, config.model?.up) ? AXES[config.model.up] : 2;
  return [0, 1, 2].filter((a) => a !== up);
};

// 사분면 아핀의 사분면 나누기. 엔진과 검사기가 같은 판정을 쓴다.
// 가운데는 c들의 평균이고, 가운데에서 보아 두 축 모두 c보다 바깥(여유 포함)인 점이 그 사분면이다.
// 결과 { axes: [i, j], center, inside(k, p), quadrantOf(p) → 사분면 번호, 없으면 -1(가운데 십자) }
export function quadrantRegions(config, points) {
  const [i, j] = planeAxes(config);
  const center = [i, j].map((a) => points.reduce((s, q) => s + q.c[a], 0) / points.length);
  const reach = points.map((q) => [q.c[i] - center[0], q.c[j] - center[1]]);
  const inside = (k, p) => {
    const d = [p[i] - center[0], p[j] - center[1]];
    return [0, 1].every((e) => d[e] * Math.sign(reach[k][e]) >= Math.abs(reach[k][e]) - BOX_TOLERANCE);
  };
  return { axes: [i, j], center, inside, quadrantOf: (p) => reach.findIndex((_, k) => inside(k, p)) };
}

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

// 잰 곳의 두 끝 좌표(OBJ 단위, 늘이는 양을 반영한 measure.axis 위 좌표) [from, to]. 화면의 치수선이 쓴다.
export function measureEnds(config, m, amounts = {}) {
  const bands = bandList(config);
  return [mapCoord(bands, m.axis, m.from, amounts), mapCoord(bands, m.axis, m.to, amounts)];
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

// ---- 파츠 하나의 움직임 ----
// 형상 유지 parts[이름].keep: 유지할 축 글자('xyz', 'x' ...). 그 축에서는 기준점만 구간을 따라가고
//   파츠는 늘지 않고 옮겨진다. 기준점 parts[이름].anchor는 [x,y,z], 없으면 파츠 상자 가운데.
// 내장 변형 builtins: [{ use, part, ... }]. 한 파츠에 하나. 종류는 BUILTINS.
// 결과 { at(amounts) → (x, y, z) → [x', y', z'], axes? }.
//  axes(amounts) → [fx, fy, fz]가 있으면 축마다 따로 단조롭게 옮기므로, 상자 끝값만 옮겨도
//  옮긴 상자가 정확하다(한계 계산이 쓴다). 내장 변형은 축을 섞으므로 axes가 없다.
function motionOf(config, name, positions) {
  const bands = bandList(config);
  const builtin = (Array.isArray(config.builtins) ? config.builtins : [])
    .find((b) => b?.part === name && Object.hasOwn(BUILTINS, b.use));
  if (builtin) {
    return { at: BUILTINS[builtin.use].prepare(config, builtin) };
  }
  const info = config.parts?.[name];
  const keep = typeof info?.keep === 'string' ? info.keep : '';
  let anchor = null;
  if (keep) {
    const [mn, mx] = boxOfPositions(positions);
    anchor = Array.isArray(info.anchor) ? info.anchor : mn.map((v, a) => (v + mx[a]) / 2);
  }
  const axes = (amounts) => [0, 1, 2].map((a) => {
    const ax = 'xyz'[a];
    if (!keep.includes(ax)) return (v) => mapCoord(bands, ax, v, amounts);
    const shift = mapCoord(bands, ax, anchor[a], amounts) - anchor[a];
    return (v) => v + shift;
  });
  return {
    axes,
    at: (amounts) => {
      const [fx, fy, fz] = axes(amounts);
      return (x, y, z) => [fx(x), fy(y), fz(z)];
    },
  };
}

function boxOfPositions(positions) {
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const a = i % 3;
    if (positions[i] < mn[a]) mn[a] = positions[i];
    if (positions[i] > mx[a]) mx[a] = positions[i];
  }
  return [mn, mx];
}

function movePositions(map, positions) {
  const out = new Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const q = map(positions[i], positions[i + 1], positions[i + 2]);
    out[i] = q[0];
    out[i + 1] = q[1];
    out[i + 2] = q[2];
  }
  return out;
}

// 삼각형마다 면 노멀(단위 벡터)을 세 꼭짓점에 똑같이 적는다. 넓이가 0인 삼각형은 [0,0,0].
export function faceNormals(positions) {
  const out = new Array(positions.length);
  for (let i = 0; i < positions.length; i += 9) {
    const ux = positions[i + 3] - positions[i];
    const uy = positions[i + 4] - positions[i + 1];
    const uz = positions[i + 5] - positions[i + 2];
    const vx = positions[i + 6] - positions[i];
    const vy = positions[i + 7] - positions[i + 1];
    const vz = positions[i + 8] - positions[i + 2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.hypot(...n);
    n = len > 0 ? n.map((c) => c / len) : [0, 0, 0];
    for (let k = 0; k < 9; k++) out[i + k] = n[k % 3];
  }
  return out;
}

// ---- 분해 배치 ----
// 파츠마다 가장 납작하게 눕는 방향(상자의 가장 얇은 축이 위)으로 돌리고, 긴 쪽을 가로(x)로 두어
// 바닥(y=0)에 겹치지 않게 줄지어 늘어놓는다. 좌표는 y가 위다. 상자로만 보므로 비스듬하거나 굽은 파츠의 예외 배치는 하지 않는다.
// sizes: 파츠마다 [x, y, z] 상자 크기. 돌려주는 것: { items: [{ turn: 쿼터니언 [x,y,z,w], size: 돌린 뒤 [x,y,z], at: 놓일 상자 가운데 }],
//  width, depth }. 배치 전체의 가운데는 x=z=0. 같은 입력에 같은 배치(넓이가 같으면 입력 순서).
const QUARTER = Math.SQRT1_2;
const quatMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export function explodeLayout(sizes) {
  const items = sizes.map(([x, y, z], i) => {
    let turn = [0, 0, 0, 1];
    if (x < y && x <= z) { turn = [0, 0, QUARTER, QUARTER]; [x, y] = [y, x]; } // z축 둘레 90도: x가 위로
    else if (z < y) { turn = [QUARTER, 0, 0, QUARTER]; [y, z] = [z, y]; } // x축 둘레 90도: z가 위로
    if (z > x) { turn = quatMul([0, QUARTER, 0, QUARTER], turn); [x, z] = [z, x]; } // y축 둘레 90도: 긴 쪽을 가로로
    return { i, turn, size: [x, y, z] };
  });
  const order = items.slice().sort((p, q) => q.size[0] * q.size[2] - p.size[0] * p.size[2] || p.i - q.i);
  const biggest = Math.max(0, ...items.map((it) => Math.max(...it.size)));
  const gap = biggest * 0.06 || 1;
  const area = order.reduce((n, it) => n + (it.size[0] + gap) * (it.size[2] + gap), 0);
  const rowMax = Math.max(...order.map((it) => it.size[0]), Math.sqrt(area) * 1.4);
  let x = 0, z = 0, row = 0, width = 0;
  for (const it of order) {
    if (x > 0 && x + it.size[0] > rowMax) { x = 0; z += row + gap; row = 0; }
    it.at = [x + it.size[0] / 2, it.size[1] / 2, z + it.size[2] / 2];
    x += it.size[0] + gap;
    row = Math.max(row, it.size[2]);
    width = Math.max(width, x - gap);
  }
  const depth = z + row;
  for (const it of items) { it.at[0] -= width / 2; it.at[2] -= depth / 2; }
  return { items: items.map(({ turn, size, at }) => ({ turn, size, at })), width, depth };
}

// ---- 확장 변형·확장 검사(ADR-0001) ----
// 확장 파일(ext/<이름>.js)은 classic 스크립트로 OTT.extension(def)를 한 번 부른다. 엔진은 그 def를
// { [설정의 file]: def } 묶음(exts)으로 받는다. Node에서는 ext-load.mjs가 읽는다.
// def = { contract, transform?(part, ctx), overlap?(a, b, ctx) }
//  - contract: 약속 번호(정수). 같은 번호 안에서는 추가만 하고, 이름 삭제·뜻 변경은 번호를 올린다.
//    엔진의 EXTENSION_CONTRACT보다 높으면 알리고 멈춘다.
//  - transform(part, ctx): 설정 extensions[].parts의 파츠마다 부른다.
//    part = { name, positions(원본 좌표: 삼각형 꼭짓점을 펼친 [x,y,z,...], 9개 수가 면 하나), box([[최소],[최대]]) }
//    ctx = { values(슬라이더 id → mm, 모든 슬라이더), defaults(원본 값), params(설정의 params),
//            base(이 파츠의 기본 결과: 구간 → 형상 유지·내장 변형, 고쳐서 돌려줘도 된다),
//            parts(파츠 이름 → { name, positions, box, base }: 모든 파츠의 원본과 기본 결과) }
//    돌려주는 것: 새 좌표(part.positions와 같은 길이의 배열), 또는 새 면 { vertices: [x,y,z,...], faces: [[i,j,k], ...] }.
//    다른 확장의 결과는 보지 않는다. ctx의 원본·다른 파츠 기본 결과는 고칠 수 없다(얼려 둔다).
//  - overlap(a, b, ctx): 설정 extensions[].pairs의 두 파츠가 간섭용 상자로 겹칠 때만 부른다. 참이면 간섭이다.
//    a, b = { name, positions(지금 변형 결과), box }, ctx = { values, defaults, params }.
//  - 같은 입력에 같은 답을 내야 한다(엔진이 한계를 찾으려고 여러 번 부른다). extensionTrial이 두 번 실행해 견준다.
// 예외·형식 오류·숫자 아닌 값은 ExtensionError(파일 이름 포함)가 된다. deform은 던지고,
// 한계 계산은 막은 원인 { kind: 'ext' }로 보아 마지막 멀쩡한 값에서 멈춘다.
// 변형 순서: 늘이는 구간 → 형상 유지·내장 변형(기본 결과) → 확장 변형 → 노멀 다시 계산.
export const EXTENSION_CONTRACT = 1;
// 설정 extensions[].file에 쓸 수 있는 경로. 로더는 이 밖의 경로를 읽지 않는다.
export const EXTENSION_FILE = /^ext\/[A-Za-z0-9_-]+\.js$/;

export class ExtensionError extends Error {
  constructor(file, msg) {
    super(`${file}: ${msg}`);
    this.name = 'ExtensionError';
    this.file = file;
  }
}

// OTT.extension에 넘긴 def가 이 엔진에서 쓸 수 없으면 그 이유(문장), 쓸 수 있으면 null
export function extensionProblem(def) {
  if (def === null || typeof def !== 'object') return 'OTT.extension({ contract, transform 또는 overlap })에 객체를 넘기세요.';
  if (!Number.isInteger(def.contract) || def.contract < 1) return 'contract(약속 번호)를 1 이상의 정수로 적으세요.';
  if (def.contract > EXTENSION_CONTRACT) {
    return `약속 번호 ${def.contract}이 필요한데 고정 코드는 ${EXTENSION_CONTRACT}이에요. ott-setup으로 스킬을 갱신하세요.`;
  }
  if (typeof def.transform !== 'function' && typeof def.overlap !== 'function') return 'transform이나 overlap 함수가 없어요.';
  return null;
}

const isArrayLike = (v) => Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView));
const errText = (e) => (e && typeof e === 'object' && 'message' in e ? e.message : String(e));
const pairKey = (a, b) => JSON.stringify([a, b].sort());

function freezeDeep(v) {
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) freezeDeep(v[k]);
    Object.freeze(v);
  }
  return v;
}

// 확장 변형의 반환을 펼친 삼각형 좌표로 바꾼다. 형식이 틀리면 ExtensionError.
function extensionPositions(file, name, out, origLength) {
  const bad = (msg) => { throw new ExtensionError(file, `(파츠 '${name}') ${msg}`); };
  let positions;
  if (isArrayLike(out)) {
    if (out.length !== origLength) {
      bad(`좌표 수 ${out.length}가 원본 ${origLength}과 달라요. 새 면을 만들려면 { vertices, faces }로 돌려주세요.`);
    }
    positions = Array.from(out);
  } else if (out && typeof out === 'object' && isArrayLike(out.vertices) && Array.isArray(out.faces)) {
    const v = out.vertices;
    if (v.length % 3) bad('vertices는 [x,y,z, ...] 세 개씩이어야 해요.');
    const n = v.length / 3;
    if (!out.faces.length) bad('faces가 비었어요. 면을 하나 이상 돌려주세요.');
    positions = [];
    for (const f of out.faces) {
      if (!Array.isArray(f) || f.length !== 3 || !f.every((k) => Number.isInteger(k) && k >= 0 && k < n)) {
        bad(`면 형식이 틀렸어요: ${JSON.stringify(f)}. faces는 꼭짓점 번호(0부터 ${n - 1}까지) 세 개짜리 [i, j, k] 목록이에요.`);
      }
      for (const k of f) positions.push(v[3 * k], v[3 * k + 1], v[3 * k + 2]);
    }
  } else {
    bad('새 좌표 배열이나 { vertices, faces }를 돌려주세요.');
  }
  if (!positions.every(Number.isFinite)) bad('숫자가 아닌 좌표가 나왔어요.');
  return positions;
}

// 한 설정·모델·확장 묶음으로 변형을 계산하는 실행기. frame(values)는 슬라이더 값 하나에서의 결과를 캐시한다.
function extensionRunner(config, model, exts = {}) {
  const entries = Array.isArray(config.extensions) ? config.extensions : [];
  const transformFor = new Map(); // 파츠 → 설정 항목(파츠마다 첫 항목)
  const overlapFor = new Map(); // pairKey → { entry, order }
  const paramsOf = new Map();
  for (const e of entries) {
    if (!e || typeof e !== 'object' || typeof e.file !== 'string') continue; // 모양은 검사기가 본다
    paramsOf.set(e, freezeDeep(JSON.parse(JSON.stringify(e.params ?? {}))));
    for (const p of Array.isArray(e.parts) ? e.parts : []) if (!transformFor.has(p)) transformFor.set(p, e);
    for (const pr of Array.isArray(e.pairs) ? e.pairs : []) {
      if (Array.isArray(pr) && pr.length === 2 && !overlapFor.has(pairKey(...pr))) overlapFor.set(pairKey(...pr), { entry: e, order: pr });
    }
  }
  const defOf = (file, fn) => {
    const def = Object.hasOwn(exts, file) ? exts[file] : undefined;
    if (!def) throw new ExtensionError(file, '파일이 없거나 OTT.extension으로 등록하지 않았어요.');
    const why = extensionProblem(def);
    if (why) throw new ExtensionError(file, why);
    if (typeof def[fn] !== 'function') throw new ExtensionError(file, `${fn} 함수가 없어요.`);
    return def;
  };
  const geo = new Map(model.parts.map((p) => [p.name, p]));
  const motions = new Map(model.parts.map((p) => [p.name, motionOf(config, p.name, p.positions)]));
  // 슬라이더 원본 값. 확장을 부를 때만 잰다.
  let defaultsCache = null;
  const defaultsOf = () => (defaultsCache ??= Object.fromEntries(Object.entries(config.sliders ?? {}).map(([id, s]) => [id, measure(config, s.measure)])));
  // 확장에 보이는 원본(얼린 사본). 확장이 있을 때만 만든다.
  const originals = new Map();
  const original = (name) => {
    if (!originals.has(name)) {
      const pos = geo.get(name).positions;
      originals.set(name, freezeDeep({ positions: Array.from(pos), box: boxOfPositions(pos) }));
    }
    return originals.get(name);
  };

  function frame(values = {}) {
    const { amounts, ok } = solve(config, values);
    // 확장에 줄 ctx의 공통 부분 { values(모든 슬라이더), defaults, params }
    const common = (params) => {
      const defaults = defaultsOf();
      const full = { ...defaults };
      for (const id of Object.keys(defaults)) if (id in values) full[id] = values[id];
      return { values: full, defaults: { ...defaults }, params };
    };
    const newFaces = new Set(); // 새 면을 돌려준 파츠: 원본 꼭짓점 번호가 맞지 않는다
    const bases = new Map();
    const finals = new Map();
    const frozenBases = new Map();
    const base = (name) => {
      if (!bases.has(name)) bases.set(name, movePositions(motions.get(name).at(amounts), geo.get(name).positions));
      return bases.get(name);
    };
    const frozenBase = (name) => {
      if (!frozenBases.has(name)) frozenBases.set(name, Object.freeze(Array.from(base(name))));
      return frozenBases.get(name);
    };
    let partsView = null;
    const allParts = () => {
      if (!partsView) {
        partsView = {};
        for (const p of model.parts) {
          const o = original(p.name);
          partsView[p.name] = Object.freeze({ name: p.name, positions: o.positions, box: o.box, get base() { return frozenBase(p.name); } });
        }
        Object.freeze(partsView);
      }
      return partsView;
    };
    // 파츠의 최종 좌표: 확장 변형이 있으면 그 결과, 없으면 기본 결과
    const final = (name) => {
      if (finals.has(name)) return finals.get(name);
      const e = transformFor.get(name);
      let out = base(name);
      if (e) {
        const def = defOf(e.file, 'transform');
        const o = original(name);
        const ctx = { ...common(paramsOf.get(e)), base: Array.from(base(name)), parts: allParts() };
        let got;
        try {
          got = def.transform({ name, positions: o.positions, box: o.box }, ctx);
        } catch (err) {
          throw new ExtensionError(e.file, `(파츠 '${name}') 실행 중 오류: ${errText(err)}`);
        }
        out = extensionPositions(e.file, name, got, o.positions.length);
        if (!isArrayLike(got)) newFaces.add(name);
      }
      finals.set(name, out);
      return out;
    };
    // 두 파츠에 확장 검사가 있으면 그 답(참이면 간섭), 없으면 null
    const overlaps = new Map();
    const overlap = (a, b) => {
      const key = pairKey(a, b);
      if (!overlaps.has(key)) overlaps.set(key, overlapOnce(key));
      return overlaps.get(key);
    };
    const overlapOnce = (key) => {
      const hit = overlapFor.get(key);
      if (!hit) return null;
      const { entry, order } = hit;
      const def = defOf(entry.file, 'overlap');
      const view = (n) => {
        const pos = Object.freeze(Array.from(final(n)));
        return Object.freeze({ name: n, positions: pos, box: freezeDeep(boxOfPositions(pos)) });
      };
      let got;
      try {
        got = def.overlap(view(order[0]), view(order[1]), common(paramsOf.get(entry)));
      } catch (err) {
        throw new ExtensionError(entry.file, `(${order[0]} ↔ ${order[1]}) 실행 중 오류: ${errText(err)}`);
      }
      if (typeof got !== 'boolean') throw new ExtensionError(entry.file, `(${order[0]} ↔ ${order[1]}) 답이 참/거짓이 아니에요.`);
      return got;
    };
    return { amounts, ok, final, overlap, newFaces: (name) => newFaces.has(name) };
  }

  return { frame, motions, transformFor, overlapFor, has: (name) => geo.has(name) };
}

// 슬라이더 값으로 모델 전체를 변형한다. 순서: 늘이는 구간 → 형상 유지·내장 변형 → 확장 변형 → 노멀 다시 계산.
// exts는 확장 묶음 { [file]: def }. 결과: { parts: [{ name, positions, normals }], amounts, ok }. 원본은 바꾸지 않는다.
// 확장이 오류를 내면 ExtensionError를 던진다(화면은 마지막 멀쩡한 결과를 그대로 둔다).
export function deform(config, model, values = {}, exts = {}) {
  const f = extensionRunner(config, model, exts).frame(values);
  const parts = model.parts.map((p) => {
    const positions = f.final(p.name);
    return { name: p.name, positions, normals: faceNormals(positions) };
  });
  return { parts, amounts: f.amounts, ok: f.ok };
}

// 두 번 실행 비교 훅(review가 쓴다): 슬라이더 값 하나에서 확장 변형(파츠마다)과 확장 검사(쌍마다, 상자와 상관없이)를
// 따로 두 번 불러 견준다. 결과: [{ file, kind: 'differs' | 'error', msg }]. msg는 파일 이름으로 시작한다. 문제가 없으면 [].
//  - differs: 같은 입력에 다른 답(좌표가 하나라도 다르거나, 한쪽만 오류)
//  - error: 확장 오류(예외, 형식 오류, 숫자 아닌 값, 약속 번호, 등록 안 됨)
export function extensionTrial(config, model, values = {}, exts = {}) {
  const run = extensionRunner(config, model, exts);
  const frames = [run.frame(values), run.frame(values)];
  const out = [];
  const seen = new Set();
  const report = (file, kind, msg) => {
    if (seen.has(msg)) return;
    seen.add(msg);
    out.push({ file, kind, msg });
  };
  const compare = (file, label, call, same) => { // 맞으면 true
    const got = frames.map((f) => orOnExtensionError(() => ({ value: call(f) }), (error) => ({ error })));
    for (const g of got) if (g.error) report(g.error.file, 'error', g.error.message);
    const [a, b] = got;
    const agree = a.error || b.error ? a.error?.message === b.error?.message : same(a.value, b.value);
    if (!agree) report(file, 'differs', `${file}: (${label}) 같은 입력에 다른 답을 냈어요(두 번 실행). 상태·무작위 값·시간에 기대지 마세요.`);
    return agree && !a.error;
  };
  const sameArray = (p, q) => p.length === q.length && p.every((v, i) => Object.is(v, q[i]));
  const shaky = new Set(); // 확장 변형이 오류를 내거나 어긋난 파츠: 그 파츠의 확장 검사는 같은 원인을 다시 알리므로 건너뛴다
  for (const p of model.parts) {
    const e = run.transformFor.get(p.name);
    if (e && !compare(e.file, `파츠 '${p.name}'`, (f) => f.final(p.name), sameArray)) shaky.add(p.name);
  }
  for (const { entry, order } of run.overlapFor.values()) {
    if (!order.every(run.has) || order.some((n) => shaky.has(n))) continue; // 없는 파츠는 검사기가 막는다
    compare(entry.file, `${order[0]} ↔ ${order[1]}`, (f) => f.overlap(order[0], order[1]), Object.is);
  }
  return out;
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

// 상자 하나를 옮겨 보려고 남기는 꼭짓점.
//  - 축마다 따로 옮기는 파츠(motion.axes): 축마다 폭 0 구간으로 나눈 칸별 최솟값·최댓값만 남긴다.
//    칸 안에서는 좌표 순서가 유지되므로(구간 소진 전) 이 끝값만 옮기면 옮긴 상자가 정확하다.
//  - 내장 변형 파츠: 축이 섞이므로 고른 꼭짓점을 모두(겹친 것은 하나로) 남긴다.
function boxProbe(planes, motion, positions, inside) {
  if (!motion.axes) {
    const seen = new Set();
    const pts = [];
    for (let i = 0; i < positions.length; i += 3) {
      if (inside && !inside(positions, i)) continue;
      const key = `${positions[i]},${positions[i + 1]},${positions[i + 2]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pts.push(positions[i], positions[i + 1], positions[i + 2]);
    }
    return { motion, pts };
  }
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
  return { motion, axes };
}

// 확장 변형 파츠: 확장의 결과 전체로 상자를 만든다. 간섭용 상자가 있으면 그 안의 원본 꼭짓점 번호를 남겨
// 결과에서 같은 번호를 고른다. 확장이 새 면({ vertices, faces })을 돌려주면 결과 전체의 상자를 쓴다.
// still은 원본 상자(확장이 원본 값에서 오류를 낼 때 원래 겹침 판정에 쓴다).
function extensionProbe(name, positions, inside) {
  const idx = [];
  const sel = [];
  for (let i = 0; i < positions.length; i += 3) {
    if (inside && !inside(positions, i)) continue;
    idx.push(i / 3);
    sel.push(positions[i], positions[i + 1], positions[i + 2]);
  }
  return { ext: name, idx: inside ? idx : null, still: boxOfPositions(sel) };
}

// 옮긴 상자 [[x0,y0,z0],[x1,y1,z1]]. f는 실행기의 frame(슬라이더 값 하나).
function movedBox(probe, f) {
  if (probe.ext) {
    const pos = f.final(probe.ext);
    if (!probe.idx || f.newFaces(probe.ext)) return boxOfPositions(pos);
    const sel = [];
    for (const k of probe.idx) sel.push(pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]);
    return boxOfPositions(sel);
  }
  if (probe.pts) return boxOfPositions(movePositions(probe.motion.at(f.amounts), probe.pts));
  const fns = probe.motion.axes(f.amounts);
  const mn = [];
  const mx = [];
  probe.axes.forEach((coords, a) => {
    const t = coords.map(fns[a]);
    mn[a] = Math.min(...t);
    mx[a] = Math.max(...t);
  });
  return [mn, mx];
}

const boxesOverlap = (p, q) => [0, 1, 2].every((a) => p[0][a] < q[1][a] - HIT_EPS && q[0][a] < p[1][a] - HIT_EPS);

// 확장 오류는 던지지 않고 그 자리에서 다르게 처리할 때 쓴다
function orOnExtensionError(fn, fallback) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof ExtensionError) return fallback(e);
    throw e;
  }
}

// 한계 계산에 매번 쓰는 것을 한 번 준비한다: 간섭용 상자, 검사할 상자 쌍, 부착 관계용 파츠 상자.
function limitContext(config, model, exts) {
  if (unitScale(config) === undefined) throw new Error('단위가 미정이라 슬라이더 한계(mm)를 계산할 수 없어요.');
  const run = extensionRunner(config, model, exts);
  const planes = [0, 1, 2].map((a) =>
    [...new Set(bandList(config).filter((b) => AXES[b.axis] === a && b.range[0] === b.range[1]).map((b) => b.range[0]))]);
  const roleOf = (name) => config.parts?.[name]?.role ?? name;
  const named = model.parts.filter((p) => p.name !== '');
  const probeOf = (p, inside) => (run.transformFor.has(p.name)
    ? extensionProbe(p.name, p.positions, inside)
    : boxProbe(planes, run.motions.get(p.name), p.positions, inside));
  const boxes = [];
  for (const p of named) {
    const hit = config.parts?.[p.name]?.hitboxes;
    const list = Array.isArray(hit) && hit.length ? hit : [null];
    for (const hb of list) {
      const inside = hb && ((pos, i) => inBox(hb, pos, i));
      boxes.push({ part: p.name, probe: probeOf(p, inside) });
    }
  }
  // 원래 떨어져 있던 상자 쌍만 본다. 원래 겹쳐 있던 것은 간섭이 아니다.
  // 같은 파츠라도 나눈 상자끼리 원래 떨어져 있었으면 본다(속 빈 파츠의 벽끼리).
  // 확장 검사가 있는 두 파츠는 상자가 원래 겹쳐도, 확장 검사가 원래 안 겹친다고 하면 본다.
  const f0 = run.frame({});
  const start = boxes.map((b) => orOnExtensionError(() => movedBox(b.probe, f0), () => b.probe.still));
  const apartAtStart = (a, b) => orOnExtensionError(() => f0.overlap(a, b) === false, () => true);
  const pairs = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i].part, boxes[j].part];
      if (!boxesOverlap(start[i], start[j]) || (a !== b && apartAtStart(a, b))) pairs.push([i, j]);
    }
  }
  // 가장 얇은 상자 두께(0인 축은 겹칠 수 없으니 뺀다): 탐색 걸음이 이보다 크면 얇은 파츠를 지나칠 수 있다
  const extents = start.flatMap(([mn, mx]) => [0, 1, 2].map((a) => mx[a] - mn[a])).filter((e) => e > HIT_EPS);
  const thinnest = extents.length ? Math.min(...extents) : Infinity;
  // 부착 관계는 파츠 전체의 상자로 본다
  const wholes = new Map(named.map((p) => [p.name, probeOf(p, null)]));
  return { run, boxes, pairs, roleOf, wholes, thinnest };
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
function brokenRule(config, ctx, f) {
  const cache = new Map();
  const box = (name) => {
    if (!cache.has(name)) cache.set(name, movedBox(ctx.wholes.get(name), f));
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
// 확장이 오류를 내면 { kind: 'ext', label, file, detail(파일 이름으로 시작하는 오류 문장) }로 막는다: 그래서 한계는 마지막 멀쩡한 값에서 멈춘다.
function blockedBy(config, ctx, values) {
  return orOnExtensionError(() => blockedAt(config, ctx, values), (e) => ({ kind: 'ext', label: `확장 오류: ${e.message}`, file: e.file, detail: e.message }));
}

function blockedAt(config, ctx, values) {
  const f = ctx.run.frame(values);
  if (!f.ok) return { kind: 'solve', label: '슬라이더끼리 같은 치수를 정해 풀 수 없음' };
  const band = foldedBand(config, f.amounts);
  if (band) return { kind: 'band', label: band.label };
  const moved = ctx.boxes.map((b) => movedBox(b.probe, f));
  for (const [i, j] of ctx.pairs) {
    if (!boxesOverlap(moved[i], moved[j])) continue;
    const [a, b] = [ctx.boxes[i].part, ctx.boxes[j].part];
    // 확장 검사가 있으면 상자가 겹칠 때만 부르고 그 답을 따른다
    if (a !== b && f.overlap(a, b) === false) continue;
    return { kind: 'hit', label: `간섭: ${ctx.roleOf(a)} ↔ ${ctx.roleOf(b)}` };
  }
  return brokenRule(config, ctx, f);
}

// from → to로 갈 때 걸음 수. 한 걸음에 상자가 움직이는 거리가 가장 얇은 상자 두께의 절반을 넘지 않게 한다.
// 구간만 있을 때 좌표는 슬라이더 값에 선형이라 양 끝에서 잰 이동 거리를 고르게 나누면 된다.
// 확장 변형은 선형이 아닐 수 있어 양 끝만 보는 이 어림이 얇은 파츠를 지나칠 수 있다.
function stepsFor(config, ctx, values, id, from, to) {
  if (!Number.isFinite(ctx.thinnest)) return SAMPLES;
  const a = ctx.run.frame({ ...values, [id]: from });
  const b = ctx.run.frame({ ...values, [id]: to });
  if (!a.ok || !b.ok) return SAMPLES;
  return orOnExtensionError(() => {
    let far = 0;
    for (const box of ctx.boxes) {
      const [p, q] = [movedBox(box.probe, a), movedBox(box.probe, b)];
      for (let k = 0; k < 3; k++) far = Math.max(far, Math.abs(q[0][k] - p[0][k]), Math.abs(q[1][k] - p[1][k]));
    }
    return Math.min(MAX_STEPS, Math.max(SAMPLES, Math.ceil((2 * far) / ctx.thinnest)));
  }, () => SAMPLES);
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
// exts는 확장 묶음 { [file]: def }(deform과 같다).
export function limits(config, model, values = {}, exts = {}) {
  const ctx = limitContext(config, model, exts);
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

// 슬라이더 값 묶음(없는 id는 원본 값)에서 막은 원인 { kind, label, file?, detail? }. 막히지 않으면 null.
// 바깥 범위와 최소 두께는 보지 않는다(한계 끝의 원인일 뿐 값 하나를 막지 않는다). review가 쓴다.
export function whyBlocked(config, model, values = {}, exts = {}) {
  return blockedBy(config, limitContext(config, model, exts), values);
}

// 슬라이더 값(시작값 등)을 한계 안으로 맞춘다. 설정의 슬라이더 순서대로 하나씩 맞추며,
// 앞에서 맞춘 값이 뒤 슬라이더의 한계에 반영된다(아직 안 맞춘 뒤 슬라이더는 원본 값이다).
// 그래서 결과는 늘 막히지 않는 값이지만, 순서에 따라 가장 가까운 값보다 덜 갈 수 있다.
// 모르는 id와 숫자가 아닌 값은 버린다.
export function clampValues(config, model, values, exts = {}) {
  const ctx = limitContext(config, model, exts);
  const out = {};
  for (const id of Object.keys(config.sliders ?? {})) {
    const v = values[id];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const { min, max } = sliderLimit(config, ctx, out, id);
    out[id] = Math.min(Math.max(v, min), max);
  }
  return out;
}
