// 확장 변형·확장 검사 계약 시험. 엔진 공개 함수(deform, limits, clampValues, extensionTrial)와
// Node 로더(loadExtensions)만 본다. 확장은 { [file]: OTT.extension에 넘긴 객체 } 묶음으로 엔진에 준다.
// 단위는 mm라 좌표 차이가 곧 슬라이더 값이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadExtensions } from '../core/ext-load.mjs';
import { EXTENSION_CONTRACT, clampValues, deform, extensionTrial, limits } from '../core/engine.mjs';

// 상자 하나의 삼각형 좌표(12개 면, 바깥쪽이 앞면)
function cuboid([x0, y0, z0], [x1, y1, z1]) {
  const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  return [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
    .flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(v));
}
const near = (got, want, msg, eps = 1e-6) => assert.ok(Math.abs(got - want) < eps, `${msg ?? ''} ${got} ≠ ${want}`);
const points = (pos) => Array.from({ length: pos.length / 3 }, (_, i) => pos.slice(3 * i, 3 * i + 3));
const range = (pos, a) => {
  const vs = points(pos).map((p) => p[a]);
  return [Math.min(...vs), Math.max(...vs)];
};

// x 0~10의 판(구간 0~10 전체)과 그 위 손잡이(x 6~8, z 1~3). 판 길이 슬라이더가 구간을 늘인다.
// 손잡이에 확장 변형(ext/lift.js)을 건다.
const panel = (extra = {}) => ({
  config: {
    model: { unit: 'mm' },
    parts: { 판: { role: '판' }, 손잡이: { role: '손잡이' } },
    bands: { len: { axis: 'x', range: [0, 10], grow: 'len', moves: 'after', label: '판 가운데' } },
    sliders: { len: { label: '판 길이', measure: { axis: 'x', from: 0, to: 10 }, adjust: 'len', min: 1, max: 40 } },
    extensions: [{ file: 'ext/lift.js', parts: ['손잡이'], params: { per: 0.5 } }],
    ...extra,
  },
  model: {
    parts: [
      { name: '판', positions: cuboid([0, 0, 0], [10, 4, 1]) },
      { name: '손잡이', positions: cuboid([6, 1, 1], [8, 3, 3]) },
    ],
  },
});
const partOf = (r, name) => r.parts.find((p) => p.name === name);

// 손잡이를 기본 결과에서 (판 길이 - 기본값) × per 만큼 위로 올린다
const lift = {
  contract: 1,
  transform(part, ctx) {
    const out = ctx.base;
    const dz = (ctx.values.len - ctx.defaults.len) * ctx.params.per;
    for (let i = 2; i < out.length; i += 3) out[i] += dz;
    return out;
  },
};

test('확장 변형(좌표만): 기본 결과(구간)에 확장이 바꾼 좌표가 변형 결과에 반영되고 노멀도 다시 계산된다', () => {
  const { config, model } = panel();
  const r = deform(config, model, { len: 20 }, { 'ext/lift.js': lift });
  const knob = partOf(r, '손잡이');
  assert.deepEqual(range(knob.positions, 0), [12, 16]); // 구간: x 6~8 → 12~16
  assert.deepEqual(range(knob.positions, 2), [6, 8]); // 확장: z 1~3 + (20-10)·0.5
  assert.equal(knob.normals.length, knob.positions.length);
  assert.deepEqual(range(partOf(r, '판').positions, 2), [0, 1]); // 확장이 없는 파츠는 그대로
});

// 판 위에 살을 판 길이 10mm마다 하나씩 새로 만든다(새 면). 판의 기본 결과(ctx.parts)를 읽어 자리를 잡는다.
const slats = {
  contract: 1,
  transform(part, ctx) {
    const x1 = Math.max(...ctx.parts['판'].base.filter((_, i) => i % 3 === 0));
    const n = Math.floor(x1 / 10);
    const vertices = [];
    const faces = [];
    for (let k = 0; k < n; k++) {
      const x = 10 * k + 5;
      const o = vertices.length / 3;
      vertices.push(x, 1, 1, x + 1, 1, 1, x, 3, 1, x, 1, 2);
      faces.push([o, o + 2, o + 1], [o, o + 1, o + 3], [o, o + 3, o + 2], [o + 1, o + 2, o + 3]);
    }
    return { vertices, faces };
  },
};

