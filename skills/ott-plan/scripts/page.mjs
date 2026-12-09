#!/usr/bin/env node
// ott-plan의 계획 페이지. 사용법: node <스킬>/scripts/page.mjs <명령> [프로젝트 폴더] [파일]
// 명령: bake               계획 페이지(plan-page.html)를 굽는다: config.json, 모델(lib/model.js와 같은 내용),
//                          core/three.min.js를 한 HTML에 넣는다. 더블클릭으로 열리고 서버·인터넷이 필요 없다.
//       apply <결과.json>   페이지의 "결과 복사" JSON({ ott, item, base, changes })을 검사해 config.json에 반영한다.
//                          하나라도 틀리면 아무것도 쓰지 않는다. 끝에 check와 부수 효과 표를 찍는다(다음은 ott-plan의 라운드·관문).
// 결과의 changes 하나 = { path, op, value?, answer? }. op:
//   set      값을 바꾼다. 사람이 직접 고칠 수 있는 항목(파츠 역할 이름, 단위, 슬라이더 이름·최솟값·최댓값·간격)이나
//            미정 항목에 AI가 낸 후보 값만 된다. 그 밖의 내부값(구간 좌표 등)은 request로만.
//   confirm  미정을 그대로 둔다("그대로 둬"). 값은 그대로이고 표시만 open → user.
//   add      슬라이더를 더한다(/sliders/<새 id>, value { label, min, max, step, what }). 재는 곳·늘이는 곳은 AI가 정한다.
//   remove   슬라이더를 지운다(/sliders/<id>). 그 아래 marks도 지운다.
//   request  글로 한 요청(value). config.json을 바꾸지 않고 AI에게 넘긴다.
// set·confirm·add로 바뀐 경로는 marks에 user({ q, a })로 남는다. 답하지 않은 미정은 그대로 미정이다.
// 이 스크립트는 config.json과 임시 파일(plan-*)만 쓴다. 고정 코드는 프로젝트의 core/(ott-setup이 설치)를 불러 쓴다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [command, ...rest] = process.argv.slice(2);
const args = rest.filter((a) => !a.startsWith('--'));
const dir = path.resolve(args[0] ?? '.');
const PAGE = 'plan-page.html';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const marksOf = (config) => (isObj(config.marks) ? config.marks : {});
const UNIT = '/model/unit'; // 단위는 값이 없어도(null) 미정이나 답의 대상이 될 수 있다
const SETUP_PATHS = ['/item', '/model/obj', '/model/hash']; // ott-setup의 몫
const OWN_PATHS = ['/layout', '/screen', '/cases', '/plan']; // ott-plan의 다른 명령(layout·case·answer·finish)만 쓴다
const under = (p, roots) => roots.some((t) => p === t || p.startsWith(t + '/'));
const OPS = ['set', 'confirm', 'add', 'remove', 'request'];
const SLIDER_FIELDS = { label: '이름', min: '최솟값(mm)', max: '최댓값(mm)', step: '간격(mm)' };

function fail(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

async function loadCore() {
  const at = (f) => path.join(dir, 'core', f);
  if (!fs.existsSync(at('ott.mjs'))) fail('core/가 없어요. ott-setup을 먼저 부르세요. 아무것도 하지 않았어요.');
  const imp = (f) => import(pathToFileURL(at(f)).href);
  return { ...(await imp('obj.mjs')), ...(await imp('lib.mjs')), UNIT_MM: (await imp('engine.mjs')).UNIT_MM };
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  } catch (e) {
    fail(`config.json을 읽을 수 없어요(${e.code ?? e.message}). ott-setup을 먼저 부르세요. 아무것도 하지 않았어요.`);
  }
}

function writeConfig(config) {
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config, null, 2) + '\n');
}

// config.json 내용의 해시(줄바꿈을 LF로 맞춘 sha256). 페이지가 구울 때 base로 적는다.
const configHash = () => crypto.createHash('sha256')
  .update(fs.readFileSync(path.join(dir, 'config.json'), 'utf8').replace(/\r\n/g, '\n')).digest('hex');

