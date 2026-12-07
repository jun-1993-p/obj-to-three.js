#!/usr/bin/env node
// ott-review의 결정적인 일. 사용법: node <스킬>/scripts/review.mjs <명령> <프로젝트 폴더> [인자]
// 명령: start              시작 검사(spec.md·설정 블록·작업 목록·OBJ 해시). core/가 MANIFEST와 다르면 나란히 설치된
//                          ott-setup의 원본으로 복원한다. config.json이 블록과 다르면 고치지 않고 그 항목에
//                          (어긋남: config.json이 블록과 다름)을 붙이고 멈춘다. 통과하면 리뷰 상태(.ott-review.json)를 연다.
//       run                검사 한 번: lib/가 지금 ext/·screen/과 다르면 다시 조립하고(node core/ott.mjs build),
//                          작업 항목마다 확인(core/work.mjs)과 화면 검사(브라우저가 있을 때)를 돌려 체크를 고쳐 적는다.
//                          통과: 체크하고 상태 표시를 지운다. 실패: 체크를 풀고 (리뷰 실패: 이유).
//                          브라우저가 없으면 화면 항목에 (확인 못 함: 브라우저 없음). 최대 4번(처음 + 고친 뒤 3번).
//       fail <번호> <이유>      AI가 판정한 실패(스크린샷 깨짐 등): 체크를 풀고 (리뷰 실패: 이유).
//       mismatch <번호> <이유>  spec.md 자체의 문제: 체크를 풀고 (어긋남: 이유). ott-plan으로 보낸다.
//       finish [사례.json]  리뷰를 닫는다. 모두 통과했으면 lib/ott-build.json에 리뷰 통과 표시를 적는다(ott-embed가 본다).
//                          모두 통과했고 확장 변형이 있으면 사례(case.md + transform.js + 색인 한 줄)를
//                          프로젝트 cases/와 전역 ~/.ott/cases/에 남긴다. 통과 못 했거나 확장 변형이 없으면 쓰지 않는다.
// 이 스킬은 config.json·spec.md(체크·상태 표시 말고)·lib/model.js를 고치지 않는다. 리뷰 도중 바뀌면 run이 거절한다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [command, ...rest] = process.argv.slice(2);
const dir = path.resolve(rest[0] ?? '.');
const SPEC = path.join(dir, 'spec.md');
const CONFIG = path.join(dir, 'config.json');
const STATE = path.join(dir, '.ott-review.json');
const MAX_RUNS = 4; // 처음 검사 + 고친 뒤 다시 검사 3번
const REASON_MAX = 120;
const MISMATCH_CONFIG = 'config.json이 블록과 다름';
const NO_BROWSER = '브라우저 없음';
// 나란히 설치된 ott-setup의 고정 코드 원본(core/ 복원용)
const SETUP_CORE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ott-setup', 'scripts', 'core');
const CASE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const CASE_FIELDS = ['symptom', 'features', 'solution', 'caveats'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const readOr = (file, fallback = null) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : fallback);
const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim();
const short = (s) => { const t = oneLine(s); return t.length > REASON_MAX ? `${t.slice(0, REASON_MAX - 1)}…` : t; };

function fail(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

async function loadCore() {
  const at = (f) => path.join(dir, 'core', f);
  if (!fs.existsSync(at('ott.mjs'))) fail('core/가 없어요. ott-setup을 먼저 부르세요. 아무것도 하지 않았어요.');
  const imp = (f) => import(pathToFileURL(at(f)).href);
  const core = {
    ...(await imp('config-check.mjs')), ...(await imp('spec.mjs')), ...(await imp('lib.mjs')), ...(await imp('ext-load.mjs')),
    ...(await imp('review.mjs')), ...(await imp('manifest.mjs')), ...(await imp('screen-review.mjs')), ...(await imp('home.mjs')),
    ...(await imp('work.mjs').catch(() => ({}))),
  };
  if (typeof core.verifyWorkItem !== 'function' || typeof core.markReviewed !== 'function') fail('core/가 이 스킬보다 오래됐어요. ott-setup으로 core/를 갱신하세요. 아무것도 하지 않았어요.');
  return core;
}

function readSpec(core) {
  if (!fs.existsSync(SPEC)) fail('spec.md가 없어요. ott-spec → ott-build를 먼저 하세요. 아무것도 하지 않았어요.');
  const md = fs.readFileSync(SPEC, 'utf8');
  const block = core.readBlock(md);
  if (block.error) fail(`spec.md: ${block.error} ott-spec으로 다시 쓰세요. 아무것도 하지 않았어요.`);
  const plan = core.workPlan(block.config);
  const list = core.readWorkList(md);
  if (plan.length !== list.length || plan.some((p, i) => p.text !== list[i].text)) {
    fail('spec.md: 작업 목록이 설정 블록과 맞지 않아요(손으로 고쳤거나 다른 고정 코드로 썼어요). ott-spec으로 다시 쓰세요. 아무것도 하지 않았어요.');
  }
  return { md, block: block.config, plan, list };
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  } catch {
    return undefined;
  }
}

