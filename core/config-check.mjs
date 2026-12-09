// 설정 JSON 검사기. 결과는 [{ level: '오류'|'알림', path, msg }].
// path는 JSON 포인터(/parts/다리 1/box)이고 msg는 사람이 바로 고칠 수 있는 한 문장이다.
import { boxOf } from './obj.mjs';
import {
  AXES, BOX_TOLERANCE, BUILTINS, MOVES, RULE_KINDS, UNIT_MM,
  EXTENSION_FILE, extensionProblem, extensionTrial, inBox, measure, planeAxes, quadrantRegions, solve,
} from './engine.mjs';
import { curveFeatures } from './analyze.mjs';

const UNITS = Object.keys(UNIT_MM);

export const esc = (s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
const unesc = (s) => s.replace(/~1/g, '/').replace(/~0/g, '~');
const round = (x) => Math.round(x * 1000) / 1000;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function resolvePointer(root, ptr) {
  let cur = root;
  for (const seg of ptr.split('/').slice(1)) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = cur[unesc(seg)];
  }
  return cur;
}

// exts는 ext-load.mjs가 읽은 확장 묶음 { [file]: def }. 주면 확장의 함수 유무와 원본 값에서의 실행(두 번)까지 본다.
// 파일을 못 읽은 것은 로더가 알리므로 여기서는 건너뛴다.
export function checkConfig(config, model, exts) {
  const out = [];
  const err = (path, msg) => out.push({ level: '오류', path, msg });
  const note = (path, msg) => out.push({ level: '알림', path, msg });

  if (!isObj(config)) {
    err('/', '설정 JSON의 최상위는 { } 객체여야 해요.');
    return out;
  }

  // 필수 항목
  for (const k of ['item', 'model', 'parts']) {
    if (config[k] === undefined) err('/' + k, '필수 항목이 없어요. 추가하세요.');
  }
  if (isObj(config.item)) {
    if (!/^[a-z0-9-]+$/.test(config.item.id ?? '')) {
      err('/item/id', `물체ID '${config.item.id ?? ''}'에 쓸 수 없는 글자가 있어요. 영문 소문자·숫자·하이픈만 쓰세요.`);
    }
    if (!config.item.name) err('/item/name', '물체 이름이 없어요. 추가하세요.');
  } else if (config.item !== undefined) err('/item', '{ "id": ..., "name": ... } 모양으로 적으세요.');

  if (isObj(config.model)) {
    if (typeof config.model.obj !== 'string' || !config.model.obj) err('/model/obj', 'OBJ 경로가 없어요. 추가하세요.');
    if (config.model.unit === undefined || config.model.unit === null) {
      note('/model/unit', '단위가 미정이에요. 좌표는 OBJ 그대로 두고, ott-plan에서 단위를 물어보세요. 정해지기 전에는 슬라이더에 단위를 못 붙여요.');
    } else if (!UNITS.includes(config.model.unit)) {
      err('/model/unit', `단위 '${config.model.unit ?? ''}'를 몰라요. ${UNITS.join(', ')} 중 하나를 쓰세요.`);
    }
  } else if (config.model !== undefined) err('/model', '{ "obj": ..., "unit": ... } 모양으로 적으세요.');

  if (config.parts !== undefined && !isObj(config.parts)) err('/parts', '파츠 이름을 키로 하는 { } 객체여야 해요.');

  // 파츠 ↔ OBJ
  if (model && isObj(config.parts)) {
    const real = new Map(model.parts.map((p) => [p.name, p]));
    const roles = new Map();
    const namedParts = model.parts.filter((p) => p.name !== '');
    if (namedParts.length === 1) {
      note('/parts', `파츠가 '${namedParts[0].name}' 하나뿐이라 늘이기만 할 수 있어요. 파츠별 이동·간섭 한계·파츠별 두께 하한·분해 보기는 쓸 수 없어요(구간 소진 한계와 형상 유지는 그대로예요). 쪼개려면 그룹을 나눠 다시 내보내세요. 자동으로 쪼개지 않아요.`);
    }
    for (const p of model.parts) {
      if (p.candidate) {
        // 조각이 하나뿐이면 어차피 파츠 하나로 처리하므로 후보 알림은 위 알림과 겹쳐 생략한다
        if (model.parts.length > 1) note('/parts/' + esc(p.name), `후보 '${p.name}'은 그룹이 없는 OBJ에서 이어진 면 묶음으로 뽑은 것이라 미정이에요. ott-plan에서 어떤 파츠인지 물어보세요.`);
        if (!(p.name in config.parts)) continue;
      }
      if (p.name === '') {
        note('/parts', 'OBJ에 이름 없는 그룹(첫 g 앞의 면)이 있어요. 파츠로 만들지 않아요. ott-plan에서 어떻게 할지 물어보세요.');
      } else if (!(p.name in config.parts)) err('/parts', `OBJ의 파츠 '${p.name}'이 빠졌어요. 추가하세요.`);
    }
    for (const [name, part] of Object.entries(config.parts)) {
      const at = '/parts/' + esc(name);
      const geo = real.get(name);
      if (!geo || name === '') {
        const names = model.parts.filter((p) => p.name).map((p) => p.name).join(', ');
        err(at, `OBJ에 '${name}'이 없어요. OBJ의 원래 이름을 쓰세요: ${names}`);
        continue;
      }
      if (!isObj(part)) {
        err(at, '{ "role": ..., "box": ... } 모양으로 적으세요.');
        continue;
      }
      if (!part.role) err(at + '/role', '역할 이름이 없어요. 추가하세요.');
      else if (roles.has(part.role)) err(at + '/role', `역할 이름 '${part.role}'이 '${roles.get(part.role)}'과 겹쳐요. 번호를 다르게 붙이세요.`);
      else roles.set(part.role, name);

      const box = boxOf(geo.positions);
      const want = box.flat();
      const got = Array.isArray(part.box) ? part.box.flat() : null;
      if (!got || got.length !== 6 || got.some((v, i) => !(Math.abs(v - want[i]) <= BOX_TOLERANCE))) {
        err(at + '/box', `OBJ와 어긋나요. ${JSON.stringify(box.map((p) => p.map(round)))}로 적으세요.`);
      }
      checkHitboxes(part.hitboxes, at + '/hitboxes', name, geo.positions, err);
      checkKeep(part, at, err);
    }
  }

  if (isObj(config.model) && config.model.up !== undefined && !Object.hasOwn(AXES, config.model.up)) {
    err('/model/up', `위 축 '${config.model.up}'를 몰라요. ${Object.keys(AXES).join(', ')} 중 하나를 쓰세요.`);
  }
  checkBands(config, model, err);
  checkBuiltins(config, model, err);
  checkCurves(config, model, note);
  checkRules(config, model, err);
  checkExtensions(config, model, exts, err);

  // 확인할 동작: 조절기에서 확인할 수 있는 문장 하나가 한 항목이다
  if (config.behaviors !== undefined) {
    if (!Array.isArray(config.behaviors)) err('/behaviors', '["문장", ...] 목록으로 적으세요.');
    else {
      config.behaviors.forEach((b, i) => {
        if (typeof b !== 'string' || !b.trim()) err(`/behaviors/${i}`, '확인할 동작을 빈 칸이 아닌 문장 하나로 적으세요.');
      });
    }
  }

  checkLayout(config, err);
  checkCases(config, err);
  checkPlan(config, err);

  // marks: 가리키는 경로가 있어야 한다
  if (config.marks !== undefined) {
    if (!isObj(config.marks)) err('/marks', '경로를 키로 하는 { } 객체여야 해요.');
    else {
      for (const [path, mark] of Object.entries(config.marks)) {
        const at = '/marks/' + esc(path);
        const pending = path === '/model/unit'; // 미정인 단위는 값이 없어도 표시할 수 있다
        if (!path.startsWith('/') || (resolvePointer(config, path) === undefined && !pending)) {
          err(at, `가리키는 항목 '${path}'이 없어요. 있는 항목의 경로를 적으세요.`);
        }
        if (!isObj(mark) || (mark.open === undefined) === (mark.user === undefined)) {
          err(at, 'open(미정인 이유)과 user(사람이 정함) 중 하나만 적으세요.');
        }
      }
    }
  }
  return out;
}

