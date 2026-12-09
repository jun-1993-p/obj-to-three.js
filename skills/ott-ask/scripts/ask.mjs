#!/usr/bin/env node
// ott-ask의 결정적인 일: 프로젝트 파일만 읽어 흐름 지도·지금 단계·다음 스킬을 알린다. 아무것도 쓰지 않는다(진행 파일 없음).
// 사용법: node <스킬>/scripts/ask.mjs [프로젝트 폴더]
// 셋업 전(core/·config.json 없음)에도 돈다. 그 뒤의 판정(spec.md 작업 목록, 리뷰 통과 표시)은 프로젝트 core/를 불러 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const FLOW = ['ott-setup', 'ott-plan', 'ott-spec', 'ott-build', 'ott-review', 'ott-edit', 'ott-embed'];
// 곁가지: 흐름 지도에 괄호로 보이고 지금 단계가 되지 않는다(구현 뒤 리터럴만 고칠 때 사람이 부른다)
const SIDE = ['ott-edit'];
const dir = path.resolve(process.argv[2] ?? '.');
const has = (rel) => fs.existsSync(path.join(dir, rel));
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// 결과: { stage: 흐름 안의 스킬(지금 있는 곳), next: 부를 스킬, why: 한 문장, notes: 줄 목록 }
async function where() {
  if (!has('core/ott.mjs') || !has('config.json')) {
    return { stage: null, next: 'ott-setup', why: '셋업 전이에요(core/나 config.json이 없어요). 먼저 고정 코드를 설치하고 OBJ를 정해요.' };
  }
  let config;
  try {
    config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  } catch {
    return { stage: 'ott-setup', next: 'ott-setup', why: 'config.json을 읽을 수 없어요. ott-setup이 무엇이 지워지는지 보여 주고 다시 시작해요.' };
  }
  if (!isObj(config.parts) || !Object.keys(config.parts).length) {
    return { stage: 'ott-plan', next: 'ott-plan', why: '계획 전이에요(파츠가 비어 있어요). 파츠 구분·슬라이더·레이아웃을 정해요.' };
  }
  const open = isObj(config.marks) ? Object.entries(config.marks).filter(([, m]) => isObj(m) && m.open !== undefined) : [];
  if (open.length) {
    return {
      stage: 'ott-plan', next: 'ott-plan',
      why: `미정이 ${open.length}개 남았어요. ott-plan을 다시 불러 답하고 완료 관문을 통과해요.`,
      notes: open.map(([p, m]) => `미정 ${p}: ${m.open}`),
    };
  }

  let core;
  try {
    const imp = (f) => import(pathToFileURL(path.join(dir, 'core', f)).href);
    core = { ...(await imp('spec.mjs')), ...(await imp('lib.mjs')), ...(await imp('plan-gate.mjs')) };
  } catch {
    core = {};
  }
  const needed = ['readWorkList', 'readBlock', 'jsonDiff', 'reviewMarkProblem', 'planDoneProblem'];
  if (needed.some((f) => typeof core[f] !== 'function')) {
    return { stage: null, next: 'ott-setup', why: 'core/가 이 스킬보다 오래됐거나 망가졌어요. ott-setup으로 core/를 갱신해요.' };
  }
  const undone = core.planDoneProblem(config);
  if (undone) return { stage: 'ott-plan', next: 'ott-plan', why: `${undone} ott-plan을 다시 불러 남은 질문에 답하고 완료 관문을 통과해요.` };
  if (!has('spec.md')) return { stage: 'ott-spec', next: 'ott-spec', why: '구현 명세(spec.md) 전이에요.' };
  const md = fs.readFileSync(path.join(dir, 'spec.md'), 'utf8');
  const block = core.readBlock(md);
  if (block.error) return { stage: 'ott-spec', next: 'ott-spec', why: `spec.md를 읽을 수 없어요(${block.error}). ott-spec으로 다시 써요.` };
  if (core.jsonDiff(block.config, config).length && !has('.ott-review.json')) {
    return {
      stage: 'ott-spec', next: 'ott-spec',
      why: 'config.json이 spec.md의 설정 블록과 달라요(계획을 고친 뒤 명세를 다시 쓰지 않았어요). ott-spec으로 명세를 다시 써요. 명세가 맞고 config.json이 틀렸으면 ott-build가 블록으로 덮어써요.',
    };
  }
  const list = core.readWorkList(md);
  const notes = list.filter((it) => it.status).map((it) => `작업 ${it.n}: (${it.status.kind}: ${it.status.reason})`);
  const hasStatus = (kind) => list.some((it) => it.status?.kind === kind);
  if (has('.ott-review.json')) return { stage: 'ott-review', next: 'ott-review', why: '리뷰가 열려 있어요. ott-review를 다시 불러 이어서 검사하고 닫아요.', notes };
  if (hasStatus('어긋남')) {
    return { stage: 'ott-review', next: 'ott-plan', why: '명세와 맞지 않는 곳(어긋남)이 있어요. ott-plan으로 정한 뒤 ott-spec → ott-build를 다시 불러요.', notes };
  }
  if (hasStatus('리뷰 실패')) {
    return { stage: 'ott-review', next: 'ott-review', why: '리뷰에서 실패한 항목이 남았어요. 이유를 보고 고친 뒤 ott-review를 다시 불러요(설정 문제면 ott-plan).', notes };
  }
  const left = list.filter((it) => !it.done);
  if (left.length) {
    const done = list.length - left.length;
    return {
      stage: 'ott-build', next: 'ott-build',
      why: `${done ? '구현 중' : '구현 전'}이에요(작업 ${list.length}개 중 ${done}개 끝남, 다음: ${left[0].n}. ${left[0].text}).`, notes,
    };
  }
  const mark = core.reviewMarkProblem(dir);
  if (mark) return { stage: 'ott-review', next: 'ott-review', why: `구현은 끝났지만 리뷰를 통과하지 않았어요: ${mark}`, notes };
  return { stage: 'ott-embed', next: 'ott-embed', why: '리뷰를 통과했어요. 기존 HTML에 조절기를 붙여요(이미 붙였으면 다시 불러 바꿀 수 있어요).', notes };
}

const r = await where();
const map = FLOW.map((s) => (SIDE.includes(s) ? `(${s})` : s === r.stage ? `[${s}]` : s)).join(' → ');
console.log(`흐름: ${map}`);
console.log(`지금: ${r.stage ?? '셋업 전'}`);
console.log(`다음: ${r.next} — ${r.why}`);
for (const n of r.notes ?? []) console.log(`  ${n}`);
