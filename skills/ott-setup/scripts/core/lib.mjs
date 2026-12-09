// lib/ 조립(ott-build가 부른다). Node에서만 돈다. lib/는 올리는 조절기 폴더이고 다시 만들 때마다 통째로 덮어쓴다.
// lib/ 구성:
//  - BROWSER_FILES: core/의 브라우저용 파일(three.min.js, engine.js, viewer.js). Node 스크립트는 넣지 않는다.
//  - 화면 파일: 프로젝트 screen/의 파일을 lib/ 바로 아래에 복사한다. index.html은 screen/index.html에서
//               <!-- ott:core --> 자리를 고정 코드·모델·설정·확장 <script>로 바꾼 것이다(그 자리가 없으면 오류).
//               넣는 <script>에는 charset="utf-8"을 붙인다(화면에 <meta charset>가 없어도 안내 문장이 깨지지 않게).
//               screen/이 없으면 먼저 기본 레이아웃을 screen/으로 복사한다(있으면 건드리지 않는다). 원본은 전역
//               ~/.ott/screen/(ADR-0003)이 있고 약속 번호가 같으면 그것, 아니면 스킬 기본값(core/screen-default/)이다.
//               미리보기(ott-plan)는 복사하지 않고 그 원본을 그대로 조립한다: 화면 파일을 만드는 것은 ott-build뿐이다.
//  - model.js:  window.OTT_MODEL = { parser, unit, parts: [{ name, candidate?, vertices: [x,y,z,...], faces: [i,j,k,...] }] }
//               좌표는 소수 둘째 자리로 반올림하고 같은 좌표의 꼭짓점은 하나로 합친다(ADR-0004).
//  - config.js: window.OTT_CONFIG = config.json 내용
//  - ext/: 프로젝트의 것을 그대로 복사(있을 때만). 설정 extensions의 파일만 <script>로 넣는다.
//  - BUILD_RECORD(ott-build.json): { core: 만들 때의 core/ 해시, obj: OBJ 해시, parser: 파서 버전, review? }
//               review는 ott-review가 모두 통과해 닫을 때 적는 리뷰 통과 표시다({ config: 그때 config.json 해시 }).
//               lib/를 다시 만들면 표시도 사라진다(붙이기 전에 다시 리뷰). markReviewed·reviewMarkProblem.
// 모두 classic 스크립트라 fetch 없이 file://과 allow-same-origin 없는 sandbox iframe에서 열린다.
import fs from 'node:fs';
import path from 'node:path';
import { PARSER_VERSION } from './obj.mjs';
import { coreHash, fileHash } from './manifest.mjs';
import { EXTENSION_FILE } from './engine.mjs';
import { globalScreen } from './home.mjs';

export const BROWSER_FILES = ['three.min.js', 'engine.js', 'viewer.js'];
export const DEFAULT_SCREEN = 'screen-default'; // core/ 안의 기본 레이아웃 폴더
export const BUILD_RECORD = 'ott-build.json';
export const MODEL_LIMIT = 5 * 1024 * 1024; // model.js가 이보다 크면 알린다

const CORE_MARK = '<!-- ott:core -->';
// 화면 파일이 쓸 수 없는 lib/ 이름(고정 코드와 조립이 쓰는 것)
const RESERVED = new Set([...BROWSER_FILES, 'model.js', 'config.js', BUILD_RECORD, 'ext']);
const round2 = (v) => {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r; // -0을 0으로
};

// 파서 결과(펼친 삼각형 좌표) → 꼭짓점·면 인덱스(반올림 뒤 같은 좌표는 합친다)
export function indexPart(positions) {
  const at = new Map();
  const vertices = [];
  const faces = [];
  for (let i = 0; i < positions.length; i += 3) {
    const xyz = [round2(positions[i]), round2(positions[i + 1]), round2(positions[i + 2])];
    const key = xyz.join(',');
    let k = at.get(key);
    if (k === undefined) {
      k = vertices.length / 3;
      at.set(key, k);
      vertices.push(...xyz);
    }
    faces.push(k);
  }
  return { vertices, faces };
}

export function modelScript(model, unit) {
  const parts = model.parts.map((p) => ({ name: p.name, ...(p.candidate ? { candidate: true } : {}), ...indexPart(p.positions) }));
  const data = { parser: PARSER_VERSION, unit: unit ?? null, parts };
  return `// ott-build가 OBJ를 파싱해 쓴 파일(파서 버전 ${PARSER_VERSION}). 손으로 고치지 않는다.\nwindow.OTT_MODEL = ${JSON.stringify(data)};\n`;
}

// 결과 문장의 path는 JSON 경로가 아니라 lib/ 파일 경로다(manifest.mjs의 core/ 파일 경로와 같은 예외).

