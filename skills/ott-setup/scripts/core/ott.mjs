#!/usr/bin/env node
// 고정 코드 진입점. 사용법: node core/ott.mjs <명령> [프로젝트 폴더]
// 명령: check         설정 JSON(config.json)을 OBJ와 맞춰 검사한다. 오류가 있으면 종료 상태 1.
//                     lib/를 만든 뒤 core/가 바뀌었으면 "다시 구현하세요" 알림을 낸다(review도 같다).
//       spec          config.json에서 spec.md(구현 명세)의 표·작업 목록·설정 블록을 만든다. AI 문장은 남기고 체크는 비운다.
//       spec --check  spec.md의 설정 블록과 config.json이 다른 곳과 작업 목록 상태를 알린다. 아무것도 고치지 않는다.
//       review        설정 검사, 슬라이더 세 점의 값·형상 점검(review.mjs), core/MANIFEST 해시 비교, 화면 검사
//                     (screen-review.mjs: 정적 검사는 알림, 브라우저가 있으면 lib/를 열어 통과·실패·확인 못 함),
//                     화면 상수 파일(screen-consts.mjs: screen/consts.js의 모양과 선택지 범위, 틀리면 오류. build도 본다).
//                     오류(화면 실패 포함)가 있으면 종료 상태 1.
//       build         설정 검사를 통과하고 OBJ 해시가 config.json(model.hash)과 같으면 lib/를 만든다(lib.mjs).
//                     다르면 아무것도 쓰지 않고 ott-setup을 안내한다. screen/이 없으면 기본 레이아웃을 screen/으로 복사한다
//                     (전역 ~/.ott/screen/이 있고 약속 번호가 같으면 그것, 아니면 core/screen-default/).
//       build --preview  같은 조립을 lib/ 대신 plan-preview/에 한다(ott-plan이 레이아웃을 정할 때 연다).
//                     screen/이 없어도 복사하지 않고 기본 레이아웃을 그대로 조립한다(화면 파일은 ott-build만 만든다).
//       embed [--check] [--html <파일|주소>] [--line <줄>] [--values <JSON>] [--finish <id>] [--title <글>]
//                     붙이기 마법사(embed.mjs). --check면 시작 검사와 붙일 곳만 보고 묻지 않는다. 리뷰 통과 표시가 없으면 ott-review를 안내하고 멈춘다(종료 상태 1).
//                     사람 몫 4단계(올린 주소, 받는 쪽 origin, 테마, 눈 확인)를 단계마다 확인받는다.
//                     로컬 .html이고 --line(또는 표시 주석)이 있을 때만 그 파일을 고친다(처음 한 번 .bak).
//                     끝까지 확인되면 테마·강조색·주소를 ~/.ott/defaults.json에 저장한다. 입력 문제는 종료 상태 2.
import fs from 'node:fs';
import path from 'node:path';
import { parseObj } from './obj.mjs';
import { checkConfig, formatFinding } from './config-check.mjs';
import { loadExtensions } from './ext-load.mjs';
import { STATUSES, jsonDiff, readBlock, readProse, readWorkList, renderSpec } from './spec.mjs';
import { reviewValues } from './review.mjs';
import { checkManifest } from './manifest.mjs';
import { screenBrowser, screenStatic } from './screen-review.mjs';
import { screenConstsProblems } from './screen-consts.mjs';
import { runEmbed } from './embed.mjs';
import { PREVIEW_DIR, assembleLib, checkBuildRecord, ensureScreen, objHashProblem, screenProblems, screenSource } from './lib.mjs';

const [command, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((a) => a.startsWith('--')));
const dirArg = rest.find((a) => !a.startsWith('--'));
const EMBED_OPTIONS = ['--html', '--line', '--values', '--finish', '--title'];

// embed의 인자: [폴더] 와 값을 받는 옵션들. 결과 { dir, opts } 또는 { problem }
function embedArgs(args) {
  const opts = {};
  let dir;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) {
      if (dir !== undefined) return { problem: `폴더는 하나만 적으세요('${a}').` };
      dir = a;
      continue;
    }
    if (a === '--check') {
      opts.check = true;
      continue;
    }
    if (!EMBED_OPTIONS.includes(a)) return { problem: `모르는 옵션이에요: ${a}.` };
    const v = args[++i];
    if (v === undefined) return { problem: `${a} 뒤에 값을 적으세요.` };
    const key = a.slice(2);
    if (key === 'line') {
      if (!/^\d+$/.test(v)) return { problem: '--line은 줄 번호(1부터)여야 해요.' };
      opts.line = Number(v);
    } else if (key === 'values') {
      try {
        opts.values = JSON.parse(v);
      } catch { /* 아래에서 알린다 */ }
      if (!opts.values || typeof opts.values !== 'object' || Array.isArray(opts.values)) return { problem: '--values는 { "슬라이더 id": 값 } 꼴의 JSON이어야 해요.' };
    } else opts[key] = v;
  }
  return { dir: path.resolve(dir ?? '.'), opts };
}