test('확장 변형(새 면): 다른 파츠의 기본 결과를 읽어 새 면을 만들고, 면 수가 값에 따라 바뀐다', () => {
  const { config, model } = panel({ extensions: [{ file: 'ext/slats.js', parts: ['손잡이'] }] });
  const exts = { 'ext/slats.js': slats };
  for (const [len, n] of [[10, 1], [35, 3]]) {
    const knob = partOf(deform(config, model, { len }, exts), '손잡이');
    assert.equal(knob.positions.length, n * 4 * 9, `살 ${n}개(${len})`);
    assert.equal(knob.normals.length, knob.positions.length);
  }
});

test('확장 변형: 확장이 받은 원본과 다른 파츠를 고치려 해도 모델과 다음 결과는 그대로다', () => {
  const { config, model } = panel();
  const before = model.parts.map((p) => p.positions.slice());
  const vandal = {
    contract: 1,
    transform(part, ctx) {
      try { part.positions[0] = 999; } catch {}
      try { ctx.parts['판'].base[0] = 999; } catch {}
      return ctx.base;
    },
  };
  const r = deform(config, model, { len: 20 }, { 'ext/lift.js': vandal });
  assert.deepEqual(model.parts.map((p) => p.positions), before);
  assert.deepEqual(range(partOf(r, '판').positions, 0), [0, 20]);
});

// 손잡이 위(z 6~7)에 선반을 둔다. 확장이 손잡이를 (len - 10)·0.5만큼 올리므로
// 손잡이 윗면 3 + (len - 10)/2가 6에 닿는 len 16에서 막힌다. 줄이면 손잡이가 판(z 0~1)으로 내려가 바로 막힌다.
const shelved = () => {
  const s = panel();
  s.config.parts.선반 = { role: '선반' };
  s.model.parts.push({ name: '선반', positions: cuboid([0, 0, 6], [10, 4, 7]) });
  return s;
};

test('한계: 확장 변형의 결과로 간섭을 보고, 역산한 값도 그 한계 안으로 맞춘다', () => {
  const { config, model } = shelved();
  const exts = { 'ext/lift.js': lift };
  const l = limits(config, model, {}, exts).len;
  near(l.max, 16, 'max');
  assert.equal(l.maxWhy.label, '간섭: 손잡이 ↔ 선반');
  near(l.min, 10, 'min');
  assert.equal(l.minWhy.label, '간섭: 판 ↔ 손잡이');
  near(clampValues(config, model, { len: 30 }, exts).len, 16, '맞춘 값');
  // 설정에 확장이 없으면 손잡이가 늘기만 해서 선반에 닿지 않는다
  assert.equal(limits({ ...config, extensions: [] }, model).len.maxWhy.kind, 'range');
});

// ㄱ자 선반: 윗판(z 6~7)과 기둥(x 0~1, z 1~6). 상자로는 처음부터 손잡이(x 6~8, z 1~3)와 겹치지만 실제로는 떨어져 있다.
// 확장 검사(ext/notch.js)가 손잡이 윗면이 윗판 밑(z 6)을 넘는지만 본다.
const hooked = () => {
  const s = panel();
  s.config.parts.선반 = { role: '선반' };
  s.config.extensions.push({ file: 'ext/notch.js', pairs: [['선반', '손잡이']], params: { under: 6 } });
  s.model.parts.push({ name: '선반', positions: [...cuboid([0, 0, 6], [10, 4, 7]), ...cuboid([0, 0, 1], [1, 4, 6])] });
  return s;
};
const boxesMeet = (p, q) => [0, 1, 2].every((a) => p[0][a] < q[1][a] && q[0][a] < p[1][a]);

