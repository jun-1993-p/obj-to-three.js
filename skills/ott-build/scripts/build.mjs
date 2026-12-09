#!/usr/bin/env node
// ott-build의 결정적인 일. 사용법: node <스킬>/scripts/build.mjs <명령> <프로젝트 폴더> [인자]
// 명령: start              시작 검사: spec.md와 설정 블록, OBJ 해시(다르면 멈춤), 작업 목록이 블록과 맞는지.
//                          통과하면 블록과 다른 config.json을 블록으로 덮어쓰고(이전 값을 알림), screen/이 없으면
//                          기본 레이아웃을 복사한 뒤 작업 목록과 다음 항목(체크 안 된 첫 항목)을 알린다.
//       verify <번호>      작업 항목 하나의 확인을 돌린다. 아무것도 쓰지 않는다. 통과하면 종료 상태 0.
//       tick <번호>        위 항목이 모두 체크돼 있고 verify를 통과할 때만 그 항목을 체크하고 상태 표시를 지운다.
//                          마지막 항목이면 다음 단계(ott-review)를 알린다.
//       stop <번호> <이유>  체크하지 않고 항목 끝에 (멈춤: 이유)를 붙인다.
//       edit <고침.json>   ott-build가 고칠 수 있는 것만 config.json과 설정 블록에 함께 쓴다:
//                          bands(통째), builtins의 points(기준점), extensions(통째). 그 밖은 거절하고 ott-plan으로 보낸다.
//                          spec.md는 다시 만들되 글이 그대로인 항목의 체크·상태는 남긴다. 끝에 check를 돌린다.
//       save-screen        프로젝트 screen/을 전역 ~/.ott/screen/으로 통째로 저장한다(사람이 저장하겠다고 할 때만).
// 체크 표시는 이 스크립트만 쓴다(손으로 고치지 않는다). 고정 코드는 프로젝트의 core/(ott-setup이 설치)를 불러 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [command, ...rest] = process.argv.slice(2);
const dir = path.resolve(rest[0] ?? '.');
const SPEC = path.join(dir, 'spec.md');
const CONFIG = path.join(dir, 'config.json');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const show = (v) => (v === undefined ? '없음' : JSON.stringify(v).slice(0, 120));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 나란히 설치된 다음 스킬(자동으로 이어 간다)
const NEXT_SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ott-review', 'SKILL.md');
// ott-build가 고칠 수 있는 최상위 항목(builtins는 points만)
const EDITABLE = ['bands', 'builtins', 'extensions'];
const isUnder = (p, root) => p === root || p.startsWith(root + '/');

function fail(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

async function loadCore() {
  const at = (f) => path.join(dir, 'core', f);
  if (!fs.existsSync(at('ott.mjs'))) fail('core/가 없어요. ott-setup을 먼저 부르세요. 아무것도 하지 않았어요.');
  const imp = (f) => import(pathToFileURL(at(f)).href);
  const core = {
    ...(await imp('obj.mjs')), ...(await imp('config-check.mjs')), ...(await imp('spec.mjs')), ...(await imp('lib.mjs')),
    ...(await imp('ext-load.mjs')), ...(await imp('review.mjs')), ...(await imp('manifest.mjs')), ...(await imp('screen-review.mjs')),
    ...(await imp('work.mjs')),
  };
  if (typeof core.workPlan !== 'function' || typeof core.markWorkItem !== 'function' || typeof core.verifyWorkItem !== 'function') {
    fail('core/가 이 스킬보다 오래됐어요. ott-setup으로 core/를 갱신하세요. 아무것도 하지 않았어요.');
  }
  return core;
}

function readSpec(core) {
  if (!fs.existsSync(SPEC)) fail('spec.md가 없어요. ott-spec을 먼저 부르세요(ott-plan을 마친 같은 대화에서). 아무것도 하지 않았어요.');
  const md = fs.readFileSync(SPEC, 'utf8');
  const block = core.readBlock(md);
  if (block.error) fail(`spec.md: ${block.error} ott-spec으로 다시 쓰세요. 아무것도 하지 않았어요.`);
  return { md, block: block.config };
}

const writeConfig = (config) => fs.writeFileSync(CONFIG, JSON.stringify(config, null, 2) + '\n');

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  } catch {
    return undefined;
  }
}

