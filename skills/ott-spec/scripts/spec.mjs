#!/usr/bin/env node
// ott-spec의 결정적인 일. 사용법: node <스킬>/scripts/spec.mjs <명령> <프로젝트 폴더> [파일]
// 명령: ready                 spec.md를 쓸 수 있는지 본다: 설정 검사 오류, OBJ 해시, 빠진 결정(지시·슬라이더·레이아웃),
//                             계획 완료 표시(ott-plan finish)와 남은 미정. 옛 spec.md의 상태 표시는 알림으로 보인다. 아무것도 쓰지 않는다.
//       write <문장.json>      ready를 통과하면 spec.md를 쓴다: 값이 있는 부분(표·작업 목록·설정 블록)은 고정 코드가
//                             config.json에서 만들고, 절마다 AI가 쓴 설명 문장(문장.json)을 넣는다. 작업 목록 체크는 비워진다.
// spec.md를 지우는 명령은 없다(최신 유지는 사람의 몫). config.json은 읽기만 한다.
// 고정 코드는 프로젝트의 core/(ott-setup이 설치)를 불러 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [command, ...rest] = process.argv.slice(2);
const dir = path.resolve(rest[0] ?? '.');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

async function loadCore() {
  const at = (f) => path.join(dir, 'core', f);
  if (!fs.existsSync(at('ott.mjs'))) fail('core/가 없어요. ott-setup을 먼저 부르세요. 아무것도 하지 않았어요.');
  const imp = (f) => import(pathToFileURL(at(f)).href);
  return { ...(await imp('obj.mjs')), ...(await imp('config-check.mjs')), ...(await imp('spec.mjs')), ...(await imp('lib.mjs')), ...(await imp('plan-gate.mjs')) };
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  } catch (e) {
    fail(`config.json을 읽을 수 없어요(${e.code ?? e.message}). ott-setup을 먼저 부르세요. 아무것도 하지 않았어요.`);
  }
}

// 결과: { findings, config, model }. 오류가 하나라도 있으면 spec.md를 쓰지 않는다.
// 확장 파일(ext/)은 읽지 않는다: ott-build가 쓰기 전에도 명세는 쓸 수 있다.
function gaps(core) {
  const config = readConfig();
  const out = [];
  const err = (p, msg) => out.push({ level: '오류', path: p, msg });
  const note = (p, msg) => out.push({ level: '알림', path: p, msg });

  let model = null;
  try {
    model = core.parseObj(fs.readFileSync(path.resolve(dir, config.model?.obj ?? ''), 'utf8'));
  } catch (e) {
    err('/model/obj', `OBJ를 읽을 수 없어요(${e.code ?? e.message}). ott-setup으로 OBJ를 다시 정하세요.`);
  }
  if (model) {
    const problem = core.objHashProblem(dir, config);
    if (problem) out.push(problem);
  }
  for (const f of core.checkConfig(config, model)) {
    if (f.level === '오류') err(f.path, `${f.msg} (ott-plan에서 고치세요)`);
  }

  // 빠진 결정: ott-plan이 반드시 정하는 것
  if (typeof config.instruction !== 'string' || !config.instruction.trim()) {
    err('/instruction', '슬라이더 지시 원문이 없어요. ott-plan에서 어떤 치수를 조절할지 정하세요.');
  }
  if (!isObj(config.sliders) || !Object.keys(config.sliders).length) {
    err('/sliders', '슬라이더가 없어요. ott-plan에서 지시대로 슬라이더를 만드세요.');
  }
  if (!isObj(config.layout)) {
    err('/layout', '레이아웃을 정하지 않았어요. ott-plan의 레이아웃 절(예시 화면)을 마치세요.');
  }

  // 계획 완료: ott-plan의 완료 관문(finish)을 통과했고 그 뒤 계획의 몫이 그대로여야 한다. 미정은 남을 수 없다.
  const undone = core.planDoneProblem(config);
  if (undone) err('/plan/done', `${undone} ott-plan을 다시 불러 남은 질문에 답하고 finish를 통과하세요.`);
  const open = Object.entries(isObj(config.marks) ? config.marks : {}).filter(([, m]) => isObj(m) && m.open !== undefined);
  for (const [p, m] of open) err(p, `미정: ${m.open} ott-plan에서 사람의 답을 받으세요.`);

  // 막지 않는 것: 옛 spec.md의 상태 표시(ott-plan이 다뤘는지 확인)
  const specPath = path.join(dir, 'spec.md');
  if (fs.existsSync(specPath)) {
    for (const it of core.readWorkList(fs.readFileSync(specPath, 'utf8'))) {
      if (it.status) note(`spec.md 작업 ${it.n}`, `옛 명세의 (${it.status.kind}: ${it.status.reason}). 이 대화의 ott-plan에서 다뤘는지 확인하세요. 다시 쓰면 사라져요.`);
    }
  }
  return { findings: out, config, model };
}