// 고치지 않는 것의 지문: config.json, spec.md(체크·상태 표시를 뺀 글), lib/model.js, core/(start가 복원한 뒤)
function guardOf(core) {
  const md = readOr(SPEC, '');
  return {
    'config.json': sha(readOr(CONFIG, '')),
    'spec.md': sha(JSON.stringify({ prose: core.readProse(md), block: core.readBlock(md).config ?? null, items: core.readWorkList(md).map((it) => it.text) })),
    'lib/model.js': sha(readOr(path.join(dir, 'lib', 'model.js'), '')),
    'core/': core.coreHash(path.join(dir, 'core')),
  };
}

// 리뷰가 고치는 것(ext/·screen/)의 지문: 마지막 검사 뒤 바뀌었는지 본다
function workFilesOf() {
  const out = {};
  for (const sub of ['ext', 'screen']) for (const rel of filesUnder(path.join(dir, sub))) out[`${sub}/${rel}`] = sha(fs.readFileSync(path.join(dir, sub, rel)));
  return out;
}

function filesUnder(d, base = d) {
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    return e.isDirectory() ? filesUnder(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  }).sort();
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  } catch {
    return fail('리뷰가 열려 있지 않아요. start부터 돌리세요.');
  }
}
const writeState = (s) => fs.writeFileSync(STATE, JSON.stringify(s, null, 2) + '\n');

const mark = (n, done, status) => ({ n, done, status });

function writeMarks(core, marks) {
  let md = fs.readFileSync(SPEC, 'utf8');
  for (const m of marks) md = core.markWorkItem(md, m.n, { done: m.done, status: m.status });
  fs.writeFileSync(SPEC, md);
}

// ---- core/ 복원 ----

function readManifest(core) {
  const text = readOr(path.join(dir, 'core', core.MANIFEST));
  if (text === null) return null;
  const listed = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (m && !path.isAbsolute(m[2]) && !m[2].split('/').some((s) => s === '' || s === '.' || s === '..')) listed.set(m[2], m[1]);
  }
  return listed;
}