// OBJ 해시가 config.json의 model.hash와 다르거나 없으면 그 오류, 같으면 null. 설정 검사를 통과한 뒤에 부른다.
export function objHashProblem(dir, config) {
  if (config.model.hash === fileHash(path.resolve(dir, config.model.obj))) return null;
  const why = config.model.hash ? 'OBJ가 config.json에 적힌 해시와 달라요(OBJ가 바뀌었어요).' : 'config.json에 OBJ 해시가 없어요.';
  return { level: '오류', path: '/model/hash', msg: `${why} ott-setup부터 다시 하세요.` };
}

// 조립에 쓸 화면 폴더: 프로젝트 screen/이 있으면 그것, 없으면 기본 레이아웃(쓸 수 있는 전역 화면, 아니면 스킬 기본값).
// 아무것도 복사하지 않는다. 결과: { dir, from: 'project'|'global'|'skill', notes: [{ level, path, msg }] }
export function screenSource(dir) {
  const screen = path.join(dir, 'screen');
  if (fs.existsSync(screen)) return { dir: screen, from: 'project', notes: [] };
  const home = globalScreen(path.join(dir, 'core'));
  if (home && !home.problem) return { dir: home.dir, from: 'global', notes: [] };
  const notes = home ? [{ level: '알림', path: 'screen/', msg: `전역 기본 레이아웃(${home.dir})을 쓰지 않았어요: ${home.problem}. 스킬 기본 레이아웃을 써요. 전역 것을 쓰려면 ott-build가 반영한 화면을 다시 저장하세요.` }] : [];
  return { dir: path.join(dir, 'core', DEFAULT_SCREEN), from: 'skill', notes };
}

// screen/이 없으면 기본 레이아웃을 screen/으로 복사한다(lib/를 만들 때, 곧 ott-build만). 결과: [{ level, path, msg }]
export function ensureScreen(dir) {
  const src = screenSource(dir);
  if (src.from === 'project') return [];
  const keep = '화면을 바꾸려면 screen/을 고치세요(다시 만들어도 덮어쓰지 않아요).';
  fs.cpSync(src.dir, path.join(dir, 'screen'), { recursive: true });
  const what = src.from === 'global' ? `전역 기본 레이아웃(${src.dir})` : '기본 레이아웃';
  return [...src.notes, { level: '알림', path: 'screen/', msg: `화면 파일이 없어 ${what}을 복사했어요. ${keep}` }];
}

// 화면 파일이 lib/로 조립될 수 있는지 본다. screen: 화면 폴더(기본은 프로젝트 screen/).
// 결과: [{ level, path, msg }](오류면 lib/를 만들지 않는다)
export function screenProblems(dir, screen = path.join(dir, 'screen')) {
  const out = [];
  const err = (p, msg) => out.push({ level: '오류', path: p, msg });
  const index = path.join(screen, 'index.html');
  if (!fs.existsSync(index)) {
    err('screen/index.html', '화면 파일의 index.html이 없어요. 만들거나, screen/을 지우면 기본 레이아웃이 복사돼요.');
    return out;
  }
  const html = fs.readFileSync(index, 'utf8');
  const marks = html.split(CORE_MARK).length - 1;
  if (marks !== 1) {
    err('screen/index.html', `${CORE_MARK} 자리가 ${marks ? '여러 개' : '없'}어요. 화면 스크립트보다 앞에 한 번만 두세요(고정 코드가 그 자리에 들어가요).`);
  }
  for (const name of fs.readdirSync(screen)) {
    if (RESERVED.has(name)) err(`screen/${name}`, '고정 코드가 lib/에서 쓰는 이름이에요. 다른 이름으로 바꾸세요.');
  }
  return out;
}

// 미리보기 폴더: ott-plan이 레이아웃을 정할 때 여는 조절기(lib/와 같은 구성). lib/는 ott-build의 몫이라 건드리지 않는다.
export const PREVIEW_DIR = 'plan-preview';