// 계획 기록(ott-plan이 쓴다): lines = 지시 원문의 줄마다 { text, where }(어디에 반영했는지),
// effects = 사람이 확인한 부수 효과 표의 지문, done = 완료 관문을 통과할 때의 계획 몫 해시(core/plan-gate.mjs)
function checkPlan(config, err) {
  if (config.plan === undefined) return;
  if (!isObj(config.plan)) return err('/plan', '{ lines, effects, done } 객체여야 해요.');
  const { lines, effects, done } = config.plan;
  if (lines !== undefined) {
    if (!Array.isArray(lines)) err('/plan/lines', '[{ "text": 지시 줄, "where": 반영한 곳 }] 목록으로 적으세요.');
    else {
      lines.forEach((l, i) => {
        if (!isObj(l) || typeof l.text !== 'string' || !l.text.trim() || typeof l.where !== 'string' || !l.where.trim()) {
          err(`/plan/lines/${i}`, 'text(지시 원문의 한 줄)와 where(어디에 어떻게 반영했는지, 못 하면 정한 대안)를 글로 적으세요.');
        }
      });
    }
  }
  for (const [k, v] of [['effects', effects], ['done', done]]) {
    if (v !== undefined && (typeof v !== 'string' || !/^[0-9a-f]{16}$/.test(v))) err(`/plan/${k}`, '스크립트가 낸 16자리 지문을 그대로 적으세요.');
  }
}

