// 시험 공용 도우미: 임시 프로젝트 만들기, 진입점 실행, classic 스크립트 읽기, 헤드리스 브라우저(있을 때만).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as core from '../core/browser.mjs';
import { planHash } from '../core/plan-gate.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const fixtures = path.join(root, 'tests', 'fixtures');
export const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');
export const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), name));
// 전역 기본값 폴더(~/.ott, ADR-0003)는 시험마다 빈 임시 폴더로 바꾼다: 개발자의 홈 폴더를 읽거나 쓰지 않게.
// 전역 파일이 필요한 시험은 ottHome(files)로 만든 폴더를 env.OTT_HOME으로 넘긴다.
process.env.OTT_HOME = tmp('ott-home-');
export function ottHome(files = {}) {
  const home = tmp('ott-home-');
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(home, rel)), { recursive: true });
    fs.writeFileSync(path.join(home, rel), text);
  }
  return home;
}

// fixture + core/ 복사, edit({ cfg, obj, files }) 적용, 그 뒤의 OBJ로 model.hash를 적는다(hash: false면 안 적는다)
export function project(fixture, edit, { hash = true } = {}) {
  const dir = tmp('ott-build-');
  fs.cpSync(path.join(fixtures, fixture), dir, { recursive: true });
  fs.cpSync(path.join(root, 'core'), path.join(dir, 'core'), { recursive: true });
  const cfgPath = path.join(dir, 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const objPath = path.join(dir, cfg.model.obj);
  const ctx = { cfg, obj: fs.readFileSync(objPath, 'utf8'), files: {} };
  edit?.(ctx);
  fs.writeFileSync(objPath, ctx.obj);
  for (const [rel, text] of Object.entries(ctx.files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  if (hash) ctx.cfg.model.hash = sha(objPath);
  fs.writeFileSync(cfgPath, JSON.stringify(ctx.cfg, null, 2));
  return dir;
}

// ott-plan의 완료 관문(finish)을 통과한 것처럼: 미정을 지우고 계획 몫 해시를 plan.done에 적는다.
// 관문의 질문 내용은 plan 시험이 따로 본다. 여기서는 그 뒤 단계 시험의 출발점만 만든다.
export function planDone(cfg) {
  for (const [p, m] of Object.entries(cfg.marks ?? {})) if (m?.open !== undefined) delete cfg.marks[p];
  cfg.plan = { ...(cfg.plan ?? {}), done: planHash(cfg) };
}

// 프로젝트 안의 core/ott.mjs로 돌린다(사용자가 하는 그대로)
export const ott = (cmd, dir, env = {}) => {
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), cmd, dir], { encoding: 'utf8', env: { ...process.env, ...env } });
  const lines = r.stdout.split('\n').filter(Boolean);
  return { status: r.status, lines, out: r.stdout + r.stderr };
};

export function filesUnder(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesUnder(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  });
}

// classic 스크립트를 window 하나만 있는 문맥에서 돌려 그 window를 이 문맥의 값으로 돌려준다
export function runScript(file) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx);
  return JSON.parse(JSON.stringify(ctx.window));
}

// ---- 헤드리스 브라우저(있을 때만) ----

// 브라우저 찾기는 review 화면 검사와 같은 것을 쓴다(OTT_BROWSER로 경로 지정, 없는 경로면 브라우저 없음)
export const browser = core.findBrowser();

export async function screenshot(url, [w, h] = [800, 600]) {
  const out = path.join(tmp('ott-shot-'), 'shot.png');
  if (!(await core.screenshot(browser, url, out, { size: [w, h] }))) throw new Error('스크린샷을 못 찍었어요');
  return fs.readFileSync(out);
}

// 8비트 RGB/RGBA, 비인터레이스 PNG만 읽는다(Chrome 스크린샷). 결과 { width, height, px(x, y) → [r,g,b] }
export function readPng(buf) {
  let pos = 8, width, height, bpp;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      assert.equal(data[8], 8, '8비트 PNG만 읽어요');
      bpp = { 2: 3, 6: 4 }[data[9]];
      assert.ok(bpp && data[12] === 0, 'RGB/RGBA 비인터레이스 PNG만 읽어요');
    } else if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const img = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const cur = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? img[y * stride + x - bpp] : 0;
      const b = y ? img[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y ? img[(y - 1) * stride + x - bpp] : 0;
      const pr = () => {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      };
      img[y * stride + x] = (cur + [0, a, b, (a + b) >> 1, f === 4 ? pr() : 0][f]) & 255;
    }
  }
  return { width, height, px: (x, y) => [...img.subarray(y * stride + x * bpp, y * stride + x * bpp + 3)] };
}

