// 화면 상수 파일(screen/consts.js). 약속은 docs/screen.md의 '화면 상수'.
// 화면 코드의 리터럴(버튼 선택지, 시작값, 색 등)을 떼어 둔 파일이라 ott-edit이 코드를 건드리지 않고 값만 고칠 수 있다.
//  - 내용은 `SCREEN_CONSTS = { ... };` 한 문장이고 중괄호 안은 JSON이다(주석·다른 문장 없음).
//    화면이 file://에서도 열려야 해서 JSON 파일을 불러오지 않고 classic 스크립트로 읽는다.
//  - 슬라이더 id를 키로 한 숫자 목록은 그 슬라이더의 선택지로 보고, 바깥 범위(mm) 안이어야 한다.
// 결과 문장의 path는 프로젝트 기준 파일 경로(screen/consts.js)이고, 선택지 문제는 그 안의 JSON 경로를 덧붙인다.
import fs from 'node:fs';
import path from 'node:path';
import { measure } from './engine.mjs';

export const CONSTS_FILE = 'consts.js';
export const CONSTS_NAME = 'SCREEN_CONSTS';
const AT = `screen/${CONSTS_FILE}`;
const SHAPE = `\`${CONSTS_NAME} = { ... };\` 한 문장(중괄호 안은 JSON)`;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const esc = (k) => String(k).replace(/~/g, '~0').replace(/\//g, '~1');

// 글 → { consts } 또는 { error }
export function parseScreenConsts(text) {
  const m = new RegExp(`^\\uFEFF?\\s*${CONSTS_NAME}\\s*=\\s*(\\{[\\s\\S]*\\})\\s*;?\\s*$`).exec(text);
  if (!m) return { error: `${SHAPE}이어야 해요. 주석이나 다른 문장을 두지 마세요.` };
  let consts;
  try {
    consts = JSON.parse(m[1]);
  } catch (e) {
    return { error: `중괄호 안이 JSON이 아니에요(${e.message}). 키는 큰따옴표로 감싸고, 리터럴만 두세요.` };
  }
  return isObj(consts) ? { consts } : { error: `${SHAPE}이어야 해요.` };
}

// 값 → 파일 글(ott-edit이 고친 뒤 쓴다)
export const formatScreenConsts = (consts) => `${CONSTS_NAME} = ${JSON.stringify(consts, null, 2)};\n`;

// 슬라이더의 바깥 범위(mm). 두께 슬라이더처럼 min·max를 생략하면 원본 치수다.
function outer(config, s) {
  let original = null;
  try {
    original = measure(config, s.measure);
  } catch { /* 재는 곳이 틀린 설정은 check가 알린다 */ }
  return [Number.isFinite(s.min) ? s.min : original, Number.isFinite(s.max) ? s.max : original];
}

// 선택지 문제: 슬라이더 id 키의 숫자 목록에 바깥 범위 밖의 값이 있으면 [{ key, msg }]
export function constsChoiceProblems(consts, config) {
  const sliders = isObj(config?.sliders) ? config.sliders : {};
  const out = [];
  for (const [key, list] of Object.entries(consts)) {
    if (!isObj(sliders[key]) || !Array.isArray(list) || !list.length || !list.every((v) => typeof v === 'number')) continue;
    const [lo, hi] = outer(config, sliders[key]);
    const bad = list.filter((v) => !Number.isFinite(v) || (Number.isFinite(lo) && v < lo) || (Number.isFinite(hi) && v > hi));
    if (bad.length) out.push({ key, msg: `슬라이더 '${key}'의 선택지 ${bad.join(', ')}가 바깥 범위(${lo ?? '?'}~${hi ?? '?'}mm) 밖이에요. 범위 안의 값으로 고치거나 ott-plan에서 바깥 범위를 바꾸세요.` });
  }
  return out;
}

// screenDir/consts.js를 본다. 없으면 빈 배열(없어도 되는 파일이다). 모양이 틀리거나 선택지가 범위 밖이면 [오류].
export function screenConstsProblems(screenDir, config) {
  const file = path.join(screenDir, CONSTS_FILE);
  if (!fs.existsSync(file)) return [];
  const r = parseScreenConsts(fs.readFileSync(file, 'utf8'));
  if (r.error) return [{ level: '오류', path: AT, msg: r.error }];
  return constsChoiceProblems(r.consts, config).map((p) => ({ level: '오류', path: `${AT}#/${esc(p.key)}`, msg: p.msg }));
}