// 레이아웃: 출발점(skill: 스킬 기본값, global: 전역 ~/.ott/screen/)과 그 출발점에서 바꾼 점. 기본값을 그대로 두면 changes가 [].
// 미정이 아니라 사람의 레이아웃이다(ott-plan이 처음 실행에서 묻고 적는다).
export const LAYOUT_FROM = ['skill', 'global'];
function checkLayout(config, err) {
  if (config.layout === undefined) return;
  const l = config.layout;
  if (!isObj(l)) return err('/layout', `{ "from": ${LAYOUT_FROM.map((f) => `"${f}"`).join(' | ')}, "changes": ["문장", ...] } 모양으로 적으세요.`);
  if (!LAYOUT_FROM.includes(l.from)) err('/layout/from', `출발점 '${l.from ?? ''}'를 몰라요. ${LAYOUT_FROM.join(', ')} 중 하나를 쓰세요.`);
  if (!Array.isArray(l.changes)) return err('/layout/changes', '출발점에서 바꾼 점을 ["문장", ...] 목록으로 적으세요(그대로면 []).');
  l.changes.forEach((c, i) => {
    if (typeof c !== 'string' || !c.trim()) err(`/layout/changes/${i}`, '바꾼 점을 빈 칸이 아닌 문장 하나로 적으세요.');
  });
}

// 사례 선택: 전역 사례 이름 → use(그대로 쓰기) | refer(참고만) | skip(안 쓰기). ott-build는 다시 묻지 않는다.
export const CASE_CHOICES = ['use', 'refer', 'skip'];
function checkCases(config, err) {
  if (config.cases === undefined) return;
  if (!isObj(config.cases)) return err('/cases', '사례 이름을 키로 하는 { } 객체여야 해요.');
  for (const [name, c] of Object.entries(config.cases)) {
    if (!CASE_CHOICES.includes(c)) err(`/cases/${esc(name)}`, `사례 선택 '${c}'를 몰라요. ${CASE_CHOICES.join(', ')}(그대로 쓰기·참고만·안 쓰기) 중 하나를 쓰세요.`);
  }
}

const MEASURE_SHAPE = '{ "axis": ..., "from": ..., "to": ... } 모양으로 적으세요.';

