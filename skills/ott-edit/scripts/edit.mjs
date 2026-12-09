#!/usr/bin/env node
// ott-edit의 결정적인 일: 구현을 마친 조절기의 화면 상수(screen/consts.js)만 고친다(코드는 건드리지 않는다).
// 사용법: node <스킬>/scripts/edit.mjs <명령> <프로젝트 폴더> [파일]
// 명령: show            고칠 수 있는 화면 상수를 `경로 = 값` 줄로 알린다. 아무것도 쓰지 않는다.
//       set <고침.json>  { "changes": [{ "path", "value", "a" }] }를 반영한다. 고칠 수 있는 파일은 screen/consts.js 하나뿐이고
//                       경로는 screen/consts.js#/<키>…다. 경로·값 모양을 검사한 뒤 쓰고, 리뷰 통과 표시를 지우고,
//                       다음 단계(ott-review, 자동)를 알린다. 맞는지(선택지가 바깥 범위 안인지, 화면이 그대로인지)는
//                       ott-review가 판정한다. 빌드·리뷰·되돌리기는 하지 않는다.
// config.json의 값(슬라이더 이름·범위·간격, 마감)과 구조는 ott-plan의 몫이라 고치지 않는다.
// 고정 코드는 프로젝트의 core/(ott-setup이 설치)를 불러 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [command, ...rest] = process.argv.slice(2);
const dir = path.resolve(rest[0] ?? '.');
const LIB = path.join(dir, 'lib');
const CONSTS_REL = 'screen/consts.js';
const CONSTS = path.join(dir, ...CONSTS_REL.split('/'));
// 나란히 설치된 다음 스킬(자동으로 이어 간다)
const NEXT_SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ott-review', 'SKILL.md');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const show = (v) => (v === undefined ? '(없음)' : JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const TO_PLAN = 'ott-edit은 screen/consts.js만 고쳐요. 슬라이더 이름·범위·간격, 마감, 구조는 ott-plan에서 바꾸세요.';

function fail(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

async function loadCore() {
  const at = (f) => path.join(dir, 'core', f);
  if (!fs.existsSync(at('ott.mjs'))) fail('core/가 없어요. ott-setup을 먼저 부르세요. 아무것도 하지 않았어요.');
  const imp = (f) => import(pathToFileURL(at(f)).href);
  let core;
  try {
    core = { ...(await imp('lib.mjs')), ...(await imp('screen-consts.mjs')), esc: (await imp('config-check.mjs')).esc };
  } catch {
    core = {};
  }
  if (typeof core.parseScreenConsts !== 'function' || typeof core.clearReviewed !== 'function') {
    fail('core/가 이 스킬보다 오래됐어요. ott-setup으로 core/를 갱신하세요. 아무것도 하지 않았어요.');
  }
  return core;
}

// 시작 조건: 구현을 마친 프로젝트(lib/), 열린 리뷰 없음, 화면 상수 파일이 있고 읽힘.
function readConsts(core) {
  if (!fs.existsSync(path.join(LIB, 'ott-build.json'))) {
    fail('아직 구현 전이에요(lib/가 없어요). 값은 ott-plan에서 고치세요. ott-edit은 ott-build 뒤에 써요. 아무것도 하지 않았어요.');
  }
  if (fs.existsSync(path.join(dir, '.ott-review.json'))) fail('리뷰가 열려 있어요. ott-review를 마친 뒤 부르세요. 아무것도 하지 않았어요.');
  if (!fs.existsSync(CONSTS)) fail(`${CONSTS_REL}이 없어요. 화면의 리터럴을 떼어 두는 것은 ott-build의 몫이에요. 아무것도 하지 않았어요.`);
  const r = core.parseScreenConsts(fs.readFileSync(CONSTS, 'utf8'));
  if (r.error) fail(`${CONSTS_REL}: ${r.error} ott-build로 화면 상수 파일을 고친 뒤 부르세요. 아무것도 하지 않았어요.`);
  return r.consts;
}

// ---- 경로 ----
const unesc = (s) => s.replace(/~1/g, '/').replace(/~0/g, '~');
const segs = (ptr) => (ptr === '' ? [] : ptr.split('/').slice(1).map(unesc));
function getAt(root, ks) {
  let cur = root;
  for (const k of ks) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = cur[k];
  }
  return cur;
}
function setAt(root, ks, value) {
  let cur = root;
  for (const k of ks.slice(0, -1)) cur = cur[k];
  cur[ks[ks.length - 1]] = value;
}
// 값 안 어디에든 객체가 있는지(목록 안의 객체도). 글 속의 { 는 객체가 아니다.
const hasObj = (v) => isObj(v) || (Array.isArray(v) && v.some(hasObj));
const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

