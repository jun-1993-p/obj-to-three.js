// review의 화면 검사. Node에서 돈다.
//  - 정적 검사(screenStatic): screen/의 파일을 읽어 약속(docs/screen.md)을 어길 수 있는 곳을 [알림]한다.
//    ott 밖의 것(고정 코드 전역·three.js), three.overlay 밖의 장면 변경, 외부 통신. 글자만 보므로 막지 않는다.
//  - 브라우저 검사(screenBrowser): 조절기(lib/)를 헤드리스 Chrome/Edge로 실제로 열어 본다. 항목마다 통과·실패·확인 못 함.
//    실패는 [오류](구현을 막음), 브라우저나 lib/가 없으면 확인 못 함이고 실패가 아니다. 아래 '브라우저 검사' 참고.
// 결과 문장의 path는 JSON 경로가 아니라 프로젝트 기준 파일 경로(screen/…)다(manifest.mjs와 같은 예외).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UNIT_MM, limits, measure } from './engine.mjs';
import { dumpDom, findBrowser, screenshot, serve } from './browser.mjs';

// 주석을 같은 길이의 공백으로 바꾼다(줄 번호를 지키려고 줄바꿈은 남긴다). 문자열 안의 //(주소)는 건드리지 않는다.
function blankJsComments(src) {
  return src.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (m, str) => (str ? m : m.replace(/[^\n]/g, ' ')));
}
const blankMarkupComments = (src, open, close) =>
  src.replace(new RegExp(`${open}[\\s\\S]*?${close}`, 'g'), (m) => m.replace(/[^\n]/g, ' '));
const lineAt = (src, i) => src.slice(0, i).split('\n').length;

