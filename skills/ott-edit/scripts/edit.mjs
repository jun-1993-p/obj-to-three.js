#!/usr/bin/env node
// ott-edit의 결정적인 일: 구현을 마친 조절기의 리터럴만 고친다(코드는 건드리지 않는다).
// 사용법: node <스킬>/scripts/edit.mjs <명령> <프로젝트 폴더> [파일]
// 명령: show            고칠 수 있는 리터럴을 `경로 = 값` 줄로 알린다. 아무것도 쓰지 않는다.
//       set <고침.json>  { "changes": [{ "path", "value", "a" }] }를 반영한다. 고칠 수 있는 것은 두 파일뿐이다:
//                       config.json의 슬라이더 이름·바깥 범위·간격(/sliders/<id>/label|min|max|step),
//                       마감 이름·색(/finishes/<번호>/label|color), 그리고 screen/consts.js의 값(screen/consts.js#/<키>…).
//                       흐름: 경로·값 검사 → 두 파일 쓰기 → spec.md 다시 만들기(작업 목록 체크 유지) → lib/ 다시 만들기
//                       (core/ott.mjs build) → core/ott.mjs review. 하나라도 실패하면 모든 파일을 고치기 전으로 되돌린다.
//                       통과했고 고치기 전에 리뷰 통과 표시가 있었으면 표시를 다시 남긴다.
// 바뀐 config.json 경로는 marks에 사람의 답({ user: { q, a, by: "ott-edit" } })으로 남아 ott-plan을 다시 불러도 지켜진다.
// 구조(슬라이더 추가·삭제, 재는 곳, 구간, 파츠, 조작 방식)는 고치지 않고 ott-plan으로 보낸다.
// 고정 코드는 프로젝트의 core/(ott-setup이 설치)를 불러 쓴다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const [command, ...rest] = process.argv.slice(2);
const dir = path.resolve(rest[0] ?? '.');
const CONFIG = path.join(dir, 'config.json');
const SPEC = path.join(dir, 'spec.md');
const LIB = path.join(dir, 'lib');
const CONSTS_REL = 'screen/consts.js';
const CONSTS = path.join(dir, ...CONSTS_REL.split('/'));
const SLIDER_FIELDS = { label: '이름', min: '최솟값(mm)', max: '최댓값(mm)', step: '간격(mm)' };
const FINISH_FIELDS = { label: '이름', color: '색' };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const show = (v) => (v === undefined ? '(없음)' : JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const TO_PLAN = '구조(슬라이더 추가·삭제, 재는 곳, 구간, 파츠, 조작 방식)는 ott-plan에서 바꾸세요.';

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
    core = {
      ...(await imp('spec.mjs')), ...(await imp('lib.mjs')), ...(await imp('work.mjs')), ...(await imp('screen-consts.mjs')),
      esc: (await imp('config-check.mjs')).esc,
    };
  } catch {
    core = {};
  }
  if (typeof core.parseScreenConsts !== 'function' || typeof core.markReviewed !== 'function') {
    fail('core/가 이 스킬보다 오래됐어요. ott-setup으로 core/를 갱신하세요. 아무것도 하지 않았어요.');
  }
  return core;
}

