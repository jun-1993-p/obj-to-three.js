/* PROTOTYPE (버릴 코드): 고정 코드 흉내. 화면(DOM)을 모른다. 모델과 구간 변형은 가짜다.
   확장 파일은 OTT.extension({...}) 로 자기를 등록하기만 한다. */
(function () {
  const CONTRACT = 1;
  const files = {};
  const OTT = (globalThis.OTT = {
    extension(def) {
      const src = globalThis.OTT_LOADING || document.currentScript.getAttribute('src');
      files[src.replace(/^.*?(ext\/)/, '$1')] = def;
    },
  });

  /* ---- 가짜 모델 (정면, cm). 점은 [x, y, z, x, y, z, ...] ---- */
  const D = { w: 100, h: 70, s: 24 };
  const poly = pts => Float32Array.from(pts.flatMap(([x, z]) => [x, 0, z]));
  const rect = (x0, x1, z0, z1) => poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
  const arch = [];
  for (let i = 0; i <= 20; i++) { const t = 1 - i / 10; arch.push([45 * t, 52 + 6 * (1 - t * t)]); }
  const ORIGINAL = {
    '상판': rect(-53, 53, 66, 70),
    '왼쪽 다리': rect(-50, -45, 0, 66),
    '오른쪽 다리': rect(45, 50, 0, 66),
    '에이프런': poly([[-45, 66], [45, 66], ...arch]),
    '보강대': poly([[-45, 8], [-15, 38], [-15, 42], [-45, 12]]),
    '선반': rect(-12, 12, 10, 13),
  };
  /* 가짜 '늘이는 구간 + 내장 변형' 결과 */
  const intervals = {
    '상판': (x, z, v) => [x + Math.sign(x) * (v.w - D.w) / 2, z + (v.h - D.h)],
    '왼쪽 다리': (x, z, v) => [x - (v.w - D.w) / 2, z > 33 ? z + (v.h - D.h) : z],
    '오른쪽 다리': (x, z, v) => [x + (v.w - D.w) / 2, z > 33 ? z + (v.h - D.h) : z],
    '에이프런': (x, z, v) => [x * (v.w - 10) / 90, z + (v.h - D.h)],
    '보강대': (x, z, v) => [x - (v.w - D.w) / 2, z],
    '선반': (x, z, v) => [x * v.s / D.s, z],
  };

  const box = p => {
    const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (let i = 0; i < p.length; i++) { const k = i % 3; b.min[k] = Math.min(b.min[k], p[i]); b.max[k] = Math.max(b.max[k], p[i]); }
    return b;
  };
  const boxHit = (a, b) => [0, 2].every(k => a.min[k] < b.max[k] - 0.01 && b.min[k] < a.max[k] - 0.01);
  const PAIRS = [['선반', '보강대'], ['선반', '왼쪽 다리'], ['선반', '오른쪽 다리'], ['에이프런', '보강대']];

  function create(config) {
    const calls = { transform: 0, overlap: 0 };
    const defOf = e => {
      const def = files[e.file];
      if (!def) throw new Error(`${e.file}: 파일이 없거나 등록하지 않았어요.`);
      if (def.contract > CONTRACT) throw new Error(`${e.file}: 약속 ${def.contract}이 필요한데 고정 코드는 ${CONTRACT}이에요.`);
      return def;
    };

    /* 값 → 형상. 확장 변형이 걸린 파츠는 확장의 결과를 쓴다. */
    function shape(v) {
      const parts = {};
      for (const [name, src] of Object.entries(ORIGINAL)) {
        const base = src.slice();
        for (let i = 0; i < base.length; i += 3) [base[i], base[i + 2]] = intervals[name](src[i], src[i + 2], v);
        parts[name] = base;
        const e = config.extensions.find(e => e.transform && e.parts.includes(name));
        if (!e) continue;
        const def = defOf(e);
        let out;
        try {
          calls.transform++;
          out = def.transform({ name, positions: src.slice(), box: box(src) },
            { values: { ...v }, defaults: { ...D }, params: { ...e.params }, base: base.slice() });
        } catch (err) { throw new Error(`${e.file} (${name}): 실행 중 오류 — ${err.message}`); }
        if (!out || out.length !== src.length) throw new Error(`${e.file} (${name}): 좌표 수가 원본(${src.length / 3}점)과 달라요.`);
        if (!out.every(Number.isFinite)) throw new Error(`${e.file} (${name}): 숫자가 아닌 좌표가 나왔어요.`);
        parts[name] = out;
      }
      return parts;
    }

    const centerZ = a => { for (let i = 6; i < a.length; i += 3) if (Math.abs(a[i]) < 0.01) return a[i + 2]; return 0; };

    /* 막은 원인. 없으면 null */
    function blocked(v) {
      let parts;
      try { parts = shape(v); } catch (err) { return '확장 오류: ' + err.message; }
      const a = parts['에이프런'];
      if (a[5] - centerZ(a) < config.minThickness - 0.001) return `최소 두께: 에이프런 가운데 ${config.minThickness} cm`;
      for (const [x, y] of PAIRS) {
        if (!boxHit(box(parts[x]), box(parts[y]))) continue;
        const e = config.extensions.find(e => e.overlap && e.pairs.some(p => p.includes(x) && p.includes(y)));
        if (!e) return `간섭(상자 검사): ${x} ↔ ${y}`;
        let hit;
        try {
          calls.overlap++;
          hit = defOf(e).overlap({ name: x, positions: parts[x].slice() }, { name: y, positions: parts[y].slice() },
            { values: { ...v }, params: { ...e.params } });
        } catch (err) { return `확장 오류: ${e.file}: ${err.message}`; }
        if (typeof hit !== 'boolean') return `확장 오류: ${e.file}: 답이 참/거짓이 아니에요.`;
        if (hit) return `간섭(정밀 검사): ${x} ↔ ${y}`;
      }
      return null;
    }

    /* 재는 치수: 설정에는 재는 곳만 있고, 조절할 늘이는 양(h)은 엔진이 찾는다 */
    const clearance = v => centerZ(shape(v)['에이프런']);
    function solveH(v, target) {
      let lo = 20, hi = 160;
      for (let n = 0; n < 40; n++) { const m = (lo + hi) / 2; if (clearance({ ...v, h: m }) < target) lo = m; else hi = m; }
      return Math.round((lo + hi) * 50) / 100;
    }

    const SLIDERS = { w: { name: '폭', min: 70, max: 220 }, h: { name: '높이', min: 50, max: 100 }, s: { name: '선반 폭', min: 10, max: 90 } };
    let values = { ...D }, keep = null, note = '처음 상태';
    const apply = (id, x) => {
      const v = { ...values, [id]: x };
      return keep == null || id === 'h' ? v : { ...v, h: solveH(v, keep) };
    };

    /* 지금 값에서 to 쪽으로 1씩 가며 처음 막히기 직전까지 */
    function walk(id, to) {
      let good = values[id], why = null;
      while (good !== to) {
        const next = to > good ? Math.min(to, good + 1) : Math.max(to, good - 1);
        try { why = blocked(apply(id, next)); } catch (err) { why = '확장 오류: ' + err.message; }
        if (why) break;
        good = next;
      }
      return { at: good, why };
    }

    return {
      calls,
      set(id, target) {
        const s = SLIDERS[id];
        target = Math.min(s.max, Math.max(s.min, target));
        const r = walk(id, target);
        if (r.at !== values[id]) values = apply(id, r.at);
        if (id === 'h') keep = null;
        note = r.why ? `${s.name} ${target} 요청 → ${r.at}에서 멈춤 (${r.why})` : `${s.name} → ${r.at}`;
      },
      setClearance(t) {
        let h, why;
        try { h = solveH(values, t); why = blocked({ ...values, h }); } catch (err) { why = err.message; }
        if (why) { note = `아치 아래 높이 ${t} 요청 → 막힘 (${why})`; return; }
        keep = t; values = { ...values, h };
        note = `아치 아래 높이 → ${t} (엔진이 높이 ${h}를 찾음). 이제 폭을 바꿔도 이 값을 지켜요.`;
      },
      state() {
        let parts = null, error = blocked(values), clear = null;
        try { parts = shape(values); clear = Math.round(clearance(values) * 100) / 100; } catch (err) { error = err.message; }
        const limits = Object.entries(SLIDERS).map(([id, s]) => {
          const lo = walk(id, s.min), hi = walk(id, s.max);
          const r = x => Math.round(x * 100) / 100;
          return { id, name: s.name, value: r(values[id]), min: r(lo.at), minWhy: lo.why, max: r(hi.at), maxWhy: hi.why };
        });
        return { values, keep, clear, limits, parts, error, note };
      },
    };
  }
  OTT.engine = { create };
})();