// 늘이는 구간, 슬라이더, 따라 바뀌는 치수
function checkBands(config, model, err) {
  const axisNames = Object.keys(AXES).join(', ');
  const isMeasure = (m) => isObj(m) && m.axis in AXES && Number.isFinite(m.from) && Number.isFinite(m.to);
  let broken = false; // 모양이 틀린 곳이 있으면 풀이 검사는 건너뛴다
  const bad = (at, msg) => { err(at, msg); broken = true; };

  // 구간
  const grows = new Map(); // grow 이름 → 처음 쓴 구간 id
  const bands = config.bands;
  if (bands !== undefined && !isObj(bands)) bad('/bands', '구간 id를 키로 하는 { } 객체여야 해요.');
  for (const [id, b] of Object.entries(isObj(bands) ? bands : {})) {
    const at = '/bands/' + esc(id);
    if (!isObj(b)) { bad(at, '{ "axis", "range", "grow", "moves", "label" } 모양으로 적으세요.'); continue; }
    if (!(b.axis in AXES)) bad(at + '/axis', `'${b.axis ?? ''}'를 몰라요. ${axisNames} 중 하나를 쓰세요.`);
    const r = b.range;
    const rangeOk = Array.isArray(r) && r.length === 2 && r.every(Number.isFinite) && r[0] <= r[1];
    if (!rangeOk) bad(at + '/range', '[시작, 끝] 숫자 두 개를 시작 ≤ 끝으로 적으세요.');
    if (typeof b.grow !== 'string' || !b.grow) bad(at + '/grow', '늘이는 양의 이름이 없어요. 추가하세요.');
    else if (!grows.has(b.grow)) grows.set(b.grow, id);
    if (!(b.moves in MOVES)) bad(at + '/moves', `'${b.moves ?? ''}'를 몰라요. ${Object.keys(MOVES).join(', ')} 중 하나를 쓰세요.`);
    if (!b.label) err(at + '/label', '한계의 원인으로 보일 이름이 없어요. 추가하세요.');

    // 폭 0 구간은 면이 지나지 않는 빈 곳에만 둔다
    if (model && rangeOk && r[0] === r[1] && b.axis in AXES) {
      const a = AXES[b.axis];
      const hit = model.parts.filter((p) => crossesPlane(p.positions, a, r[0]));
      if (hit.length) {
        err(at + '/range', `폭 0 구간(${b.axis}=${r[0]})이 면이 지나는 곳에 있어요(파츠 ${hit.map((p) => (p.name ? `'${p.name}'` : '이름 없는 그룹')).join(', ')}). 파츠 사이 빈 곳으로 옮기거나 구간에 폭을 주세요.`);
      }
    }
  }

  // 슬라이더
  const sliders = config.sliders;
  if (sliders !== undefined && !isObj(sliders)) bad('/sliders', '슬라이더 id를 키로 하는 { } 객체여야 해요.');
  const adjusted = new Map(); // 늘이는 양 → 쓰는 슬라이더 경로
  const pending = []; // 모양이 맞는 { at, measure, adjust }: 잰 치수가 바뀌는지 본다
  for (const [id, s] of Object.entries(isObj(sliders) ? sliders : {})) {
    const at = '/sliders/' + esc(id);
    if (!isObj(s)) { bad(at, '{ "label", "measure", "adjust" } 모양으로 적으세요.'); continue; }
    if (!s.label) err(at + '/label', '슬라이더 이름이 없어요. 추가하세요.');
    // 바깥 범위: 한계 계산은 이 안에서만 찾는다. 두께 슬라이더는 min을 생략하면 원본이 하한이다.
    if (!Number.isFinite(s.max)) err(at + '/max', '바깥 범위의 최댓값(mm)을 숫자로 적으세요.');
    if (s.thickness ? s.min !== undefined && !Number.isFinite(s.min) : !Number.isFinite(s.min)) {
      err(at + '/min', '바깥 범위의 최솟값(mm)을 숫자로 적으세요.');
    }
    if (s.also !== undefined && !Array.isArray(s.also)) bad(at + '/also', '[{ "measure": ..., "adjust": ... }] 목록으로 적으세요.');
    const entries = [[at, s], ...(Array.isArray(s.also) ? s.also.map((o, j) => [`${at}/also/${j}`, o]) : [])];
    for (const [p, o] of entries) {
      if (!isObj(o)) { bad(p, '{ "measure": ..., "adjust": ... } 모양으로 적으세요.'); continue; }
      if (!isMeasure(o.measure)) bad(p + '/measure', MEASURE_SHAPE);
      if (!grows.has(o.adjust)) {
        bad(p + '/adjust', `'${o.adjust ?? ''}'만큼 늘어나는 구간이 없어요. 있는 이름을 쓰세요: ${[...grows.keys()].join(', ')}`);
        continue;
      }
      if (adjusted.has(o.adjust)) bad(p + '/adjust', `늘이는 양 '${o.adjust}'를 ${adjusted.get(o.adjust)}도 써요. 슬라이더마다 다른 양을 쓰세요.`);
      else adjusted.set(o.adjust, p);
      if (isMeasure(o.measure)) pending.push({ at: p, measure: o.measure, adjust: o.adjust });
    }
  }
  for (const [g, id] of grows) {
    if (!adjusted.has(g)) bad(`/bands/${esc(id)}/grow`, `'${g}'을 조절하는 슬라이더가 없어요. 슬라이더의 adjust에 넣거나 구간을 지우세요.`);
  }

  // 따라 바뀌는 치수
  const follows = config.follows;
  if (follows !== undefined && !isObj(follows)) err('/follows', '치수 id를 키로 하는 { } 객체여야 해요.');
  for (const [id, f] of Object.entries(isObj(follows) ? follows : {})) {
    const at = '/follows/' + esc(id);
    if (!isObj(f)) { err(at, '{ "label", "measure" } 모양으로 적으세요.'); continue; }
    if (!f.label) err(at + '/label', '치수 이름이 없어요. 추가하세요.');
    if (!isMeasure(f.measure)) err(at + '/measure', MEASURE_SHAPE);
  }

  // 풀이: 모양이 모두 맞을 때만 본다
  if (broken) return;
  let dead = false;
  for (const { at, measure: m, adjust } of pending) {
    if (Math.abs(measure(config, m, { [adjust]: 1 }) - measure(config, m)) < 1e-9) {
      err(at + '/measure', `'${adjust}'을 늘여도 잰 치수가 안 바뀌어요. 재는 곳이나 구간을 고치세요.`);
      dead = true;
    }
  }
  if (!dead && pending.length && !solve(config).ok) {
    err('/sliders', '슬라이더끼리 같은 치수를 정해서 풀 수 없어요. 겹치는 슬라이더를 합치거나 재는 곳을 고치세요.');
  }

  // 바깥 범위와 두께 하한은 mm라 단위가 정해졌을 때만 원본과 견준다
  if (UNIT_MM[config.model?.unit] === undefined) return;
  for (const [id, s] of Object.entries(sliders ?? {})) {
    const at = '/sliders/' + esc(id);
    const d0 = round(measure(config, s.measure));
    const lo = Number.isFinite(s.min) ? s.min : s.thickness ? d0 : undefined;
    // 두께 하한: 원본보다 낮추려면 사람의 확인이 있어야 한다
    const mark = isObj(config.marks) ? config.marks[at + '/min'] : undefined;
    if (s.thickness && lo < d0 - BOX_TOLERANCE && !(isObj(mark) && mark.user)) {
      err(at + '/min', `두께 하한 ${s.min}이 원본 ${d0}보다 낮아요. min을 지우거나, 사람이 확인했으면 /marks에 user로 적으세요.`);
    }
    if (lo !== undefined && Number.isFinite(s.max) && (d0 < lo - BOX_TOLERANCE || d0 > s.max + BOX_TOLERANCE)) {
      err(at, `원본 ${d0}이 바깥 범위 ${lo}~${s.max} 밖이에요. 범위를 넓히세요.`);
    }
  }
}