// 3D가 그려졌는가: 화면 위쪽 2/3(3D 영역)에서 왼쪽 위 구석(배경)과 뚜렷이 다른 화소가 2% 넘는다
export function drewSomething(png) {
  const { width, height, px } = readPng(png);
  const bg = px(2, 2);
  let differ = 0, total = 0;
  for (let y = 0; y < (height * 2) / 3; y += 2) {
    for (let x = 0; x < width; x += 2) {
      total++;
      if (px(x, y).some((v, i) => Math.abs(v - bg[i]) > 24)) differ++;
    }
  }
  return differ / total;
}


// 브라우저로 열어 스크립트가 끝난 뒤의 DOM을 돌려준다(--dump-dom). 창 크기는 [폭, 높이].
export async function dumpDom(url, [w, h] = [1280, 800], budget = 6000) {
  const out = await core.dumpDom(browser, url, { size: [w, h], budget });
  if (!out) throw new Error('DOM을 못 읽었어요');
  return out;
}

export const fileUrl = (file) => `file:///${file.split(path.sep).join('/').replace(/^\//, '')}`;

// 폴더 하나를 로컬 http로 낸다(실제로 올렸을 때처럼 origin이 생긴다). 돌려준 close()로 닫는다.
export const serve = core.serve;

// ---- 브라우저 프로브 ----
// lib/를 만든 프로젝트에 시험용 스크립트를 넣고 연다. 프로브는 화면을 사람처럼 조작하고(입력·클릭) 결과 out을 돌려준다.
// - probe-early.js(고정 코드보다 먼저): 자기 창이 자기에게 보낸 통로 메시지를 out.self에, console.warn을 out.warn에 모은다.
// - probe.js(</body> 앞): 본문(body)을 돌린다.
// mode 'iframe'(기본): 부모 페이지 host.html이 정해진 크기의 iframe으로 열고, 부모가 받은 통로 메시지를 out.host에 담는다.
//   부모는 ready를 받으면 iframe에 값을 바꾸라는 메시지를 한 번 보낸다(조절기는 받지 않아야 한다).
// mode 'self': lib/index.html을 바로 연다(parent === window). 결과는 그 문서에 적는다.
// hash는 lib/index.html 주소 뒤에 붙는다. serve: true면 file:// 대신 로컬 http로 열고, hash의 {ORIGIN}을 그 origin으로 바꾼다.
// 헤드리스 창은 폭이 500보다 좁아지지 않으므로 360×600은 iframe 크기로 맞춘다.
const PROBE_EARLY = `(function () {
  window.__ottSelf = []; window.__ottWarn = [];
  addEventListener('message', function (e) { if (e.source === window && e.data && e.data.type) window.__ottSelf.push(e.data); });
  var w = console.warn;
  console.warn = function () { window.__ottWarn.push([].slice.call(arguments).join(' ')); return w.apply(console, arguments); };
})();
`;
const PROBE_HEAD = `(async function () {
  var out = { errors: [] };
  window.addEventListener('error', function (e) { out.errors.push(String(e.message)); });
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var q = function (s) { return document.querySelector(s); };
  var rect = function (el) { var r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  var val = function (id) { var e = q('[data-ott-value="' + id + '"]'); return e ? e.textContent : null; };
  var why = function (id) { return q('#ott-slider-' + id).closest('.slider').querySelector('.why').textContent; };
  var dims = function () {
    return [].slice.call(document.querySelectorAll('.ott-dim')).filter(function (e) { return !e.hidden; })
      .map(function (e) { return { id: e.getAttribute('data-ott-dim'), text: e.textContent, active: e.hasAttribute('data-active'), r: rect(e) }; });
  };
  var drag = async function (id, v) {
    var r = q('#ott-slider-' + id);
    r.focus();
    r.value = String(v);
    r.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(150);
    r.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(50);
  };
  var press = async function (label) { q('#menu [aria-label="' + label + '"]').click(); await sleep(150); };
  await sleep(300);
  try {
`;
const PROBE_TAIL = `
  } catch (e) { out.errors.push('probe: ' + e.message); }
  await sleep(100);
  out.self = window.__ottSelf;
  out.warn = window.__ottWarn;
  var s = btoa(unescape(encodeURIComponent(JSON.stringify(out))));
  if (parent !== window) parent.postMessage({ probe: s }, '*');
  else { var pre = document.createElement('pre'); pre.id = 'out'; pre.textContent = s; document.body.appendChild(pre); }
})();
`;
const HOST_SCRIPT = `var msgs = [], told = false;
addEventListener('message', function (e) {
  var d = e.data || {};
  if (d.probe) {
    document.getElementById('out').textContent = d.probe;
    document.getElementById('msgs').textContent = btoa(unescape(encodeURIComponent(JSON.stringify(msgs))));
    return;
  }
  msgs.push({ origin: e.origin, data: d });
  if (d.type === 'ready' && !told) {
    told = true;
    document.querySelector('iframe').contentWindow.postMessage({ type: 'set', version: 1, payload: { values: { width: 600 }, finish: null } }, '*');
  }
});`;

const b64json = (s) => JSON.parse(Buffer.from(s, 'base64').toString('utf8'));

