#!/usr/bin/env node
// ott-plan의 결정적인 일. 사용법: node <스킬>/scripts/plan.mjs <명령> [프로젝트 폴더] [파일]
// 명령: facts               OBJ·config.json·spec.md에서 계획에 쓸 사실을 JSON으로 알린다. 아무것도 쓰지 않는다.
//       merge <추측.json>    AI의 추측을 config.json에 쓴다. 사람이 정한 값(marks의 user)은 옛 값을 지키고,
//                            item과 model.obj·model.hash(ott-setup 몫)는 건드리지 않는다. 끝에 check를 돌린다.
//       answer <답.json>     카드 답을 반영한다: 답한 경로만 marks에서 open → user({ q, a }). 끝에 check를 돌린다.
//       cards                미정 카드 페이지(plan-cards.html)를 굽는다. 미정이 없으면 만들지 않는다.
//       preview              레이아웃 예시 화면을 굽는다: screen/이 없으면 기본 레이아웃(전역 → 스킬 기본값)을 복사하고
//                            plan-preview/에 조립한다(core/ott.mjs build --preview). lib/는 건드리지 않는다.
//       layout <레이아웃.json>  { layout, screen? }만 config.json에 쓴다(파츠·슬라이더는 그대로). 끝에 check를 돌린다.
//       case <사례.json>     사례 선택을 cases와 marks(user)에 쓴다. 끝에 check를 돌린다.
//       save-screen          프로젝트 screen/을 전역 ~/.ott/screen/으로 통째로 저장한다(사람이 저장하겠다고 할 때만).
// 고정 코드는 프로젝트의 core/(ott-setup이 설치)를 불러 쓴다. 이 스크립트는 core/를 복사해 두지 않는다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const [command, ...rest] = process.argv.slice(2);
const args = rest.filter((a) => !a.startsWith('--'));
const dir = path.resolve(args[0] ?? '.');

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const marksOf = (config) => (isObj(config.marks) ? config.marks : {});
// 단위는 값이 없어도(null) 미정이나 답의 대상이 될 수 있다
const UNIT = '/model/unit';
// ott-setup의 몫: 계획이 쓰지 않는다
const SETUP_PATHS = ['/item', '/model/obj', '/model/hash'];
// 레이아웃과 사례 선택: merge(파츠·슬라이더 추측)가 쓰지 않고 layout·case 명령만 쓴다
const LAYOUT_KEYS = ['layout', 'screen'];
const OWN_KEYS = [...LAYOUT_KEYS, 'cases'];
const under = (p, roots) => roots.some((t) => p === t || p.startsWith(t + '/'));
const round = (x) => Math.round(x * 1000) / 1000;

function fail(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

async function loadCore() {
  const at = (f) => path.join(dir, 'core', f);
  if (!fs.existsSync(at('ott.mjs'))) fail('core/가 없어요. ott-setup을 먼저 부르세요. 아무것도 하지 않았어요.');
  const imp = (f) => import(pathToFileURL(at(f)).href);
  return {
    ...(await imp('obj.mjs')), ...(await imp('spec.mjs')), ...(await imp('analyze.mjs')),
    ...(await imp('home.mjs')), ...(await imp('lib.mjs')), EXTENSION_CONTRACT: (await imp('engine.mjs')).EXTENSION_CONTRACT, CASE_CHOICES: (await imp('config-check.mjs')).CASE_CHOICES,
  };
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  } catch (e) {
    fail(`config.json을 읽을 수 없어요(${e.code ?? e.message}). ott-setup을 먼저 부르세요. 아무것도 하지 않았어요.`);
  }
}

function readModel(core, config) {
  const rel = config.model?.obj;
  try {
    return core.parseObj(fs.readFileSync(path.resolve(dir, rel), 'utf8'));
  } catch (e) {
    fail(`OBJ '${rel}'를 읽을 수 없어요(${e.code ?? e.message}). ott-setup으로 OBJ를 다시 정하세요.`);
  }
}

