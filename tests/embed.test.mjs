// 붙이기 마법사(node core/ott.mjs embed): 사람이 하는 답을 표준 입력으로 넣어 사용자가 하는 그대로 돌린다.
// 리뷰까지 마친 프로젝트는 한 번만 만들고(ott-build → ott-review 스크립트) 시험마다 복사한다. 브라우저는 일부러 없앤다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { builtProject, ott, ottHome, reviewedProject, runSkill, tmp } from './helpers.mjs';

const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const review = (dir, cmd) => runSkill(dir, 'ott-review', 'review.mjs', [cmd, dir]);
let reviewedOnce = null;
// 리뷰를 통과한 프로젝트(한 번만 만들고 복사본을 준다)
async function reviewed() {
  reviewedOnce ??= await reviewedProject();
  const dir = tmp('ott-embed-');
  fs.cpSync(reviewedOnce, dir, { recursive: true });
  return dir;
}

// 마법사를 돌린다. answers: 사람이 칠 줄들. args: --html 등
function embed(dir, answers, args = [], env = {}) {
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), 'embed', dir, ...args], {
    encoding: 'utf8', input: answers.map((a) => `${a}\n`).join(''), env: { ...process.env, ...env },
  });
  return { status: r.status, out: r.stdout + r.stderr };
}

const PAGE = '<!doctype html>\n<html>\n<head>\n  <link rel="canonical" href="https://shop.example/table">\n</head>\n<body>\n  <h1>탁자</h1>\n  <p>설명</p>\n</body>\n</html>\n';
const LIB = 'https://cdn.example/table/lib/index.html';
const SHOP = 'https://shop.example';
// 끝까지 확인하는 답: 주소, 확인, origin, 확인, 테마, 강조색, 확인, 눈 확인
const ALL_YES = [LIB, 'y', SHOP, 'y', 'dark', '#C0392B', 'y', 'y'];

function withPage(dir, text = PAGE) {
  const page = path.join(dir, 'site', 'index.html');
  fs.mkdirSync(path.dirname(page), { recursive: true });
  fs.writeFileSync(page, text);
  return page;
}
const defaults = (home) => JSON.parse(fs.readFileSync(path.join(home, 'defaults.json'), 'utf8'));

test('리뷰 통과 표시가 없으면 ott-review를 안내하고 멈추며 아무것도 묻거나 쓰지 않는다', async () => {
  const dir = await builtProject(); // 구현은 끝났지만 리뷰 전(작업 목록은 모두 체크됨)
  const page = withPage(dir);
  const home = ottHome();
  const r = embed(dir, ALL_YES, ['--html', page, '--line', '7'], { OTT_HOME: home });
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /^\[오류\] lib\/ott-build\.json: lib\/에 리뷰 통과 표시가 없어요/m);
  assert.match(r.out, /ott-review를 불러/);
  assert.doesNotMatch(r.out, /\[1\/4\]/);
  assert.equal(fs.readFileSync(page, 'utf8'), PAGE);
  assert.ok(!fs.existsSync(path.join(home, 'defaults.json')));

  // 리뷰를 통과해 닫으면 표시가 남고, 다시 리뷰를 열면 지워진다
  for (const cmd of ['start', 'run', 'finish']) assert.equal(review(dir, cmd).status, 0, cmd);
  assert.ok(JSON.parse(read(dir, 'lib/ott-build.json')).review);
  assert.equal(review(dir, 'start').status, 0);
  assert.ok(!JSON.parse(read(dir, 'lib/ott-build.json')).review);
});

test('리뷰 뒤 config.json이 바뀌었거나 lib/를 다시 만들면 멈춘다', async () => {
  let dir = await reviewed();
  const cfg = JSON.parse(read(dir, 'config.json'));
  cfg.item.name = '바뀐 이름';
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg, null, 2));
  let r = embed(dir, ALL_YES);
  assert.equal(r.status, 1);
  assert.match(r.out, /리뷰를 통과한 뒤 config\.json이 바뀌었어요/);

  dir = await reviewed();
  assert.equal(ott('build', dir).status, 0);
  r = embed(dir, ALL_YES);
  assert.equal(r.status, 1);
  assert.match(r.out, /리뷰 통과 표시가 없어요/);
});

