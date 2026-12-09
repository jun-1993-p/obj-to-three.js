// 부수 효과 사실 보고. 슬라이더마다 파츠가 어떻게 반응하는지 알리기만 하고 판정하지 않는다
// (같은 "크기 바뀜"이 어떤 OBJ에서는 결함이고 어떤 OBJ에서는 맞는 동작이다). ott-plan이 계획할 때마다 보이고,
// 완료 관문이 지문(print)으로 사람이 확인한 표가 그대로인지 본다. Node 엔진으로만 돈다.
//
// 슬라이더마다 두 쌍의 값에서 엔진을 돌린다(다른 슬라이더는 원본 값).
//  - 원본 ± 조금(PROBE): 파츠마다 그대로·이동(축)·크기 바뀜(축)과 맞닿음 변화. 표와 지문은 이것만 쓴다.
//    그래서 지문은 바깥 범위(ott-edit이 고치는 리터럴)에 따라 달라지지 않는다.
//  - 바깥 범위의 양 끝(한계 안으로 맞춘 값): 크기가 얼마나 바뀌는지와 맞닿음 변화를 줄로 알린다.
// 맞닿음은 원본 상자에서 뽑는다: 한 축에서 면이 닿고 나머지 두 축이 겹치면 맞닿음, 세 축이 겹치면 박힘.
import crypto from 'node:crypto';
import { AXES, UNIT_MM, clampValues, deform, measure } from './engine.mjs';

const AX = Object.keys(AXES);
const PROBE = (d0) => Math.max(1, Math.abs(d0) * 0.05); // mm
const TOL_MM = 0.05; // 이보다 작은 변화는 없는 것으로 본다

const boxOf = (q) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let j = 0; j + 2 < q.length; j += 3) {
    for (let k = 0; k < 3; k++) {
      if (q[j + k] < lo[k]) lo[k] = q[j + k];
      if (q[j + k] > hi[k]) hi[k] = q[j + k];
    }
  }
  return [lo, hi];
};
const overlap = (a, b, k) => Math.min(a[1][k], b[1][k]) - Math.max(a[0][k], b[0][k]);

// 원본 상자에서 맞닿음·박힘 쌍
function contactsOf(names, boxes, tol) {
  const out = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = boxes[names[i]], b = boxes[names[j]];
      const o = [0, 1, 2].map((k) => overlap(a, b, k));
      if (o.every((v) => v > tol)) out.push({ a: names[i], b: names[j], kind: '박힘' });
      else {
        for (let k = 0; k < 3; k++) {
          if (Math.abs(o[k]) <= tol && [0, 1, 2].every((m) => m === k || o[m] > tol)) out.push({ a: names[i], b: names[j], kind: '맞닿음', axis: k });
        }
      }
    }
  }
  return out;
}

// 한 번 돌린 결과: { cells: { 파츠: '그대로'|'이동 xy'|'크기 z' }, sizes: { 파츠: [축별 크기 변화 mm] }, contacts: [문장] }
function probe(ctx, values) {
  const { config, model, exts, names, orig, contacts, scale, tol } = ctx;
  const r = deform(config, model, values, exts);
  const now = {};
  model.parts.forEach((p, i) => { if (p.name) now[p.name] = boxOf(r.parts[i].positions); });
  const cells = {}, sizes = {}, shifts = {};
  for (const n of names) {
    const size = [0, 1, 2].map((k) => ((now[n][1][k] - now[n][0][k]) - (orig[n][1][k] - orig[n][0][k])) * scale);
    shifts[n] = [0, 1, 2].map((k) => (now[n][0][k] - orig[n][0][k]) * scale);
    const grew = [0, 1, 2].filter((k) => Math.abs(size[k]) > TOL_MM);
    const moved = [0, 1, 2].filter((k) => !grew.includes(k) && Math.abs((now[n][0][k] - orig[n][0][k]) * scale) > TOL_MM);
    cells[n] = grew.length ? `크기 ${grew.map((k) => AX[k]).join('')}` : moved.length ? `이동 ${moved.map((k) => AX[k]).join('')}` : '그대로';
    sizes[n] = size;
  }
  const changed = [];
  for (const c of contacts) {
    const o = [0, 1, 2].map((k) => overlap(now[c.a], now[c.b], k));
    if (c.kind === '맞닿음' && o[c.axis] < -tol) changed.push({ key: `${c.a}|${c.b}|떨어짐`, text: `${c.a}–${c.b}가 ${AX[c.axis]}축에서 ${fmt(-o[c.axis] * scale)}mm 떨어짐` });
    if (c.kind === '맞닿음' && o[c.axis] > tol) changed.push({ key: `${c.a}|${c.b}|파고듦`, text: `${c.a}–${c.b}가 ${AX[c.axis]}축에서 ${fmt(o[c.axis] * scale)}mm 파고듦` });
    if (c.kind === '박힘' && o.some((v) => v < -tol)) changed.push({ key: `${c.a}|${c.b}|빠짐`, text: `박혀 있던 ${c.a}–${c.b}가 떨어짐` });
  }
  // 모양·배치가 그대로인가: 크기가 모두 그대로이고 모든 파츠가 같은 만큼만 옮겨졌다(모델 전체가 통째로 옮겨진 것)
  const first = names.length ? shifts[names[0]] : [0, 0, 0];
  const rigid = names.every((n) => sizes[n].every((x) => Math.abs(x) <= TOL_MM)
    && shifts[n].every((x, k) => Math.abs(x - first[k]) <= TOL_MM));
  return { cells, sizes, contacts: changed, rigid };
}