// 계획에 쓸 사실: 파츠(원래 이름·상자·크기), 전체 상자, 단위, 지시, marks, spec.md의 어긋남, OBJ 알림, 곡면 특징 후보
async function facts() {
  const core = await loadCore();
  const config = readConfig();
  const model = readModel(core, config);
  const parts = model.parts.filter((p) => p.name !== '').map((p) => {
    const box = core.boxOf(p.positions).map((c) => c.map(round));
    return { name: p.name, box, size: box[1].map((v, i) => round(v - box[0][i])), ...(p.candidate ? { candidate: true } : {}) };
  });
  const all = parts.length ? [0, 1, 2].map((i) => [Math.min(...parts.map((p) => p.box[0][i])), Math.max(...parts.map((p) => p.box[1][i]))]) : null;
  const marks = marksOf(config);
  const pick = (k) => Object.keys(marks).filter((p) => isObj(marks[p]) && marks[p][k] !== undefined);
  const specPath = path.join(dir, 'spec.md');
  const mismatch = fs.existsSync(specPath)
    ? core.readWorkList(fs.readFileSync(specPath, 'utf8')).filter((it) => it.status?.kind === '어긋남').map((it) => ({ n: it.n, text: it.text, reason: it.status.reason }))
    : [];
  const home = core.globalScreen(path.join(dir, 'core'));
  const out = {
    unit: config.model?.unit ?? null,
    instruction: config.instruction ?? null,
    box: all && [all.map((a) => a[0]), all.map((a) => a[1])],
    parts,
    unnamedGroup: model.parts.some((p) => p.name === ''),
    warnings: model.warnings,
    curves: core.curveFeatures(config, model),
    marks: { user: pick('user'), open: pick('open') },
    specMismatch: mismatch,
    // 레이아웃: first면 처음 실행(예시 화면을 보이고 묻는다). screen은 프로젝트 screen/이 있는지, global은 전역 화면.
    layout: {
      first: config.layout === undefined,
      current: config.layout ?? null,
      screen: fs.existsSync(path.join(dir, 'screen')),
      global: home && { usable: !home.problem, problem: home.problem },
    },
    cases: { ...readCases(core), chosen: isObj(config.cases) ? config.cases : {} },
  };
  console.log(JSON.stringify(out, null, 2));
  return 0;
}

// ---- 전역 사례(~/.ott/cases/, 형식은 저장소 docs/cases.md) ----
const CASE_KEYS = ['symptom', 'features', 'solution', 'caveats', 'contract'];
const caseName = (n) => /^[^./\\][^/\\]*$/.test(n);
const casesDir = (core) => path.join(core.ottHome(), 'cases');

// case.md 앞머리(--- 사이의 키: 값)
function caseHead(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return null;
  const head = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^(\w+):\s*(.*)$/.exec(line);
    if (kv && CASE_KEYS.includes(kv[1])) head[kv[1]] = kv[2].trim();
  }
  return head;
}

// 색인의 사례 목록: [{ name, line, symptom, features, solution, caveats, contract, usable, why? }]과 건너뛴 이유.
// 전역 폴더나 색인이 없거나 깨졌으면 빈 목록이다(빈 기본값으로 진행한다).
function readCases(core) {
  const list = [];
  const notes = [];
  let index;
  try {
    index = fs.readFileSync(path.join(casesDir(core), 'INDEX.md'), 'utf8');
  } catch {
    return { list, notes };
  }
  for (const raw of index.split(/\r?\n/)) {
    const m = /^- ([^:]+):\s*(.*)$/.exec(raw.trim());
    if (!m) continue;
    const name = m[1].trim();
    if (!caseName(name)) {
      notes.push(`색인의 '${name}'은 폴더 이름으로 쓸 수 없어 건너뛰었어요.`);
      continue;
    }
    let head;
    try {
      head = caseHead(fs.readFileSync(path.join(casesDir(core), name, 'case.md'), 'utf8'));
    } catch {
      head = null;
    }
    if (!head) {
      notes.push(`사례 '${name}'의 case.md가 없거나 앞머리(---)가 없어 건너뛰었어요.`);
      continue;
    }
    const contract = /^\d+$/.test(head.contract ?? '') ? Number(head.contract) : null;
    const usable = contract === core.EXTENSION_CONTRACT;
    list.push({
      name, line: m[2].trim(),
      symptom: head.symptom ?? '', features: (head.features ?? '').split(',').map((t) => t.trim()).filter(Boolean),
      solution: head.solution ?? '', caveats: head.caveats ?? '', contract, usable,
      ...(usable ? {} : { why: `확장 변형 약속 ${contract ?? '(없음)'}으로 만든 사례인데 고정 코드는 약속 ${core.EXTENSION_CONTRACT}이에요.` }),
    });
  }
  return { list, notes };
}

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
// ptr을 담는 칸(마지막 단계 바로 위)
const parentOf = (root, ptr) => getAt(root, ptr, segs(ptr).length - 1);
// value를 ptr 자리에 놓는다. 가는 길에 없는 칸은 { }로 만든다.
function setAt(root, ptr, value) {
  const ks = segs(ptr);
  let cur = root;
  for (const k of ks.slice(0, -1)) {
    if (cur[k] === null || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k];
  }
  cur[ks[ks.length - 1]] = value;
}
// oldConfig의 ptr 값을 config의 같은 자리에 되돌린다. 가는 길에 config에 없는 칸이 있으면 옛 칸을 통째로 가져온다
// (사람이 정한 값이 든 슬라이더를 추측이 지웠으면 그 슬라이더를 되살린다). 옛 설정에 그 값이 없으면 false.
function restoreAt(config, oldConfig, ptr) {
  if (getAt(oldConfig, ptr) === undefined && ptr !== UNIT) return false;
  const ks = segs(ptr);
  let cur = config;
  let old = oldConfig;
  for (const k of ks.slice(0, -1)) {
    if (cur[k] === null || typeof cur[k] !== 'object') {
      cur[k] = structuredClone(old[k]);
      return true;
    }
    cur = cur[k];
    old = old[k];
  }
  const last = ks[ks.length - 1];
  if (old[last] === undefined) delete cur[last];
  else cur[last] = structuredClone(old[last]);
  return true;
}