test('4단계를 확인받은 뒤에만 다음으로 가고, n이면 그 단계를 다시 묻는다. 끝까지 확인되면 로컬 HTML에 붙이고 전역 기본값을 저장한다', async () => {
  const dir = await reviewed();
  const page = withPage(dir);
  const home = ottHome();
  // 1단계에서 틀린 주소를 n으로 되돌리고 다시 적는다. 2단계는 빈 줄(미리 채우지 않음)과 잘못된 origin을 거친다.
  const answers = ['https://wrong.example/x/', 'n', LIB, 'y', '', 'https://shop.example/path', SHOP, 'y', 'dark', 'C0392B', 'y', 'y'];
  const r = embed(dir, answers, ['--html', page, '--line', '8'], { OTT_HOME: home });
  assert.equal(r.status, 0, r.out);
  for (const n of [1, 2, 3, 4]) assert.equal(r.out.split(`[${n}/4]`).length - 1, n === 1 ? 2 : 1, `${n}단계`);
  assert.ok(r.out.indexOf('[2/4]') > r.out.lastIndexOf('[1/4]'));

  const html = fs.readFileSync(page, 'utf8');
  assert.equal(fs.readFileSync(`${page}.bak`, 'utf8'), PAGE);
  const lines = html.split('\n');
  assert.equal(lines[7], '  <!-- ott-embed:start -->'); // 8번째 줄(<p>) 앞, 그 줄의 들여쓰기
  assert.ok(lines.indexOf('  <p>설명</p>') > lines.indexOf('  <!-- ott-embed:end -->'));
  const src = /<iframe src="([^"]+)"/.exec(html)[1].replace(/&amp;/g, '&');
  assert.ok(src.startsWith(`${LIB}#`));
  const args = Object.fromEntries(src.split('#')[1].split('&').map((kv) => kv.split('=').map(decodeURIComponent)));
  assert.deepEqual(args, { origin: SHOP, theme: 'dark', accent: 'c0392b' });
  assert.match(html, /allow="fullscreen"/);
  assert.match(html, /width:100%;min-height:600px/);
  assert.match(html, /event\.origin !== "https:\/\/cdn\.example"/);
  assert.match(html, /msg\.version !== 1/);
  assert.match(html, /values와 finish는 받는 쪽\(서버\)이 다시 검증해야 한다/);
  assert.match(html, /여기서 서버로 보내세요/);
  // 리뷰에서 브라우저가 없어 확인 못 한 화면 항목은 알리고 진행한다
  assert.match(r.out, /\[알림\] spec\.md: 리뷰에서 확인하지 못했어요 — .*확인 못 함: 브라우저 없음/);

  const d = defaults(home);
  assert.equal(d.theme, 'dark');
  assert.equal(d.accent, '#c0392b');
  assert.equal(d.sites.length, 1);
  assert.equal(d.sites[0].url, LIB);
  assert.equal(d.sites[0].origin, SHOP);
});