export async function runProbe(dir, body, { size: [w, h] = [1280, 800], budget = 6000, hash = '', mode = 'iframe', serve: overHttp = false } = {}) {
  const lib = path.join(dir, 'lib');
  fs.writeFileSync(path.join(lib, 'probe-early.js'), PROBE_EARLY);
  fs.writeFileSync(path.join(lib, 'probe.js'), PROBE_HEAD + body + PROBE_TAIL);
  const index = path.join(lib, 'index.html');
  fs.writeFileSync(index, fs.readFileSync(index, 'utf8')
    .replace('<script src=', '<script src="probe-early.js"></script>\n<script src=')
    .replace('</body>', '<script src="probe.js"></script>\n</body>'));
  fs.writeFileSync(path.join(dir, 'host.html'), `<!DOCTYPE html><html><body style="margin:0">
<iframe src="lib/index.html${hash}" style="border:0;display:block;width:${w}px;height:${h}px"></iframe><pre id="out"></pre><pre id="msgs"></pre>
<script>${HOST_SCRIPT}</script>
</body></html>`);
  const site = overHttp ? await serve(dir) : null;
  try {
    const at = (rel) => (site ? `${site.origin}/${rel}` : fileUrl(path.join(dir, rel)));
    const page = mode === 'self' ? at('lib/index.html') + hash.replaceAll('{ORIGIN}', site?.origin ?? '') : at('host.html');
    if (site) fs.writeFileSync(path.join(dir, 'host.html'), fs.readFileSync(path.join(dir, 'host.html'), 'utf8').replaceAll('{ORIGIN}', site.origin));
    const html = await dumpDom(page, mode === 'self' ? [w, h] : [Math.max(w, 500), h + 40], budget);
    const m = /<pre id="out">([A-Za-z0-9+/=]*)<\/pre>/.exec(html);
    assert.ok(m && m[1], '프로브 결과가 없어요(페이지가 멈췄을 수 있어요)');
    const out = b64json(m[1]);
    if (site) out.origin = site.origin;
    const host = /<pre id="msgs">([A-Za-z0-9+/=]*)<\/pre>/.exec(html);
    if (mode !== 'self') out.host = host && host[1] ? b64json(host[1]) : [];
    return out;
  } finally {
    site?.close();
  }
}

// ---- 스킬 흐름 ----

// 프로젝트에 복사 설치한 스킬의 스크립트를 사용자가 하듯 돌린다(브라우저는 일부러 없앤다)
export const NO_BROWSER = path.join(root, 'tests', 'no-such-browser.exe');
export const skillsIn = (dir) => path.join(dir, '.claude', 'skills');
export function runSkill(dir, name, script, args, env = {}) {
  const r = spawnSync(process.execPath, [path.join(skillsIn(dir), name, 'scripts', script), ...args], {
    encoding: 'utf8', cwd: dir, env: { ...process.env, OTT_BROWSER: NO_BROWSER, ...env },
  });
  return { status: r.status, out: r.stdout + r.stderr };
}
// spec.md 작업 목록의 줄들
export const workItems = (dir) => fs.readFileSync(path.join(dir, 'spec.md'), 'utf8')
  .split('## 10. 작업 목록')[1].split('## 11.')[0].split('\n').filter((l) => /^- \[[ x]\] /.test(l));

// ott-build까지 마친 기본 탁자 프로젝트(리뷰 전). skills: 설치할 스킬
export async function builtProject(skills = ['ott-setup', 'ott-spec', 'ott-build', 'ott-review']) {
  const { writeManifest } = await import('../core/manifest.mjs');
  const dir = project('sized-table', ({ cfg }) => {
    cfg.instruction = '지시대로 조절';
    cfg.layout = { from: 'skill', changes: [] };
    planDone(cfg);
  });
  writeManifest(path.join(dir, 'core'));
  for (const s of skills) fs.cpSync(path.join(root, 'skills', s), path.join(skillsIn(dir), s), { recursive: true });
  fs.writeFileSync(path.join(dir, 'p.json'), '{}');
  assert.equal(runSkill(dir, 'ott-spec', 'spec.mjs', ['write', dir, 'p.json']).status, 0);
  assert.equal(runSkill(dir, 'ott-build', 'build.mjs', ['start', dir]).status, 0);
  const n = workItems(dir).length;
  for (let k = 1; k < n; k++) assert.equal(runSkill(dir, 'ott-build', 'build.mjs', ['tick', dir, String(k)]).status, 0);
  assert.equal(ott('build', dir).status, 0);
  assert.equal(runSkill(dir, 'ott-build', 'build.mjs', ['tick', dir, String(n)]).status, 0);
  return dir;
}

// ott-review까지 통과한 프로젝트
export async function reviewedProject(skills) {
  const dir = await builtProject(skills);
  for (const cmd of ['start', 'run', 'finish']) assert.equal(runSkill(dir, 'ott-review', 'review.mjs', [cmd, dir]).status, 0, cmd);
  return dir;
}