// 작업 목록이 설정 블록에서 나온 것과 같은지(항목 수·글). 다르면 그 이유, 같으면 null.
function listProblem(core, md, block) {
  const plan = core.workPlan(block);
  const list = core.readWorkList(md);
  if (plan.length === list.length && plan.every((p, i) => p.text === list[i].text)) return null;
  return '작업 목록이 설정 블록과 맞지 않아요(손으로 고쳤거나 다른 고정 코드로 썼어요). ott-spec으로 다시 쓰세요.';
}

function printList(list) {
  for (const it of list) console.log(`${it.n}. [${it.done ? 'x' : ' '}] ${it.text}${it.status ? ` (${it.status.kind}: ${it.status.reason})` : ''}`);
  const next = list.find((it) => !it.done);
  console.log(next ? `작업 ${list.length}개 중 ${list.filter((it) => it.done).length}개 끝남. 다음: ${next.n}번` : `작업 ${list.length}개 모두 끝남.`);
}

async function start(core) {
  const { md, block } = readSpec(core);
  const config = readConfig();
  // OBJ 해시: config.json에 적힌 것과 설정 블록에 적힌 것 모두 지금 OBJ와 같아야 한다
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
  const listErr = listProblem(core, md, block);
  if (listErr) fail(`spec.md: ${listErr} 아무것도 하지 않았어요.`);

  // 블록이 정의의 기준이다: config.json이 다르면 블록으로 덮어쓴다(이전 값은 대화로 보고한다)
  if (config === undefined) {
    writeConfig(block);
    console.log('[덮어씀] config.json을 읽을 수 없어 설정 블록으로 다시 썼어요.');
  } else {
    const diffs = core.jsonDiff(block, config);
    if (diffs.length) {
      writeConfig(block);
      for (const d of diffs) console.log(`[덮어씀] ${d.path}: 이전 ${show(d.b)} → 블록 ${show(d.a)}`);
      console.log(`config.json이 설정 블록과 ${diffs.length}곳 달라 블록으로 덮어썼어요. 이전 값을 대화로 보고하세요.`);
    }
  }
  for (const f of core.ensureScreen(dir)) console.log(core.formatFinding(f));
  printList(core.readWorkList(md));
}

// 확인에 쓰는 설정: config.json이 블록과 같을 때만(아니면 start부터)
function readState(core) {
  const { md, block } = readSpec(core);
  const config = readConfig();
  if (config === undefined || core.jsonDiff(block, config).length) {
    fail('config.json이 spec.md의 설정 블록과 달라요. start를 먼저 돌리세요(블록으로 덮어써요).');
  }
  const listErr = listProblem(core, md, block);
  if (listErr) fail(`spec.md: ${listErr}`);
  return { md, config, list: core.readWorkList(md), plan: core.workPlan(block) };
}

function itemAt(list, arg) {
  const n = Number(arg);
  if (!Number.isInteger(n) || n < 1 || n > list.length) fail(`작업 번호 '${arg ?? ''}'가 없어요. 1~${list.length} 중 하나를 쓰세요.`);
  return n;
}

function report(core, findings) {
  for (const f of findings) console.log(core.formatFinding(f));
  return findings.filter((f) => f.level === '오류').length;
}

function verify(core, arg) {
  const { config, list, plan } = readState(core);
  const n = itemAt(list, arg);
  const errors = report(core, core.verifyWorkItem(dir, config, plan[n - 1]));
  console.log(errors ? `작업 ${n}번 확인: 통과 못 함(오류 ${errors}개).` : `작업 ${n}번 확인: 통과.`);
  return { errors, n, list };
}

function tick(core, arg) {
  const { list } = readState(core);
  const n = itemAt(list, arg);
  const before = list.find((it) => it.n < n && !it.done);
  if (before) fail(`작업은 위에서부터 해요. ${before.n}번이 아직 체크되지 않았어요. 아무것도 바꾸지 않았어요.`);
  const r = verify(core, arg);
  if (r.errors) {
    console.log('체크하지 않았어요. 고칠 수 있는 범위에서 고친 뒤 다시 돌리거나, 못 고치면 stop으로 멈추세요.');
    return 1;
  }
  fs.writeFileSync(SPEC, core.markWorkItem(fs.readFileSync(SPEC, 'utf8'), n, { done: true, status: null }));
  console.log(`작업 ${n}번을 체크했어요.`);
  if (n < list.length) {
    console.log(`다음: ${n + 1}번`);
    return 0;
  }
  console.log('작업 목록을 모두 끝냈어요.');
  if (fs.existsSync(NEXT_SKILL)) console.log(`다음 단계: 자동 — ott-review로 이어 가세요. ${NEXT_SKILL}를 읽고 따르세요.`);
  else console.log(`다음 단계: ott-review 스킬을 찾지 못했어요(${NEXT_SKILL}). 이어 가지 말고 사람에게 ott-review를 부르라고 안내하세요.`);
  return 0;
}

