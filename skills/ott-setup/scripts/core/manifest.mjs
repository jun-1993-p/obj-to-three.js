// 고정 코드 해시 목록(core/MANIFEST). Node에서만 돈다.
// 형식: 한 줄에 `<sha256 16진수>  <core/ 안 경로(/로 구분)>`. 빈 줄과 #로 시작하는 줄은 건너뛴다.
// 해시는 줄바꿈을 LF로 맞춘 내용으로 계산한다(git이 Windows에서 CRLF로 바꿔 꺼내도 같은 파일로 본다).
// MANIFEST를 쓰는 일은 ott-setup이 한다. MANIFEST 자신은 목록에 넣지 않는다. ext/·screen/은 core/ 밖이라 대상이 아니다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MANIFEST = 'MANIFEST';

export const fileHash = (file) =>
  crypto.createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');

// core/ 안의 파일(MANIFEST 제외) 상대 경로, 정렬
export function coreFiles(coreDir, sub = '') {
  return fs.readdirSync(path.join(coreDir, sub), { withFileTypes: true }).flatMap((e) => {
    const rel = sub ? `${sub}/${e.name}` : e.name;
    if (e.isDirectory()) return coreFiles(coreDir, rel);
    return rel === MANIFEST ? [] : [rel];
  }).sort();
}

// core/ 전체(MANIFEST 제외)의 해시 하나. `<파일 해시>  <경로>` 줄을 정렬해 이은 것의 sha256이다.
// ott-build가 lib/에 적고, check가 지금 core/와 견준다.
export function coreHash(coreDir) {
  const lines = coreFiles(coreDir).map((rel) => `${fileHash(path.join(coreDir, rel))}  ${rel}\n`);
  return crypto.createHash('sha256').update(lines.join('')).digest('hex');
}

// 지금 core/로 MANIFEST를 다시 쓴다(ott-setup이 설치·교체 직후에 부른다).
export function writeManifest(coreDir) {
  const lines = coreFiles(coreDir).map((rel) => `${fileHash(path.join(coreDir, rel))}  ${rel}\n`);
  fs.writeFileSync(path.join(coreDir, MANIFEST), `# ott-setup이 쓴 고정 코드 해시. 손으로 고치지 않는다.\n${lines.join('')}`);
}

// MANIFEST와 지금 core/를 견준다. 결과: [{ level, path, msg }]. 파일 단위로 알리므로 path는 JSON 경로가 아니라
// 프로젝트 기준 파일 경로(core/…)다(spec.md 작업 목록을 가리킬 때와 같은 예외).
export function checkManifest(coreDir) {
  const out = [];
  const err = (rel, msg) => out.push({ level: '오류', path: `core/${rel}`, msg });
  const restore = 'ott-setup의 원본으로 복원하세요.';
  let text;
  try {
    text = fs.readFileSync(path.join(coreDir, MANIFEST), 'utf8');
  } catch {
    err(MANIFEST, `없어서 고정 코드가 바뀌었는지 알 수 없어요. ${restore}`);
    return out;
  }
  const listed = new Map();
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    const rel = m?.[2];
    if (!m || rel.split('/').some((s) => s === '' || s === '.' || s === '..') || path.isAbsolute(rel)) {
      err(MANIFEST, `${i + 1}번째 줄을 읽을 수 없어요. ${restore}`);
      return;
    }
    listed.set(rel, m[1]);
  });
  for (const [rel, hash] of listed) {
    const file = path.join(coreDir, rel);
    if (!fs.existsSync(file)) err(rel, `고정 코드 파일이 없어요. ${restore}`);
    else if (fileHash(file) !== hash) err(rel, `고정 코드가 MANIFEST와 달라요(고쳐졌어요). ${restore}`);
  }
  for (const rel of coreFiles(coreDir)) {
    if (!listed.has(rel)) err(rel, `MANIFEST에 없는 파일이에요. 고정 코드에 파일을 더하지 말고 ${restore}`);
  }
  return out;
}
