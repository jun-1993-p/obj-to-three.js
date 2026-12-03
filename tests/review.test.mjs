// `node core/ott.mjs review`를 통해서만 보는 시험: 출력 문장과 종료 상태.
// 프로젝트는 정상 쌍을 임시 폴더에 복사하고, 고정 코드(core/)와 MANIFEST를 ott-setup처럼 넣어 만든다.
// MANIFEST 형식(`<sha256>  <core/ 안 경로>`, 줄바꿈은 LF로 맞춰 해시)은 여기서 따로 계산한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtures = path.join(root, 'tests', 'fixtures');

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');

function filesUnder(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesUnder(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  });
}

// fixture를 복사하고 core/와 MANIFEST를 넣은 뒤 edit({ cfg, files })를 적용한다.
function project(fixture, edit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-review-'));
  fs.cpSync(path.join(fixtures, fixture), dir, { recursive: true });
  const core = path.join(dir, 'core');
  fs.cpSync(path.join(root, 'core'), core, { recursive: true });
  const lines = filesUnder(core).sort().map((f) => `${sha(path.join(core, f))}  ${f}`);
  fs.writeFileSync(path.join(core, 'MANIFEST'), lines.join('\n') + '\n');
  const cfgPath = path.join(dir, 'config.json');
  const ctx = { cfg: JSON.parse(fs.readFileSync(cfgPath, 'utf8')), files: {} };
  edit?.(ctx);
  fs.writeFileSync(cfgPath, JSON.stringify(ctx.cfg, null, 2));
  for (const [rel, text] of Object.entries(ctx.files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  return dir;
}

// 프로젝트 안의 core/ott.mjs로 돌린다(사용자가 하는 그대로)
const review = (dir) => {
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), 'review', dir], { encoding: 'utf8' });
  const lines = r.stdout.split('\n').filter(Boolean);
  return { status: r.status, lines, out: r.stdout + r.stderr, errors: lines.filter((l) => l.startsWith('[오류]')) };
};

for (const name of ['table', 'sized-table', 'stool']) {
  test(`정상 쌍(${name}): 오류 0개, 종료 상태 0`, () => {
    const r = review(project(name));
    assert.deepEqual(r.errors, [], r.out);
    assert.match(r.out, /오류 0개/);
    assert.equal(r.status, 0, r.out);
  });
}

const pointLines = (r) => r.lines.filter((l) => l.startsWith('점검 '));

test('연동 슬라이더: 함께 움직인 치수까지 보고하고, 슬라이더마다 세 점만 본다(모든 조합을 돌지 않는다)', () => {
  const r = review(project('sized-table'));
  // 원본 폭 900·깊이 600, 바깥 범위 600~1400: 깊이는 같은 비율로 400 · 666.67 · 933.33
  assert.deepEqual(pointLines(r), [
    '점검 width(폭·깊이): 최솟값 600 · 가운데 1000 · 최댓값 1400 / 연동 슬라이더 치수 y 400 · 666.67 · 933.33 (mm)',
    '점검 height(높이): 최솟값 500 · 가운데 700 · 최댓값 900 (mm)',
    '점검 top(상판 두께): 최솟값 20 · 가운데 40 · 최댓값 60 (mm)',
  ]);
});

test('일부러 틀린 설정: 재는 곳에 있는 다리를 형상 유지로 두면 형상에서 잰 높이가 슬라이더 값과 달라 [오류]', () => {
  const r = review(project('sized-table', ({ cfg }) => { cfg.parts['다리 1'].keep = 'z'; }));
  assert.equal(r.status, 1);
  assert.ok(r.errors.some((l) => l.startsWith('[오류] /sliders/height/measure: ') && l.includes('형상에서 잰 치수가')), r.out);
});