// 시작 조건: 구현을 마친 프로젝트(spec.md·lib/), 열린 리뷰 없음, config.json이 명세의 설정 블록과 같음.
function readState(core) {
  let config;
  try {
    config = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  } catch (e) {
    fail(`config.json을 읽을 수 없어요(${e.code ?? e.message}). 아무것도 하지 않았어요.`);
  }
  if (!fs.existsSync(SPEC) || !fs.existsSync(path.join(LIB, 'ott-build.json'))) {
    fail('아직 구현 전이에요(spec.md나 lib/가 없어요). 값은 ott-plan에서 고치세요. ott-edit은 ott-build 뒤에 써요. 아무것도 하지 않았어요.');
  }
  if (fs.existsSync(path.join(dir, '.ott-review.json'))) fail('리뷰가 열려 있어요. ott-review를 마친 뒤 부르세요. 아무것도 하지 않았어요.');
  const md = fs.readFileSync(SPEC, 'utf8');
  const block = core.readBlock(md);
  if (block.error) fail(`spec.md: ${block.error} ott-spec으로 다시 쓰세요. 아무것도 하지 않았어요.`);
  if (core.jsonDiff(block.config, config).length) {
    fail('config.json이 spec.md의 설정 블록과 달라요. ott-spec → ott-build로 맞춘 뒤 부르세요. 아무것도 하지 않았어요.');
  }
  let consts = null;
  if (fs.existsSync(CONSTS)) {
    const r = core.parseScreenConsts(fs.readFileSync(CONSTS, 'utf8'));
    if (r.error) fail(`${CONSTS_REL}: ${r.error} ott-build로 화면 상수 파일을 고친 뒤 부르세요. 아무것도 하지 않았어요.`);
    consts = r.consts;
  }
  return { config, md, consts };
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
const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

// 고칠 수 있는 리터럴 목록: [{ path, value, what }]
function literals(core, config, consts) {
  const out = [];
  for (const [id, s] of Object.entries(isObj(config.sliders) ? config.sliders : {})) {
    for (const [k, what] of Object.entries(SLIDER_FIELDS)) {
      out.push({ path: `/sliders/${core.esc(id)}/${k}`, value: s?.[k], what: `슬라이더 '${s?.label ?? id}'의 ${what}${s?.[k] === undefined && (k === 'min' || k === 'max') ? '(생략: 원본 치수)' : ''}` });
    }
  }
  (Array.isArray(config.finishes) ? config.finishes : []).forEach((f, i) => {
    for (const [k, what] of Object.entries(FINISH_FIELDS)) out.push({ path: `/finishes/${i}/${k}`, value: f?.[k], what: `마감 '${f?.label ?? f?.id ?? i}'의 ${what}` });
  });
  const walk = (v, ks) => {
    // 객체는 키마다 내려가고, 그 밖(숫자·글·목록 등)은 값 하나로 본다
    if (isObj(v) && ks.length) return Object.entries(v).forEach(([k, x]) => walk(x, [...ks, k]));
    if (isObj(v)) return Object.entries(v).forEach(([k, x]) => walk(x, [k]));
    out.push({ path: `${CONSTS_REL}#/${ks.map(core.esc).join('/')}`, value: v, what: '화면 상수' });
  };
  if (consts) walk(consts, []);
  return out;
}

async function showCmd() {
  const core = await loadCore();
  const { config, consts } = readState(core);
  const list = literals(core, config, consts);
  console.log('고칠 수 있는 리터럴(경로 = 지금 값):');
  for (const l of list) console.log(`${l.path} = ${show(l.value)}  — ${l.what}`);
  if (!consts) console.log(`(${CONSTS_REL}이 없어 화면 상수는 없어요. 화면의 리터럴을 떼어 두려면 ott-build가 만들어야 해요.)`);
  return 0;
}

// 고침 하나를 검사한다. 맞으면 { file: 'config'|'consts', ks, old }, 틀리면 { problem }.
function changeTarget(core, config, consts, x, i) {
  if (!isObj(x) || typeof x.path !== 'string') return { problem: `/: ${i + 1}번째 고침의 path를 적으세요.` };
  const p = x.path;
  if (!('value' in x)) return { problem: `${p}: 바꿀 값(value)이 없어요.` };
  if (typeof x.a !== 'string' || !x.a.trim()) return { problem: `${p}: a(사람이 한 말 그대로)를 글로 적으세요.` };
  if (p.startsWith(`${CONSTS_REL}#`)) {
    if (!consts) return { problem: `${p}: ${CONSTS_REL}이 없어요. 화면 상수를 떼어 두는 것은 ott-build의 몫이에요.` };
    const ptr = p.slice(CONSTS_REL.length + 1);
    if (!ptr.startsWith('/')) return { problem: `${p}: # 뒤에 /로 시작하는 JSON 경로를 적으세요.` };
    const ks = segs(ptr);
    const old = getAt(consts, ks);
    if (old === undefined) return { problem: `${p}: 화면 상수에 없는 값이에요. 있는 값만 고쳐요(새 값을 쓰게 하려면 화면 코드가 바뀌어야 해서 ott-plan → ott-build로).` };
    if (kind(old) !== kind(x.value)) return { problem: `${p}: 지금 값과 종류가 달라요(${kind(old)} → ${kind(x.value)}). 같은 종류의 리터럴로 적으세요.` };
    if (isObj(old) || JSON.stringify(x.value).includes('{')) return { problem: `${p}: 객체가 아닌 값(숫자·글·목록)만 고쳐요. 객체 안의 키로 내려가 적으세요.` };
    return { file: 'consts', ks, old };
  }
  if (!p.startsWith('/')) return { problem: `${p}: config.json 경로(/sliders/…, /finishes/…)나 ${CONSTS_REL}#/… 를 적으세요.` };
  const ks = segs(p);
  const okSlider = ks.length === 3 && ks[0] === 'sliders' && ks[2] in SLIDER_FIELDS && isObj(config.sliders?.[ks[1]]);
  const okFinish = ks.length === 3 && ks[0] === 'finishes' && /^\d+$/.test(ks[1]) && ks[2] in FINISH_FIELDS && isObj(config.finishes?.[ks[1]]);
  if (!okSlider && !okFinish) return { problem: `${p}: ott-edit이 고치는 리터럴이 아니에요. ${TO_PLAN}` };
  const field = ks[2];
  if (field === 'label' || field === 'color') {
    if (typeof x.value !== 'string' || !x.value.trim()) return { problem: `${p}: 빈 칸이 아닌 글로 적으세요.` };
  } else if (!Number.isFinite(x.value)) return { problem: `${p}: 숫자(mm)로 적으세요.` };
  return { file: 'config', ks, old: getAt(config, ks) };
}

function runOtt(cmd) {
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), cmd, dir], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr };
}