// 부착 관계: 종류마다 RULE_KINDS가 정한 항목을 보고, 원본에서 지켜지는지 본다
function checkRules(config, model, err) {
  const rules = config.rules;
  if (rules === undefined) return;
  if (!Array.isArray(rules)) {
    err('/rules', '[{ "kind": ..., ... }] 목록으로 적으세요.');
    return;
  }
  const known = isObj(config.parts) ? config.parts : {};
  const geo = new Map((model?.parts ?? []).map((p) => [p.name, p.positions]));
  rules.forEach((r, i) => {
    const at = `/rules/${i}`;
    if (!isObj(r)) { err(at, '{ "kind": ..., ... } 모양으로 적으세요.'); return; }
    const kind = Object.hasOwn(RULE_KINDS, r.kind) ? RULE_KINDS[r.kind] : null;
    if (!kind) {
      err(at + '/kind', `'${r.kind ?? ''}'를 몰라요. ${Object.keys(RULE_KINDS).join(', ')} 중 하나를 쓰세요.`);
      return;
    }
    let ok = true;
    for (const f of kind.parts) {
      if (typeof r[f] !== 'string' || !Object.hasOwn(known, r[f]) || !geo.has(r[f])) {
        err(`${at}/${f}`, `파츠 '${r[f] ?? ''}'이 없어요. /parts에 있는 원래 이름을 쓰세요.`);
        ok = false;
      }
    }
    if (kind.axis && !Object.hasOwn(AXES, r.axis)) {
      err(at + '/axis', `'${r.axis ?? ''}'를 몰라요. ${Object.keys(AXES).join(', ')} 중 하나를 쓰세요.`);
      ok = false;
    }
    if (ok && model && !kind.holds(r, (name) => boxOf(geo.get(name)))) {
      err(at, '원본에서부터 지켜지지 않아요. 파츠나 축을 고치세요.');
    }
  });
}

// 확장 변형·확장 검사: extensions: [{ file, parts?, pairs?, params? }] (계약은 engine.mjs의 확장 설명)
const PAIR_SHAPE = '서로 다른 두 파츠의 원래 이름 ["파츠", "파츠"]로 적으세요.';