function stop(core, arg, reason) {
  const { list } = readState(core);
  const n = itemAt(list, arg);
  if (!reason || !reason.trim()) fail('멈춘 이유를 한 줄로 적으세요. 아무것도 바꾸지 않았어요.');
  fs.writeFileSync(SPEC, core.markWorkItem(fs.readFileSync(SPEC, 'utf8'), n, { done: false, status: { kind: '멈춤', reason } }));
  console.log(`작업 ${n}번에 (멈춤: ${reason.replace(/\s+/g, ' ').trim()})을 붙였어요. 체크하지 않았어요.`);
}

// 고침이 ott-build의 범위 안인지. 결과: 문제 문장 목록
function editProblems(core, config, patch) {
  const out = [];
  for (const k of Object.keys(patch)) {
    if (!EDITABLE.includes(k)) out.push(`/${core.esc(k)}: ott-build는 구간(bands)·내장 변형 기준점(builtins의 points)·확장 변형(extensions)만 고쳐요. 이것을 바꿔야 하면 멈추고 ott-plan을 다시 부르라고 안내하세요.`);
  }
  // 구간의 늘이는 양 이름(grow)은 슬라이더가 조절하는 것(adjust)이라 그 이름 모음은 바꾸지 못한다(슬라이더 구성)
  if ('bands' in patch) {
    const grows = (b) => [...new Set(Object.values(isObj(b) ? b : {}).map((x) => x?.grow))].sort();
    if (!isObj(patch.bands)) out.push('/bands: 구간 id를 키로 하는 { } 객체로 적으세요.');
    else if (!same(grows(patch.bands), grows(config.bands))) {
      out.push(`/bands: 늘이는 양 이름(grow) ${JSON.stringify(grows(config.bands))}을 바꾸거나 더하거나 빼지 못해요(슬라이더 구성). ott-plan을 다시 부르라고 안내하세요.`);
    }
  }
  if ('builtins' in patch) {
    const a = Array.isArray(config.builtins) ? config.builtins : [];
    const b = patch.builtins;
    if (!Array.isArray(b) || b.length !== a.length) out.push('/builtins: 내장 변형을 더하거나 빼지 못해요(기준점 points만 고쳐요). ott-plan을 다시 부르라고 안내하세요.');
    else {
      b.forEach((e, i) => {
        const strip = (x) => (isObj(x) ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'points')) : x);
        if (!same(strip(e), strip(a[i]))) out.push(`/builtins/${i}: 기준점(points) 말고는 고치지 못해요. ott-plan을 다시 부르라고 안내하세요.`);
      });
    }
  }
  // 사람이 정한 값(marks의 user)은 고치지 않는다
  const user = Object.entries(isObj(config.marks) ? config.marks : {}).filter(([, m]) => isObj(m) && m.user !== undefined).map(([p]) => p);
  for (const k of Object.keys(patch).filter((k) => EDITABLE.includes(k))) {
    for (const d of core.jsonDiff(patch[k], config[k], `/${core.esc(k)}`)) {
      for (const p of user) {
        if (isUnder(d.path, p) || isUnder(p, d.path)) out.push(`${p}: 사람이 정한 값이에요(marks의 user). 바꿔야 하면 멈추고 ott-plan을 다시 부르라고 안내하세요.`);
      }
    }
  }
  return [...new Set(out)];
}

