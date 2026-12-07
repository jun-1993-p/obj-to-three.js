// 붙이기 마법사(node core/ott.mjs embed). 사람 몫 4단계만 묻는다: 올린 주소 → 받는 쪽 origin → 테마 → 붙인 결과 눈 확인.
// 단계마다 확인 관문(y/n)이 있고, 확인한 뒤에만 다음 단계로 간다. 붙일 HTML을 읽고 위치를 찾는 일은 ott-embed의 AI가
// 하고, 이 마법사는 AI가 넘긴 위치(--html, --line)에 정해진 코드만 넣는다. 설계: docs/adr/0003, docs/channel.md.
//
// - 시작 검사: 리뷰 통과 표시(lib/ott-build.json의 review)·작업 목록·lib/가 지금 것인지. 아니면 ott-review를 안내하고 멈춘다.
// - 직접 고치는 것은 로컬 .html/.htm 파일에 위치(--line)를 받았거나 표시 주석이 이미 있을 때뿐이다. 처음 고칠 때 원본을
//   <파일>.bak로 한 번 남기고, <!-- ott-embed:start --> ~ <!-- ott-embed:end --> 사이만 바꾼다(없으면 새로 붙인다).
//   URL이거나 템플릿 파일이거나 위치가 없으면 코드 조각만 보여 준다.
// - 전역 기본값 ~/.ott/defaults.json: { theme, accent, sites: [{ url, origin, used }] }(최근 5개, 같은 origin은 합침).
//   마법사가 끝까지 확인됐을 때만 쓴다. 없거나 깨졌으면 빈 기본값으로 진행한다. origin은 저장돼 있어도 미리 채우지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { ottHome } from './home.mjs';
import { readWorkList } from './spec.mjs';
import { BUILD_RECORD, reviewMarkProblem } from './lib.mjs';
import { libProblems } from './work.mjs';

const START = '<!-- ott-embed:start -->';
const END = '<!-- ott-embed:end -->';
const MAX_SITES = 5;
const THEMES = ['light', 'dark'];
const ACCENT = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const HTML_FILE = /\.html?$/i;

// ---- 값 다루기 ----

// http(s) 주소이고 #·계정이 없으면 URL, 아니면 null
function plainHttpUrl(v) {
  const text = String(v ?? '').trim();
  let u;
  try {
    u = new URL(text);
  } catch {
    return null;
  }
  return /^https?:$/.test(u.protocol) && !u.username && !u.password && !text.includes('#') ? u : null;
}

// 받는 쪽 origin 하나(http(s)://host[:port])를 정규화한다. 경로·질의가 붙었거나 '*'이면 null.
// 조절기(core/viewer.js의 originOf)와 같은 판정이다: 여기서 받은 값을 조절기가 거절하면 안 된다.
function originOf(v) {
  const u = plainHttpUrl(v);
  return u && u.pathname === '/' && !u.search ? u.origin : null;
}

// 조절기를 올린 주소(lib/index.html 또는 lib/ 폴더). 정규화한 주소 또는 null.
const libUrlOf = (v) => plainHttpUrl(v)?.href ?? null;

const normAccent = (v) => {
  const t = String(v ?? '').trim();
  return ACCENT.test(t) ? `#${t.replace(/^#/, '').toLowerCase()}` : null;
};

// ---- 전역 기본값 ----

const defaultsFile = () => path.join(ottHome(), 'defaults.json');

// 결과: { defaults: { theme?, accent?, sites: [] }, notice: 문장 | null }. 깨진 값은 버리고 빈 기본값으로 진행한다.
function readDefaults() {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(defaultsFile(), 'utf8'));
  } catch (e) {
    const notice = e.code === 'ENOENT' ? null : `전역 기본값(${defaultsFile()})을 읽을 수 없어 빈 기본값으로 진행해요.`;
    return { defaults: { sites: [] }, notice };
  }
  const out = { sites: [] };
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    if (THEMES.includes(raw.theme)) out.theme = raw.theme;
    if (normAccent(raw.accent)) out.accent = normAccent(raw.accent);
    for (const s of Array.isArray(raw.sites) ? raw.sites : []) {
      const url = libUrlOf(s?.url);
      const origin = originOf(s?.origin);
      if (url && origin && !out.sites.some((o) => o.origin === origin)) out.sites.push({ url, origin, used: String(s.used ?? '') });
    }
    out.sites = out.sites.slice(0, MAX_SITES);
  }
  return { defaults: out, notice: null };
}

