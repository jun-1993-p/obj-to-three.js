// 시험 공용 도우미: 임시 프로젝트 만들기, 진입점 실행, classic 스크립트 읽기, 헤드리스 브라우저(있을 때만).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const fixtures = path.join(root, 'tests', 'fixtures');
export const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');
export const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), name));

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

// 프로젝트 안의 core/ott.mjs로 돌린다(사용자가 하는 그대로)
export const ott = (cmd, dir) => {
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), cmd, dir], { encoding: 'utf8' });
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

// CI(GPU 없음)에서는 WebGL 2를 소프트웨어(SwiftShader)로 그린다. 최근 Chrome은 그러려면 --enable-unsafe-swiftshader가 필요하다.
export function findBrowser() {
  const env = process.env.OTT_BROWSER;
  const candidates = env ? [env] : process.platform === 'win32'
    ? [
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
      ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}
export const browser = findBrowser();

export function screenshot(url, [w, h] = [800, 600]) {
  const out = path.join(tmp('ott-shot-'), 'shot.png');
  return new Promise((resolve, reject) => {
    const p = spawn(browser, [
      '--headless=new', '--enable-unsafe-swiftshader', `--user-data-dir=${tmp('ott-profile-')}`, '--no-first-run', `--window-size=${w},${h}`,
      '--virtual-time-budget=4000', `--screenshot=${out}`, url,
    ], { stdio: 'ignore' });
    const timer = setTimeout(() => p.kill(), 60000);
    p.on('exit', () => {
      clearTimeout(timer);
      fs.existsSync(out) ? resolve(fs.readFileSync(out)) : reject(new Error('스크린샷을 못 찍었어요'));
    });
  });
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
export function dumpDom(url, [w, h] = [1280, 800], budget = 6000) {
  return new Promise((resolve, reject) => {
    const p = spawn(browser, [
      '--headless=new', '--enable-unsafe-swiftshader', `--user-data-dir=${tmp('ott-profile-')}`, '--no-first-run', `--window-size=${w},${h}`,
      '--allow-file-access-from-files', `--virtual-time-budget=${budget}`, '--dump-dom', url,
    ], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    const timer = setTimeout(() => p.kill(), 60000);
    p.on('exit', () => {
      clearTimeout(timer);
      out ? resolve(out) : reject(new Error('DOM을 못 읽었어요'));
    });
  });
}

export const fileUrl = (file) => `file:///${file.split(path.sep).join('/').replace(/^\//, '')}`;
