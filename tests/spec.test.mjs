// `node core/ott.mjs spec`을 통해서만 보는 시험: 만든 spec.md의 내용, 출력 문장, 종료 상태.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ott = path.join(root, 'core', 'ott.mjs');
const fixtures = path.join(root, 'tests', 'fixtures');

const run = (...args) => {
  const r = spawnSync(process.execPath, [ott, ...args], { encoding: 'utf8' });
  return { status: r.status, lines: r.stdout.split('\n').filter(Boolean), out: r.stdout, err: r.stderr };
};

// 정상 쌍을 임시 폴더에 복사하고 설정을 고친다.
function project(fixture, edit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-spec-'));
  fs.cpSync(path.join(fixtures, fixture), dir, { recursive: true });
  const cfgPath = path.join(dir, 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  edit?.(cfg);
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  return dir;
}

const readSpec = (dir) => fs.readFileSync(path.join(dir, 'spec.md'), 'utf8');
const writeSpec = (dir, text) => fs.writeFileSync(path.join(dir, 'spec.md'), text);

// '## N. 제목' 절의 본문
function section(md, title) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^## \\d+\\. ${title}$`).test(l));
  assert.ok(start >= 0, `절 '${title}'이 없어요`);
  let end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join('\n');
}

// 절 안의 첫 표: 머리줄을 키로 하는 행 목록
function table(text) {
  const rows = text.split('\n').filter((l) => l.startsWith('|'));
  const cells = (l) => l.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
  const head = cells(rows[0]);
  return rows.slice(2).map((l) => Object.fromEntries(cells(l).map((c, i) => [head[i], c])));
}

const block = (md) => JSON.parse(section(md, '설정 블록').match(/```json\n([\s\S]*?)\n```/)[1]);
const items = (md) => section(md, '작업 목록').split('\n').filter((l) => /^- \[[ x]\] /.test(l));

test('정상 쌍: spec.md의 설정 블록은 config.json 전체와 같고 종료 상태 0', () => {
  const dir = project('sized-table');
  const r = run('spec', dir);
  assert.equal(r.status, 0, r.out + r.err);
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  assert.deepEqual(block(readSpec(dir)), cfg);
});

test('정상 쌍: 파츠 표는 파츠마다 원래 이름·역할 이름·바운딩박스를 설정대로 적는다', () => {
  const dir = project('sized-table');
  run('spec', dir);
  const rows = table(section(readSpec(dir), '파츠 표'));
  assert.equal(rows.length, 6);
  assert.deepEqual(rows[0], {
    '원래 이름': '상판', '역할 이름': '상판', '바운딩박스(OBJ 단위)': '[-45, -30, 67] ~ [45, 30, 70]', '형상 유지': '-', '간섭용 상자': '-',
  });
  assert.deepEqual(rows.map((r) => r['원래 이름']), ['상판', '다리 1', '다리 2', '다리 3', '다리 4', '에이프런 1']);
});

test('정상 쌍: 슬라이더 표는 원본값(mm)·바깥 범위·연동·영향받는 파츠를 적는다', () => {
  const dir = project('sized-table');
  run('spec', dir);
  const rows = table(section(readSpec(dir), '슬라이더 표'));
  assert.deepEqual(rows, [
    {
      '슬라이더': '폭·깊이 (width)',
      '영향받는 파츠': '상판(크기 바뀜), 다리 1(이동), 다리 2(이동), 다리 3(이동), 다리 4(이동), 에이프런 1(크기 바뀜)',
      '원본값': '900 mm',
      '바깥 범위': '600 ~ 1400 mm (간격 10)',
      '연동': 'y -30 ~ 30 (원본 600 mm, 같은 비율)',
      '두께': '-',
      '고를 수 있는 값': '-',
    },
    {
      '슬라이더': '높이 (height)',
      '영향받는 파츠': '상판(이동), 다리 1(크기 바뀜), 다리 2(크기 바뀜), 다리 3(크기 바뀜), 다리 4(크기 바뀜), 에이프런 1(이동)',
      '원본값': '700 mm',
      '바깥 범위': '500 ~ 900 mm (간격 10)',
      '연동': '-',
      '두께': '-',
      '고를 수 있는 값': '-',
    },
    {
      '슬라이더': '상판 두께 (top)',
      // 높이(0~70)를 지키려고 다리 구간이 줄어든다
      '영향받는 파츠': '상판(크기 바뀜), 다리 1(크기 바뀜), 다리 2(크기 바뀜), 다리 3(크기 바뀜), 다리 4(크기 바뀜), 에이프런 1(이동)',
      '원본값': '30 mm',
      '바깥 범위': '20 ~ 60 mm (간격 1)',
      '연동': '-',
      '두께': '-',
      '고를 수 있는 값': '-',
    },
  ]);
});