test('다시 실행하면 표시 주석 사이만 바뀌고 .bak는 처음 것 그대로다. 표시도 위치도 없으면 파일을 고치지 않는다', async () => {
  const dir = await reviewed();
  const page = withPage(dir);
  const home = ottHome();
  assert.equal(embed(dir, ALL_YES, ['--html', page, '--line', '8'], { OTT_HOME: home }).status, 0);
  const first = fs.readFileSync(page, 'utf8');
  // 표시 밖을 사람이 고친다
  fs.writeFileSync(page, first.replace('<h1>탁자</h1>', '<h1>새 탁자</h1>'));
  const r = embed(dir, [LIB, 'y', SHOP, 'y', 'light', '-', 'y', 'y'], ['--html', page], { OTT_HOME: home });
  assert.equal(r.status, 0, r.out);
  const second = fs.readFileSync(page, 'utf8');
  assert.equal(second.split('<!-- ott-embed:start -->').length, 2);
  assert.match(second, /<h1>새 탁자<\/h1>/);
  assert.match(second, /theme=light/);
  assert.doesNotMatch(second, /accent=/);
  const outside = (t) => t.replace(/<!-- ott-embed:start -->[\s\S]*<!-- ott-embed:end -->/, '');
  assert.equal(outside(second), outside(first).replace('<h1>탁자</h1>', '<h1>새 탁자</h1>'));
  assert.equal(fs.readFileSync(`${page}.bak`, 'utf8'), PAGE);

  // 표시가 없는 파일에 위치 없이 부르면 코드 조각만 준다
  const other = withPage(tmp('ott-page-'));
  const s = embed(dir, ALL_YES, ['--html', other], { OTT_HOME: home });
  assert.equal(s.status, 0, s.out);
  assert.equal(fs.readFileSync(other, 'utf8'), PAGE);
  assert.ok(!fs.existsSync(`${other}.bak`));
  assert.match(s.out, /붙일 위치를 받지 않아서 파일을 고치지 않았어요/);
  assert.match(s.out, /<!-- ott-embed:start -->/);
});

test('주소만 있으면 파일을 고치지 않고 코드 조각만 주며, 저장된 origin은 미리 채우지 않고 붙일 페이지와 다르면 경고한다', async () => {
  const dir = await reviewed();
  const home = ottHome({ 'defaults.json': JSON.stringify({ theme: 'dark', sites: [{ url: LIB, origin: 'https://old.example', used: '2026-01-01' }] }) });
  const before = fs.readdirSync(dir).sort();
  // 빈 줄은 저장된 값으로 채워지지 않고 다시 묻는다. 번호 2는 저장된 값(붙일 페이지와 다름)
  const r = embed(dir, ['1', 'y', '', '2', 'y', '', '', 'y', 'y'], ['--html', 'https://shop.example/table'], { OTT_HOME: home });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(fs.readdirSync(dir).sort(), before);
  assert.match(r.out, /1\) https:\/\/shop\.example \(붙일 페이지의 주소\)/);
  assert.match(r.out, /2\) https:\/\/old\.example \(저장된 값 — 붙일 페이지 주소와 달라요\)/);
  assert.match(r.out, /\[알림\] https:\/\/old\.example은 붙일 페이지 주소의 origin\(https:\/\/shop\.example\)과 달라요/);
  assert.match(r.out, /주소만 있어서 파일을 고치지 않았어요/);
  assert.match(r.out, /origin=https%3A%2F%2Fold\.example&amp;theme=dark/);
  assert.equal((r.out.match(/^origin: /gm) ?? []).length, 2); // 빈 답 뒤에 다시 물었다

  // --line은 주소에 쓸 수 없다
  const bad = embed(dir, ALL_YES, ['--html', 'https://shop.example/table', '--line', '3'], { OTT_HOME: home });
  assert.equal(bad.status, 2);
  assert.doesNotMatch(bad.out, /\[1\/4\]/);
});