function edit(core, file) {
  if (!file) fail('사용법: node <스킬>/scripts/build.mjs edit <프로젝트 폴더> <고침.json>');
  const { md, config } = readState(core);
  let patch;
  try {
    patch = JSON.parse(fs.readFileSync(path.resolve(dir, file), 'utf8'));
  } catch (e) {
    fail(`${file}을 JSON으로 읽을 수 없어요(${e.code ?? e.message}). 아무것도 쓰지 않았어요.`);
  }
  if (!isObj(patch)) fail(`${file}은 { "bands"?, "builtins"?, "extensions"? } 객체여야 해요. 아무것도 쓰지 않았어요.`);
  const problems = editProblems(core, config, patch);
  if (problems.length) fail(`${problems.join('\n')}\n아무것도 쓰지 않았어요.`);

  const next = { ...config, ...patch };
  const diffs = Object.keys(patch).flatMap((k) => core.jsonDiff(patch[k], config[k], `/${core.esc(k)}`));
  if (!diffs.length) {
    console.log('바뀐 것이 없어요.');
    return 0;
  }
  for (const d of diffs) console.log(`[고침] ${d.path}: ${show(d.b)} → ${show(d.a)}`);
  // 설정 블록과 그 설정에서 나온 표·작업 목록을 함께 다시 만든다. 글이 그대로인 항목의 체크·상태는 남는다.
  // 두 파일은 새 spec.md를 다 만든 뒤에 함께 쓴다(도중에 실패해도 둘이 어긋나지 않게).
  let out = core.carryWorkMarks(md, core.renderSpec(next, core.parseProjectModel(dir, next).model, core.readProse(md)));
  // 체크가 남은 항목도 바뀐 설정에서 다시 확인한다: 처음 통과 못 한 항목부터 아래는 모두 체크를 푼다(위에서부터 다시 한다)
  const plan = core.workPlan(next);
  const list = core.readWorkList(out);
  const broken = list.find((it) => it.done && core.verifyWorkItem(dir, next, plan[it.n - 1]).some((f) => f.level === '오류'));
  if (broken) {
    for (const it of list) if (it.n >= broken.n && it.done) out = core.markWorkItem(out, it.n, { done: false });
    console.log(`고친 설정에서 작업 ${broken.n}번이 더는 통과하지 않아 ${broken.n}번부터 체크를 풀었어요.`);
  }
  writeConfig(next);
  fs.writeFileSync(SPEC, out);
  console.log('config.json과 spec.md(설정 블록)를 함께 고쳤어요. 고친 내용을 대화로 보고하세요.');
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), 'check', dir], { encoding: 'utf8' });
  process.stdout.write(r.stdout + r.stderr);
  printList(core.readWorkList(fs.readFileSync(SPEC, 'utf8')));
  return 0;
}

// 프로젝트 screen/을 전역 기본 레이아웃(~/.ott/screen/)으로 저장한다(사람이 저장하겠다고 할 때만). 옛 전역 화면은 통째로 바뀐다.
// 다른 프로젝트에서 쓸 수 없는 화면(index.html·ott:core 자리·약속 번호)은 저장하지 않는다.
async function saveScreen() {
  const home = await import(pathToFileURL(path.join(dir, 'core', 'home.mjs')).href);
  const screen = path.join(dir, 'screen');
  if (!fs.existsSync(screen)) fail('screen/이 없어요. 화면을 반영(start)한 뒤에 저장하세요. 아무것도 하지 않았어요.');
  let problem;
  try {
    problem = home.screenUnusable(screen, home.coreContract(path.join(dir, 'core')));
  } catch (e) {
    fail(`${e.message} 아무것도 하지 않았어요.`);
  }
  if (problem) fail(`screen/을 다른 프로젝트에서 쓸 수 없어 저장하지 않았어요: ${problem}.`);
  const target = path.join(home.ottHome(), 'screen');
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(screen, target, { recursive: true });
  console.log(`screen/을 전역 기본 레이아웃(${target})으로 저장했어요. 다음 프로젝트부터 이것으로 시작해요(이미 있는 프로젝트는 그대로예요).`);
  return 0;
}

const core = await loadCore();
if (command === 'start') await start(core);
else if (command === 'save-screen') process.exitCode = await saveScreen();
else if (command === 'verify') process.exitCode = verify(core, rest[1]).errors ? 1 : 0;
else if (command === 'tick') process.exitCode = tick(core, rest[1]);
else if (command === 'stop') stop(core, rest[1], rest.slice(2).join(' '));
else if (command === 'edit') process.exitCode = edit(core, rest[1]);
else {
  console.error('사용법: node <스킬>/scripts/build.mjs <명령> <프로젝트 폴더> [인자]');
  console.error('       명령: start | verify <번호> | tick <번호> | stop <번호> <이유> | edit <고침.json> | save-screen  (예: tick . 3)');
  process.exitCode = 2;
}