function checkExtensions(config, model, exts, err) {
  const list = config.extensions;
  if (list === undefined) return;
  if (!Array.isArray(list)) {
    err('/extensions', '[{ "file": ..., "parts" 또는 "pairs": ..., "params": ... }] 목록으로 적으세요.');
    return;
  }
  const known = isObj(config.parts) ? config.parts : {};
  const geo = new Set((model?.parts ?? []).map((p) => p.name));
  const isPart = (n) => typeof n === 'string' && Object.hasOwn(known, n) && (!model || geo.has(n));
  const noPart = (n) => `파츠 '${n ?? ''}'이 없어요. /parts에 있는 원래 이름을 쓰세요.`;
  const taken = new Map(); // 파츠 → 확장 변형을 처음 건 경로
  const pairsTaken = new Map(); // 쌍 → 확장 검사를 처음 건 경로
  const firstOf = new Map(); // file → 처음 쓴 항목 경로
  let ok = true; // 모양이 모두 맞을 때만 돌려 본다
  const bad = (at, msg) => { err(at, msg); ok = false; };
  const lacking = new Set(); // 필요한 함수가 없는 항목: 돌려 볼 때 뺀다
  list.forEach((e, i) => {
    const at = `/extensions/${i}`;
    if (!isObj(e)) { bad(at, '{ "file": ..., "parts" 또는 "pairs": ... } 모양으로 적으세요.'); return; }
    if (typeof e.file !== 'string' || !EXTENSION_FILE.test(e.file)) bad(at + '/file', `'${e.file ?? ''}'는 쓸 수 없어요. ext/<영문 이름>.js로 적으세요.`);
    else if (!firstOf.has(e.file)) firstOf.set(e.file, at);
    if (e.params !== undefined && !isObj(e.params)) bad(at + '/params', '인자는 { } 객체로 적으세요.');
    const parts = e.parts ?? [];
    const pairs = e.pairs ?? [];
    if (!Array.isArray(parts)) bad(at + '/parts', '파츠 원래 이름 목록 ["파츠", ...]으로 적으세요.');
    if (!Array.isArray(pairs)) bad(at + '/pairs', '[["파츠", "파츠"], ...] 목록으로 적으세요.');
    if (!Array.isArray(parts) || !Array.isArray(pairs)) return;
    if (!parts.length && !pairs.length) bad(at, '확장 변형을 걸 parts나 확장 검사를 걸 pairs를 적으세요.');
    parts.forEach((n, k) => {
      const p = `${at}/parts/${k}`;
      if (!isPart(n)) bad(p, noPart(n));
      else if (taken.has(n)) bad(p, `파츠 '${n}'에 확장 변형이 이미 있어요(${taken.get(n)}). 한 파츠에 하나만 적으세요.`);
      else taken.set(n, at);
    });
    pairs.forEach((pr, k) => {
      const p = `${at}/pairs/${k}`;
      if (!Array.isArray(pr) || pr.length !== 2 || pr.some((n) => typeof n !== 'string') || pr[0] === pr[1]) { bad(p, PAIR_SHAPE); return; }
      const missing = pr.find((n) => !isPart(n));
      if (missing !== undefined) { bad(p, noPart(missing)); return; }
      const key = JSON.stringify([...pr].sort());
      if (pairsTaken.has(key)) bad(p, `두 파츠 '${pr[0]}' ↔ '${pr[1]}'에 확장 검사가 이미 있어요(${pairsTaken.get(key)}). 한 쌍에 하나만 적으세요.`);
      else pairsTaken.set(key, at);
    });
    // 읽은 확장에 필요한 함수가 있는지(못 읽었거나 약속 번호가 틀린 것은 로더가 알린다)
    const def = exts && typeof e.file === 'string' && Object.hasOwn(exts, e.file) ? exts[e.file] : null;
    if (!def || extensionProblem(def)) return;
    if (parts.length && typeof def.transform !== 'function') {
      lacking.add(e);
      err(at + '/parts', `'${e.file}'에 transform 함수가 없어요. 확장 변형을 쓰려면 OTT.extension에 transform(part, ctx)를 넣으세요.`);
    }
    if (pairs.length && typeof def.overlap !== 'function') {
      lacking.add(e);
      err(at + '/pairs', `'${e.file}'에 overlap 함수가 없어요. 확장 검사를 쓰려면 OTT.extension에 overlap(a, b, ctx)를 넣으세요.`);
    }
  });
  if (!ok || !exts || !model) return;
  // 원본 값에서 두 번 실행해 본다. 못 쓰는 확장(로더가 알린 것, 함수가 없는 것)의 항목은 빼고 본다.
  const usable = list.filter((e) => !lacking.has(e) && Object.hasOwn(exts, e.file) && !extensionProblem(exts[e.file]));
  let found = [];
  try {
    found = extensionTrial({ ...config, extensions: usable }, model, {}, exts);
  } catch {
    return; // 확장 밖의 설정 오류(다른 검사가 알린다)
  }
  for (const f of found) err(firstOf.get(f.file) ?? '/extensions', f.msg);
}