test('같은 origin은 합치고 최근 5개만 남긴다. 전역 파일이 깨져 있어도 빈 기본값으로 진행한다', async () => {
  const dir = await reviewed();
  const sites = [1, 2, 3, 4, 5].map((n) => ({ url: `https://cdn${n}.example/lib/`, origin: `https://s${n}.example`, used: `2026-01-0${n}` }));
  const home = ottHome({ 'defaults.json': JSON.stringify({ sites }) });
  // s3에 다시 붙이면 맨 앞으로 오고 하나로 합쳐진다
  assert.equal(embed(dir, [LIB, 'y', 'https://s3.example', 'y', '', '', 'y', 'y'], [], { OTT_HOME: home }).status, 0);
  let d = defaults(home);
  assert.deepEqual(d.sites.map((s) => s.origin), ['https://s3.example', 'https://s1.example', 'https://s2.example', 'https://s4.example', 'https://s5.example']);
  assert.equal(d.sites[0].url, LIB);
  // 새 origin이면 가장 오래된 것이 빠진다
  assert.equal(embed(dir, [LIB, 'y', SHOP, 'y', '', '', 'y', 'y'], [], { OTT_HOME: home }).status, 0);
  d = defaults(home);
  assert.equal(d.sites.length, 5);
  assert.equal(d.sites[0].origin, SHOP);
  assert.ok(!d.sites.some((s) => s.origin === 'https://s5.example'));

  // 이 마법사가 모르는 키는 저장할 때 남는다
  const other = ottHome({ 'defaults.json': JSON.stringify({ layoutNote: '남겨 둠', accent: '#123' }) });
  assert.equal(embed(dir, [LIB, 'y', SHOP, 'y', 'light', '-', 'y', 'y'], [], { OTT_HOME: other }).status, 0);
  d = defaults(other);
  assert.equal(d.layoutNote, '남겨 둠');
  assert.equal(d.accent, undefined); // '-'로 강조색을 없앴다

  const broken = ottHome({ 'defaults.json': '{ 깨짐' });
  const r = embed(dir, ALL_YES, [], { OTT_HOME: broken });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /\[알림\] 전역 기본값.*빈 기본값으로 진행해요/);
  assert.equal(defaults(broken).sites[0].origin, SHOP);

  const none = path.join(tmp('ott-none-'), 'home');
  assert.equal(embed(dir, ALL_YES, [], { OTT_HOME: none }).status, 0);
  assert.equal(defaults(none).theme, 'dark');
});

test('눈 확인을 n으로 하거나 중간에 입력이 끝나면 전역 기본값을 저장하지 않는다', async () => {
  const dir = await reviewed();
  const home = ottHome();
  let r = embed(dir, [...ALL_YES.slice(0, -1), 'n'], [], { OTT_HOME: home });
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /저장하지 않았어요/);
  assert.ok(!fs.existsSync(path.join(home, 'defaults.json')));

  const page = withPage(dir);
  r = embed(dir, ALL_YES.slice(0, 4), ['--html', page, '--line', '8'], { OTT_HOME: home });
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /입력이 끝나 멈췄어요/);
  assert.equal(fs.readFileSync(page, 'utf8'), PAGE);
  assert.ok(!fs.existsSync(`${page}.bak`));
  assert.ok(!fs.existsSync(path.join(home, 'defaults.json')));
});

test('표시 주석이 한 쌍이 아니거나 .html이 아닌 파일에 위치를 주면 묻기 전에 멈춘다', async () => {
  const dir = await reviewed();
  const page = withPage(dir, `${PAGE}<!-- ott-embed:start -->\n`);
  let r = embed(dir, ALL_YES, ['--html', page]);
  assert.equal(r.status, 2);
  assert.match(r.out, /한 쌍이 아니에요/);
  const tpl = path.join(dir, 'site', 'page.njk');
  fs.writeFileSync(tpl, PAGE);
  r = embed(dir, ALL_YES, ['--html', tpl, '--line', '3']);
  assert.equal(r.status, 2);
  assert.match(r.out, /템플릿/);
  // 위치 없이 템플릿을 주면 코드 조각만
  r = embed(dir, ALL_YES, ['--html', tpl]);
  assert.equal(r.status, 0, r.out);
  assert.equal(fs.readFileSync(tpl, 'utf8'), PAGE);
  assert.match(r.out, /템플릿 파일이라 파일을 고치지 않았어요/);
});

test('--check는 묻지 않고 시작 검사와 붙일 곳만 알린다', async () => {
  const dir = await reviewed();
  const page = withPage(dir);
  const r = embed(dir, [], ['--check', '--html', page, '--line', '8']);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /붙일 준비가 됐어요\. .*8번째 줄 앞에 붙임/);
  assert.match(r.out, /붙일 페이지의 주소: https:\/\/shop\.example/);
  assert.doesNotMatch(r.out, /\[1\/4\]/);
  assert.equal(fs.readFileSync(page, 'utf8'), PAGE);
  assert.equal(embed(await builtProject(), [], ['--check']).status, 1);
});