// ---- JSON 포인터 ----
const unesc = (s) => s.replace(/~1/g, '/').replace(/~0/g, '~');
const segs = (ptr) => ptr.split('/').slice(1).map(unesc);
function getAt(root, ptr, depth = Infinity) {
  let cur = root;
  for (const k of segs(ptr).slice(0, depth)) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = cur[k];
  }
  return cur;
}
const parentOf = (root, ptr) => getAt(root, ptr, segs(ptr).length - 1);
function setAt(root, ptr, value) {
  const ks = segs(ptr);
  parentOf(root, ptr)[ks[ks.length - 1]] = value;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

// ---- 미정 카드 ----
const MAX_OPTIONS = 3; // 카드의 후보 버튼 수. 첫 후보가 추천이다(가이드: 가장 그럴듯한 것 먼저).
const overlaps = (box, axis, [lo, hi]) => box[0][axis] <= hi && box[1][axis] >= lo;

// 경로 하나에 대해: 강조할 파츠와 그릴 치수선(OBJ 단위). 고칠 값이 바꾸는 곳을 보여 주려는 것이라 대강이면 된다.
function focusOf(config, boxes, ptr) {
  const ks = segs(ptr);
  const AX = { x: 0, y: 1, z: 2 };
  const crossing = (axis, range) => Object.keys(boxes).filter((n) => overlaps(boxes[n], AX[axis], range));
  const dimOf = (m, label) => (isObj(m) && m.axis in AX ? [{ axis: m.axis, from: m.from, to: m.to, label }] : []);
  if (ks[0] === 'parts' && ks[1] in boxes) return { parts: [ks[1]], dims: [] };
  if (ks[0] === 'sliders' && isObj(config.sliders?.[ks[1]])) {
    const s = config.sliders[ks[1]];
    const entries = [s, ...(Array.isArray(s.also) ? s.also : [])];
    const grows = new Set(entries.map((e) => e?.adjust));
    const bands = Object.values(isObj(config.bands) ? config.bands : {}).filter((b) => isObj(b) && grows.has(b.grow) && b.axis in AX);
    const parts = [...new Set(bands.flatMap((b) => crossing(b.axis, b.range)))];
    return { parts, dims: entries.flatMap((e) => dimOf(e?.measure, s.label ?? ks[1])) };
  }
  if (ks[0] === 'follows' && isObj(config.follows?.[ks[1]])) {
    const f = config.follows[ks[1]];
    return { parts: f.measure?.axis in AX ? crossing(f.measure.axis, [f.measure.from, f.measure.to].sort((a, b) => a - b)) : [], dims: dimOf(f.measure, f.label ?? ks[1]) };
  }
  if (ks[0] === 'bands' && isObj(config.bands?.[ks[1]])) {
    const b = config.bands[ks[1]];
    return { parts: b.axis in AX && Array.isArray(b.range) ? crossing(b.axis, b.range) : [], dims: dimOf({ axis: b.axis, from: b.range?.[0], to: b.range?.[1] }, b.label ?? ks[1]) };
  }
  if (ptr === UNIT) {
    const all = Object.values(boxes);
    if (!all.length) return { parts: [], dims: [] };
    const dims = Object.entries(AX).map(([axis, i]) => ({ axis, from: Math.min(...all.map((b) => b[0][i])), to: Math.max(...all.map((b) => b[1][i])), label: '전체' }));
    return { parts: [], dims };
  }
  return { parts: [], dims: [] };
}

// 질문 문장: 미정 표시에 q가 있으면 그것, 없으면 경로로 만든다
function questionOf(config, ptr, mark) {
  if (isObj(mark) && typeof mark.q === 'string' && mark.q) return mark.q;
  const ks = segs(ptr);
  if (ks[0] === 'parts' && ks[2] === 'role') return `'${ks[1]}'는 어떤 파츠예요?`;
  if (ptr === UNIT) return 'OBJ 좌표의 단위가 뭐예요?';
  // 묶음 전체를 가리키는 경로(가이드가 "없음"으로 추측한 /follows를 이렇게 묻게 한다)
  if (ks.length === 1 && ks[0] === 'follows') return '따라 바뀌는 치수(슬라이더를 움직이면 함께 바뀌는 길이)를 화면에 이대로 보일까요?';
  if (ks.length === 1 && ks[0] === 'sliders') return '슬라이더 구성을 이대로 둘까요?';
  if (ks[0] === 'sliders') {
    const label = config.sliders?.[ks[1]]?.label ?? ks[1];
    const what = { ...SLIDER_FIELDS, also: '연동', measure: '재는 곳', adjust: '늘이는 곳' }[ks[2]] ?? ks.slice(2).join('/');
    return ks.length > 2 ? `슬라이더 '${label}'의 ${what}은 이대로 둘까요?` : `슬라이더 '${label}'를 이대로 둘까요?`;
  }
  if (ks[0] === 'follows') return `'${config.follows?.[ks[1]]?.label ?? ks[1]}'은 따라 바뀌는 치수가 맞아요?`;
  return `${ptr} 값을 정해 주세요.`;
}

// 카드 목록: 미정 하나가 카드 하나, 같은 group의 미정은 카드 하나(members)로 묶는다. 순서는 marks에 적힌 순서다.
// editable: 사람이 직접 입력해 바꿀 수 있는 항목인가(아니면 페이지가 직접 입력을 글 요청으로 보낸다).
function buildCards(config, boxes) {
  const cards = [];
  const groups = new Map();
  for (const [ptr, mark] of Object.entries(marksOf(config))) {
    if (!isObj(mark) || mark.open === undefined) continue;
    const options = (Array.isArray(mark.options) ? mark.options : []).slice(0, MAX_OPTIONS);
    const focus = focusOf(config, boxes, ptr);
    const current = getAt(config, ptr) ?? null;
    if (typeof mark.group === 'string' && mark.group) {
      let g = groups.get(mark.group);
      if (!g) {
        g = { id: `group:${mark.group}`, q: typeof mark.q === 'string' && mark.q ? mark.q : null, why: mark.open, options, members: [], parts: [], dims: [] };
        groups.set(mark.group, g);
        cards.push(g);
      }
      const part = segs(ptr)[0] === 'parts' ? segs(ptr)[1] : undefined;
      g.members.push({ path: ptr, part, q: questionOf(config, ptr, { ...mark, q: undefined }), current, editable: editable(config, ptr), ...focus });
      g.parts.push(...focus.parts.filter((p) => !g.parts.includes(p)));
      continue;
    }
    cards.push({ id: ptr, path: ptr, q: questionOf(config, ptr, mark), why: mark.open, options, current, editable: editable(config, ptr), ...focus });
  }
  for (const g of groups.values()) g.q ??= `이 파츠 ${g.members.length}개(${g.members.map((m) => m.part ?? m.path).join(', ')})는 무엇이에요?`;
  return cards;
}

// ---- bake ----
async function bake() {
  const core = await loadCore();
  const config = readConfig();
  const rel = config.model?.obj;
  let model;
  try {
    model = core.parseObj(fs.readFileSync(path.resolve(dir, rel), 'utf8'));
  } catch (e) {
    fail(`OBJ '${rel}'를 읽을 수 없어요(${e.code ?? e.message}). ott-setup으로 OBJ를 다시 정하세요. 아무것도 하지 않았어요.`);
  }
  if (!isObj(config.model) || typeof config.model.hash !== 'string' || core.objHashProblem(dir, config)) {
    fail('OBJ가 config.json에 적힌 해시와 다르거나 해시가 없어요(OBJ가 바뀌었어요). ott-setup부터 다시 하세요. 아무것도 하지 않았어요.');
  }
  const named = model.parts.filter((p) => p.name !== '');
  const boxes = Object.fromEntries(named.map((p) => [p.name, core.boxOf(p.positions)]));
  const data = {
    ott: 'plan-page',
    item: config.item?.id ?? '',
    name: config.item?.name ?? '',
    base: configHash(),
    units: Object.keys(core.UNIT_MM),
    sliderFields: SLIDER_FIELDS, // 페이지가 고칠 수 있는 슬라이더 칸과 그 이름(apply의 editable과 같은 목록)
    config,
    cards: buildCards(config, boxes),
  };
  // JSON·스크립트 안의 '<'는 <로 바꾼다(</script>로 끊기지 않게). JSON 문자열과 JS 문자열 모두에서 같은 글자다.
  const safe = (s) => s.replace(/</g, '\\u003c');
  const three = fs.readFileSync(path.join(dir, 'core', 'three.min.js'), 'utf8');
  if (/<\/script|<!--/i.test(three)) fail('core/three.min.js를 HTML에 넣을 수 없어요. ott-setup으로 고정 코드를 다시 설치하세요.');
  const template = fs.readFileSync(new URL('../assets/page.html', import.meta.url), 'utf8');
  const html = template
    .replace('/*THREE*/', () => three)
    .replace('/*MODEL*/', () => safe(core.modelScript(model, config.model?.unit)))
    .replace('/*PAGE_DATA*/', () => safe(JSON.stringify(data)));
  fs.writeFileSync(path.join(dir, PAGE), html);
  const n = data.cards.length;
  console.log(`계획 페이지를 ${PAGE}에 썼어요(미정 카드 ${n}장). 브라우저로 열어(더블클릭) 답하고 고친 뒤 "결과 복사"를 눌러 채팅에 붙여 넣으세요.`);
  return 0;
}

// ---- apply ----

// 프로젝트의 core/ott.mjs check를 돌려 출력을 그대로 보여 준다. 오류가 있으면 1.
function runCheck() {
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), 'check', dir], { encoding: 'utf8' });
  process.stdout.write(r.stdout + r.stderr);
  return r.status === 0 ? 0 : 1;
}