function report(core, findings) {
  for (const f of findings) console.log(core.formatFinding(f));
  const errors = findings.filter((f) => f.level === '오류').length;
  console.log(`오류 ${errors}개, 알림 ${findings.length - errors}개`);
  return errors;
}

// 문장.json: { "<절 제목>": "문장", ..., "": "첫 절 앞의 글" }. 값 부분(표·목록·블록)과 섞이지 않게 막는다.
function readProse(core, file) {
  let prose;
  try {
    prose = JSON.parse(fs.readFileSync(path.resolve(dir, file), 'utf8'));
  } catch (e) {
    fail(`${file}을 JSON으로 읽을 수 없어요(${e.code ?? e.message}). 아무것도 쓰지 않았어요.`);
  }
  if (!isObj(prose)) fail(`${file}은 { "절 제목": "문장" } 객체여야 해요. 아무것도 쓰지 않았어요.`);
  const titles = core.SPEC_SECTIONS;
  const problems = [];
  for (const [k, v] of Object.entries(prose)) {
    if (k !== '' && !titles.includes(k)) problems.push(`'${k}'는 절 제목이 아니에요. ${titles.join(', ')} 중 하나를 쓰세요.`);
    else if (typeof v !== 'string') problems.push(`'${k}'의 값은 문장(글)이어야 해요.`);
    else if (/<!--\s*ott-spec:/.test(v)) problems.push(`'${k}'에 생성 블록 표시가 있어요. 값 부분은 고정 코드가 만들어요.`);
    else if (v.split('\n').some((l) => /^#{1,6} /.test(l))) problems.push(`'${k}'에 제목 줄(#)이 있어요. 절은 고정 코드가 나눠요.`);
    else if (v.split('\n').some((l) => /^- \[[ xX]\] /.test(l))) problems.push(`'${k}'에 체크 항목(- [ ])이 있어요. 작업 목록은 고정 코드가 만들어요.`);
  }
  if (problems.length) fail(`${problems.join('\n')}\n아무것도 쓰지 않았어요.`);
  return Object.fromEntries(Object.entries(prose).map(([k, v]) => [k, v.trim()]));
}

const core = await loadCore();
if (command === 'ready') {
  const { findings } = gaps(core);
  const errors = report(core, findings);
  console.log(errors ? '빠진 결정이나 오류가 있어 spec.md를 쓸 수 없어요. ott-plan을 다시 부르라고 안내하세요.' : 'spec.md를 쓸 수 있어요.');
  process.exitCode = errors ? 1 : 0;
} else if (command === 'write') {
  if (!rest[1]) fail('사용법: node <스킬>/scripts/spec.mjs write <프로젝트 폴더> <문장.json>');
  const prose = readProse(core, rest[1]);
  const { findings, config, model } = gaps(core);
  if (report(core, findings)) {
    console.log('spec.md를 쓰지 않았어요. ott-plan을 다시 부르라고 안내하세요.');
    process.exitCode = 1;
  } else {
    const specPath = path.join(dir, 'spec.md');
    const had = fs.existsSync(specPath);
    const md = core.renderSpec(config, model, prose);
    fs.writeFileSync(specPath, md);
    const n = core.readWorkList(md).length;
    console.log(`spec.md를 ${had ? '다시 ' : ''}썼어요. 작업 ${n}개${had ? ', 체크는 모두 비웠어요' : ''}.`);
  }
} else {
  console.error('사용법: node <스킬>/scripts/spec.mjs ready <프로젝트 폴더>');
  console.error('       node <스킬>/scripts/spec.mjs write <프로젝트 폴더> <문장.json>');
  process.exitCode = 2;
}