function writeConfig(config) {
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config, null, 2) + '\n');
}

// 프로젝트의 core/ott.mjs 명령을 돌려 출력을 그대로 보여 준다. 오류가 있으면 1.
function runOtt(...cmd) {
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), cmd[0], dir, ...cmd.slice(1)], { encoding: 'utf8' });
  process.stdout.write(r.stdout + r.stderr);
  return r.status === 0 ? 0 : 1;
}

function readJsonArg(rel, what) {
  if (!rel) fail(`${what} 파일을 주세요. 아무것도 하지 않았어요.`, 2);
  try {
    return JSON.parse(fs.readFileSync(path.resolve(dir, rel), 'utf8'));
  } catch (e) {
    fail(`${what} '${rel}'를 읽을 수 없어요(${e.code ?? e.message}). 아무것도 하지 않았어요.`);
  }
}

const runCheck = () => runOtt('check');

// 레이아웃 예시 화면(미리보기). 설정 검사·화면 파일 오류가 있으면 굽지 않는다.
async function preview() {
  await loadCore(); // core/가 없으면 안내하고 멈춘다
  return runOtt('build', '--preview');
}

// 레이아웃 기록: { layout, screen? }만 쓰고 나머지는 그대로 둔다(화면만 바꾸는 호출에서 파츠·슬라이더가 바뀌지 않게).
// 레이아웃은 기본값을 그대로 둬도 사람의 레이아웃이라 미정으로 표시하지 않는다. layout·screen 모양이 틀리면 되돌린다.
async function layout() {
  const file = readJsonArg(args[1], '레이아웃');
  const extra = isObj(file) ? Object.keys(file).filter((k) => !LAYOUT_KEYS.includes(k)) : [];
  if (!isObj(file) || file.layout === undefined || extra.length) {
    fail(`레이아웃 파일은 { "layout": { "from", "changes" }, "screen"? } 모양이어야 해요${extra.length ? `(${extra.join(', ')}는 쓸 수 없어요: 파츠·슬라이더는 merge로)` : ''}. 아무것도 하지 않았어요.`);
  }
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  const config = readConfig();
  for (const k of LAYOUT_KEYS) if (k in file) config[k] = structuredClone(file[k]);
  writeConfig(config);
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), 'check', dir], { encoding: 'utf8' });
  process.stdout.write(r.stdout + r.stderr);
  if (/^\[오류\] \/(layout|screen)\b/m.test(r.stdout)) {
    fs.writeFileSync(path.join(dir, 'config.json'), before);
    console.log('레이아웃 모양이 틀려서 config.json을 되돌렸어요. 위 오류대로 고쳐 다시 쓰세요.');
    return 1;
  }
  console.log('레이아웃을 config.json에 썼어요.');
  return r.status === 0 ? 0 : 1;
}