const fmt = (v) => String(Math.round(v * 10) / 10);
const signed = (v) => (v > 0 ? '+' : '') + fmt(v);

// 결과: { skipped } 또는 { sliders: [{ id, label, cells, none, lines }], contacts: 맞닿음·박힘 쌍 수, print }
//  - cells: 파츠 원래 이름 → 원본 ± 조금에서의 반응(두 방향이 다르면 '/'로 잇는다)
//  - none: 어느 파츠의 크기도, 파츠끼리의 배치도 바뀌지 않는다(통째로 옮겨질 수는 있다)
//  - lines: 바깥 범위 양 끝에서 크기가 바뀐 양과 맞닿음 변화(사실 문장)
export function sideEffects(config, model, exts = {}) {
  const scale = UNIT_MM[config.model?.unit];
  if (scale === undefined) return { skipped: '단위가 미정이라 부수 효과를 재지 못했어요.' };
  const sliders = Object.entries(config.sliders ?? {});
  const names = model.parts.map((p) => p.name).filter(Boolean);
  const orig = {};
  model.parts.forEach((p) => { if (p.name) orig[p.name] = boxOf(p.positions); });
  const tol = TOL_MM / scale;
  const ctx = { config, model, exts, names, orig, contacts: contactsOf(names, orig, tol), scale, tol };
  const out = [];
  for (const [id, s] of sliders) {
    const d0 = measure(config, s.measure);
    const d = PROBE(d0);
    const near = [probe(ctx, { [id]: d0 - d }), probe(ctx, { [id]: d0 + d })];
    const cells = Object.fromEntries(names.map((n) => {
      const both = [...new Set(near.map((x) => x.cells[n]))];
      return [n, both.join(' / ')];
    }));
    const none = near.every((x) => x.rigid);
    const lines = [];
    const seen = new Set();
    for (const c of near.flatMap((x) => x.contacts)) {
      if (!seen.has(c.key)) { seen.add(c.key); lines.push(`원본 가까이에서 ${c.text}`); }
    }
    // 바깥 범위의 양 끝(한계 안으로 맞춘 값)
    const lo = Number.isFinite(s.min) ? s.min : d0;
    const hi = Number.isFinite(s.max) ? s.max : d0;
    for (const [label, want] of [['최솟값', lo], ['최댓값', hi]]) {
      if (Math.abs(want - d0) < 1e-9) continue;
      const v = clampValues(config, model, { [id]: want }, exts)[id] ?? want;
      const at = probe(ctx, { [id]: v });
      const grown = names.filter((n) => at.sizes[n].some((x) => Math.abs(x) > TOL_MM))
        .map((n) => `${n} ${at.sizes[n].map((x, k) => (Math.abs(x) > TOL_MM ? `${AX[k]} ${signed(x)}mm` : null)).filter(Boolean).join(', ')}`);
      const where = `${label}(${fmt(v)}mm${Math.abs(v - want) > 1e-6 ? `, 한계 때문에 ${fmt(want)} 대신` : ''})`;
      if (grown.length) lines.push(`${where}에서 크기 바뀜: ${grown.join('; ')}`);
      for (const c of at.contacts) {
        if (!seen.has(c.key)) { seen.add(c.key); lines.push(`${where}에서 ${c.text}`); }
      }
    }
    out.push({ id, label: s.label ?? id, cells, none, lines });
  }
  const print = crypto.createHash('sha256')
    .update(JSON.stringify(out.map((x) => [x.id, x.cells, x.none, x.lines.filter((l) => l.startsWith('원본 가까이에서')).map((l) => l.replace(/[\d.]+mm/g, ''))])))
    .digest('hex').slice(0, 16);
  return { sliders: out, contacts: ctx.contacts.length, print };
}

// 사람·AI가 읽는 글: 파츠 × 슬라이더 표와 슬라이더마다의 사실 줄
export function formatEffects(fx, config) {
  if (fx.skipped) return [`부수 효과: ${fx.skipped}`];
  if (!fx.sliders.length) return ['부수 효과: 슬라이더가 없어요.'];
  const role = (n) => config.parts?.[n]?.role ?? n;
  const names = Object.keys(fx.sliders[0].cells);
  const out = [
    `부수 효과(지문 ${fx.print}): 슬라이더를 원본에서 조금 움직였을 때 파츠마다의 반응이에요. 원본에서 맞닿거나 박힌 파츠 쌍 ${fx.contacts}개를 봤어요.`,
    `| 파츠 | ${fx.sliders.map((s) => s.label).join(' | ')} |`,
    `| --- | ${fx.sliders.map(() => '---').join(' | ')} |`,
    ...names.map((n) => `| ${n === role(n) ? n : `${n}(${role(n)})`} | ${fx.sliders.map((s) => s.cells[n]).join(' | ')} |`),
  ];
  for (const s of fx.sliders) {
    if (s.none) out.push(`- ${s.label}: 어느 파츠의 크기도, 파츠끼리의 배치도 바뀌지 않아요.`);
    for (const l of s.lines) out.push(`- ${s.label}: ${l}`);
  }
  return out;
}