// 고치기 전 상태를 떠 두고, 실패하면 그대로 되돌린다
function snapshot() {
  const keep = (f) => (fs.existsSync(f) ? fs.readFileSync(f) : null);
  const libCopy = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-edit-lib-'));
  fs.cpSync(LIB, libCopy, { recursive: true });
  const files = { [CONFIG]: keep(CONFIG), [SPEC]: keep(SPEC), [CONSTS]: keep(CONSTS) };
  return {
    restore() {
      for (const [f, buf] of Object.entries(files)) {
        if (buf === null) fs.rmSync(f, { force: true });
        else fs.writeFileSync(f, buf);
      }
      fs.rmSync(LIB, { recursive: true, force: true });
      fs.cpSync(libCopy, LIB, { recursive: true });
      fs.rmSync(libCopy, { recursive: true, force: true });
    },
    drop() {
      fs.rmSync(libCopy, { recursive: true, force: true });
    },
  };
}

// 새 spec.md: 설정 블록·표를 다시 만들고 작업 목록의 체크·상태를 옮긴다. 리터럴만 바뀌어 항목 수가 같으면 자리대로,
// 다르면 글이 같은 항목만 옮긴다.
function respec(core, md, config) {
  const fresh = core.renderSpec(config, core.parseProjectModel(dir, config).model, core.readProse(md));
  const before = core.readWorkList(md);
  if (core.readWorkList(fresh).length !== before.length) return core.carryWorkMarks(md, fresh);
  let out = fresh;
  for (const it of before) out = core.markWorkItem(out, it.n, { done: it.done, status: it.status ?? null });
  return out;
}

async function setCmd() {
  const core = await loadCore();
  const { config, md, consts } = readState(core);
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

  const problems = [];
  const targets = list.map((x, i) => {
    const t = changeTarget(core, config, consts, x, i);
    if (t.problem) problems.push(t.problem);
    return t;
  });
  if (problems.length) {
    for (const p of problems) console.log(`[오류] ${p}`);
    console.log('고칠 것이 틀려서 아무것도 고치지 않았어요.');
    return 1;
  }
  const next = structuredClone(config);
  const nextConsts = consts && structuredClone(consts);
  next.marks = isObj(next.marks) ? next.marks : {};
  const changed = [];
  list.forEach((x, i) => {
    const t = targets[i];
    if (same(t.old, x.value)) return;
    changed.push(`${x.path}: ${show(t.old)} → ${show(x.value)}`);
    if (t.file === 'consts') {
      if (t.ks.length) setAt(nextConsts, t.ks, structuredClone(x.value));
      return;
    }
    setAt(next, t.ks, structuredClone(x.value));
    next.marks[x.path] = { user: { q: `ott-edit으로 ${x.path}를 ${show(t.old)}에서 바꿔 달라고 했어요.`, a: x.a, by: 'ott-edit' } };
  });
  if (!changed.length) {
    console.log('바뀐 것이 없어요. 아무것도 고치지 않았어요.');
    return 0;
  }
  const wasReviewed = core.reviewMarkProblem(dir) === null;
  const snap = snapshot();
  const undo = (why, out) => {
    process.stdout.write(out ?? '');
    snap.restore();
    console.log(`${why} 모든 파일(config.json, ${CONSTS_REL}, spec.md, lib/)을 고치기 전으로 되돌렸어요.`);
    return 1;
  };
  fs.writeFileSync(CONFIG, JSON.stringify(next, null, 2) + '\n');
  if (nextConsts) fs.writeFileSync(CONSTS, core.formatScreenConsts(nextConsts));
  fs.writeFileSync(SPEC, respec(core, md, next));
  for (const c of changed) console.log(`[고침] ${c}`);

  const built = runOtt('build');
  if (built.status !== 0) return undo('lib/를 다시 만들 수 없어요(위 오류: check나 화면 상수 선택지 범위).', built.out);
  const review = runOtt('review');
  process.stdout.write(review.out);
  if (review.status !== 0) return undo('리뷰를 통과하지 못했어요.');
  snap.drop();
  if (wasReviewed && core.markReviewed(dir)) console.log('고치기 전에 리뷰 통과 표시가 있어서 다시 남겼어요(ott-embed가 봐요).');
  else if (!wasReviewed) console.log('고치기 전에도 리뷰 통과 표시가 없었어요. 붙이기 전에 ott-review를 부르세요.');
  console.log('리터럴을 고치고 spec.md·lib/를 다시 만들었어요. 위 스크린샷을 사람에게 보여 확인받으세요.');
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