// 부수 효과 표(plan.mjs effects): 페이지에서 바꾼 것이 파츠를 어떻게 움직이는지 다음 라운드에서 다시 확인받는다
function runEffects() {
  const plan = path.join(path.dirname(fileURLToPath(import.meta.url)), 'plan.mjs');
  const r = spawnSync(process.execPath, [plan, 'effects', dir], { encoding: 'utf8' });
  process.stdout.write(r.stdout + r.stderr);
}

function readJsonArg(rel, what) {
  if (!rel) fail(`${what} 파일을 주세요. 아무것도 하지 않았어요.`, 2);
  try {
    return JSON.parse(fs.readFileSync(path.resolve(dir, rel), 'utf8'));
  } catch (e) {
    fail(`${what} '${rel}'를 읽을 수 없어요(${e.code ?? e.message}). 아무것도 하지 않았어요.`);
  }
}

const isOpen = (config, p) => isObj(marksOf(config)[p]) && marksOf(config)[p].open !== undefined;
// 사람이 페이지에서 직접 고칠 수 있는 항목. 나머지(구간 좌표, 재는 곳 등)는 내부값이라 request로만 바꾼다.
function editable(config, p) {
  const ks = segs(p);
  if (p === UNIT) return isObj(config.model);
  if (ks.length === 3 && ks[0] === 'parts' && ks[2] === 'role') return isObj(config.parts?.[ks[1]]);
  if (ks.length === 3 && ks[0] === 'sliders' && ks[2] in SLIDER_FIELDS) return isObj(config.sliders?.[ks[1]]);
  return false;
}
// 미정 항목에 AI가 낸 후보 값인가(후보는 값 그대로이거나 { label, value })
const optionValues = (mark) => (Array.isArray(mark?.options) ? mark.options : []).map((o) => (isObj(o) && 'label' in o && 'value' in o ? o.value : o));
const isCandidate = (config, p, value) => isOpen(config, p) && optionValues(marksOf(config)[p]).some((o) => same(o, value));

