// 전역 기본값 폴더(~/.ott, ADR-0003). 같은 사용자가 프로젝트마다 다시 쓰는 값: 수정한 기본 레이아웃(screen/), 사례(cases/) 등.
// 우선순위는 프로젝트 > 전역 > 스킬 기본값이다. 전역 파일이 없거나 깨지면 없는 것으로 보고 진행한다.
// OTT_HOME 환경 변수가 있으면 그 폴더를 전역 폴더로 쓴다(시험용).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ottHome = () => process.env.OTT_HOME || path.join(os.homedir(), '.ott');
const CORE_MARK = '<!-- ott:core -->';

// 고정 코드(core/viewer.js)의 연결 약속 번호. 못 찾으면 예외(core/가 망가졌다).
export function coreContract(coreDir) {
  const m = /var CONTRACT = (\d+)/.exec(fs.readFileSync(path.join(coreDir, 'viewer.js'), 'utf8'));
  if (!m) throw new Error('core/viewer.js에서 약속 번호를 못 찾았어요. ott-setup으로 고정 코드를 다시 설치하세요.');
  return Number(m[1]);
}

const filesIn = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? filesIn(p) : [p];
});

// 화면 폴더가 쓰는 약속 번호들: 화면 스크립트(.js, .html 안의 것)의 OTT.start({ ..., contract: N }). 글자만 본다.
// OTT.start( 뒤 가까운 곳(400자)의 첫 contract를 그 호출의 번호로 본다(앞 인자에 { }가 있어도 된다).
export function screenContracts(dir) {
  const found = filesIn(dir).filter((f) => /\.(js|html?)$/i.test(f)).flatMap((f) => {
    const text = fs.readFileSync(f, 'utf8');
    return [...text.matchAll(/OTT\.start\(/g)].map((m) => /\bcontract\s*:\s*(\d+)/.exec(text.slice(m.index, m.index + 400)))
      .filter(Boolean).map((m) => Number(m[1]));
  });
  return [...new Set(found)];
}

// 화면 폴더를 다른 프로젝트에 복사해 쓸 수 있는지. 쓸 수 있으면 null, 아니면 이유 한 문장.
export function screenUnusable(dir, contract) {
  if (!fs.existsSync(path.join(dir, 'index.html'))) return 'index.html이 없어요';
  if (fs.readFileSync(path.join(dir, 'index.html'), 'utf8').split(CORE_MARK).length !== 2) return `index.html에 ${CORE_MARK} 자리가 한 번 있어야 해요`;
  const found = screenContracts(dir);
  if (!found.length) return '화면 스크립트에서 OTT.start의 약속 번호를 못 찾았어요';
  const other = found.find((n) => n !== contract);
  if (other !== undefined) return `약속 ${other}을 쓰는데 고정 코드는 약속 ${contract}이에요`;
  return null;
}

// 전역 화면(~/.ott/screen/): 없으면 null, 있으면 { dir, problem }(problem이 null이면 쓸 수 있다)
export function globalScreen(coreDir) {
  const dir = path.join(ottHome(), 'screen');
  if (!fs.existsSync(dir)) return null;
  let problem;
  try {
    problem = screenUnusable(dir, coreContract(coreDir));
  } catch (e) {
    problem = `읽을 수 없어요(${e.code ?? e.message})`;
  }
  return { dir, problem };
}