// 작업 목록의 모든 단계가 나오는 설정: 따라 바뀌는 치수, 부착 관계, 확장 변형(파일은 아직 없음), 마감
const full = (cfg) => {
  cfg.rules = [{ kind: 'inside', part: '다리 1', of: '상판', axis: 'x' }];
  cfg.extensions = [{ file: 'ext/apron.js', parts: ['에이프런 1'] }];
  cfg.finishes = [{ id: 'oak', label: '오크' }, { id: 'walnut', label: '월넛' }];
};

test('작업 목록: 구간·파츠 → 슬라이더(하나당 한 항목) → 따라 바뀌는 치수·부착 관계 → 확장 → 마감·화면 → 검사기와 lib/ 순서다', () => {
  const dir = project('sized-table', full);
  const r = run('spec', dir);
  assert.equal(r.status, 0, r.out + r.err);
  const list = items(readSpec(dir));
  const kinds = list.map((l) => {
    const t = l.slice(6);
    if (/^파츠 |^늘이는 구간 /.test(t)) return '구간·파츠';
    if (/^슬라이더 /.test(t)) return '슬라이더';
    if (/^따라 바뀌는 치수 |^부착 관계 /.test(t)) return '따라·부착';
    if (/^확장 /.test(t)) return '확장';
    if (/^마감 |^화면 파일/.test(t)) return '마감·화면';
    if (/^검사기/.test(t)) return '검사기·lib';
    return t;
  });
  assert.deepEqual(kinds, [
    '구간·파츠', '구간·파츠',
    '슬라이더', '슬라이더', '슬라이더',
    '따라·부착', '따라·부착',
    '확장',
    '마감·화면', '마감·화면',
    '검사기·lib',
  ]);
  assert.ok(list[2].includes("'폭·깊이'(width)") && list[3].includes("'높이'(height)") && list[4].includes("'상판 두께'(top)"));
  assert.ok(list[7].includes('ext/apron.js') && list[7].includes('에이프런 1'));
  assert.match(list.at(-1), /lib\//);
});

test('작업 목록: 항목은 체크 안 된 끝난 상태 문장이고, 확장 변형이 없으면 확장 항목도 없다', () => {
  const dir = project('sized-table');
  run('spec', dir);
  const list = items(readSpec(dir));
  assert.ok(list.length >= 5);
  for (const l of list) {
    assert.ok(l.startsWith('- [ ] '), l);
    assert.match(l, /다\.$/, l);
  }
  assert.ok(!list.some((l) => /확장/.test(l)));
});

test('작업 목록: 형상 유지와 내장 변형은 구간·파츠 단계에 들어간다', () => {
  const dir = project('stool');
  run('spec', dir);
  const list = items(readSpec(dir));
  const firstSlider = list.findIndex((l) => l.startsWith('- [ ] 슬라이더 '));
  const before = list.slice(0, firstSlider).join('\n');
  assert.match(before, /형상 유지.*손잡이/);
  assert.match(before, /내장 변형.*좌판/);
});

test('다시 쓰면 체크와 상태 표시는 전부 비고, 블록 밖의 AI 문장은 절마다 그대로 남는다', () => {
  const dir = project('sized-table');
  run('spec', dir);
  let md = readSpec(dir);
  md = md.replace('## 4. 파츠 표\n', '## 4. 파츠 표\n\n다리 네 개는 모양이 같아요.\n');
  md = md.replace('## 8. 확인할 동작\n', '## 8. 확인할 동작\n\n첫 문단.\n\n둘째 문단.\n');
  md = md.replace(/- \[ \] /g, '- [x] ');
  md = md.replace(/(- \[x\] 슬라이더 '높이'.*다\.)/, '$1 (멈춤: 다리가 바닥을 뚫어요)');
  writeSpec(dir, md);
  assert.equal(run('spec', dir).status, 0);
  const again = readSpec(dir);
  assert.ok(items(again).every((l) => l.startsWith('- [ ] ')));
  assert.ok(!again.includes('(멈춤:'));
  assert.ok(section(again, '파츠 표').includes('다리 네 개는 모양이 같아요.'));
  assert.ok(section(again, '확인할 동작').includes('첫 문단.\n\n둘째 문단.'));
  assert.equal(again.split('다리 네 개는').length, 2);
  // 한 번 더 써도 같은 글
  run('spec', dir);
  assert.equal(readSpec(dir), again);
});

test('설정 검사에 오류가 있으면 spec.md를 쓰지 않고 [오류]와 함께 종료 상태 1', () => {
  const dir = project('sized-table', (cfg) => { cfg.sliders.height.adjust = '없는 양'; });
  const r = run('spec', dir);
  assert.equal(r.status, 1);
  assert.ok(r.lines.some((l) => l.startsWith('[오류] /sliders/height/adjust: ')), r.out);
  assert.ok(!fs.existsSync(path.join(dir, 'spec.md')));
});

const editConfig = (dir, edit) => {
  const p = path.join(dir, 'config.json');
  const cfg = JSON.parse(fs.readFileSync(p, 'utf8'));
  edit(cfg);
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2));
};