// 사례 선택: { choices: [{ name, choice: use|refer|skip, q, a }] } → cases[name] = choice, marks[/cases/name] = { user: { q, a } }.
// 전역 색인에 있는 사례만 고를 수 있고, 약속 번호가 다른 사례는 그대로 쓸 수 없다. 하나라도 틀리면 아무것도 쓰지 않는다.
async function caseCmd() {
  const core = await loadCore();
  const file = readJsonArg(args[1], '사례 선택');
  const list = isObj(file) && Array.isArray(file.choices) ? file.choices : null;
  if (!list) fail('사례 선택은 { "choices": [{ "name", "choice", "q", "a" }] } 모양이어야 해요. 아무것도 하지 않았어요.');
  const known = new Map(readCases(core).list.map((c) => [c.name, c]));
  const problems = [];
  for (const [i, x] of list.entries()) {
    const at = isObj(x) && typeof x.name === 'string' ? `/cases/${x.name.replace(/~/g, '~0').replace(/\//g, '~1')}` : '/cases';
    if (!isObj(x) || !known.has(x.name)) problems.push(`${at}: ${i + 1}번째 선택의 사례가 전역 사례 색인(${path.join(casesDir(core), 'INDEX.md')})에 없는 사례예요. facts의 cases.list에서 고르세요.`);
    else if (!core.CASE_CHOICES.includes(x.choice)) problems.push(`${at}: 선택 '${x.choice}'를 몰라요. use(그대로 쓰기), refer(참고만), skip(안 쓰기) 중 하나를 쓰세요.`);
    else if (x.choice === 'use' && !known.get(x.name).usable) problems.push(`${at}: ${known.get(x.name).why} 그대로 쓸 수 없으니 refer나 skip을 고르세요.`);
    else if (typeof x.q !== 'string' || typeof x.a !== 'string') problems.push(`${at}: q(물은 문장)와 a(사람의 답 원문)를 글로 적으세요.`);
  }
  if (problems.length) {
    for (const m of problems) console.log(`[오류] ${m}`);
    console.log('사례 선택이 틀려서 config.json을 고치지 않았어요.');
    return 1;
  }
  const config = readConfig();
  config.cases = isObj(config.cases) ? config.cases : {};
  config.marks = marksOf(config);
  for (const x of list) {
    config.cases[x.name] = x.choice;
    config.marks[`/cases/${x.name.replace(/~/g, '~0')}`] = { user: { q: x.q, a: x.a } };
  }
  writeConfig(config);
  console.log(`사례 선택 ${list.length}개를 config.json에 썼어요.`);
  return runCheck();
}

// 프로젝트 screen/을 전역 기본 레이아웃(~/.ott/screen/)으로 저장한다. 옛 전역 화면은 통째로 바뀐다.
// 다른 프로젝트에서 쓸 수 없는 화면(index.html·ott:core 자리·약속 번호)은 저장하지 않는다.
async function saveScreen() {
  const core = await loadCore();
  const screen = path.join(dir, 'screen');
  if (!fs.existsSync(screen)) fail('screen/이 없어요. preview로 레이아웃을 먼저 정하세요. 아무것도 하지 않았어요.');
  let problem;
  try {
    problem = core.screenUnusable(screen, core.coreContract(path.join(dir, 'core')));
  } catch (e) {
    fail(`${e.message} 아무것도 하지 않았어요.`);
  }
  if (problem) fail(`screen/을 다른 프로젝트에서 쓸 수 없어 저장하지 않았어요: ${problem}.`);
  const target = path.join(core.ottHome(), 'screen');
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(screen, target, { recursive: true });
  console.log(`screen/을 전역 기본 레이아웃(${target})으로 저장했어요. 다음 프로젝트부터 이것으로 시작해요(이미 있는 프로젝트는 그대로예요).`);
  return 0;
}

// 사람이 정한 경로: marks에서 user인 것
const userPaths = (config) => Object.entries(marksOf(config)).filter(([, m]) => isObj(m) && m.user !== undefined).map(([p]) => p);