// 새 site를 맨 앞에 두고 같은 origin은 합쳐 최근 MAX_SITES개만 남긴다
function withSite(sites, site) {
  return [site, ...sites.filter((s) => s.origin !== site.origin)].slice(0, MAX_SITES);
}

// 모르는 키(다른 스킬이 더한 값)는 그대로 둔다. 파일이 깨졌으면 새로 쓴다.
function saveDefaults(defaults, { theme, accent, url, origin }) {
  let old = {};
  try {
    const raw = JSON.parse(fs.readFileSync(defaultsFile(), 'utf8'));
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) old = raw;
  } catch { /* 없거나 깨짐 */ }
  const { accent: _drop, ...keep } = old;
  const next = {
    ...keep,
    theme,
    ...(accent ? { accent } : {}),
    sites: withSite(defaults.sites, { url, origin, used: new Date().toISOString() }),
  };
  fs.mkdirSync(ottHome(), { recursive: true });
  fs.writeFileSync(defaultsFile(), JSON.stringify(next, null, 2) + '\n');
}

// ---- 써 주는 코드 ----

const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// 조절기 주소: 올린 주소 + #origin=…&theme=…&accent=…&values=…&finish=… (값은 encodeURIComponent, docs/channel.md)
function frameSrc({ url, origin, theme, accent, values, finish }) {
  const args = [['origin', origin], ['theme', theme], ['accent', accent ? accent.replace(/^#/, '') : null],
    ['values', values ? JSON.stringify(values) : null], ['finish', finish ?? null]]
    .filter(([, v]) => v !== null && v !== undefined && v !== '');
  return `${url}#${args.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

// 붙이는 블록(표시 주석 포함): iframe 코드와 통로를 받는 예시 스크립트. 줄 배열, 들여쓰기 없음.
function embedBlock(o) {
  const from = new URL(o.url).origin;
  return [
    START,
    `<iframe src="${attr(frameSrc(o))}" title="${attr(o.title ?? '조절기')}"`,
    '        allow="fullscreen" style="display:block;width:100%;min-height:600px;border:0"></iframe>',
    '<script>',
    '  // 조절기 통로(version 1)를 받는 예시. 형식: { type: ready|change|share|submit, version, payload }',
    '  // payload: { itemId, unit, values, finish, size }',
    '  // 주의: values와 finish는 받는 쪽(서버)이 다시 검증해야 한다. 메시지는 누구나 꾸며 보낼 수 있다. size는 참고용이다.',
    "  window.addEventListener('message', function (event) {",
    `    if (event.origin !== ${JSON.stringify(from)}) return; // 조절기를 올린 곳에서 온 것만 받는다`,
    '    var msg = event.data;',
    "    if (!msg || typeof msg !== 'object') return;",
    "    if (['ready', 'change', 'share', 'submit'].indexOf(msg.type) < 0) return;",
    '    if (msg.version !== 1) return; // 모르는 version은 처리하지 않는다',
    "    console.log('조절기', msg.type, msg.payload.values, msg.payload.finish);",
    '    // 여기서 서버로 보내세요.',
    '  });',
    '</script>',
    END,
  ];
}

// ---- HTML 고치기 ----

// 붙일 곳. 결과: { kind: 'url'|'template'|'file'|'none', file?, url?, pageOrigin?, line?, marked?, problem? }
function targetOf(html, line) {
  if (!html) return { kind: 'none' };
  if (/^https?:\/\//i.test(html)) {
    let u = null;
    try {
      u = new URL(html);
    } catch { /* 아래 */ }
    if (!u) return { problem: `--html '${html}'은 주소로 읽을 수 없어요.` };
    if (line !== undefined) return { problem: '--line은 로컬 HTML 파일에만 써요. 주소만 있으면 코드 조각만 드려요.' };
    return { kind: 'url', url: html, pageOrigin: u.origin };
  }
  const file = path.resolve(html);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return { problem: `붙일 파일 '${html}'이 없어요.` };
  const text = fs.readFileSync(file, 'utf8');
  if (!HTML_FILE.test(file)) {
    if (line !== undefined) return { problem: `'${html}'은 .html 파일이 아니라(템플릿) 직접 고치지 않아요. --line 없이 부르면 코드 조각만 드려요.` };
    return { kind: 'template', file, pageOrigin: pageOriginIn(text) };
  }
  const starts = text.split(START).length - 1;
  const ends = text.split(END).length - 1;
  if (starts || ends) {
    if (starts !== 1 || ends !== 1 || text.indexOf(START) > text.indexOf(END)) {
      return { problem: `'${html}'의 표시 주석(${START} … ${END})이 한 쌍이 아니에요. 손으로 하나만 남긴 뒤 다시 부르세요. 아무것도 고치지 않았어요.` };
    }
    return { kind: 'file', file, marked: true, pageOrigin: pageOriginIn(text) };
  }
  if (line === undefined) return { kind: 'file', file, marked: false, pageOrigin: pageOriginIn(text) };
  const count = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').length;
  if (!Number.isInteger(line) || line < 1 || line > count + 1) return { problem: `--line은 1~${count + 1} 사이의 줄 번호여야 해요.` };
  return { kind: 'file', file, marked: false, line, pageOrigin: pageOriginIn(text) };
}

// 붙일 페이지의 주소(로컬 파일이면 canonical·og:url에서). 모르면 null.
function pageOriginIn(text) {
  const m = /<link\b[^>]*\brel=["']?canonical["']?[^>]*\bhref=["']([^"']+)["']/i.exec(text)
    ?? /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']?canonical/i.exec(text)
    ?? /<meta\b[^>]*\bproperty=["']og:url["'][^>]*\bcontent=["']([^"']+)["']/i.exec(text);
  if (!m) return null;
  try {
    const u = new URL(m[1]);
    return /^https?:$/.test(u.protocol) ? u.origin : null;
  } catch {
    return null;
  }
}

// 표시 주석 사이를 바꾸거나(있으면) line번째 줄 앞에 새로 붙인 글. 파일의 줄바꿈(CRLF/LF)과 그 자리의 들여쓰기를 따른다.
function placeBlock(text, block, line) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const s = lines.findIndex((l) => l.includes(START));
  if (s >= 0) {
    const e = lines.findIndex((l, i) => i >= s && l.includes(END));
    const indent = /^\s*/.exec(lines[s])[0];
    lines.splice(s, e - s + 1, ...block.map((l) => indent + l));
  } else {
    const at = line - 1;
    const ref = lines[at] !== undefined && lines[at].trim() ? lines[at] : (lines[at - 1] ?? '');
    const indent = /^\s*/.exec(ref)[0];
    lines.splice(at, 0, ...block.map((l) => indent + l));
  }
  return lines.join(eol);
}

// ---- 시작 검사 ----

// 붙이기 전에 리뷰를 통과했는지. 결과: { errors: [{ path, msg }](비면 통과), unseen: 확인 못 한 작업 문장들, config }
function embedProblems(dir) {
  const errors = [];
  const unseen = [];
  const stop = (p, msg) => errors.push({ path: p, msg });
  let config = null;
  try {
    config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  } catch {
    stop('/', 'config.json이 없거나 읽을 수 없어요. ott-setup부터 하세요.');
  }
  const specPath = path.join(dir, 'spec.md');
  if (!fs.existsSync(specPath)) stop('spec.md', '구현 명세가 없어요. ott-spec → ott-build → ott-review를 먼저 하세요.');
  else {
    for (const it of readWorkList(fs.readFileSync(specPath, 'utf8'))) {
      const why = it.status ? `(${it.status.kind}: ${it.status.reason})` : '';
      if (it.done && it.status?.kind === '확인 못 함') unseen.push(`작업 ${it.n}. ${it.text} ${why}`);
      else if (!it.done || it.status) stop(`spec.md 작업 ${it.n}`, `끝나지 않았어요${why}. ott-review로 통과시키세요.`);
    }
  }
  if (fs.existsSync(path.join(dir, '.ott-review.json'))) stop('.ott-review.json', '리뷰가 열려 있어요. ott-review로 닫으세요.');
  const mark = reviewMarkProblem(dir);
  if (mark) stop(`lib/${BUILD_RECORD}`, `${mark} ott-review를 부르세요.`);
  else if (config?.model) errors.push(...libProblems(dir, config).map((f) => ({ path: f.path, msg: f.msg })));
  return { errors, unseen, config: config ?? {} };
}

// ---- 마법사 ----

// 줄 단위 입력. ask(질문) → 답 한 줄 또는 null(입력 끝)
function lineReader(input, output) {
  const rl = readline.createInterface({ input, terminal: false });
  const queue = [];
  const waiting = [];
  let closed = false;
  rl.on('line', (l) => (waiting.length ? waiting.shift()(l) : queue.push(l)));
  rl.on('close', () => {
    closed = true;
    while (waiting.length) waiting.shift()(null);
  });
  return {
    ask(q) {
      output.write(q);
      if (queue.length) return Promise.resolve(queue.shift());
      if (closed) return Promise.resolve(null);
      return new Promise((r) => waiting.push(r));
    },
    close: () => rl.close(),
  };
}

class InputEnded extends Error {}

// opts: { html?, line?, values?, finish?, title?, check? }. check면 시작 검사와 붙일 곳만 보고 묻지 않는다. 결과: 종료 상태(0 끝까지 확인, 1 멈춤, 2 입력 문제)
export async function runEmbed(dir, opts = {}, { input = process.stdin, output = process.stdout } = {}) {
  const say = (s = '') => output.write(`${s}\n`);
  const { errors, unseen, config } = embedProblems(dir);
  if (errors.length) {
    for (const f of errors) say(`[오류] ${f.path}: ${f.msg}`);
    say('리뷰를 통과한 조절기만 붙여요. ott-review를 불러 통과시킨 뒤 다시 부르세요. 아무것도 하지 않았어요.');
    return 1;
  }
  // 리뷰를 통과했지만 확인하지 못한 항목(브라우저 없음 등)은 알리고 진행한다. 4단계 눈 확인에서 사람이 본다.
  for (const u of unseen) say(`[알림] spec.md: 리뷰에서 확인하지 못했어요 — ${u}. 붙인 뒤 눈으로 확인하세요.`);
  const target = targetOf(opts.html, opts.line);
  if (target.problem) {
    say(`[오류] --html: ${target.problem}`);
    return 2;
  }
  if (opts.check) {
    const what = target.kind === 'file' && (target.marked || target.line)
      ? `${target.file}을 고쳐요(${target.marked ? '표시 주석 사이를 바꿈' : `${target.line}번째 줄 앞에 붙임`}, 처음 한 번 .bak).`
      : '파일은 고치지 않고 코드 조각만 보여 줘요.';
    say(`붙일 준비가 됐어요. ${what}`);
    say(target.pageOrigin ? `붙일 페이지의 주소: ${target.pageOrigin}` : '붙일 페이지의 주소는 몰라요(origin을 견주지 않아요).');
    return 0;
  }
  const { defaults, notice } = readDefaults();
  if (notice) say(`[알림] ${notice}`);

  const io = lineReader(input, output);
  const ask = async (q) => {
    const a = await io.ask(q);
    if (a === null) throw new InputEnded();
    return a.trim();
  };
  // 확인 관문: y면 true, n이면 false(그 단계를 다시 한다)
  const gate = async (q) => {
    for (;;) {
      const a = (await ask(`${q} (y/n) `)).toLowerCase();
      if (['y', 'yes', '예', 'ㅇ'].includes(a)) return true;
      if (['n', 'no', '아니요', '아니오', 'ㄴ'].includes(a)) return false;
      say('y 또는 n으로 답하세요.');
    }
  };
  const step = (n, title) => say(`\n[${n}/4] ${title}`);

  try {
    say('붙이기 마법사: 사람이 정할 것 4가지만 묻고, 단계마다 확인을 받아요. 중간에 끝내면(Ctrl+C) 아무것도 저장하지 않아요.');

    // 1. 올린 주소
    let url;
    do {
      step(1, '올린 주소');
      say('조절기 폴더(lib/)를 올린 주소를 적으세요(예: https://cdn.example/table/lib/index.html).');
      const urls = [...new Set(defaults.sites.map((s) => s.url))];
      urls.forEach((u, i) => say(`  ${i + 1}) ${u}`));
      if (urls.length) say('최근 주소는 번호로 고를 수 있어요.');
      for (url = null; !url;) {
        const a = await ask('주소: ');
        url = /^\d+$/.test(a) && urls[Number(a) - 1] ? urls[Number(a) - 1] : libUrlOf(a);
        if (!url) say('http(s)로 시작하고 #이 없는 주소를 적으세요.');
      }
    } while (!(await gate(`올린 주소: ${url}\n이 주소에서 조절기가 열리나요? 맞아요?`)));

    // 2. 받는 쪽 origin: 저장된 값은 선택지로만 보이고 미리 채우지 않는다
    let origin;
    do {
      step(2, '받는 쪽 origin');
      say('조절기를 붙일 페이지의 origin을 적으세요(예: https://shop.example). 조절기는 이곳으로만 값을 보내요.');
      const choices = [];
      if (target.pageOrigin) choices.push({ origin: target.pageOrigin, why: '붙일 페이지의 주소' });
      for (const s of defaults.sites) if (!choices.some((c) => c.origin === s.origin)) choices.push({ origin: s.origin, why: '저장된 값' });
      choices.forEach((c, i) => {
        const differs = target.pageOrigin && c.origin !== target.pageOrigin ? ' — 붙일 페이지 주소와 달라요' : '';
        say(`  ${i + 1}) ${c.origin} (${c.why}${differs})`);
      });
      if (choices.length) say('번호로 고르거나 직접 적으세요. 비워 두면 다시 물어요.');
      for (origin = null; !origin;) {
        const a = await ask('origin: ');
        origin = /^\d+$/.test(a) && choices[Number(a) - 1] ? choices[Number(a) - 1].origin : originOf(a);
        if (!origin) say('https://host[:port] 꼴 하나만 적으세요(경로·*·# 없이).');
      }
      if (target.pageOrigin && origin !== target.pageOrigin) {
        say(`[알림] ${origin}은 붙일 페이지 주소의 origin(${target.pageOrigin})과 달라요. 이대로면 그 페이지는 값을 받지 못해요.`);
      } else if (!target.pageOrigin) say('붙일 페이지의 주소를 몰라 origin을 견주지 못했어요. 페이지를 올릴 주소와 같은지 직접 보세요.');
    } while (!(await gate(`받는 쪽 origin: ${origin}\n맞아요?`)));

    // 3. 테마
    let theme;
    let accent;
    do {
      step(3, '테마');
      const baseTheme = defaults.theme ?? 'light';
      for (theme = null; !theme;) {
        const a = (await ask(`밝게(light) 또는 어둡게(dark) [비우면 ${baseTheme}]: `)).toLowerCase();
        theme = !a ? baseTheme : { 밝게: 'light', 어둡게: 'dark' }[a] ?? (THEMES.includes(a) ? a : null);
        if (!theme) say('light 또는 dark로 답하세요.');
      }
      const hint = defaults.accent ? `비우면 ${defaults.accent}, -면 없음` : '비우면 없음';
      for (accent = undefined; accent === undefined;) {
        const a = await ask(`강조색 #rgb 또는 #rrggbb [${hint}]: `);
        if (a === '-') accent = null;
        else if (!a) accent = defaults.accent ?? null;
        else accent = normAccent(a) ?? undefined;
        if (accent === undefined) say('#rgb 또는 #rrggbb로 적으세요(예: #c0392b).');
      }
    } while (!(await gate(`테마: ${theme}, 강조색: ${accent ?? '없음(화면 기본값)'}\n맞아요?`)));

    // 코드 쓰기(위치를 확인받은 로컬 HTML일 때만 파일을 고친다)
    const block = embedBlock({ url, origin, theme, accent, values: opts.values, finish: opts.finish, title: opts.title ?? config.item?.name });
    say('');
    if (target.kind === 'file' && (target.marked || target.line)) {
      const text = fs.readFileSync(target.file, 'utf8');
      const bak = `${target.file}.bak`;
      if (!fs.existsSync(bak)) {
        fs.copyFileSync(target.file, bak);
        say(`원본을 ${bak}에 남겼어요(처음 한 번만).`);
      }
      fs.writeFileSync(target.file, placeBlock(text, block, target.line));
      say(target.marked ? `${target.file}의 표시 주석 사이를 바꿨어요.` : `${target.file}의 ${target.line}번째 줄 앞에 붙였어요.`);
    } else {
      const why = { url: '주소만 있어서', template: '템플릿 파일이라', file: '붙일 위치를 받지 않아서', none: '붙일 HTML을 받지 않아서' }[target.kind];
      say(`${why} 파일을 고치지 않았어요. 아래 코드를 붙일 곳에 그대로 넣으세요(표시 주석까지):`);
      say('');
      for (const l of block) say(l);
    }

    // 4. 눈 확인
    step(4, '붙인 결과 확인');
    say('붙인 페이지를 브라우저에서 열어 조절기가 보이고 슬라이더가 움직이는지 보세요.');
    if (!(await gate('조절기가 제대로 보이나요?'))) {
      say('전역 기본값을 저장하지 않았어요. 안 보이면 올린 주소에서 lib/index.html이 열리는지, 붙인 자리가 화면에 보이는 곳인지 확인하고 다시 부르세요.');
      return 1;
    }
    saveDefaults(defaults, { theme, accent, url, origin });
    say(`테마·강조색·주소를 전역 기본값(${defaultsFile()})에 저장했어요. origin은 다음에도 미리 채우지 않고 다시 물어요.`);
    say('붙이기를 마쳤어요.');
    return 0;
  } catch (e) {
    if (!(e instanceof InputEnded)) throw e;
    say('\n입력이 끝나 멈췄어요. 전역 기본값은 저장하지 않았어요.');
    return 1;
  } finally {
    io.close();
  }
}