test('spec --check: 설정 블록과 config.json이 같으면 종료 상태 0', () => {
  const dir = project('sized-table');
  run('spec', dir);
  const r = run('spec', '--check', dir);
  assert.equal(r.status, 0, r.out);
  assert.ok(!r.lines.some((l) => l.startsWith('[오류]')), r.out);
});

test('spec --check: config.json이 블록과 다르면 다른 경로마다 [오류]와 종료 상태 1이고, 아무것도 고치지 않는다', () => {
  const dir = project('sized-table');
  run('spec', dir);
  const md = readSpec(dir);
  editConfig(dir, (cfg) => {
    cfg.sliders.height.max = 950;
    delete cfg.follows;
    cfg.screen = { parts: true };
  });
  const cfgText = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  const r = run('spec', '--check', dir);
  assert.equal(r.status, 1);
  const errs = r.lines.filter((l) => l.startsWith('[오류]'));
  assert.equal(errs.length, 3, r.out);
  assert.ok(errs.some((l) => l.startsWith('[오류] /sliders/height/max: 설정 블록(900)과 config.json(950)이 달라요.')), r.out);
  assert.ok(errs.some((l) => l.startsWith('[오류] /follows: ')), r.out);
  assert.ok(errs.some((l) => l.startsWith('[오류] /screen: ')), r.out);
  assert.equal(readSpec(dir), md);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), cfgText);
});

test('spec --check: spec.md가 없거나 설정 블록을 읽을 수 없으면 [오류]', () => {
  const dir = project('sized-table');
  let r = run('spec', '--check', dir);
  assert.equal(r.status, 1);
  assert.ok(r.lines.some((l) => l.startsWith('[오류] spec.md: ')), r.out);
  run('spec', dir);
  writeSpec(dir, readSpec(dir).replace('"item": {', '"item": {{'));
  r = run('spec', '--check', dir);
  assert.equal(r.status, 1);
  assert.ok(r.lines.some((l) => l.startsWith('[오류] spec.md: ')), r.out);
});