// ott.three.THREE(덧그릴 때 쓰는 three.js)는 ott를 거친 것이라 알리지 않는다
const OUTSIDE = /(?<!three\s*\.\s*)\b(OTT_ENGINE|OTT_CONFIG|OTT_MODEL|THREE)\b|\bOTT\s*\.\s*(?!start\b)([A-Za-z_$][\w$]*)/g;
const SCENE = /\bthree\s*\.\s*(scene|camera)\b|\bscene\s*\.\s*(add|remove|attach|clear)\s*\(/g;
const NETWORK = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|postMessage)\b|\bimport\s*\(|\bnew\s+Worker\b|\bwindow\s*\.\s*open\s*\(/g;
const URL_IN_JS = /["'`]((?:https?:)?\/\/(?!www\.w3\.org\/)[^"'`\s]+)/g;
const URL_IN_HTML = /\b(?:src|href|action|srcset|poster|data)\s*=\s*["']?\s*((?:https?:)?\/\/[^"'\s>]+)/gi;
const URL_IN_CSS = /url\(\s*["']?\s*((?:https?:)?\/\/[^"')\s]+)|@import\s+["']((?:https?:)?\/\/[^"']+)/gi;

const FIX_OUTSIDE = 'OTT.start가 돌려준 ott 객체(state, subscribe 등)로 바꾸세요. 고정 코드를 갱신하면 깨질 수 있어요.';
const FIX_SCENE = '덧그릴 것은 ott.three.overlay에만 더하세요(장면·카메라는 고정 코드 몫이에요).';
const FIX_NETWORK = '화면은 밖과 통신하지 않아요. 값은 ott.share()·ott.submit()으로만 내보내고, 파일은 screen/ 안에 두세요.';
const network = (what) => `외부 통신(${what})을 써요. ${FIX_NETWORK}`;

// JS 글(주석을 지운 것)에서 찾은 문제 [줄 번호, 문장]. at(i)는 글 안 위치 i의 줄 번호(HTML 안 스크립트면 HTML 기준).
function jsNotes(js, at) {
  const out = [];
  for (const m of js.matchAll(OUTSIDE)) out.push([m.index, `ott 밖의 것(${m[1] ?? `OTT.${m[2]}`})을 써요. ${FIX_OUTSIDE}`]);
  for (const m of js.matchAll(SCENE)) out.push([m.index, `three.overlay 밖의 장면을 바꿀 수 있어요(${m[0].replace(/\s+/g, '')}). ${FIX_SCENE}`]);
  for (const m of js.matchAll(NETWORK)) out.push([m.index, network(m[1] ?? m[0].replace(/\s+/g, ''))]);
  for (const m of js.matchAll(URL_IN_JS)) out.push([m.index, network(m[1])]);
  return out.map(([i, msg]) => [at(i), msg]);
}

function filesIn(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesIn(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  }).sort();
}

// 결과: [{ level: '알림', path: 'screen/<파일>', msg }]. screen/이 없으면 빈 배열.
export function screenStatic(dir) {
  const screen = path.join(dir, 'screen');
  if (!fs.existsSync(screen)) return [];
  const out = [];
  for (const rel of filesIn(screen)) {
    const ext = path.extname(rel).toLowerCase();
    if (!['.js', '.html', '.htm', '.css'].includes(ext)) continue;
    const src = fs.readFileSync(path.join(screen, rel), 'utf8');
    let found = [];
    if (ext === '.js') {
      const js = blankJsComments(src);
      found = jsNotes(js, (i) => lineAt(js, i));
    } else if (ext === '.css') {
      const css = blankMarkupComments(src, '/\\*', '\\*/');
      for (const m of css.matchAll(URL_IN_CSS)) found.push([lineAt(css, m.index), network(m[1] ?? m[2])]);
    } else {
      const html = blankMarkupComments(src, '<!--', '-->');
      for (const m of html.matchAll(URL_IN_HTML)) found.push([lineAt(html, m.index), network(m[1])]);
      for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
        const start = m.index + m[0].indexOf(m[1]);
        for (const u of m[1].matchAll(URL_IN_CSS)) found.push([lineAt(html, start + u.index), network(u[1] ?? u[2])]);
      }
      // 안에 쓴 스크립트(src 없는 <script>)도 JS로 본다
      for (const m of html.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)) {
        const start = m.index + m[0].indexOf('>') + 1;
        found.push(...jsNotes(blankJsComments(m[1]), (i) => lineAt(html, start + i)));
      }
    }
    // 같은 줄·같은 문장은 한 번만
    const seen = new Set();
    for (const [line, msg] of found.sort((a, b) => a[0] - b[0])) {
      const key = `${line}|${msg}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ level: '알림', path: `screen/${rel}`, msg: `${line}번째 줄에서 ${msg}` });
    }
  }
  return out;
}

// ---- 브라우저 검사 ----
// lib/를 임시 폴더에 복사해(lib/는 건드리지 않는다) 로컬 http로 열고, 고정 코드보다 먼저 읽히는 검사 스크립트로
// 화면 오류·통로 메시지·ott 객체를 붙잡는다. 화면 파일은 그대로 쓴다(ott-review.html은 index.html에 검사 스크립트를 넣은 사본).
//  - 넓은 화면(1280×800, 단독으로 열어 통로 메시지가 자기 창에 옴): 슬라이더마다 최솟값·가운데·최댓값과 한계 너머
//    (한계는 Node 엔진이 원본 값에서 잰 것)를 ott.set·commit으로 넣고, 화면에 보이는 값(data-ott-value)과
//    통로로 나간 값이 기준과 같은지 본다. 한계 너머는 한계로 맞춰져야 한다.
//  - 360×600(그 크기의 iframe, 헤드리스 창은 폭 500보다 좁아지지 않는다): 배치만 본다.
//  - 두 크기 모두: 스크립트 오류, 고정 코드가 멈춘 안내, 3D 캔버스, 가로 넘침, 값 표시가 있고 보이는지.
//  - 스크린샷: 모든 슬라이더를 최솟값으로, 최댓값으로 둔 화면(주소 #values=)을 두 크기로 찍어 임시 폴더에 둔다.
//    깨졌는지는 AI가 보고 판정한다.

export const SCREEN_ITEMS = { show: '값 표시', values: '값·통로', narrow: '360×600', wide: '넓은 화면' };
const NARROW = [360, 600];
const WIDE = [1280, 800];
const SHOWN_TOLERANCE_MM = 0.5; // 화면은 반올림해 보여도 된다
const BEYOND = 1; // 한계 너머로 넣어 보는 거리(mm)
const STEP_MS = 80; // 점마다 통로 메시지·화면 갱신을 기다리는 시간(브라우저 가상 시간)
const BASE_BUDGET_MS = 3000; // 조절기가 뜨는 데 주는 가상 시간
const NARROW_BUDGET_MS = 4000;
// 통로 값은 lib/model.js 좌표를 소수 둘째 자리(OBJ 단위)로 반올림한 것으로 계산돼 Node 한계와 그만큼 다를 수 있다
const sentTolerance = (scale) => 0.01 + 0.01 * scale;

const EARLY = `window.__ottReview = { errors: [], sent: [], ott: null };
addEventListener('error', function (e) { window.__ottReview.errors.push(String(e.message)); });
addEventListener('message', function (e) { if (e.source === window && e.data && e.data.type) window.__ottReview.sent.push(e.data); });
`;
const HOOK = `(function () {
  var R = window.__ottReview, start = OTT.start;
  OTT.start = function () { var o = start.apply(this, arguments); R.ott = o; return o; };
})();
`;
const PROBE = `(async function () {
  var R = window.__ottReview, plan = window.__ottReviewPlan;
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var out = { errors: R.errors };
  function show(id) {
    var e = [].filter.call(document.querySelectorAll('[data-ott-value]'), function (n) { return n.getAttribute('data-ott-value') === id; })[0];
    if (!e) return { found: false };
    var r = e.getBoundingClientRect();
    return { found: true, visible: e.getClientRects().length > 0 && r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden', text: e.textContent };
  }
  function value(id) { return R.ott.state().sliders.filter(function (s) { return s.id === id; })[0].value; }
  await sleep(400);
  try {
    var c = document.querySelector('canvas'), cr = c && c.getBoundingClientRect();
    out.layout = {
      vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, canvas: c ? [cr.width, cr.height] : null,
      stopped: [].map.call(document.querySelectorAll('.ott-notice:not([data-ott-brief]):not([data-ott-hint])'), function (n) { return n.textContent; }),
      shown: plan.ids.map(function (id) { return show(id); }),
    };
    out.started = !!R.ott;
    if (plan.points && R.ott) {
      out.points = [];
      for (var i = 0; i < plan.points.length; i++) {
        var p = plan.points[i];
        var before = R.sent.length, was = value(p.id);
        R.ott.set(p.id, p.req);
        R.ott.commit();
        await sleep(${STEP_MS});
        var last = R.sent[R.sent.length - 1];
        out.points.push({ shown: show(p.id), silent: value(p.id) !== was && R.sent.length === before, sent: last && last.payload ? { itemId: last.payload.itemId, unit: last.payload.unit, value: last.payload.values[p.id] } : null });
      }
    }
  } catch (e) { out.errors.push('검사 스크립트: ' + e.message); }
  var s = btoa(unescape(encodeURIComponent(JSON.stringify(out))));
  if (parent !== window) parent.postMessage({ ottReview: s }, '*');
  else { var pre = document.createElement('pre'); pre.id = 'ott-review-out'; pre.textContent = s; document.body.appendChild(pre); }
})();
`;
const HOST_SCRIPT = `addEventListener('message', function (e) { if (e.data && e.data.ottReview) document.getElementById('ott-review-out').textContent = e.data.ottReview; });`;
const host = (src, [w, h], probe) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff">
<iframe src="${src}" style="border:0;display:block;width:${w}px;height:${h}px"></iframe>${probe ? `<pre id="ott-review-out"></pre><script>${HOST_SCRIPT}</script>` : ''}
</body></html>`;
const readOut = (html) => {
  const m = /<pre id="ott-review-out">([A-Za-z0-9+/=]+)<\/pre>/.exec(html);
  return m ? JSON.parse(Buffer.from(m[1], 'base64').toString('utf8')) : null;
};
const fmt = (v) => String(Math.round(v * 100) / 100);
const sizeName = ([w, h]) => `${w}×${h}`;

// 결과: { items: [{ name, status: 통과|실패|확인 못 함, why? }], findings, shots: [{ label, file }], noBrowser? }
// noBrowser: 쓸 브라우저가 없어 모두 확인 못 함이면 true
// ctx: { config, model, exts, configOk }
export async function screenBrowser(dir, { config, model, exts = {}, configOk }) {
  const findings = [];
  const shots = [];
  const all = Object.values(SCREEN_ITEMS);
  const cannot = (why, noBrowser = false) => ({ items: all.map((name) => ({ name, status: '확인 못 함', why })), findings, shots, noBrowser });
  const lib = path.join(dir, 'lib');
  if (!fs.existsSync(path.join(lib, 'index.html'))) {
    findings.push({ level: '알림', path: 'lib/', msg: '조절기(lib/)가 없어 화면 검사를 못 했어요(확인 못 함). ott-build로 만든 뒤 다시 리뷰하세요.' });
    return cannot('lib/가 없어요');
  }
  if (!configOk) return cannot('설정 검사 오류가 있어요');
  const browser = findBrowser();
  if (!browser) {
    findings.push({ level: '알림', path: 'screen/', msg: '헤드리스로 쓸 브라우저(Chrome/Edge)가 없어 화면 검사와 스크린샷을 못 했어요(확인 못 함, 실패가 아니에요). 보려면 Chrome이나 Edge를 깔거나 OTT_BROWSER에 경로를 적으세요.' });
    return cannot('브라우저가 없어요', true);
  }
  findings.push(...staleLib(dir));

  const index = fs.readFileSync(path.join(lib, 'index.html'), 'utf8');
  const viewerTag = /<script src="viewer\.js"[^>]*><\/script>/.exec(index);
  const firstTag = index.indexOf('<script src="three.min.js"');
  if (!viewerTag || firstTag < 0) {
    findings.push({ level: '알림', path: 'lib/index.html', msg: '고정 코드 <script>가 없어 화면 검사를 못 했어요(확인 못 함). ott-build로 다시 만드세요.' });
    return cannot('lib/index.html에 고정 코드 <script>가 없어요');
  }

  const ids = Object.keys(config.sliders ?? {});
  // 값·통로 점검의 점: [{ id, req, want, name }](want가 null이면 원래 값으로 돌리는 것)
  let points = null;
  let noValues = null;
  const scale = UNIT_MM[config.model?.unit];
  if (!ids.length) noValues = '슬라이더가 없어요';
  else if (scale === undefined) noValues = '단위가 미정이에요';
  else {
    try {
      const lim = limits(config, model, {}, exts);
      points = ids.flatMap((id) => {
        const { min, max } = lim[id];
        return [
          { id, req: min, want: min, name: '최솟값' },
          { id, req: (min + max) / 2, want: (min + max) / 2, name: '가운데' },
          { id, req: max, want: max, name: '최댓값' },
          { id, req: min - BEYOND, want: min, name: '최솟값 너머' },
          { id, req: max + BEYOND, want: max, name: '최댓값 너머' },
          { id, req: measure(config, config.sliders[id].measure), want: null },
        ];
      });
    } catch (e) {
      noValues = `한계를 계산할 수 없어요(${e.message})`;
    }
  }

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-review-'));
  const shotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-review-shots-'));
  let site = null;
  try {
    site = await serve(work);
    fs.cpSync(lib, path.join(work, 'lib'), { recursive: true });
    const plan = (withPoints) => `<script>window.__ottReviewPlan = ${JSON.stringify({ ids, points: withPoints ? points : null })};</script>`;
    const probed = (withPoints) => {
      let html = index.replace(viewerTag[0], (t) => `${t}\n<script>${HOOK}</script>`);
      html = html.slice(0, firstTag) + `<script>${EARLY}</script>\n` + html.slice(firstTag);
      const tail = `${plan(withPoints)}\n<script>${PROBE}</script>\n`;
      return html.includes('</body>') ? html.replace(/<\/body>(?![\s\S]*<\/body>)/, () => `${tail}</body>`) : html + tail;
    };
    fs.writeFileSync(path.join(work, 'lib', 'ott-review-wide.html'), probed(true));
    fs.writeFileSync(path.join(work, 'lib', 'ott-review-narrow.html'), probed(false));
    fs.writeFileSync(path.join(work, 'narrow.html'), host(`lib/ott-review-narrow.html#origin=${site.origin}`, NARROW, true));

    const budget = BASE_BUDGET_MS + (points?.length ?? 0) * STEP_MS * 2;
    const wideHtml = await dumpDom(browser, `${site.origin}/lib/ott-review-wide.html`, { size: WIDE, budget });
    const narrowHtml = await dumpDom(browser, `${site.origin}/narrow.html`, { size: [Math.max(NARROW[0], 500), NARROW[1] + 40], budget: NARROW_BUDGET_MS });
    if (!wideHtml && !narrowHtml) return cannot('브라우저를 띄우지 못했어요');

    // 스크린샷: 모든 슬라이더를 최솟값·최댓값으로
    if (points) {
      const at = (name) => Object.fromEntries(points.filter((p) => p.name === name).map((p) => [p.id, p.want]));
      const jobs = [];
      for (const [end, name] of [['min', '최솟값'], ['max', '최댓값']]) {
        const hash = `values=${encodeURIComponent(JSON.stringify(at(name)))}`;
        fs.writeFileSync(path.join(work, `shot-${end}.html`), host(`lib/index.html#origin=${site.origin}&${hash}`, NARROW, false));
        const narrowFile = path.join(shotDir, `${end}-${NARROW.join('x')}.png`);
        const wideFile = path.join(shotDir, `${end}-${WIDE.join('x')}.png`);
        jobs.push(screenshot(browser, `${site.origin}/shot-${end}.html`, narrowFile, { size: [Math.max(NARROW[0], 500), NARROW[1]] })
          .then((ok) => ok && shots.push({ label: `${name} ${sizeName(NARROW)}(왼쪽 ${NARROW[0]}px)`, file: narrowFile })));
        jobs.push(screenshot(browser, `${site.origin}/lib/index.html#${hash}`, wideFile, { size: WIDE })
          .then((ok) => ok && shots.push({ label: `${name} ${sizeName(WIDE)}`, file: wideFile })));
      }
      await Promise.all(jobs);
      shots.sort((a, b) => a.file.localeCompare(b.file));
    }

    const wide = readOut(wideHtml);
    const narrow = readOut(narrowHtml);
    const items = [];
    const judge = (item, list) => {
      items.push({ name: item, status: list.length ? '실패' : '통과' });
      for (const f of list) findings.push({ level: '오류', path: f.path ?? 'screen/', msg: f.msg });
    };
    const stuck = (size) => [{ msg: `${sizeName(size)}에서 화면이 끝까지 돌지 않았어요(멈추거나 너무 오래 걸려요). 화면 스크립트를 고치세요.` }];

    // 배치
    for (const [item, size, res] of [[SCREEN_ITEMS.narrow, NARROW, narrow], [SCREEN_ITEMS.wide, WIDE, wide]]) {
      judge(item, res?.layout ? layoutProblems(res, size) : stuck(size));
    }
    // 값 표시
    const show = [];
    for (const [size, res] of [[NARROW, narrow], [WIDE, wide]]) {
      if (!res?.layout) continue;
      res.layout.shown.forEach((s, i) => {
        const id = ids[i];
        if (!s.found) show.push({ msg: `${sizeName(size)}에서 슬라이더 '${id}'의 값 표시(data-ott-value="${id}")가 없어요. 값을 보여 주는 곳에 붙이세요.` });
        else if (!s.visible) show.push({ msg: `${sizeName(size)}에서 슬라이더 '${id}'의 값 표시(data-ott-value="${id}")가 보이지 않아요. 그 크기에서도 보이게 하세요.` });
      });
    }
    if (!narrow?.layout && !wide?.layout) items.push({ name: SCREEN_ITEMS.show, status: '실패', why: '화면이 끝까지 돌지 않았어요' });
    else judge(SCREEN_ITEMS.show, dedupe(show));
    // 값·통로
    if (noValues) items.push({ name: SCREEN_ITEMS.values, status: '확인 못 함', why: noValues });
    else if (!wide?.points) {
      judge(SCREEN_ITEMS.values, wide?.layout && !wide.started
        ? [{ msg: '화면이 OTT.start로 조절기를 시작하지 않아 값을 넣어 볼 수 없어요. 화면 스크립트를 고치세요.' }]
        : stuck(WIDE));
    } else judge(SCREEN_ITEMS.values, valueProblems(config, points, wide.points, sentTolerance(scale)));

    const order = all.map((name) => items.find((it) => it.name === name));
    return { items: order, findings, shots };
  } finally {
    await site?.close();
    try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 3 }); } catch {}
  }
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((f) => !seen.has(f.msg) && seen.add(f.msg));
}

function layoutProblems(res, size) {
  const at = sizeName(size);
  const out = [];
  for (const e of [...new Set(res.errors)]) out.push({ msg: `${at}에서 스크립트 오류가 나요(${e}). 화면 스크립트를 고치세요.` });
  for (const t of res.layout.stopped) out.push({ msg: `${at}에서 고정 코드가 멈췄어요(${t.trim()}). 안내대로 화면 파일을 고치세요.` });
  const c = res.layout.canvas;
  if (!c || c[0] < 50 || c[1] < 50) out.push({ msg: `${at}에서 3D가 보이지 않아요(캔버스 ${c ? `${Math.round(c[0])}×${Math.round(c[1])}px` : '없음'}). view 요소에 크기를 주세요.` });
  if (res.layout.sw > res.layout.vw + 1) out.push({ msg: `${at}에서 가로로 넘쳐 스크롤이 생겨요(문서 폭 ${res.layout.sw}px). 그 폭에 맞게 배치를 고치세요.` });
  return out;
}

const shownNumber = (text) => {
  const m = /-?\d[\d,]*(?:\.\d+)?/.exec(text ?? '');
  return m ? Number(m[0].replace(/,/g, '')) : null;
};

function valueProblems(config, points, got, sentTolerance) {
  const out = [];
  points.forEach((p, i) => {
    if (p.want === null) return;
    const r = got[i];
    const where = `슬라이더 '${p.id}' ${p.name}(${fmt(p.req)}mm를 넣음)에서`;
    if (r.shown.found) {
      const n = shownNumber(r.shown.text);
      if (n === null || Math.abs(n - p.want) > SHOWN_TOLERANCE_MM) {
        out.push({ msg: `${where} 화면에 '${String(r.shown.text).trim()}'가 보여요(${fmt(p.want)}여야 해요). data-ott-value 표시가 ott.state()의 값을 따르게 고치세요.` });
      }
    }
    const lib = 'lib/';
    const restore = 'core/를 ott-setup의 원본으로 복원하고 ott-build로 다시 만드세요.';
    // 값이 바뀌었는데 이 점에서 나간 메시지가 없으면 앞 메시지를 이 점의 값으로 보지 않는다
    if (!r.sent || r.silent) out.push({ path: lib, msg: `${where} 통로로 나간 메시지가 없어요. ${restore}` });
    else {
      if (!(Math.abs(r.sent.value - p.want) <= sentTolerance)) out.push({ path: lib, msg: `${where} 통로로 보낸 값이 ${r.sent.value}인데 ${fmt(p.want)}여야 해요. ${restore}` });
      if (r.sent.itemId !== config.item?.id) out.push({ path: lib, msg: `통로로 보낸 itemId가 ${r.sent.itemId}인데 ${config.item?.id}여야 해요. ${restore}` });
      // 값의 단위는 mm다(단위 미정이면 값·통로 점검을 하지 않는다)
      if (r.sent.unit !== 'mm') out.push({ path: lib, msg: `통로로 보낸 unit이 ${r.sent.unit}인데 mm여야 해요. ${restore}` });
    }
  });
  return dedupe(out);
}

// screen/의 파일이 lib/에 복사된 것과 다르면(화면을 고친 뒤 다시 만들지 않음) 알린다. index.html은 조립돼 달라서 뺀다.
function staleLib(dir) {
  const screen = path.join(dir, 'screen');
  if (!fs.existsSync(screen)) return [];
  const changed = filesIn(screen).filter((rel) => {
    if (rel === 'index.html') return false;
    const built = path.join(dir, 'lib', rel);
    return !fs.existsSync(built) || !fs.readFileSync(built).equals(fs.readFileSync(path.join(screen, rel)));
  });
  return changed.length
    ? [{ level: '알림', path: 'screen/', msg: `lib/를 만든 뒤 화면 파일이 바뀌었어요(${changed.join(', ')}). 화면 검사는 lib/의 옛 화면으로 했어요. ott-build로 다시 만든 뒤 리뷰하세요.` }]
    : [];
}