// 결과: { findings, config, model, exts }. withExtensions가 false면 ext/ 파일은 읽지 않는다
// (spec은 ott-build가 ext/를 쓰기 전에도 돌기 때문이다).
function check(dir, { withExtensions = true } = {}) {
  let config;
  try {
    config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  } catch (e) {
    const why = e.code === 'ENOENT' ? '파일이 없어요.' : `JSON으로 읽을 수 없어요: ${e.message}`;
    return { findings: [{ level: '오류', path: '/', msg: `config.json: ${why}` }], config: null, model: null };
  }

  let model = null;
  const extra = [];
  const objRel = config && config.model && config.model.obj;
  if (typeof objRel === 'string' && objRel) {
    try {
      model = parseObj(fs.readFileSync(path.resolve(dir, objRel), 'utf8'));
    } catch (e) {
      extra.push({ level: '오류', path: '/model/obj', msg: `OBJ '${objRel}'를 읽을 수 없어요(${e.code ?? e.message}). 경로를 고치세요.` });
    }
    if (model) {
      for (const w of model.warnings) extra.push({ level: '알림', path: '/model/obj', msg: w });
      if (model.parts.length === 0) {
        extra.push({ level: '오류', path: '/model/obj', msg: 'OBJ에 면이 하나도 없어요. 면이 있는 OBJ를 쓰세요.' });
      }
    }
  }
  // 확장 파일(ext/)을 읽는다. 못 읽은 것은 파일 이름과 함께 알리고, 읽은 것은 검사기가 원본 값에서 돌려 본다.
  let exts;
  if (withExtensions && Array.isArray(config?.extensions)) {
    const loaded = loadExtensions(dir, config);
    exts = loaded.exts;
    for (const e of loaded.errors) extra.push({ level: '오류', path: e.path, msg: e.msg });
  }
  return { findings: [...checkConfig(config, model, exts), ...extra], config, model, exts };
}

// lib/ 조립(preview면 plan-preview/). 설정 검사 오류나 OBJ 해시 어긋남이 있으면 아무것도 건드리지 않는다.
function build(dir, preview = false) {
  const target = preview ? PREVIEW_DIR : 'lib';
  const { findings, config, model } = check(dir);
  const out = [...findings];
  if (!findings.some((f) => f.level === '오류')) {
    const problem = objHashProblem(dir, config);
    if (problem) out.push(problem);
  }
  // 화면 파일: lib/면 없을 때 기본 레이아웃을 screen/으로 복사한다(ott-build의 몫). 미리보기는 복사하지 않고
  // 프로젝트 screen/ 또는 기본 레이아웃을 그대로 쓴다(ott-plan은 화면 파일을 만들지 않는다). 그다음 조립될 수 있는지 본다.
  let screenDir = path.join(dir, 'screen');
  if (!out.some((f) => f.level === '오류')) {
    if (preview) {
      const src = screenSource(dir);
      screenDir = src.dir;
      out.push(...src.notes);
    } else out.push(...ensureScreen(dir));
    out.push(...screenProblems(dir, screenDir), ...screenConstsProblems(screenDir, config));
  }
  if (out.some((f) => f.level === '오류')) {
    report(out);
    console.log(`오류 때문에 ${target}/를 만들지 않았어요.`);
    return 1;
  }
  out.push(...assembleLib(dir, config, model, target, screenDir));
  const errors = report(out);
  console.log(preview ? `미리보기를 만들었어요: ${path.join(dir, target, 'index.html')}` : 'lib/를 만들었어요.');
  return errors;
}

// 실행 비교: 설정 검사 → (오류가 없으면) 슬라이더 값·형상 점검 → 고정 코드 MANIFEST 비교 → 화면 검사
// (정적 검사와, 브라우저가 있으면 lib/를 실제로 열어 보는 검사. screen-review.mjs).
async function reviewCmd(dir) {
  const { findings, config, model, exts } = check(dir);
  const out = [...findings];
  const configOk = !findings.some((f) => f.level === '오류') && !!model;
  if (findings.some((f) => f.level === '오류')) {
    console.log('설정 검사 오류가 있어 슬라이더 값·형상 점검을 하지 않았어요. ott-plan으로 설정을 고치세요.');
  } else if (model) {
    const r = reviewValues(config, model, exts ?? {});
    for (const line of r.points) console.log(line);
    out.push(...r.findings);
  }
  out.push(...checkManifest(path.join(dir, 'core')), ...checkBuildRecord(dir), ...screenStatic(dir), ...screenConstsProblems(path.join(dir, 'screen'), config));
  const screen = await screenBrowser(dir, { config, model, exts: exts ?? {}, configOk });
  for (const it of screen.items) console.log(`화면 ${it.name}: ${it.status}${it.why ? `(${it.why})` : ''}`);
  for (const s of screen.shots) console.log(`스크린샷 ${s.label}: ${s.file}`);
  if (screen.shots.length) console.log('스크린샷을 보고 화면이 깨졌는지(겹침·잘림·빈 3D) 판정하세요.');
  out.push(...screen.findings);
  return report(out);
}

