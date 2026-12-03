// 헤드리스 Chrome/Edge(있을 때만). Node 내장 모듈만 쓴다. review의 화면 검사와 시험이 함께 쓴다.
// CI(GPU 없음)에서는 WebGL 2를 소프트웨어(SwiftShader)로 그린다. 최근 Chrome은 그러려면 --enable-unsafe-swiftshader가 필요하다.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

// OTT_BROWSER가 있으면 그 경로만 본다(없는 경로면 브라우저가 없는 것으로 본다).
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

const TIMEOUT_MS = 60000;

// 브라우저를 한 번 띄워 끝날 때까지 기다린다. 결과 { stdout }. 쓴 프로필 폴더는 지운다.
function run(browser, args, { size: [w, h], budget }) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-profile-'));
  return new Promise((resolve) => {
    const p = spawn(browser, [
      '--headless=new', '--enable-unsafe-swiftshader', `--user-data-dir=${profile}`, '--no-first-run', `--window-size=${w},${h}`,
      '--allow-file-access-from-files', `--virtual-time-budget=${budget}`, ...args,
    ], { stdio: ['ignore', 'pipe', 'ignore'] });
    let stdout = '';
    p.stdout.on('data', (d) => { stdout += d; });
    const timer = setTimeout(() => p.kill(), TIMEOUT_MS);
    const done = () => {
      clearTimeout(timer);
      // 브라우저가 프로필을 늦게 놓을 수 있어 지우기 실패는 넘긴다(임시 폴더)
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch {}
      resolve({ stdout });
    };
    p.on('exit', done);
    p.on('error', done);
  });
}

// 스크립트가 끝난 뒤의 DOM(--dump-dom). 못 읽으면 ''. size는 창 [폭, 높이](헤드리스 창은 폭 500보다 좁아지지 않는다).
export async function dumpDom(browser, url, { size = [1280, 800], budget = 6000 } = {}) {
  return (await run(browser, ['--dump-dom', url], { size, budget })).stdout;
}

// 스크린샷을 file에 쓴다. 찍었으면 true.
export async function screenshot(browser, url, file, { size = [800, 600], budget = 4000 } = {}) {
  await run(browser, [`--screenshot=${file}`, url], { size, budget });
  return fs.existsSync(file);
}

// 폴더 하나를 로컬 http로 낸다(실제로 올렸을 때처럼 origin이 생긴다). 돌려준 close()로 닫는다.
export async function serve(dir) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
  const root = path.resolve(dir);
  const server = http.createServer((req, res) => {
    const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[path.extname(file).toLowerCase()] ?? 'application/octet-stream' }).end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}