// 간섭용 상자: 속 빈 파츠를 벽마다 상자로 나눠 적는다. 상자마다 그 파츠의 꼭짓점이 있어야 한다.
function checkHitboxes(hitboxes, at, name, positions, err) {
  if (hitboxes === undefined) return;
  if (!Array.isArray(hitboxes)) {
    err(at, '[[[x0,y0,z0],[x1,y1,z1]], ...] 상자 목록으로 적으세요.');
    return;
  }
  hitboxes.forEach((hb, k) => {
    const p = `${at}/${k}`;
    const corner = (c) => Array.isArray(c) && c.length === 3 && c.every(Number.isFinite);
    if (!Array.isArray(hb) || hb.length !== 2 || !hb.every(corner) || [0, 1, 2].some((a) => hb[0][a] > hb[1][a])) {
      err(p, '[[x0,y0,z0],[x1,y1,z1]] 모양으로 시작 ≤ 끝이 되게 적으세요.');
      return;
    }
    let any = false;
    for (let i = 0; i < positions.length && !any; i += 3) {
      any = inBox(hb, positions, i);
    }
    if (!any) err(p, `상자 안에 '${name}'의 꼭짓점이 없어요. 파츠의 속 빈 곳을 피해 벽을 감싸게 적으세요.`);
  });
}

// 형상 유지: keep은 유지할 축 글자, anchor는 기준점(keep이 있을 때만)
function checkKeep(part, at, err) {
  const { keep, anchor } = part;
  if (keep !== undefined) {
    const ok = typeof keep === 'string' && /^[xyz]+$/.test(keep) && new Set(keep).size === keep.length;
    if (!ok) err(at + '/keep', '유지할 축을 x, y, z 글자로 겹치지 않게 적으세요(예: "xyz").');
  }
  if (anchor === undefined) return;
  if (!isPoint(anchor)) err(at + '/anchor', '기준점을 [x, y, z] 숫자 세 개로 적으세요.');
  else if (keep === undefined) err(at + '/anchor', '형상 유지(keep)가 없는 파츠의 기준점은 쓰이지 않아요. keep을 적거나 anchor를 지우세요.');
}

const isPoint = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

// 내장 변형. 종류마다 모양 검사(BUILTIN_CHECKS)가 있다. 엔진의 BUILTINS와 이름이 같다.
const BUILTIN_CHECKS = {
  'quadrant-affine': checkQuadrantAffine,
};

function checkBuiltins(config, model, err) {
  const list = config.builtins;
  if (list === undefined) return;
  if (!Array.isArray(list)) {
    err('/builtins', '[{ "use": ..., "part": ..., ... }] 목록으로 적으세요.');
    return;
  }
  const known = isObj(config.parts) ? config.parts : {};
  const geo = new Map((model?.parts ?? []).map((p) => [p.name, p.positions]));
  const taken = new Map(); // 파츠 → 처음 쓴 경로
  list.forEach((b, i) => {
    const at = `/builtins/${i}`;
    if (!isObj(b)) { err(at, '{ "use": ..., "part": ..., ... } 모양으로 적으세요.'); return; }
    let ok = true;
    if (!Object.hasOwn(BUILTINS, b.use)) {
      err(at + '/use', `내장 변형 '${b.use ?? ''}'를 몰라요. ${Object.keys(BUILTINS).join(', ')} 중 하나를 쓰세요.`);
      ok = false;
    }
    if (typeof b.part !== 'string' || !Object.hasOwn(known, b.part) || (model && !geo.has(b.part))) {
      err(at + '/part', `파츠 '${b.part ?? ''}'이 없어요. /parts에 있는 원래 이름을 쓰세요.`);
      return;
    }
    if (isObj(known[b.part]) && known[b.part].keep !== undefined) {
      err(at + '/part', `파츠 '${b.part}'은 형상 유지(keep)라 내장 변형을 함께 쓸 수 없어요. 둘 중 하나만 적으세요.`);
      ok = false;
    }
    if (!ok) return;
    // 엔진은 파츠마다 종류를 아는 첫 항목만 쓴다
    if (taken.has(b.part)) {
      err(at + '/part', `파츠 '${b.part}'에 내장 변형이 이미 있어요(${taken.get(b.part)}). 한 파츠에 하나만 적으세요.`);
      return;
    }
    taken.set(b.part, at);
    BUILTIN_CHECKS[b.use](config, b, at, geo.get(b.part), err);
  });
}

