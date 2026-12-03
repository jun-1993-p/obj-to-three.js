// `node core/ott.mjs build`(lib/ 조립)와 그 결과물을 보는 시험: 출력 문장·종료 상태, lib/ 구성과 파일 내용,
// 헤드리스 브라우저가 있으면 첫 화면 스크린샷(없으면 건너뜀).
// 프로젝트는 정상 쌍을 임시 폴더에 복사하고 core/를 ott-setup처럼 넣은 뒤 config.json에 OBJ 해시를 적어 만든다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { root, sha, tmp, project, ott, filesUnder, runScript, browser, screenshot, drewSomething } from './helpers.mjs';

const NOOP_EXT = 'OTT.extension({ contract: 1, transform(part, ctx) { return ctx.base; } });\n';

test('build: lib/에 브라우저 파일·model.js·config.js·기록이 생기고 Node 스크립트는 없다', () => {
  const dir = project('table');
  const r = ott('build', dir);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /lib\/를 만들었어요/);
  const files = filesUnder(path.join(dir, 'lib')).sort();
  assert.deepEqual(files, ['config.js', 'engine.js', 'index.html', 'model.js', 'ott-build.json', 'screen.css', 'screen.js', 'three.min.js', 'viewer.js']);
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, 'lib', f), 'utf8');
    assert.doesNotMatch(text, /^#!|\bimport\s.*\bfrom\s+['"]|require\(['"]node:/m, `${f}에 Node 스크립트 흔적`);
  }
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  assert.deepEqual(runScript(path.join(dir, 'lib', 'config.js')).OTT_CONFIG, cfg);
});