// 추측을 옛 설정에 얹는다. 추측에 있는 최상위 항목은 통째로 바뀌고(model은 obj·hash를 뺀 항목별),
// 없는 항목(다른 단계의 몫)은 그대로다. 그다음 사람이 정한 경로를 옛 값으로 되돌리고 그 user 표시를 지킨다.
// marks = 추측이 건드리지 않은 항목의 옛 표시 + 추측의 미정 + 옛 user 표시(같은 경로면 user가 이김).
// 추측의 user 표시는 쓰지 않는다(사람만 정한다). 옛 값이 없는 user 표시는 버린다.
function mergeGuess(old, guess) {
  const out = structuredClone(old);
  const touched = [];
  const skipped = [];
  for (const [k, v] of Object.entries(guess)) {
    if (k === 'item' || k === 'marks') continue;
    if (OWN_KEYS.includes(k)) {
      skipped.push(k);
      continue;
    }
    if (k !== 'model') {
      out[k] = structuredClone(v);
      touched.push(`/${k}`);
      continue;
    }
    out.model = isObj(out.model) ? out.model : {};
    for (const [mk, mv] of Object.entries(isObj(v) ? v : {})) {
      if (mk === 'obj' || mk === 'hash') continue;
      out.model[mk] = structuredClone(mv);
      touched.push(`/model/${mk}`);
    }
  }
  const kept = [];
  const stale = [];
  for (const p of userPaths(old)) (restoreAt(out, old, p) ? kept : stale).push(p);
  const marks = {};
  for (const [p, m] of Object.entries(marksOf(old))) if (!under(p, touched) && !stale.includes(p)) marks[p] = m;
  const ignored = [];
  for (const [p, m] of Object.entries(marksOf(guess))) {
    if (under(p, OWN_KEYS.map((k) => '/' + k))) continue;
    if (isObj(m) && m.user !== undefined) ignored.push(p);
    else marks[p] = structuredClone(m);
  }
  for (const p of kept) marks[p] = old.marks[p];
  // 가리키는 항목이 사라진 미정은 버린다
  for (const p of Object.keys(marks)) {
    if (marks[p]?.open !== undefined && p !== UNIT && getAt(out, p) === undefined) delete marks[p];
  }
  if (Object.keys(marks).length) out.marks = marks;
  else delete out.marks;
  return { config: out, kept, stale, ignored, skipped };
}

async function merge() {
  const old = readConfig();
  const guess = readJsonArg(args[1], '추측');
  if (!isObj(guess)) fail('추측은 config.json과 같은 모양의 { } 객체여야 해요. 아무것도 하지 않았어요.');
  const { config, kept, stale, ignored, skipped } = mergeGuess(old, guess);
  writeConfig(config);
  console.log(`config.json을 썼어요. 사람이 정한 값 ${kept.length}개를 지켰어요${kept.length ? `: ${kept.join(', ')}` : ''}.`);
  if (stale.length) console.log(`가리키는 값이 없는 사람 표시를 버렸어요: ${stale.join(', ')}`);
  if (skipped.length) console.log(`추측의 ${skipped.join(', ')}는 쓰지 않았어요. 레이아웃은 layout, 사례 선택은 case 명령으로 쓰세요.`);
  if (ignored.length) console.log(`추측의 user 표시는 쓰지 않았어요: ${ignored.join(', ')}. 사람이 답한 것은 answer로 반영하세요.`);
  return runCheck();
}

// config.json 내용의 해시(줄바꿈을 LF로 맞춘 sha256). 카드 페이지가 구울 때 base로 적는다.
const configHash = () => crypto.createHash('sha256')
  .update(fs.readFileSync(path.join(dir, 'config.json'), 'utf8').replace(/\r\n/g, '\n')).digest('hex');