// MANIFEST와 다른 core/ 파일을 ott-setup의 원본(해시가 MANIFEST와 같은 것)으로 되돌린다. 결과: 못 고친 문장 목록
function restoreCore(core) {
  const coreDir = path.join(dir, 'core');
  const problems = core.checkManifest(coreDir);
  if (!problems.length) return [];
  const listed = readManifest(core);
  const left = [];
  for (const p of problems) {
    const rel = p.path.replace(/^core\//, '');
    const want = listed?.get(rel);
    const src = path.join(SETUP_CORE, rel);
    if (want && fs.existsSync(src) && core.fileHash(src) === want) {
      fs.mkdirSync(path.dirname(path.join(coreDir, rel)), { recursive: true });
      fs.copyFileSync(src, path.join(coreDir, rel));
      console.log(`[복원] core/${rel}: ott-setup의 원본으로 되돌렸어요.`);
    } else left.push(core.formatFinding(p));
  }
  return left;
}

// ---- start ----

// config.json이 블록과 다른 경로가 걸리는 작업 항목 번호들(못 찾으면 마지막 항목: 검사기와 lib/)
function itemsForPath(plan, p) {
  const seg = p.split('/');
  const pick = (test) => plan.map((it, i) => (test(it) ? i + 1 : 0)).filter(Boolean);
  let found = [];
  if (seg[1] === 'parts' && /^(keep|anchor)$/.test(seg[3] ?? '')) found = pick((it) => it.kind === 'keep');
  else if (['parts', 'item', 'model'].includes(seg[1])) found = pick((it) => it.kind === 'parts');
  else if (seg[1] === 'sliders') found = pick((it) => it.kind === 'slider' && (seg[2] === undefined || String(it.ref) === unesc(seg[2])));
  else if (seg[1] === 'follows') found = pick((it) => it.kind === 'follow' && (seg[2] === undefined || String(it.ref) === unesc(seg[2])));
  else if (seg[1] === 'rules') found = pick((it) => it.kind === 'rule' && (seg[2] === undefined || String(it.ref) === unesc(seg[2])));
  else if (seg[1] === 'extensions') found = pick((it) => it.kind.startsWith('ext-') && (seg[2] === undefined || String(it.ref) === unesc(seg[2])));
  else if (['bands', 'builtins', 'finishes'].includes(seg[1])) found = pick((it) => it.kind === seg[1]);
  else if (['screen', 'layout'].includes(seg[1])) found = pick((it) => it.kind === 'screen');
  return found.length ? found : [plan.length];
}
const unesc = (s) => s.replace(/~1/g, '/').replace(/~0/g, '~');

function start(core) {
  const { block, plan } = readSpec(core);
  const config = readConfig();
  for (const [where, cfg] of [['config.json', config], ['spec.md 설정 블록', block]]) {
    if (!isObj(cfg?.model)) continue;
    let problem;
    try {
      problem = core.objHashProblem(dir, cfg);
    } catch (e) {
      problem = { level: '오류', path: '/model/obj', msg: `OBJ '${cfg.model.obj}'를 읽을 수 없어요(${e.code ?? e.message}). ott-setup부터 다시 하세요.` };
    }
    if (problem) fail(`${core.formatFinding({ ...problem, msg: `${where}: ${problem.msg}` })}\n아무것도 하지 않았어요.`);
  }

  const left = restoreCore(core);
  if (left.length) {
    fail(`${left.join('\n')}\ncore/를 원본으로 되돌리지 못했어요(나란히 설치된 ott-setup이 없거나 다른 판이에요). ott-setup을 불러 core/를 갱신한 뒤 다시 리뷰하세요. 리뷰를 열지 않았어요.`);
  }

  // config.json이 블록과 다르면 고치지 않는다: 걸리는 항목에 어긋남을 붙이고 멈춘다
  const diffs = config === undefined ? [{ path: '/' }] : core.jsonDiff(block, config);
  if (diffs.length) {
    const ns = [...new Set(diffs.flatMap((d) => itemsForPath(plan, d.path)))].sort((a, b) => a - b);
    writeMarks(core, ns.map((n) => mark(n, false, { kind: '어긋남', reason: MISMATCH_CONFIG })));
    for (const d of diffs) console.log(`[어긋남] ${d.path}: 설정 블록과 config.json이 달라요.`);
    fail(`작업 ${ns.join(', ')}번에 (어긋남: ${MISMATCH_CONFIG})을 붙이고 체크를 풀었어요. ott-review는 config.json을 고치지 않아요.\n`
      + 'ott-build를 다시 부르면 블록으로 덮어써요. 블록이 틀렸으면 ott-plan을 다시 불러 주세요. 리뷰를 열지 않았어요.');
  }
  core.clearReviewed(dir); // 다시 리뷰하는 동안에는 통과 표시가 없다(ott-embed가 기다린다)
  writeState({ runs: 0, guard: guardOf(core), last: null });
  console.log(`리뷰를 열었어요. 작업 ${plan.length}개. run으로 검사하세요(최대 ${MAX_RUNS}번).`);
  return 0;
}

// ---- run ----

function guardProblems(core, state) {
  const now = guardOf(core);
  return Object.keys(now).filter((k) => now[k] !== state.guard[k])
    .map((k) => (k === 'core/'
      ? 'core/가 리뷰를 연 뒤 바뀌었어요. 고정 코드는 고치지 않아요. start를 다시 돌리면 원본으로 복원해요.'
      : `${k}이 바뀌었어요. ott-review는 ${k}을 고치지 않아요. 리뷰를 연 뒤의 변경을 되돌리세요(바꿔야 하면 ott-plan → ott-spec → ott-build).`));
}

async function runOnce(core) {
  const state = readState();
  const guard = guardProblems(core, state);
  if (guard.length) fail(`${guard.join('\n')}\n검사하지 않았어요.`);
  if (state.runs >= MAX_RUNS) fail(`검사를 이미 ${MAX_RUNS}번 했어요. 더 돌지 않아요. finish로 닫고 남은 항목을 사람에게 보고하세요.`);
  const { plan } = readSpec(core);
  const config = readConfig();
  const runNo = state.runs + 1;
  console.log(`검사 ${runNo}/${MAX_RUNS}번째`);

  // lib/가 지금 ext/·screen/과 다르면 다시 조립한다(lib/model.js는 같은 OBJ에서 같은 내용으로 다시 나온다)
  if (core.libProblems(dir, config).length) {
    const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), 'build', dir], { encoding: 'utf8' });
    console.log(r.status === 0 ? 'lib/를 지금 ext/·screen/으로 다시 만들었어요.' : `lib/를 다시 만들지 못했어요:\n${(r.stdout + r.stderr).trim()}`);
  }

  // 화면: 브라우저가 있으면 lib/를 열어 본다
  const { model } = core.parseProjectModel(dir, config);
  const loaded = core.loadExtensions(dir, config);
  const configOk = !!model && !loaded.errors.length && !core.checkConfig(config, model, loaded.exts).some((f) => f.level === '오류');
  if (configOk) for (const line of core.reviewValues(config, model, loaded.exts).points) console.log(line);
  const screen = await core.screenBrowser(dir, { config, model, exts: loaded.exts, configOk });
  for (const it of screen.items) console.log(`화면 ${it.name}: ${it.status}${it.why ? `(${it.why})` : ''}`);
  for (const f of screen.findings) if (f.level === '알림') console.log(core.formatFinding(f));
  for (const s of screen.shots) console.log(`스크린샷 ${s.label}: ${s.file}`);
  if (screen.shots.length) console.log('스크린샷을 보고 화면이 깨졌는지(겹침·잘림·빈 3D) 판정하세요. 깨졌으면 screen/을 고치거나 fail로 화면 항목을 실패로 적으세요.');
  const unseen = screen.items.find((it) => it.status === '확인 못 함');
  const unseenWhy = unseen ? (screen.noBrowser ? NO_BROWSER : unseen.why) : null;

  // 항목마다 판정해 체크를 고쳐 적는다
  const marks = [];
  let failed = 0;
  plan.forEach((item, i) => {
    const n = i + 1;
    const found = core.verifyWorkItem(dir, config, item);
    if (item.kind === 'screen') found.push(...screen.findings.filter((f) => f.level === '오류'));
    const errors = found.filter((f) => f.level === '오류');
    if (errors.length) {
      failed++;
      marks.push(mark(n, false, { kind: '리뷰 실패', reason: short(`${errors[0].path} ${errors[0].msg}`) }));
      console.log(`${n}. 실패 — ${item.text}`);
      for (const f of errors) console.log(`   ${core.formatFinding(f)}`);
    } else if (item.kind === 'screen' && unseenWhy) {
      marks.push(mark(n, true, { kind: '확인 못 함', reason: unseenWhy }));
      console.log(`${n}. 확인 못 함(${unseenWhy}, 실패 아님) — ${item.text}`);
    } else {
      marks.push(mark(n, true, null));
      console.log(`${n}. 통과 — ${item.text}`);
    }
  });
  writeMarks(core, marks);
  writeState({ ...state, runs: runNo, last: { failed, files: workFilesOf() } });

  if (unseenWhy === NO_BROWSER) console.log(`브라우저가 없어 화면 항목을 확인하지 못했어요((확인 못 함: ${NO_BROWSER}), 실패가 아니에요). 대화로도 알리세요.`);
  if (!failed) console.log('모두 통과했어요. finish로 닫으세요.');
  else if (runNo < MAX_RUNS) console.log(`실패 ${failed}개. ext/·screen/만 고친 뒤 run을 다시 돌리세요(남은 고치기 ${MAX_RUNS - runNo}번). spec.md 자체가 문제면 mismatch로 적으세요.`);
  else console.log(`실패 ${failed}개. 3번 고쳐도 남았어요. 더 고치지 말고 finish로 닫은 뒤 남은 항목을 사람에게 보고하세요.`);
  return failed ? 1 : 0;
}