// 고칠 수 있는 화면 상수 목록: [{ path, value }]. 객체는 키마다 내려가고, 그 밖(숫자·글·목록 등)은 값 하나다.
function literals(core, consts) {
  const out = [];
  const walk = (v, ks) => {
    if (isObj(v)) return Object.entries(v).forEach(([k, x]) => walk(x, [...ks, k]));
    out.push({ path: `${CONSTS_REL}#/${ks.map(core.esc).join('/')}`, value: v });
  };
  walk(consts, []);
  return out;
}

async function showCmd() {
  const core = await loadCore();
  const consts = readConsts(core);
  console.log('고칠 수 있는 화면 상수(경로 = 지금 값):');
  for (const l of literals(core, consts)) console.log(`${l.path} = ${show(l.value)}`);
  return 0;
}

// 고침 하나를 검사한다. 맞으면 { ks, old }, 틀리면 { problem }.
function changeTarget(consts, x, i) {
  if (!isObj(x) || typeof x.path !== 'string') return { problem: `/: ${i + 1}번째 고침의 path를 적으세요.` };
  const p = x.path;
  if (!p.startsWith(`${CONSTS_REL}#`)) return { problem: `${p}: ${TO_PLAN}` };
  if (!('value' in x)) return { problem: `${p}: 바꿀 값(value)이 없어요.` };
  if (typeof x.a !== 'string' || !x.a.trim()) return { problem: `${p}: a(사람이 한 말 그대로)를 글로 적으세요.` };
  const ptr = p.slice(CONSTS_REL.length + 1);
  if (!ptr.startsWith('/')) return { problem: `${p}: # 뒤에 /로 시작하는 JSON 경로를 적으세요.` };
  const ks = segs(ptr);
  const old = getAt(consts, ks);
  if (old === undefined) return { problem: `${p}: 화면 상수에 없는 값이에요. 있는 값만 고쳐요(새 값을 쓰게 하려면 화면 코드가 바뀌어야 해서 ott-plan → ott-build로).` };
  if (kind(old) !== kind(x.value)) return { problem: `${p}: 지금 값과 종류가 달라요(${kind(old)} → ${kind(x.value)}). 같은 종류의 리터럴로 적으세요.` };
  if (hasObj(old) || hasObj(x.value)) return { problem: `${p}: 객체가 아닌 값(숫자·글·목록)만 고쳐요. 객체 안의 키로 내려가 적으세요.` };
  return { ks, old };
}

async function setCmd() {
  const core = await loadCore();
  const consts = readConsts(core);
  const rel = rest[1];
  if (!rel) fail('고칠 것 파일을 주세요: { "changes": [{ "path", "value", "a" }] }. 아무것도 하지 않았어요.', 2);
  let file;
  try {
    file = JSON.parse(fs.readFileSync(path.resolve(dir, rel), 'utf8'));
  } catch (e) {
    fail(`${rel}을 JSON으로 읽을 수 없어요(${e.code ?? e.message}). 아무것도 하지 않았어요.`);
  }
  const list = isObj(file) && Array.isArray(file.changes) ? file.changes : null;
  if (!list || !list.length) fail('고칠 것은 { "changes": [{ "path", "value", "a" }] } 모양이어야 해요. 아무것도 하지 않았어요.');

  const targets = list.map((x, i) => changeTarget(consts, x, i));
  const problems = targets.filter((t) => t.problem).map((t) => t.problem);
  if (problems.length) {
    for (const p of problems) console.log(`[오류] ${p}`);
    console.log('고칠 것이 틀려서 아무것도 고치지 않았어요.');
    return 1;
  }
  const next = structuredClone(consts);
  const changed = [];
  list.forEach((x, i) => {
    const t = targets[i];
    if (same(t.old, x.value)) return;
    changed.push(`${x.path}: ${show(t.old)} → ${show(x.value)}`);
    setAt(next, t.ks, structuredClone(x.value));
  });
  if (!changed.length) {
    console.log('바뀐 것이 없어요. 아무것도 고치지 않았어요.');
    return 0;
  }
  fs.writeFileSync(CONSTS, core.formatScreenConsts(next));
  core.clearReviewed(dir); // 고친 화면은 리뷰 전이다(ott-embed가 기다린다)
  for (const c of changed) console.log(`[고침] ${c}`);
  console.log(`${CONSTS_REL}만 고쳤어요. 리뷰 통과 표시를 지웠어요. 맞는지는 ott-review가 봐요.`);
  if (fs.existsSync(NEXT_SKILL)) console.log(`다음 단계: 자동 — ott-review로 이어 가세요. ${NEXT_SKILL}를 읽고 따르세요.`);
  else console.log(`다음 단계: ott-review 스킬을 찾지 못했어요(${NEXT_SKILL}). 이어 가지 말고 사람에게 ott-review를 부르라고 안내하세요.`);
  return 0;
}

const COMMANDS = { show: showCmd, set: setCmd };
if (!(command in COMMANDS)) {
  console.error('사용법: node edit.mjs show <프로젝트 폴더>');
  console.error('       node edit.mjs set <프로젝트 폴더> <고침.json>');
  process.exitCode = 2;
} else {
  process.exitCode = await COMMANDS[command]();
}
