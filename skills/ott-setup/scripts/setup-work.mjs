// ott-setup의 결정적인 일(명령 설명은 setup.mjs). setup.mjs가 Node 버전을 확인한 뒤에만 불러온다.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MANIFEST, coreFiles, fileHash, writeManifest } from './core/manifest.mjs';
import { BUILD_RECORD } from './core/lib.mjs';
import { findBrowser } from './core/browser.mjs';
import { MIN_NODE } from './node-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillCore = path.join(here, 'core');
const skillsRoot = path.resolve(here, '..', '..'); // .claude/skills 또는 .agents/skills
const RECORD = 'docs/agents/obj-configurator.md';
const BLOCK_TITLE = '## OBJ 조절기 스킬';
const ITEM_ID = /^[a-z0-9-]+$/; // config-check.mjs의 /item/id 검사와 같다
// OBJ가 바뀌면 지우는 것(설정·명세·결과). ext/·screen/·cases/·obj/는 남긴다.
const OBJ_DERIVED = ['config.json', 'spec.md', 'lib/'];

const toPosix = (p) => p.split(path.sep).join('/');
const at = (dir, name) => path.join(dir, name.replace(/\/$/, ''));
const has = (dir, name) => fs.existsSync(at(dir, name));
const isInside = (parent, p) => {
  const r = path.relative(parent, p);
  return !!r && !r.startsWith('..') && !path.isAbsolute(r);
};
// 프로젝트 기준 경로(밖이면 절대 경로)
const relTo = (dir, p) => (isInside(dir, p) ? toPosix(path.relative(dir, p)) : toPosix(p));

// ---- 프로젝트 상태 ----

// { kind: 'fresh' }(core/·lib/·config.json 모두 없음), { kind: 'ours' }(core/MANIFEST가 있음: 이 스킬이 셋업함),
// { kind: 'foreign', found }(그 밖. 덮어쓰지 않는다)
function projectState(dir) {
  if (fs.existsSync(path.join(dir, 'core', MANIFEST))) return { kind: 'ours' };
  const found = ['core/', 'lib/', 'config.json'].filter((n) => has(dir, n));
  return found.length ? { kind: 'foreign', found } : { kind: 'fresh' };
}

const foreignMessage = (found) =>
  `${found.join('·')}이 이미 있고 ott-setup이 만든 것이 아니에요. 덮어쓰지 않았어요. 조절기 프로젝트는 빈 폴더에서 시작하세요.`;

// { config } | { error } | null(없음)
function readConfig(dir) {
  const file = path.join(dir, 'config.json');
  if (!fs.existsSync(file)) return null;
  try {
    return { config: JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch (e) {
    return { error: e.message };
  }
}

// config.json에 적힌 OBJ 해시가 이 내용과 같은가(경로는 보지 않는다: 같은 OBJ를 옮긴 것은 바뀐 것이 아니다)
const sameObj = (config, objAbs) => typeof config?.model?.hash === 'string' && config.model.hash === fileHash(objAbs);

// 스킬의 core/와 프로젝트 core/의 파일 단위 차이(MANIFEST 제외): [{ file, change: '바뀜'|'새 파일'|'없어짐' }]
function coreDiff(dir) {
  const projectCore = path.join(dir, 'core');
  const inProject = new Set(fs.existsSync(projectCore) ? coreFiles(projectCore) : []);
  const inSkill = new Set(coreFiles(skillCore));
  const out = [];
  for (const file of [...new Set([...inProject, ...inSkill])].sort()) {
    if (!inProject.has(file)) out.push({ file, change: '새 파일' });
    else if (!inSkill.has(file)) out.push({ file, change: '없어짐' });
    else if (fileHash(path.join(projectCore, file)) !== fileHash(path.join(skillCore, file))) out.push({ file, change: '바뀜' });
  }
  return out;
}

// ---- 쓰는 것들 ----

// core/를 스킬의 것으로 새로 깐다. 다 만든 뒤에 자리를 바꾸므로 도중에 실패해도 core/가 비지 않는다.
// 옛 core/가 있으면 core.bak/ 한 칸으로 옮긴다(전의 core.bak/은 지운다).
function installCore(dir) {
  const core = path.join(dir, 'core');
  const next = path.join(dir, 'core.new');
  fs.rmSync(next, { recursive: true, force: true });
  fs.cpSync(skillCore, next, { recursive: true });
  writeManifest(next);
  if (fs.existsSync(core)) {
    const bak = path.join(dir, 'core.bak');
    fs.rmSync(bak, { recursive: true, force: true });
    fs.renameSync(core, bak);
  }
  fs.renameSync(next, core);
}

const writeConfig = (dir, config) => fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config, null, 2) + '\n');

