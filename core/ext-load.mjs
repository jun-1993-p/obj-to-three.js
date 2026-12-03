// 확장 파일 로더. Node에서만 돈다(검사·리뷰). 브라우저는 lib/의 <script>로 같은 파일을 읽는다.
// 확장 파일(ext/<이름>.js)은 classic 스크립트이고 OTT.extension(def)를 한 번 부른다(계약은 engine.mjs의 확장 설명).
// 파일마다 따로 된 vm 문맥에서 돌리므로 전역 OTT 말고는 서로 보지 않는다.
//
// loadExtensions(dir, config) → { exts: { [설정의 file]: def }, errors: [{ file, path, msg }] }
//  - dir은 프로젝트 폴더, file은 그 아래 상대 경로(설정 extensions[].file 그대로).
//    ext/<영문 이름>.js(EXTENSION_FILE)가 아닌 경로는 읽지도 돌리지도 않는다(검사기가 경로 오류를 알린다).
//  - path는 그 file을 처음 쓴 설정 항목의 JSON 포인터(/extensions/0/file), msg는 파일 이름으로 시작한다.
//  - 한 번 등록했으면 약속 번호가 틀려도 exts에 넣는다: 엔진도 그 def를 쓰려 할 때 같은 이유로 멈춘다.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { EXTENSION_FILE, extensionProblem } from './engine.mjs';

const LOAD_TIMEOUT_MS = 5000;

export function loadExtensions(dir, config) {
  const exts = {};
  const errors = [];
  const entries = Array.isArray(config?.extensions) ? config.extensions : [];
  const firstUse = new Map(); // file → 처음 쓴 항목 번호
  entries.forEach((e, i) => {
    if (e && typeof e.file === 'string' && EXTENSION_FILE.test(e.file) && !firstUse.has(e.file)) firstUse.set(e.file, i);
  });
  for (const [file, i] of firstUse) {
    const fail = (msg) => errors.push({ file, path: `/extensions/${i}/file`, msg: `${file}: ${msg}` });
    let code;
    try {
      code = fs.readFileSync(path.resolve(dir, file), 'utf8');
    } catch (e) {
      fail(e.code === 'ENOENT' ? '파일이 없어요. ext/에 만들거나 경로를 고치세요.' : `읽을 수 없어요(${e.code ?? e.message}).`);
      continue;
    }
    const defs = [];
    const sandbox = { OTT: { extension: (def) => { defs.push(def); } }, console };
    try {
      vm.runInNewContext(code, sandbox, { filename: file, timeout: LOAD_TIMEOUT_MS });
    } catch (e) {
      fail(`읽는 중 오류: ${e && typeof e === 'object' && 'message' in e ? e.message : String(e)}`);
      continue;
    }
    if (defs.length !== 1) {
      fail(defs.length ? `OTT.extension을 ${defs.length}번 불렀어요. 한 파일에서 한 번만 등록하세요.` : 'OTT.extension으로 등록하지 않았어요.');
      continue;
    }
    exts[file] = defs[0];
    const why = extensionProblem(defs[0]);
    if (why) fail(why);
  }
  return { exts, errors };
}