test('spec --check: 작업 목록의 상태 표시를 알리고, 체크 안 된 첫 항목을 다음 할 일로 알린다', () => {
  const dir = project('sized-table');
  run('spec', dir);
  const lines = readSpec(dir).split('\n');
  const at = lines.map((l, i) => (l.startsWith('- [ ] ') ? i : -1)).filter((i) => i >= 0);
  lines[at[0]] = lines[at[0]].replace('- [ ] ', '- [x] ');
  lines[at[1]] = lines[at[1]].replace('- [ ] ', '- [x] ') + ' (확인 못 함: 브라우저 없음)';
  lines[at[2]] += ' (멈춤: 다리가 바닥을 뚫어요)';
  lines[at[3]] += ' (리뷰 실패: 값이 1 mm 어긋나요)';
  lines[at[4]] += ' (보류: 나중에)';
  writeSpec(dir, lines.join('\n'));
  const third = lines[at[2]].slice(6, lines[at[2]].indexOf(' (멈춤'));

  const r = run('spec', '--check', dir);
  assert.ok(r.lines.includes('[알림] spec.md 작업 2: 확인 못 함 — 브라우저 없음'), r.out);
  assert.ok(r.lines.includes('[알림] spec.md 작업 3: 멈춤 — 다리가 바닥을 뚫어요'), r.out);
  assert.ok(r.lines.includes('[알림] spec.md 작업 4: 리뷰 실패 — 값이 1 mm 어긋나요'), r.out);
  assert.ok(r.lines.some((l) => l.startsWith("[오류] spec.md 작업 5: 모르는 상태 '보류'예요.")), r.out);
  assert.ok(r.lines.includes(`작업 ${at.length}개 중 2개 끝남. 다음: 3. ${third}`), r.out);
  assert.equal(r.status, 1);
});

test('spec --check: 모든 항목이 체크되면 모두 끝났다고 알린다', () => {
  const dir = project('sized-table');
  run('spec', dir);
  writeSpec(dir, readSpec(dir).replace(/- \[ \] /g, '- [x] '));
  const n = items(readSpec(dir)).length;
  const r = run('spec', '--check', dir);
  assert.equal(r.status, 0, r.out);
  assert.ok(r.lines.includes(`작업 ${n}개 모두 끝남.`), r.out);
});