// ---- fail / mismatch ----

function markOne(core, kind, arg, reasonWords) {
  readState();
  const { list } = readSpec(core);
  const n = Number(arg);
  if (!Number.isInteger(n) || n < 1 || n > list.length) fail(`작업 번호 '${arg ?? ''}'가 없어요. 1~${list.length} 중 하나를 쓰세요.`);
  const reason = oneLine(reasonWords.join(' '));
  if (!reason) fail('이유를 한 줄로 적으세요. 아무것도 바꾸지 않았어요.');
  writeMarks(core, [mark(n, false, { kind, reason: short(reason) })]);
  console.log(`작업 ${n}번의 체크를 풀고 (${kind}: ${short(reason)})을 붙였어요.`);
  if (kind === '어긋남') console.log('spec.md는 고치지 않아요. 무엇이 왜 맞지 않는지 보이고 "ott-plan을 다시 불러 정한 뒤 ott-spec → ott-build를 다시 불러 주세요."라고 안내하세요.');
  return 0;
}

// ---- finish ----

function transformFiles(config) {
  const out = [];
  for (const e of Array.isArray(config.extensions) ? config.extensions : []) {
    if (Array.isArray(e?.parts) && e.parts.length && !out.includes(e.file)) out.push(e.file);
  }
  return out;
}