function report(findings) {
  for (const f of findings) console.log(formatFinding(f));
  const errors = findings.filter((f) => f.level === '오류').length;
  console.log(`오류 ${errors}개, 알림 ${findings.length - errors}개`);
  return errors;
}

// config.json에서 spec.md를 쓴다. 설정 검사에 오류가 있으면 쓰지 않는다.
function spec(dir) {
  const { findings, config, model } = check(dir, { withExtensions: false });
  if (report(findings)) {
    console.log('설정 검사 오류 때문에 spec.md를 쓰지 않았어요. ott-plan으로 설정을 고치세요.');
    return 1;
  }
  const specPath = path.join(dir, 'spec.md');
  const prose = fs.existsSync(specPath) ? readProse(fs.readFileSync(specPath, 'utf8')) : {};
  fs.writeFileSync(specPath, renderSpec(config, model, prose));
  console.log('spec.md를 썼어요.');
  return 0;
}

// spec.md를 읽기만 한다: 설정 블록과 config.json이 다른 곳을 알린다(덮어쓰기는 ott-build가 한다).
function specCheck(dir) {
  const out = [];
  const err = (p, msg) => out.push({ level: '오류', path: p, msg });
  let md = null;
  try {
    md = fs.readFileSync(path.join(dir, 'spec.md'), 'utf8');
  } catch {
    err('spec.md', '파일이 없어요. ott-spec으로 만드세요.');
  }
  const block = md === null ? null : readBlock(md);
  if (block?.error) err('spec.md', `${block.error} ott-spec으로 다시 쓰세요.`);
  let config = null;
  try {
    config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  } catch (e) {
    err('/', `config.json: ${e.code === 'ENOENT' ? '파일이 없어요.' : `JSON으로 읽을 수 없어요: ${e.message}`} ott-build가 설정 블록으로 다시 써요.`);
  }
  if (block?.config && config) {
    const show = (v) => (v === undefined ? '없음' : JSON.stringify(v).slice(0, 80));
    for (const d of jsonDiff(block.config, config)) {
      err(d.path, `설정 블록(${show(d.a)})과 config.json(${show(d.b)})이 달라요. ott-build가 블록으로 덮어써요. 블록이 틀렸으면 ott-plan을 다시 부르세요.`);
    }
  }
  // 작업 목록: 상태 표시를 알리고, 체크 안 된 첫 항목을 다음 할 일로 알린다
  const list = md === null ? [] : readWorkList(md);
  for (const it of list) {
    if (!it.status) continue;
    const at = `spec.md 작업 ${it.n}`;
    if (STATUSES.includes(it.status.kind)) out.push({ level: '알림', path: at, msg: `${it.status.kind} — ${it.status.reason}` });
    else err(at, `모르는 상태 '${it.status.kind}'예요. ${STATUSES.join(', ')} 중 하나로 (상태: 이유 한 줄)을 적으세요.`);
  }
  const errors = report(out);
  if (list.length) {
    const next = list.find((it) => !it.done);
    const done = list.filter((it) => it.done).length;
    console.log(next ? `작업 ${list.length}개 중 ${done}개 끝남. 다음: ${next.n}. ${next.text}` : `작업 ${list.length}개 모두 끝남.`);
  }
  return errors;
}

const KNOWN_FLAGS = { spec: ['--check'], check: [], review: [], build: ['--preview'] };
const unknown = [...flags].filter((f) => !(KNOWN_FLAGS[command] ?? []).includes(f));

if (command === 'embed') {
  const { dir, opts, problem } = embedArgs(rest);
  if (problem) {
    console.error(`[오류] embed: ${problem} 아무것도 하지 않았어요.`);
    process.exitCode = 2;
  } else process.exitCode = await runEmbed(dir, opts);
} else if (unknown.length && command in KNOWN_FLAGS) {
  console.error(`모르는 옵션이에요: ${unknown.join(', ')}. 아무것도 하지 않았어요.`);
  process.exitCode = 2;
} else if (command === 'spec') {
  const dir = path.resolve(dirArg ?? '.');
  process.exitCode = flags.has('--check') ? (specCheck(dir) ? 1 : 0) : spec(dir);
} else if (command === 'check') {
  const dir = path.resolve(dirArg ?? '.');
  process.exitCode = report([...check(dir).findings, ...checkBuildRecord(dir)]) ? 1 : 0;
} else if (command === 'review') {
  process.exitCode = (await reviewCmd(path.resolve(dirArg ?? '.'))) ? 1 : 0;
} else if (command === 'build') {
  process.exitCode = build(path.resolve(dirArg ?? '.'), flags.has('--preview')) ? 1 : 0;
} else {
  console.error('사용법: node core/ott.mjs check [프로젝트 폴더]');
  console.error('       node core/ott.mjs spec [--check] [프로젝트 폴더]');
  console.error('       node core/ott.mjs review [프로젝트 폴더]');
  console.error('       node core/ott.mjs build [--preview] [프로젝트 폴더]');
  console.error('       node core/ott.mjs embed [프로젝트 폴더] [--check] [--html <파일|주소>] [--line <줄>] [--values <JSON>] [--finish <id>] [--title <글>]');
  process.exitCode = 2;
}
