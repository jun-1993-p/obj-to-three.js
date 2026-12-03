// engine.mjs sha256 1a55a8b9a22afc5e73cc36d07e8e082d4a1c0437d5c7b99f19765d82f036b671
// build/bundle.mjs로 만든 브라우저용 엔진, 손으로 고치지 않는다. engine.mjs를 고치면 npm run bundle.
var OTT_ENGINE = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // core/engine.mjs
  var engine_exports = {};
  __export(engine_exports, {
    AXES: () => AXES,
    BOX_TOLERANCE: () => BOX_TOLERANCE,
    BUILTINS: () => BUILTINS,
    EXTENSION_CONTRACT: () => EXTENSION_CONTRACT,
    EXTENSION_FILE: () => EXTENSION_FILE,
    ExtensionError: () => ExtensionError,
    MOVES: () => MOVES,
    RULE_KINDS: () => RULE_KINDS,
    UNIT_MM: () => UNIT_MM,
    clampValues: () => clampValues,
    deform: () => deform,
    dimensions: () => dimensions,
    explodeLayout: () => explodeLayout,
    extensionProblem: () => extensionProblem,
    extensionTrial: () => extensionTrial,
    faceNormals: () => faceNormals,
    inBox: () => inBox,
    limits: () => limits,
    measure: () => measure,
    measureEnds: () => measureEnds,
    planeAxes: () => planeAxes,
    quadrantRegions: () => quadrantRegions,
    solve: () => solve,
    whyBlocked: () => whyBlocked
  });
  var AXES = { x: 0, y: 1, z: 2 };
  var MOVES = { after: 0, both: 0.5, before: 1 };
  var UNIT_MM = { mm: 1, cm: 10, m: 1e3 };
  var bandList = (config) => Object.values(config.bands ?? {});
  var BUILTINS = {
    // 사분면 아핀: 가운데를 기준으로 사분면이 나뉘는 판. 판은 위 축(model.up, 기본 z)에 수직이다.
    // { use: 'quadrant-affine', part, points: [{ a, b, c } × 4] }
    //  - 사분면마다 기준점 c(가운데 쪽 안쪽 모서리)와 a·b(바깥 변의 두 점). 가운데는 c 네 개의 평균.
    //  - 가운데에서 보아 c보다 바깥(두 축 모두)에 있는 점은 그 사분면의 아핀으로 옮긴다:
    //    a, b, c를 구간대로 옮긴 세 점이 아핀을 정한다. 그래서 바깥 변이 곧게 남는다.
    //  - 그 밖(가운데 십자)의 점과 위 축 좌표는 구간대로 옮긴다.
    "quadrant-affine": {
      prepare(config, entry) {
        const bands = bandList(config);
        const regions = quadrantRegions(config, entry.points);
        const [i, j] = regions.axes;
        const frames = entry.points.map((q) => {
          const u1 = [q.a[i] - q.c[i], q.a[j] - q.c[j]];
          const u2 = [q.b[i] - q.c[i], q.b[j] - q.c[j]];
          return { c: q.c, u1, u2, det: u1[0] * u2[1] - u2[0] * u1[1] };
        });
        return (amounts) => {
          const moveAxis = (p, a) => mapCoord(bands, "xyz"[a], p[a], amounts);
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
      }
    }
  };
  var planeAxes = (config) => {
    const up = Object.hasOwn(AXES, config.model?.up) ? AXES[config.model.up] : 2;
    return [0, 1, 2].filter((a) => a !== up);
  };
  function quadrantRegions(config, points) {
    const [i, j] = planeAxes(config);
    const center = [i, j].map((a) => points.reduce((s, q) => s + q.c[a], 0) / points.length);
    const reach2 = points.map((q) => [q.c[i] - center[0], q.c[j] - center[1]]);
    const inside = (k, p) => {
      const d = [p[i] - center[0], p[j] - center[1]];
      return [0, 1].every((e) => d[e] * Math.sign(reach2[k][e]) >= Math.abs(reach2[k][e]) - BOX_TOLERANCE);
    };
    return { axes: [i, j], center, inside, quadrantOf: (p) => reach2.findIndex((_, k) => inside(k, p)) };
  }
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
  var unitScale = (config) => UNIT_MM[config.model?.unit];
  function measure(config, m, amounts = {}) {
    const bands = bandList(config);
    const d = mapCoord(bands, m.axis, m.to, amounts) - mapCoord(bands, m.axis, m.from, amounts);
    return d * (unitScale(config) ?? 1);
  }
  function measureEnds(config, m, amounts = {}) {
    const bands = bandList(config);
    return [mapCoord(bands, m.axis, m.from, amounts), mapCoord(bands, m.axis, m.to, amounts)];
  }
  function equations(config, values) {
    const eqs = [];
    for (const [id, s] of Object.entries(config.sliders ?? {})) {
      const d0 = measure(config, s.measure);
      const v = values && id in values ? values[id] : d0;
      eqs.push({ measure: s.measure, adjust: s.adjust, target: v });
      for (const o of s.also ?? []) eqs.push({ measure: o.measure, adjust: o.adjust, target: measure(config, o.measure) * v / d0 });
    }
    return eqs;
  }
  function solve(config, values = {}) {
    if (Object.keys(values).length && unitScale(config) === void 0) {
      throw new Error("\uB2E8\uC704\uAC00 \uBBF8\uC815\uC774\uB77C \uC2AC\uB77C\uC774\uB354 \uAC12(mm)\uC744 \uD480 \uC218 \uC5C6\uC5B4\uC694.");
    }
    const eqs = equations(config, values);
    const names = eqs.map((e) => e.adjust);
    const n = names.length;
    const zero = Object.fromEntries(names.map((k) => [k, 0]));
    const amounts = { ...zero };
    if (new Set(names).size !== n) return { amounts, ok: false };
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
    names.forEach((k, i) => {
      amounts[k] = M[i][n] / M[i][i];
    });
    return { amounts, ok: true };
  }
  function dimensions(config, amounts) {
    const of = (obj) => Object.fromEntries(Object.entries(obj ?? {}).map(([id, d]) => [id, measure(config, d.measure, amounts)]));
    return { sliders: of(config.sliders), follows: of(config.follows) };
  }
  function motionOf(config, name, positions) {
    const bands = bandList(config);
    const builtin = (Array.isArray(config.builtins) ? config.builtins : []).find((b) => b?.part === name && Object.hasOwn(BUILTINS, b.use));
    if (builtin) {
      return { at: BUILTINS[builtin.use].prepare(config, builtin) };
    }
    const info = config.parts?.[name];
    const keep = typeof info?.keep === "string" ? info.keep : "";
    let anchor = null;
    if (keep) {
      const [mn, mx] = boxOfPositions(positions);
      anchor = Array.isArray(info.anchor) ? info.anchor : mn.map((v, a) => (v + mx[a]) / 2);
    }
    const axes = (amounts) => [0, 1, 2].map((a) => {
      const ax = "xyz"[a];
      if (!keep.includes(ax)) return (v) => mapCoord(bands, ax, v, amounts);
      const shift = mapCoord(bands, ax, anchor[a], amounts) - anchor[a];
      return (v) => v + shift;
    });
    return {
      axes,
      at: (amounts) => {
        const [fx, fy, fz] = axes(amounts);
        return (x, y, z) => [fx(x), fy(y), fz(z)];
      }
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
  function faceNormals(positions) {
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
  var QUARTER = Math.SQRT1_2;
  var quatMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
  function explodeLayout(sizes) {
    const items = sizes.map(([x2, y, z2], i) => {
      let turn = [0, 0, 0, 1];
      if (x2 < y && x2 <= z2) {
        turn = [0, 0, QUARTER, QUARTER];
        [x2, y] = [y, x2];
      } else if (z2 < y) {
        turn = [QUARTER, 0, 0, QUARTER];
        [y, z2] = [z2, y];
      }
      if (z2 > x2) {
        turn = quatMul([0, QUARTER, 0, QUARTER], turn);
        [x2, z2] = [z2, x2];
      }
      return { i, turn, size: [x2, y, z2] };
    });
    const order = items.slice().sort((p, q) => q.size[0] * q.size[2] - p.size[0] * p.size[2] || p.i - q.i);
    const biggest = Math.max(0, ...items.map((it) => Math.max(...it.size)));
    const gap = biggest * 0.06 || 1;
    const area = order.reduce((n, it) => n + (it.size[0] + gap) * (it.size[2] + gap), 0);
    const rowMax = Math.max(...order.map((it) => it.size[0]), Math.sqrt(area) * 1.4);
    let x = 0, z = 0, row = 0, width = 0;
    for (const it of order) {
      if (x > 0 && x + it.size[0] > rowMax) {
        x = 0;
        z += row + gap;
        row = 0;
      }
      it.at = [x + it.size[0] / 2, it.size[1] / 2, z + it.size[2] / 2];
      x += it.size[0] + gap;
      row = Math.max(row, it.size[2]);
      width = Math.max(width, x - gap);
    }
    const depth = z + row;
    for (const it of items) {
      it.at[0] -= width / 2;
      it.at[2] -= depth / 2;
    }
    return { items: items.map(({ turn, size, at }) => ({ turn, size, at })), width, depth };
  }
  var EXTENSION_CONTRACT = 1;
  var EXTENSION_FILE = /^ext\/[A-Za-z0-9_-]+\.js$/;
  var ExtensionError = class extends Error {
    constructor(file, msg) {
      super(`${file}: ${msg}`);
      this.name = "ExtensionError";
      this.file = file;
    }
  };
  function extensionProblem(def) {
    if (def === null || typeof def !== "object") return "OTT.extension({ contract, transform \uB610\uB294 overlap })\uC5D0 \uAC1D\uCCB4\uB97C \uB118\uAE30\uC138\uC694.";
    if (!Number.isInteger(def.contract) || def.contract < 1) return "contract(\uC57D\uC18D \uBC88\uD638)\uB97C 1 \uC774\uC0C1\uC758 \uC815\uC218\uB85C \uC801\uC73C\uC138\uC694.";
    if (def.contract > EXTENSION_CONTRACT) {
      return `\uC57D\uC18D \uBC88\uD638 ${def.contract}\uC774 \uD544\uC694\uD55C\uB370 \uACE0\uC815 \uCF54\uB4DC\uB294 ${EXTENSION_CONTRACT}\uC774\uC5D0\uC694. ott-setup\uC73C\uB85C \uC2A4\uD0AC\uC744 \uAC31\uC2E0\uD558\uC138\uC694.`;
    }
    if (typeof def.transform !== "function" && typeof def.overlap !== "function") return "transform\uC774\uB098 overlap \uD568\uC218\uAC00 \uC5C6\uC5B4\uC694.";
    return null;
  }
  var isArrayLike = (v) => Array.isArray(v) || ArrayBuffer.isView(v) && !(v instanceof DataView);
  var errText = (e) => e && typeof e === "object" && "message" in e ? e.message : String(e);
  var pairKey = (a, b) => JSON.stringify([a, b].sort());
  function freezeDeep(v) {
    if (v && typeof v === "object") {
      for (const k of Object.keys(v)) freezeDeep(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function extensionPositions(file, name, out, origLength) {
    const bad = (msg) => {
      throw new ExtensionError(file, `(\uD30C\uCE20 '${name}') ${msg}`);
    };
    let positions;
    if (isArrayLike(out)) {
      if (out.length !== origLength) {
        bad(`\uC88C\uD45C \uC218 ${out.length}\uAC00 \uC6D0\uBCF8 ${origLength}\uACFC \uB2EC\uB77C\uC694. \uC0C8 \uBA74\uC744 \uB9CC\uB4E4\uB824\uBA74 { vertices, faces }\uB85C \uB3CC\uB824\uC8FC\uC138\uC694.`);
      }
      positions = Array.from(out);
    } else if (out && typeof out === "object" && isArrayLike(out.vertices) && Array.isArray(out.faces)) {
      const v = out.vertices;
      if (v.length % 3) bad("vertices\uB294 [x,y,z, ...] \uC138 \uAC1C\uC529\uC774\uC5B4\uC57C \uD574\uC694.");
      const n = v.length / 3;
      if (!out.faces.length) bad("faces\uAC00 \uBE44\uC5C8\uC5B4\uC694. \uBA74\uC744 \uD558\uB098 \uC774\uC0C1 \uB3CC\uB824\uC8FC\uC138\uC694.");
      positions = [];
      for (const f of out.faces) {
        if (!Array.isArray(f) || f.length !== 3 || !f.every((k) => Number.isInteger(k) && k >= 0 && k < n)) {
          bad(`\uBA74 \uD615\uC2DD\uC774 \uD2C0\uB838\uC5B4\uC694: ${JSON.stringify(f)}. faces\uB294 \uAF2D\uC9D3\uC810 \uBC88\uD638(0\uBD80\uD130 ${n - 1}\uAE4C\uC9C0) \uC138 \uAC1C\uC9DC\uB9AC [i, j, k] \uBAA9\uB85D\uC774\uC5D0\uC694.`);
        }
        for (const k of f) positions.push(v[3 * k], v[3 * k + 1], v[3 * k + 2]);
      }
    } else {
      bad("\uC0C8 \uC88C\uD45C \uBC30\uC5F4\uC774\uB098 { vertices, faces }\uB97C \uB3CC\uB824\uC8FC\uC138\uC694.");
    }
    if (!positions.every(Number.isFinite)) bad("\uC22B\uC790\uAC00 \uC544\uB2CC \uC88C\uD45C\uAC00 \uB098\uC654\uC5B4\uC694.");
    return positions;
  }
  function extensionRunner(config, model, exts = {}) {
    const entries = Array.isArray(config.extensions) ? config.extensions : [];
    const transformFor = /* @__PURE__ */ new Map();
    const overlapFor = /* @__PURE__ */ new Map();
    const paramsOf = /* @__PURE__ */ new Map();
    for (const e of entries) {
      if (!e || typeof e !== "object" || typeof e.file !== "string") continue;
      paramsOf.set(e, freezeDeep(JSON.parse(JSON.stringify(e.params ?? {}))));
      for (const p of Array.isArray(e.parts) ? e.parts : []) if (!transformFor.has(p)) transformFor.set(p, e);
      for (const pr of Array.isArray(e.pairs) ? e.pairs : []) {
        if (Array.isArray(pr) && pr.length === 2 && !overlapFor.has(pairKey(...pr))) overlapFor.set(pairKey(...pr), { entry: e, order: pr });
      }
    }
    const defOf = (file, fn) => {
      const def = Object.hasOwn(exts, file) ? exts[file] : void 0;
      if (!def) throw new ExtensionError(file, "\uD30C\uC77C\uC774 \uC5C6\uAC70\uB098 OTT.extension\uC73C\uB85C \uB4F1\uB85D\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694.");
      const why = extensionProblem(def);
      if (why) throw new ExtensionError(file, why);
      if (typeof def[fn] !== "function") throw new ExtensionError(file, `${fn} \uD568\uC218\uAC00 \uC5C6\uC5B4\uC694.`);
      return def;
    };
    const geo = new Map(model.parts.map((p) => [p.name, p]));
    const motions = new Map(model.parts.map((p) => [p.name, motionOf(config, p.name, p.positions)]));
    let defaultsCache = null;
    const defaultsOf = () => defaultsCache ?? (defaultsCache = Object.fromEntries(Object.entries(config.sliders ?? {}).map(([id, s]) => [id, measure(config, s.measure)])));
    const originals = /* @__PURE__ */ new Map();
    const original = (name) => {
      if (!originals.has(name)) {
        const pos = geo.get(name).positions;
        originals.set(name, freezeDeep({ positions: Array.from(pos), box: boxOfPositions(pos) }));
      }
      return originals.get(name);
    };
    function frame(values = {}) {
      const { amounts, ok } = solve(config, values);
      const common = (params) => {
        const defaults = defaultsOf();
        const full = { ...defaults };
        for (const id of Object.keys(defaults)) if (id in values) full[id] = values[id];
        return { values: full, defaults: { ...defaults }, params };
      };
      const newFaces = /* @__PURE__ */ new Set();
      const bases = /* @__PURE__ */ new Map();
      const finals = /* @__PURE__ */ new Map();
      const frozenBases = /* @__PURE__ */ new Map();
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
            partsView[p.name] = Object.freeze({ name: p.name, positions: o.positions, box: o.box, get base() {
              return frozenBase(p.name);
            } });
          }
          Object.freeze(partsView);
        }
        return partsView;
      };
      const final = (name) => {
        if (finals.has(name)) return finals.get(name);
        const e = transformFor.get(name);
        let out = base(name);
        if (e) {
          const def = defOf(e.file, "transform");
          const o = original(name);
          const ctx = { ...common(paramsOf.get(e)), base: Array.from(base(name)), parts: allParts() };
          let got;
          try {
            got = def.transform({ name, positions: o.positions, box: o.box }, ctx);
          } catch (err) {
            throw new ExtensionError(e.file, `(\uD30C\uCE20 '${name}') \uC2E4\uD589 \uC911 \uC624\uB958: ${errText(err)}`);
          }
          out = extensionPositions(e.file, name, got, o.positions.length);
          if (!isArrayLike(got)) newFaces.add(name);
        }
        finals.set(name, out);
        return out;
      };
      const overlaps = /* @__PURE__ */ new Map();
      const overlap = (a, b) => {
        const key = pairKey(a, b);
        if (!overlaps.has(key)) overlaps.set(key, overlapOnce(key));
        return overlaps.get(key);
      };
      const overlapOnce = (key) => {
        const hit = overlapFor.get(key);
        if (!hit) return null;
        const { entry, order } = hit;
        const def = defOf(entry.file, "overlap");
        const view = (n) => {
          const pos = Object.freeze(Array.from(final(n)));
          return Object.freeze({ name: n, positions: pos, box: freezeDeep(boxOfPositions(pos)) });
        };
        let got;
        try {
          got = def.overlap(view(order[0]), view(order[1]), common(paramsOf.get(entry)));
        } catch (err) {
          throw new ExtensionError(entry.file, `(${order[0]} \u2194 ${order[1]}) \uC2E4\uD589 \uC911 \uC624\uB958: ${errText(err)}`);
        }
        if (typeof got !== "boolean") throw new ExtensionError(entry.file, `(${order[0]} \u2194 ${order[1]}) \uB2F5\uC774 \uCC38/\uAC70\uC9D3\uC774 \uC544\uB2C8\uC5D0\uC694.`);
        return got;
      };
      return { amounts, ok, final, overlap, newFaces: (name) => newFaces.has(name) };
    }
    return { frame, motions, transformFor, overlapFor, has: (name) => geo.has(name) };
  }
  function deform(config, model, values = {}, exts = {}) {
    const f = extensionRunner(config, model, exts).frame(values);
    const parts = model.parts.map((p) => {
      const positions = f.final(p.name);
      return { name: p.name, positions, normals: faceNormals(positions) };
    });
    return { parts, amounts: f.amounts, ok: f.ok };
  }
  function extensionTrial(config, model, values = {}, exts = {}) {
    const run = extensionRunner(config, model, exts);
    const frames = [run.frame(values), run.frame(values)];
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    const report = (file, kind, msg) => {
      if (seen.has(msg)) return;
      seen.add(msg);
      out.push({ file, kind, msg });
    };
    const compare = (file, label, call, same) => {
      const got = frames.map((f) => orOnExtensionError(() => ({ value: call(f) }), (error) => ({ error })));
      for (const g of got) if (g.error) report(g.error.file, "error", g.error.message);
      const [a, b] = got;
      const agree = a.error || b.error ? a.error?.message === b.error?.message : same(a.value, b.value);
      if (!agree) report(file, "differs", `${file}: (${label}) \uAC19\uC740 \uC785\uB825\uC5D0 \uB2E4\uB978 \uB2F5\uC744 \uB0C8\uC5B4\uC694(\uB450 \uBC88 \uC2E4\uD589). \uC0C1\uD0DC\xB7\uBB34\uC791\uC704 \uAC12\xB7\uC2DC\uAC04\uC5D0 \uAE30\uB300\uC9C0 \uB9C8\uC138\uC694.`);
      return agree && !a.error;
    };
    const sameArray = (p, q) => p.length === q.length && p.every((v, i) => Object.is(v, q[i]));
    const shaky = /* @__PURE__ */ new Set();
    for (const p of model.parts) {
      const e = run.transformFor.get(p.name);
      if (e && !compare(e.file, `\uD30C\uCE20 '${p.name}'`, (f) => f.final(p.name), sameArray)) shaky.add(p.name);
    }
    for (const { entry, order } of run.overlapFor.values()) {
      if (!order.every(run.has) || order.some((n) => shaky.has(n))) continue;
      compare(entry.file, `${order[0]} \u2194 ${order[1]}`, (f) => f.overlap(order[0], order[1]), Object.is);
    }
    return out;
  }
  var SAMPLES = 256;
  var MAX_STEPS = 2e4;
  var BISECT = 60;
  function outerRange(config, s) {
    const d0 = measure(config, s.measure);
    const lo = Number.isFinite(s.min) ? s.min : d0;
    const hi = Number.isFinite(s.max) ? s.max : d0;
    const range = { kind: "range", label: "\uBC14\uAE65 \uBC94\uC704" };
    const loWhy = s.thickness ? { kind: "thickness", label: "\uCD5C\uC18C \uB450\uAED8" } : range;
    return { lo, hi, loWhy, hiWhy: range };
  }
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
  var HIT_EPS = 1e-9;
  var BOX_TOLERANCE = 5e-3;
  var inBox = (box, positions, i) => [0, 1, 2].every((a) => positions[i + a] >= box[0][a] - BOX_TOLERANCE && positions[i + a] <= box[1][a] + BOX_TOLERANCE);
  function boxProbe(planes, motion, positions, inside) {
    if (!motion.axes) {
      const seen = /* @__PURE__ */ new Set();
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
      const lo = /* @__PURE__ */ new Map();
      const hi = /* @__PURE__ */ new Map();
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
  var boxesOverlap = (p, q) => [0, 1, 2].every((a) => p[0][a] < q[1][a] - HIT_EPS && q[0][a] < p[1][a] - HIT_EPS);
  function orOnExtensionError(fn, fallback) {
    try {
      return fn();
    } catch (e) {
      if (e instanceof ExtensionError) return fallback(e);
      throw e;
    }
  }
  function limitContext(config, model, exts) {
    if (unitScale(config) === void 0) throw new Error("\uB2E8\uC704\uAC00 \uBBF8\uC815\uC774\uB77C \uC2AC\uB77C\uC774\uB354 \uD55C\uACC4(mm)\uB97C \uACC4\uC0B0\uD560 \uC218 \uC5C6\uC5B4\uC694.");
    const run = extensionRunner(config, model, exts);
    const planes = [0, 1, 2].map((a) => [...new Set(bandList(config).filter((b) => AXES[b.axis] === a && b.range[0] === b.range[1]).map((b) => b.range[0]))]);
    const roleOf = (name) => config.parts?.[name]?.role ?? name;
    const named = model.parts.filter((p) => p.name !== "");
    const probeOf = (p, inside) => run.transformFor.has(p.name) ? extensionProbe(p.name, p.positions, inside) : boxProbe(planes, run.motions.get(p.name), p.positions, inside);
    const boxes = [];
    for (const p of named) {
      const hit = config.parts?.[p.name]?.hitboxes;
      const list = Array.isArray(hit) && hit.length ? hit : [null];
      for (const hb of list) {
        const inside = hb && ((pos, i) => inBox(hb, pos, i));
        boxes.push({ part: p.name, probe: probeOf(p, inside) });
      }
    }
    const f0 = run.frame({});
    const start = boxes.map((b) => orOnExtensionError(() => movedBox(b.probe, f0), () => b.probe.still));
    const apartAtStart = (a, b) => orOnExtensionError(() => f0.overlap(a, b) === false, () => true);
    const pairs = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i].part, boxes[j].part];
        if (!boxesOverlap(start[i], start[j]) || a !== b && apartAtStart(a, b)) pairs.push([i, j]);
      }
    }
    const extents = start.flatMap(([mn, mx]) => [0, 1, 2].map((a) => mx[a] - mn[a])).filter((e) => e > HIT_EPS);
    const thinnest = extents.length ? Math.min(...extents) : Infinity;
    const wholes = new Map(named.map((p) => [p.name, probeOf(p, null)]));
    return { run, boxes, pairs, roleOf, wholes, thinnest };
  }
  var RULE_KINDS = {
    // part의 상자가 of의 상자 안쪽에 있다(axis 한 축에서)
    inside: {
      parts: ["part", "of"],
      axis: true,
      holds: (r, box) => {
        const a = AXES[r.axis];
        const [p, o] = [box(r.part), box(r.of)];
        return p[0][a] >= o[0][a] - HIT_EPS && p[1][a] <= o[1][a] + HIT_EPS;
      },
      label: (r, roleOf) => `\uBD80\uCC29: ${roleOf(r.part)}\uAC00 ${roleOf(r.of)} \uC548\uCABD(${r.axis})`
    }
  };
  function brokenRule(config, ctx, f) {
    const cache = /* @__PURE__ */ new Map();
    const box = (name) => {
      if (!cache.has(name)) cache.set(name, movedBox(ctx.wholes.get(name), f));
      return cache.get(name);
    };
    for (const r of config.rules ?? []) {
      const kind = Object.hasOwn(RULE_KINDS, r.kind) ? RULE_KINDS[r.kind] : null;
      if (!kind) continue;
      if (!kind.holds(r, box)) return { kind: "rule", label: r.label || kind.label(r, ctx.roleOf) };
    }
    return null;
  }
  function blockedBy(config, ctx, values) {
    return orOnExtensionError(() => blockedAt(config, ctx, values), (e) => ({ kind: "ext", label: `\uD655\uC7A5 \uC624\uB958: ${e.message}`, file: e.file, detail: e.message }));
  }
  function blockedAt(config, ctx, values) {
    const f = ctx.run.frame(values);
    if (!f.ok) return { kind: "solve", label: "\uC2AC\uB77C\uC774\uB354\uB07C\uB9AC \uAC19\uC740 \uCE58\uC218\uB97C \uC815\uD574 \uD480 \uC218 \uC5C6\uC74C" };
    const band = foldedBand(config, f.amounts);
    if (band) return { kind: "band", label: band.label };
    const moved = ctx.boxes.map((b) => movedBox(b.probe, f));
    for (const [i, j] of ctx.pairs) {
      if (!boxesOverlap(moved[i], moved[j])) continue;
      const [a, b] = [ctx.boxes[i].part, ctx.boxes[j].part];
      if (a !== b && f.overlap(a, b) === false) continue;
      return { kind: "hit", label: `\uAC04\uC12D: ${ctx.roleOf(a)} \u2194 ${ctx.roleOf(b)}` };
    }
    return brokenRule(config, ctx, f);
  }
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
      return Math.min(MAX_STEPS, Math.max(SAMPLES, Math.ceil(2 * far / ctx.thinnest)));
    }, () => SAMPLES);
  }
  function reach(blocked, from, to, toWhy, steps) {
    const here = blocked(from);
    if (here) return { at: from, why: here };
    let good = from;
    for (let i = 1; i <= steps; i++) {
      const v = from + (to - from) * i / steps;
      const why = blocked(v);
      if (!why) {
        good = v;
        continue;
      }
      let bad = v;
      let badWhy = why;
      for (let k = 0; k < BISECT; k++) {
        const m = (good + bad) / 2;
        const w = blocked(m);
        if (w) {
          bad = m;
          badWhy = w;
        } else good = m;
      }
      return { at: good, why: badWhy };
    }
    return { at: to, why: toWhy };
  }
  function limits(config, model, values = {}, exts = {}) {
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
  function whyBlocked(config, model, values = {}, exts = {}) {
    return blockedBy(config, limitContext(config, model, exts), values);
  }
  function clampValues(config, model, values, exts = {}) {
    const ctx = limitContext(config, model, exts);
    const out = {};
    for (const id of Object.keys(config.sliders ?? {})) {
      const v = values[id];
      if (typeof v !== "number" || !Number.isFinite(v)) continue;
      const { min, max } = sliderLimit(config, ctx, out, id);
      out[id] = Math.min(Math.max(v, min), max);
    }
    return out;
  }
  return __toCommonJS(engine_exports);
})();
