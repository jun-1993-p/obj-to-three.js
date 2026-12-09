// 계획 완료 관문. ott-plan은 이 관문을 통과해야만 끝나고(plan.mjs finish가 plan.done을 쓴다),
// ott-spec은 완료 표시가 없거나 계획을 마친 뒤 계획의 몫이 바뀌었으면 명세를 쓰지 않는다.
// 관문은 "사람의 답이 모두 있는가"만 본다. 형상이 맞는지는 판정하지 않는다(부수 효과는 effects.mjs가 사실로 보이고,
// 사람이 그 표를 확인한 지문을 plan.effects에 남긴다).
import crypto from 'node:crypto';
import { esc } from './config-check.mjs';
import { sideEffects } from './effects.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ott-edit이 고치는 리터럴: 완료 표시가 이것에 흔들리지 않는다
export const SLIDER_LITERALS = ['label', 'min', 'max', 'step'];
export const FINISH_LITERALS = ['label', 'color'];

// 계획의 몫 해시. 빼는 것: ott-setup의 몫(item, model.obj·hash), ott-build의 몫(bands, builtins, extensions),
// 기록(marks, plan.effects·done), ott-edit의 리터럴(슬라이더 이름·바깥 범위·간격, 마감 이름·색).
export function planHash(config) {
  const sliders = Object.fromEntries(Object.entries(isObj(config.sliders) ? config.sliders : {}).map(([id, s]) => [
    id, isObj(s) ? Object.fromEntries(Object.entries(s).filter(([k]) => !SLIDER_LITERALS.includes(k))) : s,
  ]));
  const finishes = Array.isArray(config.finishes)
    ? config.finishes.map((f) => (isObj(f) ? Object.fromEntries(Object.entries(f).filter(([k]) => !FINISH_LITERALS.includes(k))) : f))
    : config.finishes;
  const share = {
    instruction: config.instruction,
    model: { unit: config.model?.unit, up: config.model?.up, front: config.model?.front },
    parts: config.parts, sliders, follows: config.follows, rules: config.rules,
    layout: config.layout, screen: config.screen, cases: config.cases, finishes, lines: config.plan?.lines,
  };
  return crypto.createHash('sha256').update(JSON.stringify(share)).digest('hex').slice(0, 16);
}

// 완료 표시가 맞으면 null, 아니면 이유 한 문장
export function planDoneProblem(config) {
  if (!isObj(config.plan) || typeof config.plan.done !== 'string') return '계획을 마치지 않았어요(ott-plan의 완료 관문을 통과하지 않았어요).';
  if (config.plan.done !== planHash(config)) return '계획을 마친 뒤 config.json의 계획 몫(파츠·슬라이더·지시·레이아웃 등)이 바뀌었어요.';
  return null;
}

// 관문에 남은 것: [문장]. 비었으면 통과다. model·exts는 부수 효과 지문을 다시 재는 데 쓴다.
export function planGaps(config, model, exts = {}) {
  const out = [];
  const marks = isObj(config.marks) ? config.marks : {};
  const answered = (p) => isObj(marks[p]) && marks[p].user !== undefined;
  const need = (p, what) => { if (!answered(p)) out.push(`${p}: ${what}에 사람의 답이 없어요.`); };

  for (const [p, m] of Object.entries(marks)) if (isObj(m) && m.open !== undefined) out.push(`${p}: 미정이에요(${m.open}).`);

  for (const [k, what] of [['unit', '단위'], ['up', '위 축'], ['front', '정면 각도']]) {
    if (config.model?.[k] === undefined || config.model[k] === null) out.push(`/model/${k}: ${what}를 정하지 않았어요.`);
    else need(`/model/${k}`, what);
  }
  for (const n of Object.keys(isObj(config.parts) ? config.parts : {})) need(`/parts/${esc(n)}/role`, `파츠 '${n}'의 역할`);
  for (const [id, s] of Object.entries(isObj(config.sliders) ? config.sliders : {})) {
    const at = `/sliders/${esc(id)}`;
    const name = `슬라이더 '${s?.label ?? id}'`;
    need(`${at}/measure`, `${name}의 재는 곳`);
    if (s?.min !== undefined) need(`${at}/min`, `${name}의 최솟값`);
    need(`${at}/max`, `${name}의 최댓값`);
    if (s?.also === undefined) out.push(`${at}/also: ${name}의 연동을 적지 않았어요(없으면 []로 적고 물어요).`);
    else need(`${at}/also`, `${name}의 연동`);
  }
  if (config.follows === undefined) out.push('/follows: 따라 바뀌는 치수를 적지 않았어요(없으면 {}로 적고 물어요).');
  else need('/follows', '따라 바뀌는 치수');

  const lines = config.plan?.lines;
  if (typeof config.instruction === 'string' && config.instruction.trim() && (!Array.isArray(lines) || !lines.length)) {
    out.push('/plan/lines: 지시 원문의 줄마다 어디에 반영했는지 적지 않았어요.');
  }
  (Array.isArray(lines) ? lines : []).forEach((l, i) => need(`/plan/lines/${i}`, `지시 '${l?.text ?? i}'의 반영`));

  if (!isObj(config.layout)) out.push('/layout: 레이아웃을 정하지 않았어요.');

  const fx = model ? sideEffects(config, model, exts) : null;
  if (fx && !fx.skipped) {
    if (!answered('/plan/effects')) out.push(`/plan/effects: 부수 효과 표(지문 ${fx.print})를 사람이 확인하지 않았어요.`);
    else if (config.plan?.effects !== fx.print) out.push(`/plan/effects: 사람이 확인한 표(지문 ${config.plan?.effects})가 지금 표(지문 ${fx.print})와 달라요. 바뀐 표를 다시 보이고 확인받아요.`);
  }
  return out;
}