test('값 있는 절: 지시 원문·질문과 답·따라 바뀌는 치수·부착 관계·마감·화면·확인할 동작·미정을 설정대로 적는다', () => {
  const dir = project('sized-table', (cfg) => {
    full(cfg);
    cfg.instruction = '폭과 높이를 바꾸고 싶어요.\n상판 두께도요.';
    cfg.screen = { partsList: true };
    cfg.layout = { from: 'global', changes: ['슬라이더 패널을 왼쪽에 둔다.'] };
    cfg.cases = { 'twist-leg': 'use', bent: 'refer' };
    cfg.behaviors = ['폭을 바꿔도 다리 굵기는 그대로다.', '높이를 최소로 해도 에이프런이 바닥에 닿지 않는다.'];
    cfg.marks = {
      '/sliders/top/max': { user: { q: '상판 두께는 얼마까지?', a: '60mm까지요.' } },
      '/sliders/width/step': { user: '10mm 간격 (지시)' },
      '/cases/twist-leg': { user: { q: '사례 twist-leg을 그대로 쓸까요?', a: '네' } },
      '/layout': { open: '레이아웃을 아직 안 정했어요.', options: ['기본', '세로'] },
    };
  });
  const r = run('spec', dir);
  assert.equal(r.status, 0, r.out);
  const md = readSpec(dir);

  const head = section(md, '물체와 OBJ');
  for (const s of ['치수 조절 탁자', 'test-sized-table', 'obj/test-sized-table.obj', 'cm']) assert.ok(head.includes(s), s);

  assert.ok(section(md, '슬라이더 지시 원문').includes('> 폭과 높이를 바꾸고 싶어요.\n> 상판 두께도요.'));

  assert.deepEqual(table(section(md, '질문과 답')), [
    { '항목': '/sliders/top/max', '질문': '상판 두께는 얼마까지?', '답': '60mm까지요.' },
    { '항목': '/sliders/width/step', '질문': '(질문 없이 사람이 정함)', '답': '10mm 간격 (지시)' },
    { '항목': '/cases/twist-leg', '질문': '사례 twist-leg을 그대로 쓸까요?', '답': '네' },
  ]);

  const follow = section(md, '따라 바뀌는 치수, 형상 유지, 부착 관계');
  assert.deepEqual(table(follow), [{ '치수': '에이프런 길이 (apron)', '잰 곳': 'x -39 ~ 39', '원본값': '780 mm', '하한': '-' }]);
  assert.ok(follow.includes('다리 1가 상판 안쪽(x)'));
  assert.ok(follow.includes('ext/apron.js'));
  assert.ok(follow.includes('- 사례 twist-leg: 그대로 쓰기 (~/.ott/cases/twist-leg/)'), follow);
  assert.ok(follow.includes('- 사례 bent: 참고만 (~/.ott/cases/bent/)'), follow);

  const screen = section(md, '마감, 화면 항목, 레이아웃');
  for (const s of ['오크', '월넛', 'partsList', '- 출발점: 전역 기본 레이아웃(~/.ott/screen/)', '- 바꾼 점: 슬라이더 패널을 왼쪽에 둔다.']) assert.ok(screen.includes(s), s);

  assert.ok(section(md, '확인할 동작').includes('- 폭을 바꿔도 다리 굵기는 그대로다.\n- 높이를 최소로 해도 에이프런이 바닥에 닿지 않는다.'));
  assert.deepEqual(table(section(md, '미정 항목')), [{ '항목': '/layout', '이유': '레이아웃을 아직 안 정했어요.', '후보': '기본, 세로' }]);
});

test('값이 없는 절은 (없음)으로 적는다', () => {
  const dir = project('table');
  run('spec', dir);
  const md = readSpec(dir);
  for (const t of ['슬라이더 지시 원문', '질문과 답', '확인할 동작', '미정 항목']) assert.ok(section(md, t).includes('(없음)'), t);
});

test('spec --check: 이유 안에 괄호가 있어도 상태 표시를 읽는다', () => {
  const dir = project('sized-table');
  run('spec', dir);
  writeSpec(dir, readSpec(dir).replace(/(- \[ \] 슬라이더 '높이'.*?다\.)/, '$1 (어긋남: max(900)이 블록과 다름)'));
  const r = run('spec', '--check', dir);
  assert.ok(r.lines.some((l) => l.endsWith('어긋남 — max(900)이 블록과 다름')), r.out);
});

test('spec --check: 블록 밖 AI 글에 있는 json 예시와 - [ ] 줄은 설정 블록·작업 항목으로 읽지 않는다', () => {
  const dir = project('sized-table');
  run('spec', dir);
  const n = items(readSpec(dir)).length;
  writeSpec(dir, readSpec(dir)
    .replace('## 11. 설정 블록\n', '## 11. 설정 블록\n\n예시:\n\n```json\n{"x":1}\n```\n')
    .replace('## 10. 작업 목록\n', '## 10. 작업 목록\n\n- [ ] 이건 설명 글이에요.\n'));
  const r = run('spec', '--check', dir);
  assert.equal(r.status, 0, r.out);
  assert.ok(r.lines.includes(`작업 ${n}개 중 0개 끝남. 다음: 1. ${items(readSpec(dir))[1].slice(6)}`), r.out);
});

test('모르는 옵션이면 아무것도 쓰지 않고 종료 상태 2', () => {
  const dir = project('sized-table');
  const r = run('spec', '--chek', dir);
  assert.equal(r.status, 2);
  assert.ok(!fs.existsSync(path.join(dir, 'spec.md')));
});