// 고친 값의 형태: 이름은 빈 칸이 아닌 글, 범위·간격은 숫자. 맞으면 null, 틀리면 고칠 방법.
function valueProblem(p, value) {
  const field = segs(p)[2];
  if (p === UNIT || field === 'role' || field === 'label') return typeof value === 'string' && value.trim() ? null : '빈 칸이 아닌 글로 적으세요.';
  if (field in SLIDER_FIELDS) return Number.isFinite(value) ? null : '숫자(mm)로 적으세요.';
  return null;
}

// 바뀐 것 하나를 검사한다. 맞으면 null, 틀리면 문장 하나.
function changeProblem(config, x, i) {
  if (!isObj(x) || typeof x.path !== 'string' || !x.path.startsWith('/')) return `/: ${i + 1}번째 바뀐 것의 path를 /로 시작하는 JSON 경로로 적으세요.`;
  const p = x.path;
  if (!OPS.includes(x.op)) return `${p}: op '${x.op}'를 몰라요. ${OPS.join(', ')} 중 하나를 쓰세요.`;
  if (x.answer !== undefined && typeof x.answer !== 'string') return `${p}: answer(사람의 답 원문)는 글로 적으세요.`;
  if (x.op === 'request') return typeof x.value === 'string' && x.value.trim() ? null : `${p}: 요청(value)을 글로 적으세요.`;
  if (under(p, ['/marks'])) return `${p}: marks는 직접 고치지 않아요. 고친 항목의 경로를 적으면 표시는 스크립트가 바꿔요.`;
  if (under(p, SETUP_PATHS)) return `${p}: ott-setup이 정하는 항목이라 여기서 고치지 않아요. 바꾸려면 ott-setup을 다시 부르세요.`;
  if (under(p, OWN_PATHS)) return `${p}: 레이아웃·사례 선택·계획 기록은 페이지에서 고치지 않아요. request로 적으세요.`;
  const ks = segs(p);
  if (x.op === 'add' || x.op === 'remove') {
    if (ks.length !== 2 || ks[0] !== 'sliders' || !ks[1]) return `${p}: 더하고 지우는 것은 슬라이더(/sliders/<id>)만 돼요. 다른 것은 request로 적으세요.`;
    const has = isObj(config.sliders?.[ks[1]]);
    if (x.op === 'remove') return has ? null : `${p}: 없는 슬라이더예요. 있는 슬라이더의 id를 적으세요.`;
    if (has) return `${p}: 이미 있는 슬라이더 id예요. 다른 id로 더하세요.`;
    const v = x.value;
    if (!isObj(v) || typeof v.label !== 'string' || !v.label.trim() || !Number.isFinite(v.min) || !Number.isFinite(v.max)) {
      return `${p}: value를 { "label": 이름, "min", "max", "step"?: 숫자(mm), "what"?: 무엇을 재는지 } 모양으로 적으세요.`;
    }
    if (v.step !== undefined && !Number.isFinite(v.step)) return `${p}: 간격(step)을 숫자(mm)로 적으세요.`;
    return v.what === undefined || typeof v.what === 'string' ? null : `${p}: what(무엇을 재는지)은 글로 적으세요.`;
  }
  if (x.op === 'confirm') {
    return isOpen(config, p) ? null : `${p}: 미정이 아니라 "그대로 둬"(confirm)할 것이 없어요. 바꾸려면 set을 쓰세요.`;
  }
  // set
  if (!('value' in x)) return `${p}: 바꿀 값(value)이 없어요. 그대로 두려면 confirm을 쓰세요.`;
  if (getAt(config, p) === undefined && !isObj(parentOf(config, p))) return `${p}: config.json에 없는 항목이에요. 있는 항목의 경로를 적으세요.`;
  if (isCandidate(config, p, x.value)) return null;
  if (!editable(config, p)) return `${p}: 내부값이라 직접 고치지 않아요. 어떻게 바꿀지 request(글로 요청)로 적으세요.`;
  const bad = valueProblem(p, x.value);
  return bad && `${p}: ${bad}`;
}