test('build: index.html이 lib/ 안의 상대 경로만 읽는다(CDN 없음, lib/만 옮겨도 된다)', () => {
  const dir = project('table');
  ott('build', dir);
  const html = fs.readFileSync(path.join(dir, 'lib', 'index.html'), 'utf8');
  const srcs = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(srcs.length >= 5, html);
  for (const s of srcs) {
    assert.doesNotMatch(s, /^(\/|[a-z]+:)/i, `${s}는 절대 경로나 외부 주소예요`);
    assert.ok(fs.existsSync(path.join(dir, 'lib', s)), `${s}가 lib/에 없어요`);
  }
  assert.doesNotMatch(html, /type="module"|https?:\/\//);
});

test('model.js: window.OTT_MODEL을 설정하는 classic 스크립트, 파서 버전, 좌표는 소수 둘째 자리', () => {
  // 좌표를 소수 여섯째 자리까지 옮긴 OBJ(설정의 상자도 같이 옮긴다)
  const d = [0.123456, -0.004321, 0.005];
  const dir = project('table', (c) => {
    c.obj = c.obj.replace(/^v\s+(\S+)\s+(\S+)\s+(\S+)/gm, (_, x, y, z) => `v ${+x + d[0]} ${+y + d[1]} ${+z + d[2]}`);
    for (const p of Object.values(c.cfg.parts)) p.box = p.box.map((corner) => corner.map((v, a) => v + d[a]));
  });
  const r = ott('build', dir);
  assert.equal(r.status, 0, r.out);
  const text = fs.readFileSync(path.join(dir, 'lib', 'model.js'), 'utf8');
  const m = runScript(path.join(dir, 'lib', 'model.js')).OTT_MODEL;
  const record = JSON.parse(fs.readFileSync(path.join(dir, 'lib', 'ott-build.json'), 'utf8'));
  assert.ok(Number.isInteger(m.parser) && m.parser >= 1, `파서 버전 ${m.parser}`);
  assert.equal(record.parser, m.parser);
  assert.match(text, new RegExp(`파서 버전 ${m.parser}`));
  assert.equal(m.unit, 'cm');
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  assert.deepEqual(m.parts.map((p) => p.name).sort(), Object.keys(cfg.parts).sort());
  const vs = m.parts.flatMap((p) => p.vertices);
  assert.ok(vs.every((v) => Math.round(v * 100) / 100 === v), '소수 둘째 자리를 넘는 좌표');
  assert.ok(vs.some((v) => !Number.isInteger(v)), '흔든 좌표가 반올림돼 남아 있어야 해요');
  for (const p of m.parts) {
    assert.equal(p.faces.length % 3, 0);
    assert.ok(p.faces.every((i) => Number.isInteger(i) && i >= 0 && i < p.vertices.length / 3), `${p.name}: 면 인덱스 범위`);
  }
  // 파츠마다 면 수 = OBJ 그 그룹의 삼각형 수(사각형 면은 둘)
  const objTris = new Map();
  let g = '';
  for (const line of fs.readFileSync(path.join(dir, cfg.model.obj), 'utf8').split(/\r?\n/)) {
    const [k, ...rest] = line.trim().split(/\s+/);
    if (k === 'g' || k === 'o') g = rest.join(' ');
    if (k === 'f') objTris.set(g, (objTris.get(g) ?? 0) + rest.length - 2);
  }
  for (const p of m.parts) assert.equal(p.faces.length / 3, objTris.get(p.name), p.name);
});

test('build: ext/를 복사하고 설정의 확장 파일만 고정 코드 다음, 화면 스크립트 앞에 <script>로 넣는다', () => {
  const dir = project('table', (c) => {
    c.cfg.extensions = [{ file: 'ext/noop.js', parts: ['상판'] }];
    c.files['ext/noop.js'] = NOOP_EXT;
    c.files['ext/unused.js'] = NOOP_EXT;
  });
  const r = ott('build', dir);
  assert.equal(r.status, 0, r.out);
  const lib = path.join(dir, 'lib');
  for (const f of ['ext/noop.js', 'ext/unused.js']) {
    assert.equal(fs.readFileSync(path.join(lib, f), 'utf8'), fs.readFileSync(path.join(dir, f), 'utf8'), f);
  }
  const html = fs.readFileSync(path.join(lib, 'index.html'), 'utf8');
  assert.match(html, /<script src="ext\/noop\.js" charset="utf-8"><\/script>/);
  assert.doesNotMatch(html, /unused\.js/);
  const at = (s) => html.indexOf(s);
  assert.ok(at('viewer.js') < at('model.js') && at('model.js') < at('config.js') && at('config.js') < at('ext/noop.js'), html);
  assert.ok(at('ext/noop.js') < at('screen.js'), html);
});

test('build: 다시 만들면 lib/를 통째로 덮어쓴다', () => {
  const dir = project('table');
  ott('build', dir);
  fs.writeFileSync(path.join(dir, 'lib', 'stale.txt'), 'x');
  assert.equal(ott('build', dir).status, 0);
  assert.ok(!fs.existsSync(path.join(dir, 'lib', 'stale.txt')));
});

test('build: OBJ 해시가 config.json과 다르면 멈추고 ott-setup을 안내하며 lib/를 건드리지 않는다', () => {
  const dir = project('table');
  ott('build', dir);
  const before = fs.readFileSync(path.join(dir, 'lib', 'model.js'), 'utf8');
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  fs.appendFileSync(path.join(dir, cfg.model.obj), '\n# 바뀐 OBJ\n');
  const r = ott('build', dir);
  assert.equal(r.status, 1, r.out);
  assert.ok(r.lines.some((l) => l.startsWith('[오류] /model/hash:') && l.includes('ott-setup')), r.out);
  assert.match(r.out, /lib\/를 만들지 않았어요/);
  assert.equal(fs.readFileSync(path.join(dir, 'lib', 'model.js'), 'utf8'), before);
});

test('build: config.json에 OBJ 해시가 없으면 멈추고 ott-setup을 안내한다', () => {
  const dir = project('table', null, { hash: false });
  const r = ott('build', dir);
  assert.equal(r.status, 1, r.out);
  assert.ok(r.lines.some((l) => l.startsWith('[오류] /model/hash:') && l.includes('ott-setup')), r.out);
  assert.ok(!fs.existsSync(path.join(dir, 'lib')));
});

test('build: 설정 검사 오류가 있으면 lib/를 만들지 않는다', () => {
  const dir = project('table', (c) => {
    c.cfg.model.unit = 'inch';
  });
  const r = ott('build', dir);
  assert.equal(r.status, 1, r.out);
  assert.ok(!fs.existsSync(path.join(dir, 'lib')));
});

test('check: lib/에 적힌 core/ 해시와 지금 core/가 다르면 "다시 구현하세요" 알림만 낸다', () => {
  const dir = project('table');
  ott('build', dir);
  const same = ott('check', dir);
  assert.equal(same.status, 0, same.out);
  assert.doesNotMatch(same.out, /다시 구현하세요/);
  fs.appendFileSync(path.join(dir, 'core', 'viewer.js'), '\n// 고친 고정 코드\n');
  const r = ott('check', dir);
  assert.equal(r.status, 0, r.out);
  assert.ok(r.lines.some((l) => l.startsWith('[알림] lib/ott-build.json:') && l.includes('다시 구현하세요')), r.out);
  assert.match(r.out, /오류 0개/);
});

test('build: model.js가 5MB를 넘으면 알린다(막지는 않는다)', () => {
  // 상판 상자 안에 작은 삼각형을 많이 더한다(꼭짓점이 모두 다르게)
  const dir = project('table', (c) => {
    const extra = [];
    const n = c.obj.split('\n').filter((l) => /^v\s/.test(l)).length;
    const T = 110000;
    for (let t = 0; t < T; t++) {
      const x = -44 + (t % 880) / 10.01;
      const y = -29 + Math.floor(t / 880) / 2.17;
      for (let k = 0; k < 3; k++) extra.push(`v ${(x + k * 0.013).toFixed(3)} ${(y + k * 0.017).toFixed(3)} ${(68 + k * 0.011 + t * 1e-5).toFixed(5)}`);
    }
    for (let t = 0; t < T; t++) extra.push(`f ${n + 3 * t + 1} ${n + 3 * t + 2} ${n + 3 * t + 3}`);
    c.obj = c.obj.replace(/^g 상판\s*$/m, (g) => g) + '\ng 상판\n' + extra.join('\n') + '\n';
  });
  const r = ott('build', dir);
  assert.equal(r.status, 0, r.out);
  assert.ok(fs.statSync(path.join(dir, 'lib', 'model.js')).size > 5 * 1024 * 1024);
  assert.ok(r.lines.some((l) => l.startsWith('[알림] lib/model.js:') && l.includes('5MB')), r.out);
});

test('작은 model.js에는 5MB 알림이 없다', () => {
  const r = ott('build', project('table'));
  assert.doesNotMatch(r.out, /5MB/);
});

test('core/three.min.js: r187 + OrbitControls를 전역 THREE로 내는 한 파일(외부 주소·모듈 없음)', () => {
  const text = fs.readFileSync(path.join(root, 'core', 'three.min.js'), 'utf8');
  assert.doesNotMatch(text, /\bimport\s*\(|https?:\/\/(?!www\.w3\.org)/);
  const ctx = { console };
  vm.runInNewContext(text, ctx);
  assert.equal(ctx.THREE.REVISION, '187');
  assert.equal(typeof ctx.THREE.OrbitControls, 'function');
  assert.equal(typeof ctx.THREE.WebGLRenderer, 'function');
});

test('core/engine.js: 지금 engine.mjs로 만든 것이다(아니면 npm run bundle)', () => {
  const text = fs.readFileSync(path.join(root, 'core', 'engine.js'), 'utf8');
  const m = /^\/\/ engine\.mjs sha256 ([0-9a-f]{64})/.exec(text);
  assert.ok(m, '머리 주석에 engine.mjs 해시가 없어요');
  assert.equal(m[1], sha(path.join(root, 'core', 'engine.mjs')), 'engine.mjs가 바뀌었어요. npm run bundle로 engine.js를 다시 만드세요.');
  const ctx = {};
  vm.runInNewContext(text, ctx);
  assert.equal(typeof ctx.OTT_ENGINE.deform, 'function');
});

// lib/만 다른 곳으로 옮긴다
function builtLibElsewhere() {
  const dir = project('stool');
  const r = ott('build', dir);
  assert.equal(r.status, 0, r.out);
  const away = path.join(tmp('ott-away-'), 'site', 'lib');
  fs.cpSync(path.join(dir, 'lib'), away, { recursive: true });
  return away;
}

test('브라우저: file://로 연 lib/(다른 곳으로 옮긴 것)의 첫 화면이 비어 있지 않다', { skip: !browser && '헤드리스 브라우저가 없어 건너뜀' }, async () => {
  const lib = builtLibElsewhere();
  const png = await screenshot(`file:///${path.join(lib, 'index.html').split(path.sep).join('/').replace(/^\//, '')}`);
  const share = drewSomething(png);
  assert.ok(share > 0.02, `3D 영역에서 배경과 다른 화소 ${(share * 100).toFixed(1)}%`);
});

test('브라우저: allow-same-origin 없는 sandbox iframe 안에서도 첫 화면이 비어 있지 않다', { skip: !browser && '헤드리스 브라우저가 없어 건너뜀' }, async () => {
  // file:// 문서의 sandbox iframe은 Chrome이 로컬 파일을 막으므로, 실제로 올렸을 때처럼 http로 연다
  const lib = builtLibElsewhere();
  const site = path.dirname(lib);
  fs.writeFileSync(path.join(site, 'host.html'),
    '<!DOCTYPE html><html><body style="margin:0"><iframe sandbox="allow-scripts" src="lib/index.html" style="border:0;width:800px;height:600px"></iframe></body></html>');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    const file = path.join(site, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(site) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const png = await screenshot(`http://127.0.0.1:${server.address().port}/host.html`);
    const share = drewSomething(png);
    assert.ok(share > 0.02, `3D 영역에서 배경과 다른 화소 ${(share * 100).toFixed(1)}%`);
  } finally {
    server.close();
  }
});
