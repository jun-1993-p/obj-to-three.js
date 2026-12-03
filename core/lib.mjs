// lib/ 조립(ott-build가 부른다). Node에서만 돈다. lib/는 올리는 조절기 폴더이고 다시 만들 때마다 통째로 덮어쓴다.
// lib/ 구성:
//  - BROWSER_FILES: core/의 브라우저용 파일(index.html, three.min.js, engine.js, viewer.js). Node 스크립트는 넣지 않는다.
//  - model.js:  window.OTT_MODEL = { parser, unit, parts: [{ name, candidate?, vertices: [x,y,z,...], faces: [i,j,k,...] }] }
//               좌표는 소수 둘째 자리로 반올림하고 같은 좌표의 꼭짓점은 하나로 합친다(ADR-0004).
//  - config.js: window.OTT_CONFIG = config.json 내용
//  - ext/, screen/: 프로젝트의 것을 그대로 복사(있을 때만). index.html에는 설정 extensions의 파일을 <script>로 넣는다.
//  - BUILD_RECORD(ott-build.json): { core: 만들 때의 core/ 해시, obj: OBJ 해시, parser: 파서 버전 }
// 모두 classic 스크립트라 fetch 없이 file://과 allow-same-origin 없는 sandbox iframe에서 열린다.
import fs from 'node:fs';
import path from 'node:path';
import { PARSER_VERSION } from './obj.mjs';
import { coreHash, fileHash } from './manifest.mjs';
import { EXTENSION_FILE } from './engine.mjs';

export const BROWSER_FILES = ['index.html', 'three.min.js', 'engine.js', 'viewer.js'];
export const BUILD_RECORD = 'ott-build.json';
export const MODEL_LIMIT = 5 * 1024 * 1024; // model.js가 이보다 크면 알린다

const EXT_MARK = '<!-- ott:ext -->';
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

// lib/를 만든다. 결과: [{ level, path, msg }](알림만. 막는 오류는 부르기 전에 걸러진다)
// 옆 폴더에 다 만든 뒤 lib/와 바꾸므로, 도중에 실패해도 옛 lib/가 남는다.
export function assembleLib(dir, config, model) {
  const out = [];
  const coreDir = path.join(dir, 'core');
  const lib = path.join(dir, '.lib-new');
  fs.rmSync(lib, { recursive: true, force: true });
  fs.mkdirSync(lib, { recursive: true });

  const scripts = [...new Set((config.extensions ?? []).map((e) => e?.file).filter((f) => typeof f === 'string' && EXTENSION_FILE.test(f)))];
  for (const f of BROWSER_FILES) {
    let text = fs.readFileSync(path.join(coreDir, f), 'utf8');
    if (f === 'index.html') text = text.replace(EXT_MARK, scripts.map((s) => `<script src="${s}"></script>`).join('\n'));
    fs.writeFileSync(path.join(lib, f), text);
  }
  for (const sub of ['ext', 'screen']) {
    const from = path.join(dir, sub);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(lib, sub), { recursive: true });
  }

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
  fs.rmSync(path.join(dir, 'lib'), { recursive: true, force: true });
  fs.renameSync(lib, path.join(dir, 'lib'));
  return out;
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