// 카드 답을 반영한다. 답 하나 = { path, q, a, value?, free? }.
// - value가 있으면 그 값을 쓰고 그 경로를 { user: { q, a } }로 표시한다.
// - value가 없으면("그대로 둬") 값을 두고 표시만 바꾼다. 값이 아직 없으면(단위 미정) 미정으로 남긴다.
// - free면(구조가 있는 항목에 글로만 답함) 아무것도 바꾸지 않고 알린다: AI가 추측에 반영해 merge한다.
// 답이 하나라도 틀리면 아무것도 쓰지 않는다. base(카드를 구울 때의 해시)가 있고 지금과 다르면 알린다.
async function answer() {
  const config = readConfig();
  const file = readJsonArg(args[1], '답');
  const list = isObj(file) && Array.isArray(file.answers) ? file.answers : null;
  if (!list) fail('답은 { "answers": [{ "path", "q", "a", "value"? }] } 모양이어야 해요. 아무것도 하지 않았어요.');
  const problems = [];
  list.forEach((x, i) => {
    if (!isObj(x) || typeof x.path !== 'string' || !x.path.startsWith('/')) {
      return problems.push(`/: 답 ${i + 1}번째의 path를 /로 시작하는 JSON 경로로 적으세요.`);
    }
    if (typeof x.q !== 'string' || typeof x.a !== 'string') return problems.push(`${x.path}: q(질문)와 a(답 원문)를 글로 적으세요.`);
    if (under(x.path, ['/marks'])) return problems.push(`${x.path}: marks는 답으로 고치지 않아요.`);
    if (under(x.path, SETUP_PATHS)) return problems.push(`${x.path}: ott-setup이 정하는 항목이라 계획에서 고치지 않아요. 바꾸려면 ott-setup을 다시 부르세요.`);
    const parent = parentOf(config, x.path);
    const exists = getAt(config, x.path) !== undefined || x.path === UNIT;
    if (!(exists || ('value' in x && isObj(parent)))) problems.push(`${x.path}: config.json에 없는 항목이에요. 있는 항목의 경로를 적으세요.`);
  });
  if (problems.length) {
    for (const p of problems) console.log(`[오류] ${p}`);
    console.log('답이 틀려서 config.json을 고치지 않았어요.');
    return 1;
  }
  if (file.base !== undefined && file.base !== configHash()) {
    console.log('[알림] /: 카드를 만든 뒤 config.json이 바뀌었어요. 답한 경로만 반영했으니 바뀐 내용과 맞는지 보세요.');
  }
  config.marks = marksOf(config);
  const free = [];
  const stillOpen = [];
  let done = 0;
  for (const x of list) {
    if (x.free) {
      free.push(x);
      continue;
    }
    if ('value' in x) setAt(config, x.path, structuredClone(x.value));
    else if (getAt(config, x.path) == null) {
      stillOpen.push(x.path);
      continue;
    }
    config.marks[x.path] = { user: { q: x.q, a: x.a } };
    done++;
  }
  writeConfig(config);
  const open = Object.keys(config.marks).filter((p) => config.marks[p]?.open !== undefined);
  console.log(`답 ${done}개를 config.json에 썼어요. ${open.length ? `미정 ${open.length}개가 남았어요: ${open.join(', ')}` : '미정이 없어요.'}`);
  if (stillOpen.length) console.log(`"그대로 둬"인데 값이 없어 미정으로 남겼어요: ${stillOpen.join(', ')}`);
  if (free.length) {
    console.log(`글로 답한 항목 ${free.length}개: ${free.map((x) => `${x.path} — ${x.a}`).join('; ')}`);
    console.log('이 답을 추측에 반영해 merge하고, 반영한 값을 value와 함께 다시 answer하세요.');
  }
  return runCheck();
}

// ---- 미정 카드 ----
const MAX_OPTIONS = 3;
const overlaps = (box, axis, [lo, hi]) => box[0][axis] <= hi && box[1][axis] >= lo;

// 미정 경로 하나에 대해: 강조할 파츠와 그릴 치수선(OBJ 단위). 고칠 값이 바꾸는 곳을 보여 주려는 것이라 대강이면 된다.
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
  if (typeof mark.q === 'string' && mark.q) return mark.q;
  const ks = segs(ptr);
  if (ks[0] === 'parts' && ks[2] === 'role') return `'${ks[1]}'는 어떤 파츠예요?`;
  if (ptr === UNIT) return 'OBJ 좌표의 단위가 뭐예요?';
  if (ks[0] === 'sliders') {
    const label = config.sliders?.[ks[1]]?.label ?? ks[1];
    const what = { min: '최솟값(mm)', max: '최댓값(mm)', step: '간격(mm)', also: '연동', measure: '재는 곳', adjust: '늘이는 곳' }[ks[2]] ?? ks.slice(2).join('/');
    return ks.length > 2 ? `슬라이더 '${label}'의 ${what}은 이대로 둘까요?` : `슬라이더 '${label}'를 이대로 둘까요?`;
  }
  if (ks[0] === 'follows') return `'${config.follows?.[ks[1]]?.label ?? ks[1]}'은 따라 바뀌는 치수가 맞아요?`;
  return `${ptr} 값을 정해 주세요.`;
}

