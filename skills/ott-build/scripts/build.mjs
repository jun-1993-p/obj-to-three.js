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

function fail(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

async function loadCore() {
  const at = (f) => path.join(dir, 'core', f);
  if (!fs.existsSync(at('ott.mjs'))) fail('core/가 없어요. ott-setup을 먼저 부르세요. 아무것도 하지 않았어요.');
  const imp = (f) => import(pathToFileURL(at(f)).href);
  const engine = await imp('engine.mjs');
  const core = {
    ...(await imp('obj.mjs')), ...(await imp('config-check.mjs')), ...(await imp('spec.mjs')), ...(await imp('lib.mjs')),
    ...(await imp('ext-load.mjs')), ...(await imp('review.mjs')), ...(await imp('manifest.mjs')), ...(await imp('screen-review.mjs')),
    measure: engine.measure, deform: engine.deform, limits: engine.limits,
  };
  if (typeof core.workPlan !== 'function' || typeof core.markWorkItem !== 'function') {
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

// OBJ를 파싱한다. 결과: { model } 또는 { model: null, error: 오류 한 건 }
function parseModel(core, config) {
  try {
    return { model: core.parseObj(fs.readFileSync(path.resolve(dir, config.model.obj), 'utf8')) };
  } catch (e) {
    return { model: null, error: { level: '오류', path: '/model/obj', msg: `OBJ를 읽을 수 없어요(${e.code ?? e.message}). ott-setup부터 다시 하세요.` } };
  }
}

// 설정 검사(확장 파일 포함): ott.mjs check와 같은 판정. 결과 { findings, model, exts }
function checkAll(core, config) {
  const { model, error } = parseModel(core, config);
  const out = error ? [error] : [];
  const loaded = core.loadExtensions(dir, config);
  for (const e of loaded.errors) out.push({ level: '오류', path: e.path, msg: e.msg });
  return { findings: [...core.checkConfig(config, model, loaded.exts), ...out], model, exts: loaded.exts };
}

const isUnder = (p, root) => p === root || p.startsWith(root + '/');
const keepPath = (p) => /^\/parts\/[^/]+\/(keep|anchor)(\/|$)/.test(p);
// 엔진이 변형·한계에 쓰지 않는 항목: 이 오류는 값을 돌려 보는 항목(슬라이더 등)을 막지 않는다(뒤 항목에서 고친다)
const ENGINE_FREE = ['/finishes', '/screen', '/layout', '/behaviors', '/cases', '/instruction', '/marks'];
const FOLLOW_TOLERANCE_MM = 0.01;

// 항목 하나의 확인. 결과: [{ level, path, msg }](오류가 없으면 통과)
function verifyItem(core, config, item) {
  const out = [];
  const err = (p, msg) => out.push({ level: '오류', path: p, msg });
  const { findings, model, exts } = checkAll(core, config);
  const errors = findings.filter((f) => f.level === '오류');
  const pick = (test) => errors.filter((f) => f.path === '/' || test(f.path));
  // 엔진으로 값을 돌려 보는 항목: 엔진이 쓰는 설정이 오류 없이 통과해야 돌릴 수 있다. 결과: 돌렸으면 true
  const engineReady = () => {
    const blocking = errors.filter((f) => !ENGINE_FREE.some((r) => isUnder(f.path, r)));
    if (blocking.length) {
      out.push(...blocking);
      return false;
    }
    if (config.model?.unit === undefined || config.model?.unit === null) {
      err('/model/unit', '단위가 미정이라 잰 치수를 확인할 수 없어요. ott-plan에서 단위를 정하세요.');
      return false;
    }
    return true;
  };
  const review = (test) => {
    if (engineReady()) out.push(...core.reviewValues(config, model, exts).findings.filter((f) => f.level === '오류' && test(f.path)));
  };
  const ref = item.ref === undefined ? '' : core.esc(String(item.ref));

  switch (item.kind) {
    case 'parts':
      out.push(...pick((p) => isUnder(p, '/item') || isUnder(p, '/model') || (isUnder(p, '/parts') && !keepPath(p) && !/^\/parts\/[^/]+\/hitboxes(\/|$)/.test(p))));
      break;
    case 'bands':
      out.push(...pick((p) => isUnder(p, '/bands')));
      break;
    case 'builtins':
      out.push(...pick((p) => isUnder(p, '/builtins')));
      break;
    case 'finishes':
      out.push(...pick((p) => isUnder(p, '/finishes')));
      break;
    case 'keep':
      review(keepPath);
      break;
    case 'slider':
      // '/sliders'는 한계를 계산하지 못한 것(모든 슬라이더에 걸림)
      review((p) => p === '/sliders' || isUnder(p, `/sliders/${ref}`));
      break;
    case 'follow':
      out.push(...pick((p) => isUnder(p, `/follows/${ref}`)));
      if (!out.length && engineReady()) out.push(...followProblems(core, config, model, exts, item.ref));
      break;
    case 'rule':
      // 부착 관계는 한계가 지킨다: 모든 슬라이더의 세 점에서 막히거나 한계를 넘는 곳이 없어야 한다
      out.push(...pick((p) => isUnder(p, `/rules/${ref}`)));
      if (!out.length) review((p) => isUnder(p, '/sliders'));
      break;
    case 'ext-transform':
    case 'ext-overlap':
      review((p) => p === '/extensions' || isUnder(p, `/extensions/${ref}`));
      break;
    case 'screen':
      if (!fs.existsSync(path.join(dir, 'screen'))) err('screen/', '화면 파일이 없어요. start를 다시 돌리면 기본 레이아웃을 복사해요.');
      else out.push(...core.screenProblems(dir), ...core.screenStatic(dir));
      break;
    case 'lib':
      out.push(...errors, ...core.screenProblems(dir));
      if (!out.some((f) => f.level === '오류')) out.push(...libProblems(core, config));
      break;
    default:
      err('spec.md', `모르는 작업 종류 '${item.kind}'예요. ott-setup으로 core/와 스킬을 맞추세요.`);
  }
  return out;
}

// 따라 바뀌는 치수: 슬라이더마다 한계의 최솟값·최댓값에서 재어, 어느 슬라이더로든 바뀌고 하한(min) 밑으로 가지 않는지
function followProblems(core, config, model, exts, id) {
  const f = config.follows[id];
  const at = `/follows/${core.esc(id)}`;
  const original = core.measure(config, f.measure);
  const lim = core.limits(config, model, {}, exts);
  let moved = false;
  for (const [sid, { min, max }] of Object.entries(lim)) {
    for (const v of [min, max]) {
      const got = core.measure(config, f.measure, core.deform(config, model, { [sid]: v }, exts).amounts);
      if (Math.abs(got - original) > FOLLOW_TOLERANCE_MM) moved = true;
      if (Number.isFinite(f.min) && got < f.min - FOLLOW_TOLERANCE_MM) {
        return [{ level: '오류', path: at, msg: `슬라이더 '${sid}' ${Math.round(v * 100) / 100}mm에서 ${Math.round(got * 100) / 100}mm로 하한 ${f.min}mm보다 짧아요. 구간이나 확장을 고치세요.` }];
      }
    }
  }
  return moved ? [] : [{ level: '오류', path: at, msg: '어느 슬라이더를 움직여도 바뀌지 않아요. 잰 곳이 늘이는 구간을 지나게 구간을 고치세요.' }];
}

// lib/가 지금 core/·OBJ·설정·화면·확장으로 만든 것인지
function libProblems(core, config) {
  const out = [];
  const rebuild = '`node core/ott.mjs build`로 다시 만드세요.';
  const lib = path.join(dir, 'lib');
  let record;
  try {
    record = JSON.parse(fs.readFileSync(path.join(lib, core.BUILD_RECORD), 'utf8'));
  } catch {
    return [{ level: '오류', path: 'lib/', msg: `lib/가 없거나 만든 기록(${core.BUILD_RECORD})이 없어요. ${rebuild}` }];
  }
  const stale = (p, why) => out.push({ level: '오류', path: p, msg: `${why} ${rebuild}` });
  if (record.core !== core.coreHash(path.join(dir, 'core'))) stale(`lib/${core.BUILD_RECORD}`, 'lib/를 만든 뒤 core/가 바뀌었어요.');
  if (record.obj !== config.model.hash) stale(`lib/${core.BUILD_RECORD}`, 'lib/를 만든 OBJ가 지금 OBJ와 달라요.');
  const configJs = `window.OTT_CONFIG = ${JSON.stringify(config)};`;
  const libConfig = path.join(lib, 'config.js');
  if (!fs.existsSync(libConfig) || !fs.readFileSync(libConfig, 'utf8').includes(configJs)) stale('lib/config.js', 'lib/의 설정이 지금 config.json과 달라요.');
  if (!fs.existsSync(path.join(lib, 'model.js'))) stale('lib/model.js', 'lib/model.js가 없어요.');
  // 화면 파일(index.html은 고정 코드 자리를 바꾸므로 빼고)과 확장 파일은 그대로 복사돼 있어야 한다
  const copies = [
    ...filesUnder(path.join(dir, 'screen')).filter((f) => f !== 'index.html').map((f) => [`screen/${f}`, f]),
    ...filesUnder(path.join(dir, 'ext')).map((f) => [`ext/${f}`, `ext/${f}`]),
  ];
  for (const [src, dst] of copies) {
    const a = path.join(dir, src);
    const b = path.join(lib, dst);
    if (!fs.existsSync(b) || !fs.readFileSync(a).equals(fs.readFileSync(b))) stale(`lib/${dst}`, `${src}가 lib/에 반영돼 있지 않아요.`);
  }
  return out;
}

function filesUnder(d, base = d) {
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    return e.isDirectory() ? filesUnder(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  });
}

function report(core, findings) {
  for (const f of findings) console.log(core.formatFinding(f));
  return findings.filter((f) => f.level === '오류').length;
}

function verify(core, arg) {
  const { config, list, plan } = readState(core);
  const n = itemAt(list, arg);
  const errors = report(core, verifyItem(core, config, plan[n - 1]));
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
  let out = core.carryWorkMarks(md, core.renderSpec(next, parseModel(core, next).model, core.readProse(md)));
  // 체크가 남은 항목도 바뀐 설정에서 다시 확인한다: 처음 통과 못 한 항목부터 아래는 모두 체크를 푼다(위에서부터 다시 한다)
  const plan = core.workPlan(next);
  const list = core.readWorkList(out);
  const broken = list.find((it) => it.done && verifyItem(core, next, plan[it.n - 1]).some((f) => f.level === '오류'));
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

const core = await loadCore();
if (command === 'start') await start(core);
else if (command === 'verify') process.exitCode = verify(core, rest[1]).errors ? 1 : 0;
else if (command === 'tick') process.exitCode = tick(core, rest[1]);
else if (command === 'stop') stop(core, rest[1], rest.slice(2).join(' '));
else if (command === 'edit') process.exitCode = edit(core, rest[1]);
else {
  console.error('사용법: node <스킬>/scripts/build.mjs <명령> <프로젝트 폴더> [인자]');
  console.error('       명령: start | verify <번호> | tick <번호> | stop <번호> <이유> | edit <고침.json>  (예: tick . 3)');
  process.exitCode = 2;
}