// 고친 경로의 질문 문장: 미정이었으면 그 질문, 아니면 페이지에서 고친 항목의 이름
function changedQuestion(config, p) {
  if (isOpen(config, p)) return questionOf(config, p, { ...marksOf(config)[p], ...(marksOf(config)[p].group ? { q: undefined } : {}) });
  const ks = segs(p);
  if (ks[0] === 'sliders') return `계획 페이지에서 슬라이더 '${config.sliders?.[ks[1]]?.label ?? ks[1]}'의 ${SLIDER_FIELDS[ks[2]]}을 고쳤어요.`;
  if (ks[0] === 'parts') return `계획 페이지에서 '${ks[1]}'의 역할 이름을 고쳤어요.`;
  if (p === UNIT) return '계획 페이지에서 단위를 고쳤어요.';
  return `계획 페이지에서 ${p}를 고쳤어요.`;
}

async function apply() {
  await loadCore(); // core/가 없으면 안내하고 멈춘다(끝에 check를 돌린다)
  const config = readConfig();
  const file = readJsonArg(args[1], '결과');
  const list = isObj(file) && Array.isArray(file.changes) ? file.changes : null;
  if (!list) fail('결과는 { "ott": "plan-page", "item", "base", "changes": [{ "path", "op", "value"?, "answer"? }] } 모양이어야 해요. 아무것도 하지 않았어요.');
  const problems = [];
  if (file.item !== undefined && file.item !== config.item?.id) problems.push(`/item: 다른 상품('${file.item}')의 결과예요. 이 프로젝트(${config.item?.id})의 계획 페이지에서 다시 복사하세요.`);
  // 바뀐 것을 차례로 메모리의 설정에 반영하며 검사한다(앞의 것이 바꾼 상태로 다음 것을 본다: 지운 슬라이더를 고치는 등).
  // 하나라도 틀리면 파일은 쓰지 않는다.
  config.marks = marksOf(config);
  const requests = [];
  const added = [];
  const removed = [];
  const stillOpen = [];
  let done = 0;
  list.forEach((x, i) => {
    const bad = changeProblem(config, x, i);
    if (bad) {
      problems.push(bad);
      return;
    }
    const p = x.path;
    if (x.op === 'request') {
      requests.push(x);
      return;
    }
    if (x.op === 'remove') {
      delete config.sliders[segs(p)[1]];
      for (const m of Object.keys(config.marks)) if (under(m, [p])) delete config.marks[m];
      removed.push(p);
      done++;
      return;
    }
    if (x.op === 'add') {
      // 사람이 정한 것(이름·범위·간격)만 쓰고 user로 표시한다. 재는 곳·늘이는 곳은 내부값이라 AI가 정한다(그때까지 미정).
      const { label, min, max, step, what } = x.value;
      config.sliders = isObj(config.sliders) ? config.sliders : {};
      config.sliders[segs(p)[1]] = { label, min, max, ...(step !== undefined ? { step } : {}) };
      const a = x.answer ?? what ?? label;
      for (const k of Object.keys(SLIDER_FIELDS)) {
        if (k in config.sliders[segs(p)[1]]) config.marks[`${p}/${k}`] = { user: { q: `계획 페이지에서 슬라이더 '${label}'를 더했어요(${SLIDER_FIELDS[k]}).`, a } };
      }
      config.marks[p] = { open: `사람이 더한 슬라이더예요${what ? `(${what})` : ''}. 재는 곳(measure)과 늘이는 곳(adjust)을 AI가 정해야 해요.` };
      added.push(x);
      done++;
      return;
    }
    const q = changedQuestion(config, p);
    if (x.op === 'confirm') {
      if (getAt(config, p) == null) {
        stillOpen.push(p); // 값이 아직 없으면(단위 미정) "그대로 둬"도 미정이다
        return;
      }
      config.marks[p] = { user: { q, a: x.answer ?? '그대로 둬' } };
    } else {
      setAt(config, p, structuredClone(x.value));
      config.marks[p] = { user: { q, a: x.answer ?? show(x.value) } };
    }
    done++;
  });
  if (problems.length) {
    for (const m of problems) console.log(`[오류] ${m}`);
    console.log('결과가 틀려서 config.json을 고치지 않았어요.');
    return 1;
  }
  if (file.base !== undefined && file.base !== configHash()) {
    console.log('[알림] /: 페이지를 구운 뒤 config.json이 바뀌었어요. 바뀐 것만 반영했으니 지금 내용과 맞는지 보세요(다시 구우려면 bake).');
  }
  if (!Object.keys(config.marks).length) delete config.marks;
  writeConfig(config);
  const open = Object.keys(marksOf(config)).filter((p) => isOpen(config, p));
  console.log(`바뀐 것 ${done}개를 config.json에 썼어요. ${open.length ? `미정 ${open.length}개가 남았어요: ${open.join(', ')}` : '미정이 없어요.'}`);
  if (stillOpen.length) console.log(`"그대로 둬"인데 값이 없어 미정으로 남겼어요: ${stillOpen.join(', ')}`);
  if (added.length) {
    console.log(`더한 슬라이더 ${added.length}개(재는 곳·늘이는 곳은 AI가 정하세요):`);
    for (const x of added) console.log(`- ${x.path}: ${x.value.label}${x.value.what ? ` — ${x.value.what}` : ''}`);
  }
  if (removed.length) console.log(`지운 슬라이더 ${removed.length}개: ${removed.join(', ')}. 추측에서도 빼세요(지시 원문에 있으면 사람에게 알리세요).`);
  if (requests.length) {
    console.log(`글로 한 요청 ${requests.length}개(config.json은 그대로예요. AI가 반영하세요):`);
    for (const x of requests) console.log(`- ${x.path}: ${x.value}`);
  }
  const status = runCheck();
  runEffects();
  // 다음은 같은 ott-plan 흐름이다: 요청·더한 슬라이더를 추측에 반영해 merge하고, 남은 것은 라운드로 묻고, finish로 마친다.
  console.log('다음: ott-plan을 이어 가세요. 요청과 더한 슬라이더는 추측에 반영해 merge하고, 바뀐 부수 효과 표를 확인받은 뒤 finish로 관문을 다시 보세요.');
  return status;
}

const COMMANDS = { bake, apply };
if (!(command in COMMANDS)) {
  console.error('사용법: node page.mjs bake [프로젝트 폴더]');
  console.error('       node page.mjs apply <프로젝트 폴더> <결과.json>');
  process.exitCode = 2;
} else {
  process.exitCode = await COMMANDS[command]();
}