// 카드 목록: 미정 하나가 카드 하나, 같은 group의 미정은 카드 하나(members)로 묶는다. 순서는 marks에 적힌 순서다.
function buildCards(config, boxes) {
  const marks = marksOf(config);
  const cards = [];
  const groups = new Map();
  for (const [ptr, mark] of Object.entries(marks)) {
    if (!isObj(mark) || mark.open === undefined) continue;
    const options = (Array.isArray(mark.options) ? mark.options : []).slice(0, MAX_OPTIONS);
    const focus = focusOf(config, boxes, ptr);
    const part = segs(ptr)[0] === 'parts' ? segs(ptr)[1] : undefined;
    if (typeof mark.group === 'string' && mark.group) {
      let g = groups.get(mark.group);
      if (!g) {
        g = { id: `group:${mark.group}`, q: typeof mark.q === 'string' && mark.q ? mark.q : null, why: mark.open, options, members: [], parts: [], dims: [] };
        groups.set(mark.group, g);
        cards.push(g);
      }
      g.members.push({ path: ptr, part, current: getAt(config, ptr) ?? null });
      g.parts.push(...focus.parts.filter((p) => !g.parts.includes(p)));
      continue;
    }
    cards.push({ id: ptr, path: ptr, q: questionOf(config, ptr, mark), why: mark.open, options, current: getAt(config, ptr) ?? null, ...focus });
  }
  for (const g of groups.values()) g.q ??= `이 파츠 ${g.members.length}개(${g.members.map((m) => m.part ?? m.path).join(', ')})는 무엇이에요?`;
  return cards;
}

// 미정 카드 페이지(plan-cards.html)를 굽는다. 서버 없이 더블클릭으로 열리고, 답은 "결과 복사"로 채팅에 붙여 넣는다.
async function cards() {
  const core = await loadCore();
  const config = readConfig();
  const model = readModel(core, config);
  const out = path.join(dir, 'plan-cards.html');
  const boxes = Object.fromEntries(model.parts.filter((p) => p.name !== '').map((p) => [p.name, core.boxOf(p.positions)]));
  const list = buildCards(config, boxes);
  if (!list.length) {
    console.log('미정이 없어요. 카드 페이지를 만들지 않았어요.');
    return 0;
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  const data = {
    item: config.item?.name ?? '',
    base: configHash(),
    up: config.model?.up ?? 'z',
    unit: config.model?.unit ?? null,
    roles: Object.fromEntries(Object.entries(isObj(config.parts) ? config.parts : {}).map(([n, p]) => [n, p?.role ?? n])),
    model: { parts: Object.fromEntries(model.parts.filter((p) => p.name !== '').map((p) => [p.name, Array.from(p.positions, r2)])) },
    cards: list,
  };
  const template = fs.readFileSync(new URL('../assets/cards.html', import.meta.url), 'utf8');
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  fs.writeFileSync(out, template.replace('/*PLAN_DATA*/', () => json));
  console.log(`미정 카드 ${list.length}장을 plan-cards.html에 썼어요. 브라우저로 열어 답한 뒤 "결과 복사"를 눌러 채팅에 붙여 넣으세요.`);
  return 0;
}

const COMMANDS = { facts, merge, answer, cards, preview, layout, case: caseCmd, 'save-screen': saveScreen };
if (!(command in COMMANDS)) {
  console.error('사용법: node plan.mjs facts [프로젝트 폴더]');
  console.error('       node plan.mjs merge <프로젝트 폴더> <추측.json>');
  console.error('       node plan.mjs answer <프로젝트 폴더> <답.json>');
  console.error('       node plan.mjs cards [프로젝트 폴더]');
  console.error('       node plan.mjs preview [프로젝트 폴더]');
  console.error('       node plan.mjs layout <프로젝트 폴더> <레이아웃.json>');
  console.error('       node plan.mjs case <프로젝트 폴더> <사례.json>');
  console.error('       node plan.mjs save-screen [프로젝트 폴더]');
  process.exitCode = 2;
} else {
  process.exitCode = await COMMANDS[command]();
}
