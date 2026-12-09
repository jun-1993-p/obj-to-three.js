// ott-spec 스크립트: 셋업·계획을 마친 프로젝트에 복사해 설치한 스킬 폴더에서 사용자가 하는 그대로 돌린다.
// AI가 쓰는 설명 문장(spec-prose.json)은 시험이 손으로 쓴다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { planDone, project, root } from './helpers.mjs';

const skillSrc = path.join(root, 'skills', 'ott-spec');

// 계획을 마친 탁자 프로젝트(완료 관문 통과): 지시·레이아웃이 있고 따라 바뀌는 치수는 사람이 답했다.
// after(cfg): 완료 표시를 적은 뒤에 고칠 것(계획을 마친 뒤 바뀐 설정)
function newProject(edit, after) {
  const dir = project('sized-table', ({ cfg }) => {
    cfg.instruction = '폭·깊이, 높이, 상판 두께를 조절';
    cfg.layout = { from: 'skill', changes: [] };
    cfg.behaviors = ['높이를 바꿔도 상판 두께는 그대로다.'];
    cfg.marks = { '/follows': { user: { q: '에이프런이 폭을 따라 길어지나요?', a: '네' } } };
    edit?.(cfg);
    planDone(cfg);
    after?.(cfg);
  });
  fs.cpSync(skillSrc, path.join(dir, '.claude', 'skills', 'ott-spec'), { recursive: true });
  return dir;
}

const spec = (dir, ...args) => {
  const script = path.join(dir, '.claude', 'skills', 'ott-spec', 'scripts', 'spec.mjs');
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: dir });
  return { status: r.status, out: r.stdout + r.stderr };
};
const writeJson = (dir, rel, v) => fs.writeFileSync(path.join(dir, rel), JSON.stringify(v, null, 2));
const specPath = (dir) => path.join(dir, 'spec.md');
const readSpec = (dir) => fs.readFileSync(specPath(dir), 'utf8');
const block = (md) => JSON.parse(md.split('## 11. 설정 블록')[1].match(/```json\n([\s\S]*?)\n```/)[1]);

test('ready: 계획을 마친 프로젝트는 통과한다(아무것도 쓰지 않음)', () => {
  const dir = newProject();
  const before = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  const r = spec(dir, 'ready', dir);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /spec\.md를 쓸 수 있어요/);
  assert.ok(!fs.existsSync(specPath(dir)));
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), before);
});

test('ready: 완료 표시가 없거나, 계획을 마친 뒤 계획 몫이 바뀌었거나, 미정이 남았으면 ott-plan으로 보낸다', () => {
  const cases = {
    '완료 표시 없음': newProject(null, (cfg) => { delete cfg.plan; }),
    '슬라이더 재는 곳 바뀜': newProject(null, (cfg) => { cfg.sliders.height.measure.to = 69; }),
    '바깥 범위 바뀜': newProject(null, (cfg) => { cfg.sliders.height.max = 1000; }),
    '슬라이더 이름 바뀜': newProject(null, (cfg) => { cfg.sliders.height.label = '전체 높이'; }),
    '미정 남음': newProject(null, (cfg) => { cfg.marks['/follows'] = { open: '에이프런이 폭을 따라 길어져요.' }; }),
  };
  for (const [why, dir] of Object.entries(cases)) {
    const r = spec(dir, 'ready', dir);
    assert.equal(r.status, 1, why);
    assert.match(r.out, /ott-plan/, why);
  }
  assert.match(spec(cases['완료 표시 없음'], 'ready', cases['완료 표시 없음']).out, /\[오류\] \/plan\/done: 계획을 마치지 않았어요/);
  assert.match(spec(cases['슬라이더 재는 곳 바뀜'], 'ready', cases['슬라이더 재는 곳 바뀜']).out, /\[오류\] \/plan\/done: 계획을 마친 뒤/);
  assert.match(spec(cases['미정 남음'], 'ready', cases['미정 남음']).out, /\[오류\] \/follows: 미정/);
});

test('ready: 계획을 마친 뒤 ott-build의 몫(구간)만 바뀌었으면 그대로 통과한다', () => {
  const dir = newProject(null, (cfg) => {
    cfg.bands.height.range = [12, 48];
  });
  const r = spec(dir, 'ready', dir);
  assert.equal(r.status, 0, r.out);
});

test('ready: 빠진 결정(지시·슬라이더·레이아웃)과 설정 오류는 [오류]로 멈추고 ott-plan으로 보낸다', () => {
  const dir = newProject((cfg) => {
    delete cfg.instruction;
    delete cfg.layout;
  });
  const r = spec(dir, 'ready', dir);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /\[오류\] \/instruction: .*ott-plan/);
  assert.match(r.out, /\[오류\] \/layout: .*ott-plan/);
  assert.match(r.out, /ott-plan을 다시 부르라고/);

  const empty = newProject((cfg) => { cfg.sliders = {}; });
  assert.match(spec(empty, 'ready', empty).out, /\[오류\] \/sliders: 슬라이더가 없어요/);

  const broken = newProject((cfg) => { cfg.sliders.height.adjust = 'nothing'; });
  const b = spec(broken, 'ready', broken);
  assert.equal(b.status, 1);
  assert.match(b.out, /\[오류\] \/sliders\/height\/adjust: .*\(ott-plan에서 고치세요\)/);
});

