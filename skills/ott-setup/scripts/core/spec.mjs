// 구현 명세(spec.md) 만들기와 읽기.
// 값이 있는 부분(표·목록·작업 목록·설정 블록)은 config.json에서 만들어 <!-- ott-spec:start --> ~ <!-- ott-spec:end -->
// 사이에 둔다. 그 밖의 글(AI가 쓴 설명 문장)은 절마다 보존해 다시 쓸 때 그대로 옮긴다.

import { boxOf } from './obj.mjs';
import { esc } from './config-check.mjs';
import { RULE_KINDS, UNIT_MM, deform, measure } from './engine.mjs';

const START = '<!-- ott-spec:start -->';
const END = '<!-- ott-spec:end -->';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (x) => String(Math.round(x * 1000) / 1000);
const cell = (v) => String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const unitLabel = (config) => (UNIT_MM[config.model?.unit] ? 'mm' : '(단위 미정)');
const point = (p) => `[${p.map(num).join(', ')}]`;

function mdTable(head, rows) {
  if (!rows.length) return '(없음)';
  return [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`),
  ].join('\n');
}

function partsTable(config) {
  const rows = Object.entries(isObj(config.parts) ? config.parts : {}).map(([name, p]) => [
    name,
    p.role ?? '-',
    Array.isArray(p.box) ? `${point(p.box[0])} ~ ${point(p.box[1])}` : '-',
    p.keep ? `${p.keep}${Array.isArray(p.anchor) ? ` (기준점 ${point(p.anchor)})` : ''}` : '-',
    Array.isArray(p.hitboxes) ? `${p.hitboxes.length}개` : '-',
  ]);
  return mdTable(['원래 이름', '역할 이름', '바운딩박스(OBJ 단위)', '형상 유지', '간섭용 상자'], rows);
}

// 슬라이더 하나를 원본에서 조금 바꿨을 때 움직이는 파츠: 이름 → '크기 바뀜' | '이동'.
// 단위는 결과에 상관없으므로 미정이면 mm로 두고, 확장 변형은 아직 파일이 없을 수 있어 빼고 본다.
function affectedParts(config, model, id) {
  if (!model) return null;
  const cfg = { ...config, model: { ...config.model, unit: UNIT_MM[config.model?.unit] ? config.model.unit : 'mm' } };
  delete cfg.extensions;
  const d0 = measure(cfg, config.sliders[id].measure);
  const before = deform(cfg, model);
  const after = deform(cfg, model, { [id]: d0 + 1 });
  if (!after.ok) return null;
  const out = [];
  before.parts.forEach((p, k) => {
    if (!p.name) return;
    const q = after.parts[k].positions;
    if (!p.positions.some((v, i) => Math.abs(v - q[i]) > 1e-9)) return;
    const [a, b] = [boxOf(p.positions), boxOf(q)];
    const grew = [0, 1, 2].some((i) => Math.abs((a[1][i] - a[0][i]) - (b[1][i] - b[0][i])) > 1e-9);
    out.push(`${p.name}(${grew ? '크기 바뀜' : '이동'})`);
  });
  return out;
}

function slidersTable(config, model) {
  const unit = unitLabel(config);
  const value = (m) => `${num(measure(config, m))} ${unit}`;
  const rows = Object.entries(isObj(config.sliders) ? config.sliders : {}).map(([id, s]) => {
    const affected = affectedParts(config, model, id);
    const lo = Number.isFinite(s.min) ? num(s.min) : s.thickness ? '원본' : '?';
    const also = (Array.isArray(s.also) ? s.also : [])
      .map((o) => `${o.measure.axis} ${num(o.measure.from)} ~ ${num(o.measure.to)} (원본 ${value(o.measure)}, 같은 비율)`);
    return [
      `${s.label} (${id})`,
      affected ? affected.join(', ') || '없음' : '-',
      value(s.measure),
      `${lo} ~ ${num(s.max)} mm${s.step !== undefined ? ` (간격 ${num(s.step)})` : ''}`,
      also.join(', ') || '-',
      s.thickness ? '예' : '-',
      Array.isArray(s.choices) ? s.choices.map((c) => (typeof c === 'number' ? num(c) : JSON.stringify(c))).join(', ') : '-',
    ];
  });
  return mdTable(['슬라이더', '영향받는 파츠', '원본값', '바깥 범위', '연동', '두께', '고를 수 있는 값'], rows);
}

const quote = (s) => `'${s}'`;
const listOf = (xs) => xs.join(', ');

// 부착 관계 한 줄: 적은 label이 있으면 그것, 없으면 종류가 정한 설명
function ruleLabel(config, r) {
  if (r?.label) return r.label;
  const kind = Object.hasOwn(RULE_KINDS, r?.kind) ? RULE_KINDS[r.kind] : null;
  const roleOf = (n) => config.parts?.[n]?.role ?? n;
  return kind ? kind.label(r, roleOf).replace(/^부착: /, '') : JSON.stringify(r);
}

const finishList = (config) => (Array.isArray(config.finishes) ? config.finishes : isObj(config.finishes) ? Object.values(config.finishes) : []);
const finishName = (f) => (isObj(f) ? f.label ?? f.name ?? f.id ?? JSON.stringify(f) : String(f));

// 작업 목록: 끝난 상태로 적고 만드는 방법은 적지 않는다. 순서는
// 구간·파츠 → 슬라이더(하나당 한 항목) → 따라 바뀌는 치수·부착 관계 → 확장(있을 때만) → 마감·화면 → 검사기와 lib/.
// 결과: [{ kind, ref?, text }]. kind는 항목이 무엇을 끝내는지(ott-build가 항목마다 무엇을 확인할지 고른다):
// parts | bands | keep | builtins | slider(ref: 슬라이더 id) | follow(ref: id) | rule(ref: 번호) |
// ext-transform(ref: extensions 번호) | ext-overlap(ref: 번호) | finishes | screen | lib
export function workPlan(config) {
  const parts = Object.entries(isObj(config.parts) ? config.parts : {});
  const bands = Object.keys(isObj(config.bands) ? config.bands : {});
  const sliders = Object.entries(isObj(config.sliders) ? config.sliders : {});
  const follows = Object.entries(isObj(config.follows) ? config.follows : {});
  const rules = Array.isArray(config.rules) ? config.rules : [];
  const builtins = Array.isArray(config.builtins) ? config.builtins : [];
  const exts = Array.isArray(config.extensions) ? config.extensions : [];
  const finishes = finishList(config);
  const kept = parts.filter(([, p]) => p?.keep);
  const out = [];
  const add = (kind, text, ref) => out.push(ref === undefined ? { kind, text } : { kind, ref, text });

  add('parts', `파츠 ${parts.length}개(${listOf(parts.map(([n]) => n))})가 모델에 있고 역할 이름이 파츠 표와 같다.`);
  if (bands.length) add('bands', `늘이는 구간 ${bands.length}개(${listOf(bands)})가 설정대로 늘어난다.`);
  if (kept.length) add('keep', `형상 유지 파츠(${listOf(kept.map(([n, p]) => `${n}: ${p.keep}`))})가 슬라이더를 바꿔도 모양을 지킨다.`);
  if (builtins.length) add('builtins', `내장 변형(${listOf(builtins.map((b) => `${b?.part}: ${b?.use}`))})이 걸려 있다.`);

  for (const [id, s] of sliders) {
    const lo = Number.isFinite(s.min) ? num(s.min) : '원본';
    add('slider', `슬라이더 ${quote(s.label)}(${id})가 ${lo}~${num(s.max)} mm에서 움직이고, 잰 치수가 슬라이더 값과 같다.`, id);
  }

  for (const [id, f] of follows) {
    add('follow', `따라 바뀌는 치수 ${quote(f.label)}(${id})가 슬라이더를 따라 바뀐다${Number.isFinite(f.min) ? `(하한 ${num(f.min)} mm)` : ''}.`, id);
  }
  rules.forEach((r, i) => add('rule', `부착 관계 ${quote(ruleLabel(config, r))}가 모든 슬라이더 값에서 지켜진다.`, i));

  exts.forEach((e, i) => {
    if (Array.isArray(e?.parts) && e.parts.length) add('ext-transform', `확장 변형 ${e.file}가 파츠 ${listOf(e.parts)}에 걸려 있다.`, i);
    if (Array.isArray(e?.pairs) && e.pairs.length) add('ext-overlap', `확장 검사 ${e.file}가 파츠 쌍 ${listOf(e.pairs.map((p) => p.join(' ↔ ')))}에 걸려 있다.`, i);
  });

  if (finishes.length) add('finishes', `마감 ${finishes.length}개(${listOf(finishes.map(finishName))})를 고를 수 있다.`);
  add('screen', '화면 파일(screen/)이 화면 항목과 레이아웃대로 조절기를 보여 준다.');
  add('lib', '검사기(node core/ott.mjs check)가 오류 0개로 통과하고 lib/가 만들어져 있다.');
  return out;
}

function workItems(config) {
  return [
    `체크는 항목이 끝난 것을 검사로 보인 직후에만 한다. 이어 갈 상태는 항목 끝에 (${STATUSES.join('|')}: 이유 한 줄) 하나로 붙이고, 통과하면 지운다.`,
    '',
    ...workPlan(config).map((it) => `- [ ] ${it.text}`),
  ].join('\n');
}

// 값을 그대로 보이는 목록: 객체는 키마다, 배열은 칸마다 한 줄
function valueList(v) {
  if (v === undefined || v === null) return null;
  const show = (x) => (typeof x === 'string' ? x : JSON.stringify(x));
  if (isObj(v)) return Object.entries(v).map(([k, x]) => `- ${k}: ${show(x)}`).join('\n');
  if (Array.isArray(v)) return v.map((x) => `- ${show(x)}`).join('\n');
  return `- ${show(v)}`;
}


function headSection(config) {
  const m = config.model ?? {};
  return [
    `- 물체: ${config.item?.name ?? '-'} (\`${config.item?.id ?? '-'}\`)`,
    `- OBJ: \`${m.obj ?? '-'}\`${m.hash ? ` (해시 ${m.hash})` : ''}`,
    `- 단위: ${m.unit ?? '미정'}`,
    `- 위 축: ${m.up ?? '-'}`,
    `- 정면 각도: ${m.front ?? '-'}`,
  ].join('\n');
}

function instructionSection(config) {
  const t = config.instruction;
  if (typeof t !== 'string' || !t.trim()) return '(없음)';
  return t.replace(/\r\n/g, '\n').split('\n').map((l) => `> ${l}`.trimEnd()).join('\n');
}

const marksOf = (config, key) => Object.entries(isObj(config.marks) ? config.marks : {}).filter(([, m]) => isObj(m) && m[key] !== undefined);

function answersSection(config) {
  const rows = marksOf(config, 'user').map(([p, { user }]) => (isObj(user) && 'q' in user
    ? [p, user.q, typeof user.a === 'string' ? user.a : JSON.stringify(user.a)]
    : [p, '(질문 없이 사람이 정함)', typeof user === 'string' ? user : JSON.stringify(user)]));
  return mdTable(['항목', '질문', '답'], rows);
}

function openSection(config) {
  const rows = marksOf(config, 'open').map(([p, m]) => [
    p, m.open, Array.isArray(m.options) ? m.options.map((o) => (typeof o === 'string' ? o : JSON.stringify(o))).join(', ') : '-',
  ]);
  return mdTable(['항목', '이유', '후보'], rows);
}

function followSection(config) {
  const unit = unitLabel(config);
  const follows = mdTable(['치수', '잰 곳', '원본값', '하한'], Object.entries(isObj(config.follows) ? config.follows : {}).map(([id, f]) => [
    `${f.label} (${id})`,
    `${f.measure.axis} ${num(f.measure.from)} ~ ${num(f.measure.to)}`,
    `${num(measure(config, f.measure))} ${unit}`,
    Number.isFinite(f.min) ? `${num(f.min)} mm` : '-',
  ]));
  const kept = Object.entries(isObj(config.parts) ? config.parts : {}).filter(([, p]) => p?.keep)
    .map(([n, p]) => `- ${n}: ${p.keep} 축 유지${Array.isArray(p.anchor) ? ` (기준점 ${point(p.anchor)})` : ''}`);
  const builtins = (Array.isArray(config.builtins) ? config.builtins : []).map((b) => `- 내장 변형 ${b?.use}: ${b?.part}`);
  const exts = (Array.isArray(config.extensions) ? config.extensions : []).flatMap((e) => [
    ...(Array.isArray(e?.parts) && e.parts.length ? [`- 확장 변형 \`${e.file}\`: ${listOf(e.parts)}`] : []),
    ...(Array.isArray(e?.pairs) && e.pairs.length ? [`- 확장 검사 \`${e.file}\`: ${listOf(e.pairs.map((p) => p.join(' ↔ ')))}`] : []),
  ]);
  const rules = (Array.isArray(config.rules) ? config.rules : []).map((r) => `- ${ruleLabel(config, r)}`);
  const cases = Object.entries(isObj(config.cases) ? config.cases : {})
    .map(([n, c]) => `- 사례 ${n}: ${CASE_LABEL[c] ?? c} (~/.ott/cases/${n}/)`);
  return [
    '따라 바뀌는 치수', '', follows, '',
    '형상 유지', '', kept.join('\n') || '(없음)', '',
    '내장 변형·확장', '', [...builtins, ...exts, ...cases].join('\n') || '(없음)', '',
    '부착 관계', '', rules.join('\n') || '(없음)',
  ].join('\n');
}

const CASE_LABEL = { use: '그대로 쓰기', refer: '참고만', skip: '안 쓰기' };
const LAYOUT_FROM_LABEL = { skill: '스킬 기본 레이아웃', global: '전역 기본 레이아웃(~/.ott/screen/)' };

function layoutList(l) {
  if (!isObj(l)) return valueList(l);
  const changes = Array.isArray(l.changes) ? l.changes : [];
  return [
    `- 출발점: ${LAYOUT_FROM_LABEL[l.from] ?? l.from}`,
    ...(changes.length ? changes.map((c) => `- 바꾼 점: ${c}`) : ['- 바꾼 점: 없음(출발점 그대로)']),
  ].join('\n');
}

function screenSection(config) {
  const finishes = finishList(config);
  return [
    '마감', '', finishes.map((f) => `- ${finishName(f)}${isObj(f) && f.id !== undefined ? ` (${f.id})` : ''}`).join('\n') || '(없음)', '',
    '화면 항목', '', valueList(config.screen) ?? '(없음)', '',
    '레이아웃', '', layoutList(config.layout) ?? '(없음)',
  ].join('\n');
}

function behaviorsSection(config) {
  const list = Array.isArray(config.behaviors) ? config.behaviors : [];
  return list.map((b) => `- ${b}`).join('\n') || '(없음)';
}

// 절은 이 순서로 적는다. 절마다 config.json에서 값 부분을 만드는 함수.
const GENERATORS = {
  '물체와 OBJ': headSection,
  '슬라이더 지시 원문': instructionSection,
  '질문과 답': answersSection,
  '파츠 표': partsTable,
  '슬라이더 표': slidersTable,
  '따라 바뀌는 치수, 형상 유지, 부착 관계': followSection,
  '마감, 화면 항목, 레이아웃': screenSection,
  '확인할 동작': behaviorsSection,
  '미정 항목': openSection,
  '작업 목록': workItems,
  '설정 블록': (config) => ['```json', JSON.stringify(config, null, 2), '```'].join('\n'),
};
const SECTIONS = Object.keys(GENERATORS);
export const SPEC_SECTIONS = SECTIONS; // 절 제목(순서대로). AI 문장은 이 제목마다 넣는다.

// config: 설정 JSON, model: 파싱한 OBJ(없으면 영향받는 파츠를 비운다),
// prose: 절 제목 → AI 문장(기존 spec.md에서 읽은 것). '' 키는 첫 절 앞의 글.
export function renderSpec(config, model, prose = {}) {
  const out = [`# 구현 명세: ${config.item?.name ?? ''}`, ''];
  if (prose['']) out.push(prose[''], '');
  SECTIONS.forEach((title, i) => {
    out.push(`## ${i + 1}. ${title}`, '');
    if (prose[title]) out.push(prose[title], '');
    out.push(START, GENERATORS[title](config, model), END, '');
  });
  return out.join('\n');
}

// spec.md를 절마다 나눈다: { prose: 절 제목 → 블록 밖 줄들, blocks: 절 제목 → 블록 안 줄들 }.
// '' 절은 첫 절 앞의 글(제목 줄 제외). 모르는 '##' 절은 앞 절의 글로 함께 옮긴다.
// 끝 마커가 없는 블록은 글로 되돌려 잃지 않게 한다.
function parseSpec(md) {
  const prose = { '': [] };
  const blocks = {};
  let cur = '';
  let open = null; // 열린 블록의 줄들
  for (const line of md.replace(/\r\n/g, '\n').split('\n')) {
    if (open) {
      if (line.trim() === END) {
        (blocks[cur] ??= []).push(...open);
        open = null;
      } else open.push(line);
      continue;
    }
    if (line.trim() === START) { open = []; continue; }
    const m = line.match(/^## (?:\d+\. )?(.+?)\s*$/);
    if (m && SECTIONS.includes(m[1])) {
      cur = m[1];
      prose[cur] = [];
      continue;
    }
    if (cur === '' && /^# /.test(line)) continue; // 제목은 다시 만든다
    prose[cur].push(line);
  }
  if (open) prose[cur].push(START, ...open);
  return { prose, blocks };
}

// 기존 spec.md에서 블록 밖의 글을 절마다 읽는다. 결과는 renderSpec의 prose와 같은 모양이다.
export function readProse(md) {
  const { prose } = parseSpec(md);
  return Object.fromEntries(Object.entries(prose).map(([k, ls]) => [k, ls.join('\n').replace(/\n{3,}/g, '\n\n').trim()]));
}

const BLOCK_TITLE = '설정 블록';

// 설정 블록(마지막 절의 생성 블록 안 ```json```). 결과: { config } 또는 { error: 이유 }.
export function readBlock(md) {
  const lines = parseSpec(md).blocks[BLOCK_TITLE];
  if (!lines) return { error: `'${BLOCK_TITLE}' 절에 ${START} ~ ${END} 블록이 없어요.` };
  const m = lines.join('\n').match(/```json\n([\s\S]*?)\n```/);
  if (!m) return { error: '설정 블록(```json … ```)이 없어요.' };
  try {
    return { config: JSON.parse(m[1]) };
  } catch (e) {
    return { error: `설정 블록을 JSON으로 읽을 수 없어요: ${e.message}` };
  }
}

// 두 JSON 값이 다른 곳: [{ path, a, b }]. 객체는 키마다, 길이가 같은 배열은 칸마다 내려가고, 그 밖은 통째로 견준다.
export function jsonDiff(a, b, at = '') {
  if (isObj(a) && isObj(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    return keys.flatMap((k) => jsonDiff(a[k], b[k], `${at}/${esc(k)}`));
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    return a.flatMap((v, i) => jsonDiff(v, b[i], `${at}/${i}`));
  }
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [{ path: at || '/', a, b }];
}

// 작업 목록 항목 끝의 상태 표시 '(상태: 이유 한 줄)'. 다음 세션에도 알아야 하는 것만 붙이고, 통과하면 지운다.
export const STATUSES = ['멈춤', '리뷰 실패', '확인 못 함', '어긋남'];

// 작업 목록 읽기(생성 블록 안의 항목만): [{ n, done, text, status?: { kind, reason } }]. n은 1부터.
// 상태 표시는 항목 끝의 마지막 ' (상태: 이유)'이다. 이유 안에는 괄호가 있어도 된다.
export function readWorkList(md) {
  const out = [];
  for (const line of parseSpec(md).blocks['작업 목록'] ?? []) {
    const m = line.match(WORK_LINE);
    if (m) out.push({ n: out.length + 1, done: m[1] !== ' ', ...splitStatus(m[2]) });
  }
  return out;
}

const WORK_LINE = /^- \[([ xX])\] (.*?)\s*$/;

// 항목 글 → { text, status?: { kind, reason } }
function splitStatus(t) {
  const s = t.match(/^(.*) \(([^():]+): (.*)\)$/);
  return s ? { text: s[1], status: { kind: s[2].trim(), reason: s[3].trim() } } : { text: t };
}

// 작업 목록의 n번째 항목(1부터)을 바꾼 spec.md. done: 체크 여부(생략하면 그대로), status: { kind, reason }·null(지움)·생략(그대로).
// 항목 글은 바꾸지 않는다. 그 밖의 줄은 그대로 둔다. 없는 번호면 null.
export function markWorkItem(md, n, { done, status } = {}) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let inList = false;
  let k = 0;
  let cur = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const h = line.match(/^## (?:\d+\. )?(.+?)\s*$/);
    if (h && SECTIONS.includes(h[1])) cur = h[1];
    if (line.trim() === START) { inList = cur === '작업 목록'; continue; }
    if (line.trim() === END) { inList = false; continue; }
    if (!inList) continue;
    const m = line.match(WORK_LINE);
    if (!m || ++k !== n) continue;
    const { text, status: old = null } = splitStatus(m[2]);
    const keep = status === undefined ? old : status;
    const tick = done === undefined ? m[1] !== ' ' : done;
    lines[i] = `- [${tick ? 'x' : ' '}] ${text}${keep ? ` (${keep.kind}: ${String(keep.reason).replace(/\s+/g, ' ').trim()})` : ''}`;
    return lines.join('\n');
  }
  return null;
}

// 새로 만든 spec.md(newMd)에 옛 spec.md(oldMd)의 체크와 상태 표시를 옮긴다: 글이 같은 항목만.
// 설정이 바뀌어 글이 달라진 항목은 비어 있는 채로 남는다(다시 확인해야 한다).
export function carryWorkMarks(oldMd, newMd) {
  const old = new Map();
  for (const it of readWorkList(oldMd)) if (!old.has(it.text)) old.set(it.text, it);
  let md = newMd;
  for (const it of readWorkList(newMd)) {
    const was = old.get(it.text);
    if (was) md = markWorkItem(md, it.n, { done: was.done, status: was.status ?? null });
  }
  return md;
}