// 사분면 아핀: 가운데를 기준으로 사분면이 나뉘는 판만 지원한다(엔진 BUILTINS 설명 참고).
function checkQuadrantAffine(config, b, at, positions, err) {
  const pts = b.points;
  if (!Array.isArray(pts) || pts.length !== 4 || !pts.every(isObj)) {
    err(at + '/points', '사분면마다 { "a", "b", "c" } 기준점을 하나씩, 네 개 적으세요.');
    return;
  }
  let ok = true;
  pts.forEach((q, k) => {
    for (const key of ['a', 'b', 'c']) {
      if (!isPoint(q[key])) { err(`${at}/points/${k}/${key}`, '기준점을 [x, y, z] 숫자 세 개로 적으세요.'); ok = false; }
    }
  });
  if (!ok) return;
  const regions = quadrantRegions(config, pts);
  const [i, j] = regions.axes;
  const rel = (p) => [p[i] - regions.center[0], p[j] - regions.center[1]];
  pts.forEach((q, k) => {
    const [u, v] = [q.a, q.b].map((p) => [p[i] - q.c[i], p[j] - q.c[j]]);
    if (Math.abs(u[0] * v[1] - v[0] * u[1]) < 1e-9) {
      err(`${at}/points/${k}`, 'a, b, c가 한 줄 위에 있어 아핀을 정할 수 없어요. 바깥 변의 서로 다른 두 점과 안쪽 모서리를 고르세요.');
      ok = false;
    }
  });
  const quadrant = (q) => rel(q.c).map(Math.sign).join(',');
  const quads = new Set(pts.map(quadrant));
  if (quads.size !== 4 || [...quads].some((s) => s.includes('0'))) {
    err(at + '/points', '안쪽 모서리 c 네 개가 가운데를 둘러싼 서로 다른 사분면에 있지 않아요. 가운데를 기준으로 사분면이 나뉘는 판에만 쓸 수 있어요. 다른 형상은 확장 변형을 쓰세요.');
    return;
  }
  if (!ok) return;
  pts.forEach((q, k) => {
    for (const key of ['a', 'b']) {
      if (!regions.inside(k, q[key])) {
        err(`${at}/points/${k}/${key}`, '기준점이 c의 사분면 바깥 영역에 있지 않아요. a, b는 그 사분면 판의 바깥 변 위에 두세요.');
      }
    }
    if (!positions) return;
    let any = false;
    for (let n = 0; n < positions.length && !any; n += 3) any = regions.inside(k, positions.slice(n, n + 3));
    if (!any) err(`${at}/points/${k}`, `이 사분면의 c 바깥에 '${b.part}'의 꼭짓점이 없어요. c를 판의 안쪽 모서리에 두세요.`);
  });
}

// 늘이는 구간(폭이 있는 것)이 곡면 특징 후보를 지나는데 그 축을 유지하지 않으면 알린다.
// 내장 변형 파츠는 판의 두 축을 내장 변형이 맡으므로 그 축은 보지 않는다.
function checkCurves(config, model, note) {
  if (!model || !isObj(config.bands) || !isObj(config.parts)) return;
  const plane = planeAxes(config).map((a) => 'xyz'[a]);
  const builtinParts = new Set((Array.isArray(config.builtins) ? config.builtins : []).map((b) => b?.part));
  const features = curveFeatures(config, model).filter((f) => {
    const part = config.parts[f.part];
    if (!isObj(part)) return false;
    if (typeof part.keep === 'string' && part.keep.includes(f.axis)) return false;
    return !(builtinParts.has(f.part) && plane.includes(f.axis));
  });
  for (const [id, b] of Object.entries(config.bands)) {
    if (!isObj(b) || !Array.isArray(b.range) || !(b.range[1] > b.range[0])) continue;
    for (const f of features) {
      if (f.axis !== b.axis || !(b.range[0] < f.range[1] && f.range[0] < b.range[1])) continue;
      const lo = round(Math.max(b.range[0], f.range[0]));
      const hi = round(Math.min(b.range[1], f.range[1]));
      note(`/bands/${esc(id)}/range`, `구간 안 ${b.axis} ${lo}~${hi}에서 파츠 '${f.part}'의 곡면 특징 후보(${f.axis} ${round(f.range[0])}~${round(f.range[1])})가 보여요. 늘이면 곡선이 찌그러져요. 구간을 옮기거나 /parts/${esc(f.part)}/keep에 "${b.axis}"를 넣으세요. 늘여도 되는 곳이면 그대로 두세요.`);
    }
  }
}

// 삼각형 하나라도 평면(축 a의 값 c)을 지나거나 닿으면 true
function crossesPlane(positions, a, c) {
  for (let i = 0; i < positions.length; i += 9) {
    const v0 = positions[i + a];
    const v1 = positions[i + 3 + a];
    const v2 = positions[i + 6 + a];
    if (Math.min(v0, v1, v2) <= c + BOX_TOLERANCE && Math.max(v0, v1, v2) >= c - BOX_TOLERANCE) return true;
  }
  return false;
}

export const formatFinding = (f) => `[${f.level}] ${f.path}: ${f.msg}`;