test('ready: OBJ가 config.json의 해시와 다르면 멈추고 ott-setup을 안내한다', () => {
  const dir = newProject();
  fs.appendFileSync(path.join(dir, 'obj', 'test-sized-table.obj'), '\nv 0 0 0\n');
  const r = spec(dir, 'ready', dir);
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] \/model\/hash: .*ott-setup/);
});

test('write: 값 부분은 config.json에서 만들고 AI 문장은 절마다 넣는다', () => {
  const dir = newProject();
  writeJson(dir, 'spec-prose.json', {
    '': '탁자 크기를 고객이 고르는 조절기예요.',
    '슬라이더 표': '폭을 바꾸면 깊이도 같은 비율로 바뀌어요.',
    '미정 항목': '에이프런은 폭을 따라 길어진다고 추측했어요.',
  });
  const r = spec(dir, 'write', dir, 'spec-prose.json');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /spec\.md를 썼어요\. 작업 8개/);
  const md = readSpec(dir);
  assert.deepEqual(block(md), JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')));
  const [head, rest] = md.split('## 1. ');
  assert.match(head, /탁자 크기를 고객이 고르는 조절기예요\./);
  const sliders = rest.split('## 5. 슬라이더 표')[1].split('## 6.')[0];
  assert.match(sliders, /^\n\n폭을 바꾸면 깊이도 같은 비율로 바뀌어요\.\n\n<!-- ott-spec:start -->\n\| 슬라이더 \|/);
  assert.match(md, /- \[ \] 검사기\(node core\/ott\.mjs check\)가 오류 0개로 통과하고 lib\/가 만들어져 있다\./);
});

test('write: 문장에 절 제목이 아닌 키·제목 줄·체크 항목·생성 블록 표시가 있으면 아무것도 쓰지 않는다', () => {
  for (const prose of [
    { '구현 방법': '구간을 10~30에 둔다.' },
    { '슬라이더 표': '## 새 절' },
    { '작업 목록': '- [x] 다 했다' },
    { '파츠 표': '<!-- ott-spec:start -->' },
    { '파츠 표': 3 },
  ]) {
    const dir = newProject();
    writeJson(dir, 'spec-prose.json', prose);
    const r = spec(dir, 'write', dir, 'spec-prose.json');
    assert.equal(r.status, 1, JSON.stringify(prose));
    assert.match(r.out, /아무것도 쓰지 않았어요/);
    assert.ok(!fs.existsSync(specPath(dir)));
  }
});

test('write: 다시 쓰면 체크를 모두 비우고, 빠진 결정이 있으면 옛 spec.md를 지우지도 고치지도 않는다', () => {
  const dir = newProject();
  writeJson(dir, 'spec-prose.json', {});
  spec(dir, 'write', dir, 'spec-prose.json');
  fs.writeFileSync(specPath(dir), readSpec(dir).replace(/- \[ \] (파츠 6개.*)$/m, '- [x] $1 (리뷰 실패: 이유)'));
  const checked = readSpec(dir);
  assert.match(checked, /- \[x\] 파츠 6개/);

  // 빠진 결정: 쓰지 않고, 옛 spec.md는 그대로
  const cfgPath = path.join(dir, 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const layout = cfg.layout;
  delete cfg.layout;
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  const r = spec(dir, 'write', dir, 'spec-prose.json');
  assert.equal(r.status, 1);
  assert.match(r.out, /\[알림\] spec\.md 작업 1: 옛 명세의 \(리뷰 실패: 이유\)/);
  assert.equal(readSpec(dir), checked);

  cfg.layout = layout;
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  const again = spec(dir, 'write', dir, 'spec-prose.json');
  assert.equal(again.status, 0, again.out);
  assert.match(again.out, /다시 썼어요.*체크는 모두 비웠어요/);
  assert.ok(!/- \[x\]/.test(readSpec(dir)));
  assert.ok(!/리뷰 실패: 이유/.test(readSpec(dir)));
});

test('core/가 없으면 ott-setup부터 하라고 하고 아무것도 하지 않는다', () => {
  const dir = newProject();
  fs.rmSync(path.join(dir, 'core'), { recursive: true });
  const r = spec(dir, 'ready', dir);
  assert.equal(r.status, 1);
  assert.match(r.out, /ott-setup을 먼저/);
});

test('SKILL.md: 표준 앞머리와 모델 호출 금지, 끝에 다음 단계', () => {
  const md = fs.readFileSync(path.join(skillSrc, 'SKILL.md'), 'utf8');
  assert.match(md, /^---\nname: ott-spec\ndescription: .+\ndisable-model-invocation: true\n---/);
  assert.match(md, /다음 단계: 사람 호출 — `ott-build`\.\s*$/);
});