test('확장 검사: 상자가 겹칠 때만 불리고, 원래 상자가 겹친 두 파츠도 확장 검사가 떨어졌다고 하면 간섭을 본다', () => {
  const { config, model } = hooked();
  const calls = [];
  const notch = {
    contract: 1,
    overlap(a, b, ctx) {
      calls.push([a.name, b.name, boxesMeet(a.box, b.box)]);
      return Math.max(...b.positions.filter((_, i) => i % 3 === 2)) > ctx.params.under;
    },
  };
  const exts = { 'ext/lift.js': lift, 'ext/notch.js': notch };
  const l = limits(config, model, {}, exts).len;
  near(l.max, 16, 'max');
  assert.equal(l.maxWhy.label, '간섭: 손잡이 ↔ 선반');
  assert.ok(calls.length > 0, '불렸다');
  assert.ok(calls.every(([a, b, meet]) => a === '선반' && b === '손잡이' && meet), '설정 순서대로, 상자가 겹칠 때만');
  // 확장 검사가 없으면 원래 겹친 상자라 보지 않는다
  const plain = limits({ ...config, extensions: [config.extensions[0]] }, model, {}, exts).len;
  assert.equal(plain.maxWhy.kind, 'range');
});

// len이 30을 넘으면 고장 나는 확장 변형들
const breaksAbove30 = (bad) => ({
  contract: 1,
  transform(part, ctx) {
    return ctx.values.len > 30 ? bad(ctx) : ctx.base;
  },
});
const failures = {
  예외: () => { throw new Error('일부러'); },
  '좌표 수 불일치': (ctx) => ctx.base.slice(3),
  '숫자 아닌 값': (ctx) => ctx.base.map((v, i) => (i === 4 ? Math.sqrt(-1) : v)),
  '문자열 좌표': (ctx) => ctx.base.map((v, i) => (i === 4 ? '1' : v)),
  '면 형식 오류': () => ({ vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0], faces: [[0, 1, 3]] }),
  '반환 없음': () => undefined,
};

for (const [what, bad] of Object.entries(failures)) {
  test(`확장 오류(${what}): deform은 파일 이름이 든 오류를 던지고, 한계는 마지막 멀쩡한 값에서 멈춘다`, () => {
    const { config, model } = panel();
    const exts = { 'ext/lift.js': breaksAbove30(bad) };
    assert.throws(() => deform(config, model, { len: 35 }, exts), (e) => e.name === 'ExtensionError' && e.file === 'ext/lift.js' && /ext\/lift\.js/.test(e.message) && /손잡이/.test(e.message));
    assert.doesNotThrow(() => deform(config, model, { len: 30 }, exts));
    const l = limits(config, model, {}, exts).len;
    near(l.max, 30, 'max', 1e-6);
    assert.equal(l.maxWhy.kind, 'ext');
    assert.match(l.maxWhy.label, /ext\/lift\.js/);
    near(clampValues(config, model, { len: 38 }, exts).len, 30, '맞춘 값', 1e-6);
  });
}

test('확장 검사 오류: 답이 참/거짓이 아니거나 예외면 그 값에서 막고 파일 이름을 보인다', () => {
  for (const overlap of [() => 'no', () => { throw new Error('일부러'); }]) {
    const { config, model } = hooked();
    const l = limits(config, model, {}, { 'ext/lift.js': lift, 'ext/notch.js': { contract: 1, overlap } }).len;
    assert.equal(l.maxWhy.kind, 'ext');
    assert.match(l.maxWhy.label, /ext\/notch\.js/);
  }
});

test('약속 번호가 고정 코드보다 높으면 알리고 멈춘다: deform은 던지고 한계는 원본 값에서 움직이지 않는다', () => {
  const { config, model } = panel();
  const exts = { 'ext/lift.js': { ...lift, contract: EXTENSION_CONTRACT + 1 } };
  assert.throws(() => deform(config, model, {}, exts), /ext\/lift\.js: 약속 번호 2이 필요한데 고정 코드는 1/);
  const l = limits(config, model, {}, exts).len;
  assert.deepEqual([l.min, l.max, l.maxWhy.kind], [10, 10, 'ext']);
});

test('두 번 실행 비교(extensionTrial): 같은 입력에 다른 답을 내는 확장 변형·검사를 파일 이름과 함께 잡는다', () => {
  const { config, model } = hooked();
  let n = 0;
  const drifting = { contract: 1, transform: (part, ctx) => ctx.base.map((v) => v + 1e-3 * n++) };
  const flipping = { contract: 1, overlap: () => n++ % 2 === 0 };
  const notch = { contract: 1, overlap: () => false };
  assert.deepEqual(extensionTrial(config, model, { len: 20 }, { 'ext/lift.js': lift, 'ext/notch.js': notch }), []);
  const trial = (exts) => extensionTrial(config, model, { len: 20 }, exts).map((f) => {
    assert.ok(f.msg.startsWith(`${f.file}: `), f.msg);
    return [f.file, f.kind];
  });
  assert.deepEqual(trial({ 'ext/lift.js': lift, 'ext/notch.js': flipping }), [['ext/notch.js', 'differs']]);
  // 변형이 어긋나면 그 파츠의 확장 검사는 같은 원인으로 어긋나므로 변형만 알린다
  assert.deepEqual(trial({ 'ext/lift.js': drifting, 'ext/notch.js': notch }), [['ext/lift.js', 'differs']]);
});