// lib/(또는 target 폴더)를 만든다. 결과: [{ level, path, msg }](알림만. 막는 오류는 부르기 전에 걸러진다: screenProblems 포함)
// screenDir: 화면 폴더(기본은 프로젝트 screen/. 미리보기는 screenSource의 폴더를 복사 없이 쓴다).
// 옆 폴더에 다 만든 뒤 바꾸므로, 도중에 실패해도 옛 폴더가 남는다.
export function assembleLib(dir, config, model, target = 'lib', screenDir = path.join(dir, 'screen')) {
  const out = [];
  const coreDir = path.join(dir, 'core');
  const lib = path.join(dir, `.${target}-new`);
  fs.rmSync(lib, { recursive: true, force: true });
  fs.mkdirSync(lib, { recursive: true });

  for (const f of BROWSER_FILES) fs.copyFileSync(path.join(coreDir, f), path.join(lib, f));
  if (fs.existsSync(path.join(dir, 'ext'))) fs.cpSync(path.join(dir, 'ext'), path.join(lib, 'ext'), { recursive: true });
  fs.cpSync(screenDir, lib, { recursive: true });
  const exts = [...new Set((config.extensions ?? []).map((e) => e?.file).filter((f) => typeof f === 'string' && EXTENSION_FILE.test(f)))];
  const scripts = [...BROWSER_FILES, 'model.js', 'config.js', ...exts].map((s) => `<script src="${s}" charset="utf-8"></script>`).join('\n');
  const html = fs.readFileSync(path.join(screenDir, 'index.html'), 'utf8');
  fs.writeFileSync(path.join(lib, 'index.html'), html.replace(CORE_MARK, () => scripts));

  const modelJs = modelScript(model, config.model?.unit);
  fs.writeFileSync(path.join(lib, 'model.js'), modelJs);
  const size = Buffer.byteLength(modelJs);
  if (size > MODEL_LIMIT) {
    out.push({
      level: '알림',
      path: 'lib/model.js',
      msg: `${(size / 1024 / 1024).toFixed(1)}MB로 ${MODEL_LIMIT / 1024 / 1024}MB를 넘어요. 조절기가 늦게 열릴 수 있어요. 꼭짓점이 적은 OBJ로 바꾸는 것을 고려하세요.`,
    });
  }
  fs.writeFileSync(path.join(lib, 'config.js'), `// ott-build가 config.json에서 쓴 파일. 손으로 고치지 않는다.\nwindow.OTT_CONFIG = ${JSON.stringify(config)};\n`);
  const record = { core: coreHash(coreDir), obj: config.model.hash, parser: PARSER_VERSION };
  fs.writeFileSync(path.join(lib, BUILD_RECORD), JSON.stringify(record, null, 2) + '\n');
  fs.rmSync(path.join(dir, target), { recursive: true, force: true });
  fs.renameSync(lib, path.join(dir, target));
  return out;
}

// lib/의 만든 기록. 없거나 깨졌으면 null
function readRecord(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'lib', BUILD_RECORD), 'utf8'));
  } catch {
    return null;
  }
}
const writeRecord = (dir, record) => fs.writeFileSync(path.join(dir, 'lib', BUILD_RECORD), JSON.stringify(record, null, 2) + '\n');

// 리뷰 통과 표시를 적는다(ott-review finish가 모두 통과했을 때). lib/가 없으면 false.
export function markReviewed(dir) {
  const record = readRecord(dir);
  if (!record) return false;
  writeRecord(dir, { ...record, review: { config: fileHash(path.join(dir, 'config.json')) } });
  return true;
}

// 리뷰 통과 표시를 지운다(ott-review start: 다시 리뷰하는 동안에는 통과가 아니다)
export function clearReviewed(dir) {
  const record = readRecord(dir);
  if (!record || !('review' in record)) return;
  delete record.review;
  writeRecord(dir, record);
}

// 지금 lib/가 리뷰를 통과한 그대로인지. 그렇다면 null, 아니면 이유 한 문장.
export function reviewMarkProblem(dir) {
  const record = readRecord(dir);
  if (!record) return 'lib/가 없거나 만든 기록이 없어요(구현 전이에요).';
  if (!record.review) return 'lib/에 리뷰 통과 표시가 없어요(리뷰 전이거나, 리뷰 뒤 다시 구현했거나, 리뷰를 통과하지 못했어요).';
  if (!fs.existsSync(path.join(dir, 'config.json')) || record.review.config !== fileHash(path.join(dir, 'config.json'))) {
    return '리뷰를 통과한 뒤 config.json이 바뀌었어요.';
  }
  return null;
}

// lib/에 적힌 core/ 해시와 지금 core/를 견준다. lib/나 core/가 없으면 알릴 것이 없다.
export function checkBuildRecord(dir) {
  const coreDir = path.join(dir, 'core');
  let record;
  try {
    record = JSON.parse(fs.readFileSync(path.join(dir, 'lib', BUILD_RECORD), 'utf8'));
  } catch {
    return [];
  }
  if (!fs.existsSync(coreDir) || record?.core === coreHash(coreDir)) return [];
  return [{ level: '알림', path: `lib/${BUILD_RECORD}`, msg: 'lib/를 만든 뒤 고정 코드(core/)가 바뀌었어요. 다시 구현하세요(ott-build).' }];
}