// 스툴의 형상 유지 손잡이(x 5~7, y 5~7, z 38~39.5 cm)에 확장 변형을 건다
const withExt = (fixture, part, code) => project(fixture, ({ cfg, files }) => {
  cfg.extensions = [{ file: 'ext/t.js', parts: [part] }];
  files['ext/t.js'] = `OTT.extension({ contract: 1, transform(part, ctx) { ${code} } });`;
});
const xs = 'for (let i = 0; i < out.length; i += 3)';

test('어긋난 확장: 형상 유지 파츠를 값에 따라 x로 늘리면 [오류]', () => {
  const dir = withExt('stool', '손잡이', `const out = ctx.base; const k = ctx.values.side / ctx.defaults.side; const x0 = out[0]; ${xs} out[i] = x0 + (out[i] - x0) * k; return out;`);
  const r = review(dir);
  assert.equal(r.status, 1);
  assert.ok(r.errors.some((l) => l.startsWith('[오류] /parts/손잡이/keep: ') && l.includes('x로')), r.out);
});

// 손잡이 기본 결과의 상자를 꼭짓점 4개짜리 사면체로 바꾼다(꼭짓점 수가 원본과 다르다). k배로 x를 늘린다.
const tetra = (k) => `
  const b = ctx.base; const lo = [0, 1, 2].map((a) => Math.min(...b.filter((_, i) => i % 3 === a)));
  const hi = [0, 1, 2].map((a) => Math.max(...b.filter((_, i) => i % 3 === a)));
  const w = (hi[0] - lo[0]) * (${k});
  const vertices = [lo[0], lo[1], lo[2], lo[0] + w, lo[1], lo[2], lo[0], hi[1], lo[2], lo[0], lo[1], hi[2]];
  return { vertices, faces: [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]] };`;

test('꼭짓점 수가 다른 확장(새 면): 형상 비교가 깨지지 않고, 상자 길이가 그대로면 오류 0', () => {
  const r = review(withExt('stool', '손잡이', tetra(1)));
  assert.deepEqual(r.errors, [], r.out);
  assert.equal(r.status, 0, r.out);
});

test('꼭짓점 수가 다른 확장(새 면)도 형상 유지 축의 상자 길이가 바뀌면 [오류]', () => {
  const r = review(withExt('stool', '손잡이', tetra('ctx.values.side / ctx.defaults.side')));
  assert.ok(r.errors.some((l) => l.startsWith('[오류] /parts/손잡이/keep: ')), r.out);
});

test('확장 두 번 실행 비교: 원본 값이 아닌 점에서 같은 입력에 다른 답을 내면 파일 이름과 함께 [오류]', () => {
  // 원본 값에서는 그대로라 check는 통과한다
  const dir = withExt('stool', '다리 1', `const out = ctx.base; if (ctx.values.side !== ctx.defaults.side) ${xs} out[i + 1] += Math.random() * 1e-4; return out;`);
  const r = review(dir);
  assert.equal(r.status, 1);
  assert.ok(r.errors.some((l) => l.startsWith('[오류] /extensions/0/file: ') && l.includes('ext/t.js: ') && l.includes('두 번 실행')), r.out);
});

test('확장 오류: 바깥 범위 안에서 예외를 내면 파일 이름이 든 [오류]', () => {
  const dir = withExt('stool', '다리 1', `if (ctx.values.side > 500) throw new Error('일부러'); return ctx.base;`);
  const r = review(dir);
  assert.equal(r.status, 1);
  assert.ok(r.errors.some((l) => l.startsWith('[오류] /extensions/0/file: ') && l.includes('ext/t.js: ') && l.includes('일부러')), r.out);
});

// ---- 고정 코드 MANIFEST ----

test('변조한 고정 코드: MANIFEST와 다른 파일과 더한 파일이 파일 단위로 [오류]', () => {
  const dir = project('table', ({ files }) => {
    files['core/extra.mjs'] = 'export {};\n';
  });
  fs.appendFileSync(path.join(dir, 'core', 'analyze.mjs'), '\n// 고침\n');
  const r = review(dir);
  assert.equal(r.status, 1);
  assert.deepEqual(r.errors.map((l) => l.split(':')[0]), ['[오류] core/analyze.mjs', '[오류] core/extra.mjs'], r.out);
});