const CASE_TEMPLATE = (files) => JSON.stringify({
  cases: files.map((file) => ({
    file, name: '<영문·숫자·_·-, 사례 폴더 이름>', summary: '<색인 한 줄 요약>', symptom: '<증상 한 줄>',
    features: ['<형상 특징 태그>'], solution: '<해결 방법 한 줄>', caveats: '<한계와 주의 한 줄>', body: '<본문(자유, 생략 가능)>',
  })),
}, null, 2);

// 사례 JSON 검사. 결과: { cases, problems }
function readCases(file, files) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(path.resolve(dir, file), 'utf8'));
  } catch (e) {
    return { problems: [`${file}을 JSON으로 읽을 수 없어요(${e.code ?? e.message}).`] };
  }
  const list = Array.isArray(data?.cases) ? data.cases : null;
  if (!list) return { problems: ['{ "cases": [...] } 모양이어야 해요.'] };
  const problems = [];
  const line = (v) => typeof v === 'string' && v.trim() && !/[\r\n]/.test(v);
  list.forEach((c, i) => {
    const at = `cases/${i}`;
    if (!isObj(c)) return problems.push(`${at}: 객체여야 해요.`);
    if (!files.includes(c.file)) problems.push(`${at}/file: '${c.file}'는 이 프로젝트의 확장 변형 파일(${files.join(', ')})이 아니에요.`);
    if (typeof c.name !== 'string' || !CASE_NAME.test(c.name)) problems.push(`${at}/name: 영문·숫자로 시작하고 영문·숫자·_·-만 쓰세요.`);
    for (const k of ['summary', 'symptom', 'solution', 'caveats']) if (!line(c[k])) problems.push(`${at}/${k}: 한 줄 글로 적으세요.`);
    const tags = Array.isArray(c.features) ? c.features : typeof c.features === 'string' ? c.features.split(',') : null;
    if (!tags || !tags.length || tags.some((t) => !line(t) || t.includes(','))) problems.push(`${at}/features: 형상 특징 태그 목록(쉼표 없는 한 줄씩)으로 적으세요.`);
    if (c.body !== undefined && typeof c.body !== 'string') problems.push(`${at}/body: 글이어야 해요.`);
  });
  for (const f of files) if (list.filter((c) => c?.file === f).length !== 1) problems.push(`확장 변형 ${f}마다 사례를 하나씩 적으세요.`);
  const names = list.map((c) => c?.name);
  if (new Set(names).size !== names.length) problems.push('사례 이름이 겹쳐요.');
  return { cases: list, problems };
}

function caseText(c, contract) {
  const tags = (Array.isArray(c.features) ? c.features : c.features.split(',')).map((t) => t.trim()).filter(Boolean);
  const head = ['---', `symptom: ${c.symptom.trim()}`, `features: ${tags.join(', ')}`, `solution: ${c.solution.trim()}`,
    `caveats: ${c.caveats.trim()}`, `contract: ${contract}`, '---'];
  return `${head.join('\n')}\n\n# ${c.name}\n\n${(c.body ?? '').trim() || c.summary.trim()}\n`;
}

function writeCase(base, c, code, text) {
  const at = path.join(base, c.name);
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'case.md'), text);
  fs.writeFileSync(path.join(at, 'transform.js'), code);
  const index = path.join(base, 'INDEX.md');
  const entry = `- ${c.name}: ${c.summary.trim()}`;
  const lines = (readOr(index, '# 사례 색인\n') ?? '').replace(/\r\n/g, '\n').split('\n');
  const k = lines.findIndex((l) => l.startsWith(`- ${c.name}:`));
  if (k >= 0) lines[k] = entry;
  else {
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push(...(lines.some((l) => l.startsWith('- ')) ? [] : ['']), entry);
  }
  fs.writeFileSync(index, `${lines.join('\n')}\n`);
}