test('두 번 실행 비교: 확장이 오류를 내면 파일 이름이 든 오류로 돌려준다', () => {
  const { config, model } = panel();
  const found = extensionTrial(config, model, { len: 35 }, { 'ext/lift.js': breaksAbove30(failures.예외) });
  assert.deepEqual(found.map((f) => [f.file, f.kind]), [['ext/lift.js', 'error']]);
  assert.match(found[0].msg, /^ext\/lift\.js: \(파츠 '손잡이'\) 실행 중 오류: 일부러/);
});

// ---- Node 로더 ----

// 임시 프로젝트 폴더에 ext/ 파일을 쓴다
function projectWith(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-ext-'));
  fs.mkdirSync(path.join(dir, 'ext'));
  for (const [name, code] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), code);
  return dir;
}
const LIFT_JS = `
OTT.extension({
  contract: 1,
  transform(part, ctx) {
    const out = ctx.base;
    const dz = (ctx.values.len - ctx.defaults.len) * ctx.params.per;
    for (let i = 2; i < out.length; i += 3) out[i] += dz;
    return out;
  },
});`;

test('로더: ext/의 classic 스크립트가 OTT.extension으로 등록한 것을 설정의 file 이름으로 엔진에 준다', () => {
  const { config, model } = panel();
  const dir = projectWith({ 'ext/lift.js': LIFT_JS });
  const { exts, errors } = loadExtensions(dir, config);
  assert.deepEqual(errors, []);
  const knob = partOf(deform(config, model, { len: 20 }, exts), '손잡이');
  assert.deepEqual(range(knob.positions, 2), [6, 8]);
});

test('로더: 파일 없음·문법 오류·등록 안 함·두 번 등록·약속 번호 높음을 파일 이름과 설정 경로로 알린다', () => {
  const files = {
    'ext/syntax.js': 'OTT.extension({ contract: 1, transform( })',
    'ext/silent.js': '// 등록하지 않는다',
    'ext/twice.js': `${LIFT_JS}\n${LIFT_JS}`,
    'ext/future.js': 'OTT.extension({ contract: 2, transform: (p, c) => c.base })',
    'ext/throws.js': 'throw new Error("읽다가 일부러")',
  };
  const dir = projectWith(files);
  const config = { extensions: [{ file: 'ext/missing.js', parts: ['a'] }, ...Object.keys(files).map((file) => ({ file, parts: ['a'] }))] };
  const { errors } = loadExtensions(dir, config);
  const byFile = Object.fromEntries(errors.map((e) => [e.file, e]));
  assert.deepEqual(Object.keys(byFile).sort(), ['ext/future.js', 'ext/missing.js', 'ext/silent.js', 'ext/syntax.js', 'ext/throws.js', 'ext/twice.js']);
  assert.equal(byFile['ext/missing.js'].path, '/extensions/0/file');
  assert.match(byFile['ext/missing.js'].msg, /^ext\/missing\.js: 파일이 없어요/);
  assert.match(byFile['ext/future.js'].msg, /약속 번호 2이 필요한데/);
  assert.match(byFile['ext/throws.js'].msg, /읽다가 일부러/);
  for (const e of errors) assert.ok(e.msg.startsWith(`${e.file}: `), e.msg);
});

test('로더: ext/<영문 이름>.js가 아닌 경로는 읽지도 돌리지도 않는다(경로 오류는 검사기가 알린다)', () => {
  const dir = projectWith({ 'outside.js': 'OTT.extension({ contract: 1, transform: (p, c) => c.base })' });
  const { exts, errors } = loadExtensions(path.join(dir, 'ext'), { extensions: [{ file: '../outside.js', parts: ['a'] }] });
  assert.deepEqual([exts, errors], [{}, []]);
});