// 나란히 설치된 ott-* 스킬: [{ name, description, file }]
function skillList(dir) {
  return fs.readdirSync(skillsRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('ott-') && fs.existsSync(path.join(skillsRoot, e.name, 'SKILL.md')))
    .map((e) => {
      const file = path.join(skillsRoot, e.name, 'SKILL.md');
      const desc = /^description:\s*(.+?)\s*$/m.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? '';
      return { name: e.name, description: desc, file: relTo(dir, file) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// 파일 안의 '## OBJ 조절기 스킬' 절(다음 ## 제목 전까지)을 block으로 바꾸거나 끝에 붙인다. 파일의 줄바꿈(CRLF/LF)을 따른다.
function putBlock(file, block) {
  const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const blockLines = block.replace(/\n$/, '').split('\n');
  const start = lines.indexOf(BLOCK_TITLE);
  let out;
  if (!raw) out = blockLines;
  else if (start < 0) out = [...lines, '', ...blockLines];
  else {
    let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
    if (end < 0) end = lines.length;
    out = [...lines.slice(0, start), ...blockLines, ...(end < lines.length ? ['', ...lines.slice(end)] : [])];
  }
  fs.writeFileSync(file, out.join(eol) + eol);
}

function writeAgents(dir) {
  const rows = skillList(dir).map((s) => `- \`${s.name}\` — ${s.description} (\`${s.file}\`)`);
  const block = [
    BLOCK_TITLE,
    '',
    '이 프로젝트는 OBJ 하나로 three.js 조절기를 만든다. 스킬은 사용자가 부를 때만 쓴다.',
    `스킬을 자동으로 찾지 못하는 AI는 아래 경로의 \`SKILL.md\`를 읽고 따른다. 기록은 \`${RECORD}\`에 있다.`,
    '',
    ...rows,
  ].join('\n');
  putBlock(path.join(dir, 'AGENTS.md'), block);
  const claude = path.join(dir, 'CLAUDE.md');
  if (!fs.existsSync(claude)) fs.writeFileSync(claude, '@AGENTS.md\n');
  else if (!/^@AGENTS\.md\s*$/m.test(fs.readFileSync(claude, 'utf8'))) putBlock(claude, block);
}

function writeRecord(dir, config) {
  const file = path.join(dir, RECORD);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, [
    '# OBJ 조절기 기록',
    '',
    'ott-setup이 쓴다. 다시 실행하면 덮어쓴다.',
    '',
    `- OBJ: \`${config.model.obj}\``,
    `- 물체ID: \`${config.item.id}\` (첫 \`ott-build\` 전까지 바꿀 수 있다)`,
    '- 설정 JSON: `config.json`',
    '- 구현 명세: `spec.md`',
    '- 결과물(올리는 조절기 폴더): `lib/`',
    '- 고정 코드: `core/` (손으로 고치지 않는다. 옛 것 한 칸은 `core.bak/`)',
    '',
  ].join('\n'));
}

// 권장 범위: core.bak/만 뺀다(lib/를 포함한 나머지는 커밋한다)
function writeGitignore(dir) {
  const file = path.join(dir, '.gitignore');
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (/^core\.bak\/?\s*$/m.test(text)) return;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, (text && !text.endsWith('\n') ? text + eol : text) + 'core.bak/' + eol);
}

const browserLine = () => {
  const browser = findBrowser();
  return browser
    ? `헤드리스 브라우저: ${browser}. ott-review가 화면을 실제로 열어 봐요.`
    : '[알림] 헤드리스 브라우저(Chrome·Edge)가 없어요. 설치하지 않아도 돼요. ott-review의 화면 검사가 "확인 못 함"으로 남아요.';
};

// check를 프로젝트의 core/로 한 번 돌려 결과를 그대로 보여 준다. check 자체가 돌지 못했으면 false.
function runCheck(dir) {
  console.log('--- node core/ott.mjs check ---');
  const r = spawnSync(process.execPath, [path.join(dir, 'core', 'ott.mjs'), 'check', dir], { encoding: 'utf8' });
  process.stdout.write((r.stdout ?? '') + (r.stderr ?? ''));
  if (r.status === 0 || r.status === 1) return true; // 1은 설정 오류(정상적으로 돈 것)
  console.error(`check가 돌지 못했어요(종료 상태 ${r.status ?? r.error?.message}). core/를 확인하세요.`);
  return false;
}

// ---- 명령 ----

// OBJ 파일 이름 → 물체ID 제안. 영문이 아닌 글자가 있으면 null(AI가 영문 이름을 제안한다).
function suggestId(file) {
  const base = path.basename(file).replace(/\.obj$/i, '');
  if (/[^\x00-\x7f]/.test(base)) return null;
  return base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || null;
}

// 프로젝트 안의 OBJ: obj/ 아래 전부와 루트에 놓인 것
function findObjs(dir) {
  const isObj = (e) => e.isFile() && /\.obj$/i.test(e.name);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : isObj(e) ? [path.join(d, e.name)] : []);
  const objDir = path.join(dir, 'obj');
  const inObj = fs.existsSync(objDir) ? walk(objDir) : [];
  const atRoot = fs.readdirSync(dir, { withFileTypes: true }).filter(isObj).map((e) => path.join(dir, e.name));
  return [...inObj, ...atRoot].sort();
}

// 탐색: 무엇도 쓰지 않고 지금 상태를 보고한다. AI는 이것을 사용자에게 알리고 질문을 정한다.
export function inspect(dir) {
  console.log(`Node ${process.versions.node}: 괜찮아요(${MIN_NODE} 이상).`);
  console.log(browserLine());

  const state = projectState(dir);
  if (state.kind === 'foreign') console.log(`[멈춤] ${foreignMessage(state.found)}`);
  else if (state.kind === 'fresh') console.log('프로젝트: 새 프로젝트예요(core/·lib/·config.json 없음).');
  else console.log('프로젝트: ott-setup이 셋업한 프로젝트예요.');

  const objs = findObjs(dir);
  const objDir = path.join(dir, 'obj');
  if (!objs.length) console.log('OBJ: 프로젝트 안에 없어요. 사용자에게 OBJ 위치를 물어보세요(obj/에 두길 권해요).');
  else {
    console.log(`OBJ가 ${objs.length}개 있어요${objs.length > 1 ? '. 어느 것을 쓸지 물어 하나만 쓰세요' : ''}:`);
    for (const o of objs) {
      const id = suggestId(o);
      const where = isInside(objDir, o) ? '' : ' (obj/ 밖: obj/로 복사를 제안하세요)';
      console.log(`  ${relTo(dir, o)}${where} — ${id ? `물체ID 제안: ${id}` : '영문이 아닌 이름이에요. 영문 이름으로 물체ID를 제안하세요'}`);
    }
  }

  if (state.kind === 'ours') {
    const doomed = OBJ_DERIVED.filter((n) => has(dir, n)).join('·');
    const read = readConfig(dir);
    if (read?.error) console.log(`[알림] config.json을 읽을 수 없어요(${read.error}). 다시 셋업하면 ${doomed}이 지워져요.`);
    else if (read?.config) {
      const { model, item } = read.config;
      console.log(`config.json: OBJ ${model?.obj ?? '(없음)'}, 물체ID ${item?.id ?? '(없음)'}`);
      const objAbs = typeof model?.obj === 'string' ? path.resolve(dir, model.obj) : null;
      if (!objAbs || !fs.existsSync(objAbs)) console.log('[알림] config.json의 OBJ가 없어요. 사용자에게 OBJ 위치를 물어보세요.');
      else if (!sameObj(read.config, objAbs)) {
        console.log(`[알림] OBJ가 바뀌었어요. 다시 셋업하면 ${doomed}이 지워져요. 먼저 사용자에게 경고하고 동의를 받으세요.`);
      }
    }
    const diff = coreDiff(dir);
    console.log(diff.length
      ? `[알림] core/가 이 스킬의 고정 코드와 ${diff.length}개 파일이 달라요. update로 목록을 보여 주고 확인을 받으세요.`
      : 'core/: 이 스킬의 고정 코드와 같아요.');
  }
  return 0;
}

// OBJ의 mtllib가 가리키는, OBJ 옆에 실제로 있는 MTL 파일들
function mtlFiles(objAbs) {
  const names = [...fs.readFileSync(objAbs, 'utf8').matchAll(/^mtllib\s+(.+?)\s*$/gm)].map((m) => m[1]);
  return names.map((n) => path.resolve(path.dirname(objAbs), n))
    .filter((p) => path.dirname(p) === path.dirname(objAbs) && fs.existsSync(p));
}

// 받은 답을 쓰기 전에 모두 확인한다. 결과 { problems, objAbs, copies:[[원본, 대상]], finalObj }
function validateInstall(dir, opt) {
  const problems = [];
  const objAbs = opt.obj ? path.resolve(dir, opt.obj) : null;
  if (!objAbs) problems.push('--obj <OBJ 경로>가 없어요.');
  else if (!fs.existsSync(objAbs) || !fs.statSync(objAbs).isFile()) problems.push(`OBJ '${opt.obj}'가 없어요.`);
  if (!ITEM_ID.test(opt.item ?? '')) problems.push(`물체ID '${opt.item ?? ''}'에 쓸 수 없는 글자가 있어요. 영문 소문자·숫자·하이픈만 쓰세요.`);
  if (problems.length) return { problems };

  const objDir = path.join(dir, 'obj');
  const copies = opt.copy && !isInside(objDir, objAbs)
    ? [objAbs, ...mtlFiles(objAbs)].map((from) => [from, path.join(objDir, path.basename(from))])
    : [];
  for (const [from, to] of copies) {
    if (fs.existsSync(to) && fileHash(to) !== fileHash(from)) {
      problems.push(`obj/에 같은 이름의 다른 파일 '${path.basename(to)}'가 있어요. 이름을 바꾸거나 직접 정리하세요.`);
    }
  }
  return { problems, objAbs, copies, finalObj: copies.length ? copies[0][1] : objAbs };
}

export function install(dir, opt) {
  const state = projectState(dir);
  if (state.kind === 'foreign') {
    console.error(foreignMessage(state.found));
    return 1;
  }
  const { problems, objAbs, copies, finalObj } = validateInstall(dir, opt);
  // 이미 셋업한 프로젝트: config.json과 쓸 OBJ를 견준다
  const read = state.kind === 'ours' ? readConfig(dir) : null;
  const old = read?.config;
  const restart = !!read?.error || (!!old && !problems.length && !sameObj(old, objAbs));
  if (old && !restart && opt.item !== old.item?.id && fs.existsSync(path.join(dir, 'lib', BUILD_RECORD))) {
    problems.push(`물체ID는 첫 ott-build 뒤에는 바꾸지 않아요(지금 '${old.item?.id}'). 그대로 두세요.`);
  }
  if (problems.length) {
    for (const p of problems) console.error(p);
    console.error('아무것도 만들지 않았어요.');
    return 1;
  }
  const doomed = OBJ_DERIVED.filter((n) => has(dir, n));
  if (restart && !opt.reset) {
    const why = read.error ? `config.json을 읽을 수 없어요(${read.error}).` : 'OBJ가 바뀌었어요(config.json에 적힌 해시와 달라요).';
    console.error(`${why} 다시 셋업하면 ${doomed.join('·')}이 지워지고 ott-plan부터 다시 해야 해요.`);
    console.error('사용자가 동의하면 --reset을 붙여 다시 실행하세요. 아무것도 바꾸지 않았어요.');
    return 3;
  }

  fs.mkdirSync(path.join(dir, 'obj'), { recursive: true });
  for (const [from, to] of copies) if (!fs.existsSync(to)) fs.copyFileSync(from, to);
  if (copies.length) console.log(`OBJ를 ${relTo(dir, finalObj)}로 복사했어요(원본은 그대로예요).`);
  if (state.kind === 'fresh') installCore(dir);
  else {
    const diff = coreDiff(dir);
    if (diff.length) console.log(`core/가 이 스킬의 고정 코드와 ${diff.length}개 파일이 달라요. 갱신하려면 update를 실행하세요(지금은 그대로 뒀어요).`);
  }

  let config = restart ? null : old;
  if (restart) {
    for (const n of doomed) fs.rmSync(at(dir, n), { recursive: true, force: true });
    console.log(`${doomed.join('·')}을 지웠어요.`);
  }
  if (config) {
    // 같은 OBJ: 설정은 두고 물체ID·이름·OBJ 경로만 맞춘다
    const item = { ...config.item, id: opt.item, name: opt.name ?? config.item?.name ?? opt.item };
    const obj = relTo(dir, finalObj);
    if (JSON.stringify(item) !== JSON.stringify(config.item) || obj !== config.model.obj) {
      config = { ...config, item, model: { ...config.model, obj } };
      writeConfig(dir, config);
    }
  } else {
    config = {
      item: { id: opt.item, name: opt.name ?? opt.item },
      model: { obj: relTo(dir, finalObj), hash: fileHash(finalObj) },
      parts: {},
    };
    writeConfig(dir, config);
  }
  writeRecord(dir, config);
  writeAgents(dir);
  writeGitignore(dir);
  console.log('셋업을 마쳤어요.');
  console.log(browserLine());
  return runCheck(dir) ? 0 : 1;
}

// 스킬을 갱신한 뒤: core/를 파일 해시로 견주고, 다르면 목록을 보여 준다. --yes일 때만 통째로 바꾼다.
// config.json·ext/·screen/·obj/는 건드리지 않는다.
export function update(dir, opt) {
  const state = projectState(dir);
  if (state.kind === 'foreign') {
    console.error(foreignMessage(state.found));
    return 1;
  }
  if (state.kind === 'fresh') {
    console.error('아직 셋업하지 않은 폴더예요. install부터 하세요. 아무것도 바꾸지 않았어요.');
    return 1;
  }
  const diff = coreDiff(dir);
  if (!diff.length) {
    console.log('core/가 이 스킬의 고정 코드와 같아요. 아무것도 하지 않았어요.');
    return 0;
  }
  console.log(`core/와 이 스킬의 고정 코드가 ${diff.length}개 파일에서 달라요:`);
  for (const d of diff) console.log(`  ${d.change.padEnd(4)} ${d.file}`);
  if (!opt.yes) {
    console.log('사용자가 동의하면 --yes를 붙여 다시 실행하세요. 옛 core/는 core.bak/에 한 칸 남아요. 아무것도 바꾸지 않았어요.');
    console.log('갱신하지 않고 지금 core/로 계속 써도 돼요(lib/는 자립해요).');
    return 3;
  }
  installCore(dir);
  writeGitignore(dir);
  console.log('core/를 바꿨어요. 옛 core/는 core.bak/에 있어요. lib/는 ott-build를 다시 실행하기 전까지 그대로예요.');
  if (fs.existsSync(path.join(dir, 'config.json')) && !runCheck(dir)) return 1;
  return 0;
}