function finish(core, file) {
  const state = readState();
  const guard = guardProblems(core, state);
  if (guard.length) fail(`${guard.join('\n')}\n닫지 않았어요.`);
  if (!state.last) fail('아직 검사하지 않았어요. run을 먼저 돌리세요.');
  if (JSON.stringify(workFilesOf()) !== JSON.stringify(state.last.files)) fail('마지막 검사 뒤 ext/·screen/이 바뀌었어요. run을 다시 돌린 뒤 닫으세요.');
  const { list } = readSpec(core);
  const config = readConfig();
  const passed = list.every((it) => it.done && (!it.status || it.status.kind === '확인 못 함'));
  const files = transformFiles(config);
  const close = (msg) => {
    console.log(msg);
    // 리뷰 통과 표시(lib/ott-build.json의 review): ott-embed가 시작할 때 본다
    if (passed && core.markReviewed(dir)) console.log('리뷰 통과 표시를 lib/ott-build.json에 남겼어요(ott-embed가 봐요).');
    fs.rmSync(STATE, { force: true });
    if (file) fs.rmSync(path.resolve(dir, file), { force: true });
    const left = list.filter((it) => !it.done || it.status);
    console.log(left.length ? `남은 항목:\n${left.map((it) => `${it.n}. ${it.done ? '[x]' : '[ ]'} ${it.text}${it.status ? ` (${it.status.kind}: ${it.status.reason})` : ''}`).join('\n')}` : `작업 ${list.length}개 모두 통과.`);
    return 0;
  };
  if (!passed) return close('리뷰를 통과하지 못해 사례를 남기지 않았어요.');
  if (!files.length) return close('확장 변형이 없어 사례를 남기지 않았어요.');
  if (!file) fail(`확장 변형이 있어 사례를 남겨요. 이 모양으로 사례 JSON을 쓰고 finish . <파일>로 다시 부르세요(사람에게 묻지 않아요):\n${CASE_TEMPLATE(files)}`);

  const { cases, problems } = readCases(file, files);
  if (problems.length) fail(`${problems.join('\n')}\n아무것도 쓰지 않았어요.`);
  const loaded = core.loadExtensions(dir, config);
  const bases = [path.join(dir, 'cases'), path.join(core.ottHome(), 'cases')];
  // 같은 이름에 다른 변형이 이미 있으면 아무것도 쓰지 않는다(다른 상품의 사례를 덮지 않는다)
  const clash = [];
  for (const c of cases) {
    const code = fs.readFileSync(path.resolve(dir, c.file), 'utf8');
    for (const base of bases) {
      const old = readOr(path.join(base, c.name, 'transform.js'));
      if (old !== null && old !== code) clash.push(`${c.name}: ${path.join(base, c.name)}에 다른 변형의 사례가 이미 있어요. 다른 이름을 쓰세요.`);
    }
  }
  if (clash.length) fail(`${clash.join('\n')}\n아무것도 쓰지 않았어요.`);
  for (const c of cases) {
    const code = fs.readFileSync(path.resolve(dir, c.file), 'utf8');
    const contract = loaded.exts[c.file]?.contract;
    if (!Number.isInteger(contract)) fail(`${c.file}의 약속 번호(contract)를 읽지 못했어요. run을 다시 돌려 확장 항목을 확인하세요. 아무것도 쓰지 않았어요.`);
    const text = caseText(c, contract);
    for (const base of bases) writeCase(base, c, code, text);
    console.log(`[사례] ${c.name}: ${c.file} → cases/${c.name}/, ${path.join(bases[1], c.name)}`);
  }
  return close('사례를 프로젝트 cases/와 전역 cases/에 남겼어요. 전역 cases/를 저장소에 복사하지 마세요(상품 정보가 남아 있어요).');
}

const core = await loadCore();
if (command === 'start') process.exitCode = start(core);
else if (command === 'run') process.exitCode = await runOnce(core);
else if (command === 'fail') process.exitCode = markOne(core, '리뷰 실패', rest[1], rest.slice(2));
else if (command === 'mismatch') process.exitCode = markOne(core, '어긋남', rest[1], rest.slice(2));
else if (command === 'finish') process.exitCode = finish(core, rest[1]);
else {
  console.error('사용법: node <스킬>/scripts/review.mjs <명령> <프로젝트 폴더> [인자]');
  console.error('       명령: start | run | fail <번호> <이유> | mismatch <번호> <이유> | finish [사례.json]  (예: run .)');
  process.exitCode = 2;
}
