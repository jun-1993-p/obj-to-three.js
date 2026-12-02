// 버릴 코드(프로토타입). 설정 JSON 시안의 값을 계산하고 검사한다. 브라우저·node 공용.
(function (root) {
  const AX = { x: 0, y: 1, z: 2 };
  const MOVES = { after: 0, both: 0.5, before: 1 };   // 늘어난 만큼 어느 쪽이 밀려나는가
  const UNIT_MM = { mm: 1, cm: 10, m: 1000 };
  const BUILTINS = { 'quadrant-affine': true };
  const r3 = (x) => Math.round(x * 1000) / 1000;

  function boxOf(pos) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i++) { const a = i % 3; mn[a] = Math.min(mn[a], pos[i]); mx[a] = Math.max(mx[a], pos[i]); }
    return [mn.map(r3), mx.map(r3)];
  }
  function parseOBJ(text) {
    const v = [], g = {}; let cur = null;
    for (const line of text.split(/\r?\n/)) {
      const p = line.trim().split(/\s+/);
      if (p[0] === 'v') v.push([+p[1], +p[2], +p[3]]);
      else if (p[0] === 'g' || p[0] === 'o') { const n = p.slice(1).join(' '); cur = g[n] || (g[n] = []); }
      else if (p[0] === 'f') {
        const c = p.slice(1).map((s) => { const i = parseInt(s, 10); return v[i < 0 ? v.length + i : i - 1]; });
        for (let i = 1; i + 1 < c.length; i++) cur.push(...c[0], ...c[i], ...c[i + 1]);
      }
    }
    for (const k in g) if (!g[k].length) delete g[k];
    return g;
  }

  // ---------- 변형 ----------
  function mapAxis(cfg, a, v, amt) {
    let t = v;
    for (const b of Object.values(cfg.bands || {})) {
      if (AX[b.axis] !== a) continue;
      const [lo, hi] = b.range;
      const u = hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : (v > lo ? 1 : 0);
      t += (amt[b.grow] || 0) * (u - MOVES[b.moves]);
    }
    return t;
  }
  // 내장 변형: 가운데 기준 사분면마다 기준점 3개(a, b, c)로 아핀
  function quadrant(cfg, entry, p, amt) {
    const x = p[0], y = p[1];
    for (const q of entry.points) {
      const A = q.a, B = q.b, C = q.c;
      if (!(x * C[0] > 0 && y * C[1] > 0 && Math.abs(x) > Math.abs(C[0]) + 0.15 && Math.abs(y) > Math.abs(C[1]) + 0.15)) continue;
      const m = (s) => [mapAxis(cfg, 0, s[0], amt), mapAxis(cfg, 1, s[1], amt)];
      const A2 = m(A), B2 = m(B), C2 = m(C);
      const u1 = [A[0] - C[0], A[1] - C[1]], u2 = [B[0] - C[0], B[1] - C[1]];
      const v1 = [A2[0] - C2[0], A2[1] - C2[1]], v2 = [B2[0] - C2[0], B2[1] - C2[1]];
      const det = u1[0] * u2[1] - u2[0] * u1[1];
      const dx = x - C[0], dy = y - C[1];
      const s = (dx * u2[1] - u2[0] * dy) / det, t = (u1[0] * dy - dx * u1[1]) / det;
      return [C2[0] + s * v1[0] + t * v2[0], C2[1] + s * v1[1] + t * v2[1], mapAxis(cfg, 2, p[2], amt)];
    }
    return null;
  }
  function mapPoint(cfg, p, amt, part) {
    for (const e of cfg.builtins || []) {
      if (e.part === part && e.use === 'quadrant-affine') { const r = quadrant(cfg, e, p, amt); if (r) return r; }
    }
    const info = part && cfg.parts && cfg.parts[part];
    return [0, 1, 2].map((a) => {
      if (info && (info.keep || '').includes('xyz'[a])) {   // 형상 유지: 기준점만큼 이동
        const anchor = info.anchor ? info.anchor[a] : a === 2 ? info.box[0][a] : (info.box[0][a] + info.box[1][a]) / 2;
        return p[a] + mapAxis(cfg, a, anchor, amt) - anchor;
      }
      return mapAxis(cfg, a, p[a], amt);
    });
  }
  // 잰 치수(mm). {axis, from, to} = 한 축의 두 좌표, {line, point} = 선에서 점까지 거리
  function measure(cfg, m, amt) {
    const k = UNIT_MM[cfg.model.unit];
    if (m.axis) { const a = AX[m.axis]; return (mapAxis(cfg, a, m.to, amt) - mapAxis(cfg, a, m.from, amt)) * k; }
    const [A, B] = m.line.map((p) => mapPoint(cfg, p, amt, m.part)), P = mapPoint(cfg, m.point, amt, m.part);
    const dx = B[0] - A[0], dy = B[1] - A[1];
    return (Math.abs((P[0] - A[0]) * dy - (P[1] - A[1]) * dx) / Math.hypot(dx, dy)) * k;
  }

  // 모든 슬라이더가 지금 값을 지키도록 늘이는 양을 함께 푼다.
  function solve(cfg, values) {
    const eq = [];
    for (const [id, s] of Object.entries(cfg.sliders || {})) {
      const d0 = measure(cfg, s.measure, {}), v = values && id in values ? values[id] : d0;
      eq.push({ m: s.measure, adjust: s.adjust, target: v });
      for (const o of s.also || []) eq.push({ m: o.measure, adjust: o.adjust, target: measure(cfg, o.measure, {}) * v / d0 });
    }
    const names = eq.map((e) => e.adjust), amt = Object.fromEntries(names.map((n) => [n, 0]));
    const n = names.length;
    for (let it = 0; it < 30; it++) {
      const res = eq.map((e) => e.target - measure(cfg, e.m, amt));
      if (Math.max(0, ...res.map(Math.abs)) < 1e-7) return { amt, ok: true };
      const M = eq.map((e, i) => {
        const base = measure(cfg, e.m, amt);
        return [...names.map((k) => (measure(cfg, e.m, { ...amt, [k]: amt[k] + 1e-5 }) - base) / 1e-5), res[i]];
      });
      for (let c = 0; c < n; c++) {
        let p = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
        if (Math.abs(M[p][c]) < 1e-9) return { amt, ok: false };
        [M[c], M[p]] = [M[p], M[c]];
        for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
      }
      names.forEach((k, i) => { amt[k] += M[i][n] / M[i][i]; });
    }
    return { amt, ok: false };
  }

  // ---------- 검사 ----------
  const esc = (s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
  const resolve = (obj, ptr) => ptr.split('/').slice(1).reduce((o, k) => (o == null ? undefined : o[k.replace(/~1/g, '/').replace(/~0/g, '~')]), obj);

  function check(cfg, geo) {
    const out = [];
    const err = (path, msg) => out.push({ level: '오류', path, msg });
    const note = (path, msg) => out.push({ level: '알림', path, msg });
    if (cfg.format !== 1) err('/format', `형식 번호가 ${JSON.stringify(cfg.format)}예요. 1로 적으세요.`);
    for (const k of ['product', 'model', 'parts', 'bands', 'sliders']) if (!cfg[k]) err('/' + k, '필수 항목이 없어요. 추가하세요.');
    if (out.length) return out;
    if (!/^[a-z0-9-]+$/.test(cfg.product.id || '')) err('/product/id', `'${cfg.product.id}'에 쓸 수 없는 글자가 있어요. 영문 소문자·숫자·하이픈만 쓰세요.`);
    if (!UNIT_MM[cfg.model.unit]) { err('/model/unit', `단위 '${cfg.model.unit}'를 몰라요. mm, cm, m 중 하나를 쓰세요.`); return out; }

    for (const name in geo) if (!cfg.parts[name]) err('/parts', `OBJ의 파츠 '${name}'이 빠졌어요. 추가하세요.`);
    const roles = {};
    for (const [name, p] of Object.entries(cfg.parts)) {
      const at = '/parts/' + esc(name);
      if (!geo[name]) { err(at, `OBJ에 '${name}'이 없어요. OBJ의 원래 이름을 쓰세요: ${Object.keys(geo).join(', ')}`); continue; }
      const real = boxOf(geo[name]);
      if (!p.box || real.flat().some((v, i) => Math.abs(v - p.box.flat()[i]) > 0.002)) err(at + '/box', `OBJ와 어긋나요. ${JSON.stringify(real)}로 적으세요.`);
      if ((p.hitboxes || []).some((h) => [0, 1, 2].some((a) => h[0][a] < real[0][a] - 0.002 || h[1][a] > real[1][a] + 0.002))) err(at + '/hitboxes', `파츠 상자 ${JSON.stringify(real)} 밖으로 나간 상자가 있어요. 안쪽으로 줄이세요.`);
      if (roles[p.role]) err(at + '/role', `역할 이름 '${p.role}'이 '${roles[p.role]}'과 겹쳐요. 번호를 다르게 붙이세요.`);
      roles[p.role] = name;
    }

    const grown = {}, adjusted = {};
    for (const [id, b] of Object.entries(cfg.bands)) {
      const at = '/bands/' + esc(id), a = AX[b.axis];
      if (a === undefined) { err(at + '/axis', `'${b.axis}'는 축이 아니에요. x, y, z 중 하나를 쓰세요.`); continue; }
      if (!(b.moves in MOVES)) err(at + '/moves', `'${b.moves}'를 몰라요. after, before, both 중 하나를 쓰세요.`);
      if (!Array.isArray(b.range) || b.range[1] < b.range[0]) { err(at + '/range', '[작은 값, 큰 값] 순서로 적으세요.'); continue; }
      grown[b.grow] = id;
      const [lo, hi] = b.range;
      for (const [name, pos] of Object.entries(geo)) {
        if (lo === hi) {
          for (let t = 0; t < pos.length; t += 9) {
            const c = [pos[t + a], pos[t + a + 3], pos[t + a + 6]];
            const mn = Math.min(...c), mx = Math.max(...c);
            if (mn < lo && mx > lo) { err(at + '/range', `폭 0 구간(${lo})이 파츠 '${name}'의 면(${r3(mn)}~${r3(mx)})을 지나요. 면이 없는 곳으로 옮기거나 폭이 있는 구간으로 바꾸세요.`); break; }
          }
        } else if (!(cfg.parts[name] && (cfg.parts[name].keep || '').includes(b.axis)) && !(cfg.builtins || []).some((e) => e.part === name && b.axis !== 'z')) {
          const seen = new Set();
          for (let i = a; i < pos.length; i += 3) if (pos[i] > lo && pos[i] < hi) seen.add(Math.round(pos[i] * 100) / 100);
          const u = [...seen].sort((p, q) => p - q), within = 20 / UNIT_MM[cfg.model.unit];
          const i = u.findIndex((v, i) => i + 4 < u.length && u[i + 4] - v < within);
          if (i >= 0) note(at + '/range', `구간 안 ${u[i]}~${u[i + 4]}에서 파츠 '${name}'의 곡면 특징이 보여요. 구간을 옮기거나 /parts/${esc(name)}/keep에 "${b.axis}"를 넣으세요. 늘여도 되는 곳이면 그대로 두세요.`);
        }
      }
    }
    (cfg.builtins || []).forEach((e, i) => {
      if (!BUILTINS[e.use]) err(`/builtins/${i}/use`, `내장 변형 '${e.use}'이 없어요. 있는 것: ${Object.keys(BUILTINS).join(', ')}`);
      if (!geo[e.part]) err(`/builtins/${i}/part`, `파츠 '${e.part}'이 없어요.`);
    });
    (cfg.extensions || []).forEach((e, i) => {
      if (!/^ext\/[a-z0-9-]+\.js$/.test(e.file || '')) err(`/extensions/${i}/file`, `'${e.file}'는 ext/<영문 이름>.js 형식이어야 해요.`);
      if (!e.parts === !e.pairs) err(`/extensions/${i}`, 'parts(확장 변형)와 pairs(확장 검사) 중 하나만 적으세요.');
      for (const n of e.parts || (e.pairs || []).flat()) if (!geo[n]) err(`/extensions/${i}`, `파츠 '${n}'이 없어요.`);
    });

    for (const [id, s] of Object.entries(cfg.sliders)) {
      const at = '/sliders/' + esc(id);
      let broken = false;
      [s, ...(s.also || [])].forEach((o, j) => {
        const p = j ? `${at}/also/${j - 1}` : at;
        if (adjusted[o.adjust]) err(p + '/adjust', `늘이는 양 '${o.adjust}'를 '${adjusted[o.adjust]}'도 써요. 슬라이더마다 다른 양을 쓰세요.`);
        adjusted[o.adjust] = id;
        if (!grown[o.adjust]) { err(p + '/adjust', `'${o.adjust}'만큼 늘어나는 구간이 없어요. 있는 것: ${Object.keys(grown).join(', ')}`); broken = true; return; }
        const d = measure(cfg, o.measure, { [o.adjust]: 1 }) - measure(cfg, o.measure, {});
        if (Math.abs(d) < 1e-6) err(p + '/measure', `'${o.adjust}'를 늘여도 잰 치수가 안 바뀌어요. 재는 곳이나 구간을 고치세요.`);
      });
      if (broken) continue;
      const v0 = r3(measure(cfg, s.measure, {}));
      if (s.thickness) {
        const marked = (cfg.marks || {})[at + '/min'];
        if (s.min !== undefined && s.min < v0 - 0.05 && !(marked && marked.user)) err(at + '/min', `두께 하한 ${s.min}이 원본 ${v0}보다 낮아요. min을 지우거나, 사람이 확인했으면 /marks에 user로 표시하세요.`);
      } else if (s.min === undefined) err(at + '/min', '바깥 범위의 최솟값을 적으세요.');
      if (s.max === undefined) err(at + '/max', '바깥 범위의 최댓값을 적으세요.');
      const lo = s.min === undefined ? v0 : s.min;
      if (v0 < lo - 0.05 || v0 > s.max + 0.05) err(at, `원본값 ${v0}이 바깥 범위 ${lo}~${s.max} 밖이에요. 범위를 넓히세요.`);
    }
    for (const g in grown) if (!adjusted[g]) err(`/bands/${esc(grown[g])}/grow`, `'${g}'를 조절하는 슬라이더가 없어요. 슬라이더의 adjust에 넣거나 구간을 지우세요.`);
    if (!out.some((e) => e.level === '오류') && !solve(cfg).ok) err('/sliders', '슬라이더끼리 같은 치수를 정해서 풀 수 없어요. 겹치는 슬라이더를 합치세요.');

    for (const [path, m] of Object.entries(cfg.marks || {})) {
      const parent = path.slice(0, path.lastIndexOf('/'));   // 생략한 항목(두께의 min 등)도 가리킬 수 있다
      if (resolve(cfg, path) === undefined && !(path.endsWith('/min') && resolve(cfg, parent))) err('/marks/' + esc(path), `가리키는 항목 '${path}'이 없어요. 있는 항목의 경로를 적으세요.`);
      if (!m.user === !m.open) err('/marks/' + esc(path), 'open(미정인 이유)과 user(사람이 정함) 중 하나만 적으세요.');
    }
    return out;
  }
  const line = (e) => `[${e.level}] ${e.path}: ${e.msg}`;

  // 비교용: 표시(marks)를 항목 안에 적는 모양
  function toInline(cfg) {
    const c = JSON.parse(JSON.stringify(cfg));
    for (const [path, m] of Object.entries(c.marks || {})) {
      const seg = path.split('/').slice(1);
      let o = c, i = 0;
      while (i < seg.length && o[seg[i]] && typeof o[seg[i]] === 'object' && !Array.isArray(o[seg[i]])) o = o[seg[i++]];
      const field = seg.slice(i).join('/') || '*';
      if (o === c) { c['open:' + field] = m.open || 'user'; continue; }
      if (m.open) (o.open || (o.open = {}))[field] = m.options ? { why: m.open, options: m.options } : m.open;
      else (o.user || (o.user = [])).push(field);
    }
    delete c.marks;
    return c;
  }

  const api = { parseOBJ, boxOf, mapAxis, mapPoint, measure, solve, check, line, toInline };
  if (typeof module !== 'undefined') module.exports = api; else root.CFG = api;
})(this);