test('ext/·screen/은 고정 코드가 아니라 바꿔도 MANIFEST 대상이 아니고, 줄바꿈만 CRLF로 바뀐 고정 코드는 같은 파일이다', () => {
  const dir = project('table', ({ files }) => {
    files['screen/index.html'] = '<!doctype html>\n';
    files['ext/a.js'] = '// 쓰지 않는 확장\n';
  });
  const f = path.join(dir, 'core', 'obj.mjs');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/\r?\n/g, '\r\n'));
  const r = review(dir);
  assert.deepEqual(r.errors, [], r.out);
  assert.equal(r.status, 0);
});

test('MANIFEST가 없으면 [오류]', () => {
  const dir = project('table');
  fs.rmSync(path.join(dir, 'core', 'MANIFEST'));
  const r = review(dir);
  assert.equal(r.status, 1);
  assert.deepEqual(r.errors.map((l) => l.split(':')[0]), ['[오류] core/MANIFEST'], r.out);
});

test('설정 검사 오류가 있으면 값·형상 점검은 하지 않고 그 오류와 MANIFEST 결과만 낸다', () => {
  const dir = project('sized-table', ({ cfg }) => { delete cfg.item; });
  fs.appendFileSync(path.join(dir, 'core', 'spec.mjs'), '\n// 고침\n');
  const r = review(dir);
  assert.equal(r.status, 1);
  assert.deepEqual(pointLines(r), []);
  assert.ok(r.errors.includes('[오류] /item: 필수 항목이 없어요. 추가하세요.'), r.out);
  assert.ok(r.errors.some((l) => l.startsWith('[오류] core/spec.mjs: ')), r.out);
});

test('간섭: 한계 탐색이 건너뛴 값(가운데에서만 다리가 상판으로 올라옴)에서 막히면 [오류]', () => {
  // 폭 1000mm 언저리(±0.001mm)에서만 다리 1을 2cm 올려 상판과 겹치게 하는 확장. 한계는 걸음으로 찾으므로 이 틈을 지나친다.
  const dir = withExt('sized-table', '다리 1', `const out = ctx.base; if (Math.abs(ctx.values.width - 1000) < 1e-3) for (let i = 2; i < out.length; i += 3) out[i] += 2; return out;`);
  const r = review(dir);
  assert.equal(r.status, 1);
  assert.ok(pointLines(r)[0].includes('가운데 1000'), r.out);
  assert.ok(r.errors.some((l) => l.startsWith('[오류] /sliders/width: ') && l.includes('가운데 1000mm에서 막혀요(간섭: 상판 ↔ 다리 1)')), r.out);
});

test('재는 곳에 꼭짓점이 없으면 형상에서 잴 수 없다고 [알림]하고 엔진이 잰 값과 견준다', () => {
  // 높이를 바닥(z 0)이 아니라 빈 곳 z -5부터 재게 한다
  const r = review(project('sized-table', ({ cfg }) => { cfg.sliders.height.measure.from = -5; cfg.sliders.height.min = 550; cfg.sliders.height.max = 950; }));
  assert.deepEqual(r.errors, [], r.out);
  assert.ok(r.lines.some((l) => l.startsWith('[알림] /sliders/height/measure: ') && l.includes('꼭짓점이 없어')), r.out);
});

test('단위가 미정이면 값·형상 점검을 못 했다고 [알림]', () => {
  const r = review(project('sized-table', ({ cfg }) => { delete cfg.model.unit; }));
  assert.ok(r.lines.some((l) => l.startsWith('[알림] /model/unit: ') && l.includes('점검을 못 했어요')), r.out);
  assert.deepEqual(pointLines(r), []);
});
