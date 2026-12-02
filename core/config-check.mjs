// 설정 JSON 검사기. 결과는 [{ level: '오류'|'알림', path, msg }].
// path는 JSON 포인터(/parts/다리 1/box)이고 msg는 사람이 바로 고칠 수 있는 한 문장이다.
import { boxOf } from './obj.mjs';

const UNITS = ['mm', 'cm', 'm'];
const BOX_TOLERANCE = 0.005;

export const esc = (s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
const unesc = (s) => s.replace(/~1/g, '/').replace(/~0/g, '~');
const round = (x) => Math.round(x * 1000) / 1000;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function resolvePointer(root, ptr) {
  let cur = root;
  for (const seg of ptr.split('/').slice(1)) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = cur[unesc(seg)];
  }
  return cur;
}

export function checkConfig(config, model) {
  const out = [];
  const err = (path, msg) => out.push({ level: '오류', path, msg });
  const note = (path, msg) => out.push({ level: '알림', path, msg });

  if (!isObj(config)) {
    err('/', '설정 JSON의 최상위는 { } 객체여야 해요.');
    return out;
  }

  // 필수 항목
  for (const k of ['item', 'model', 'parts']) {
    if (config[k] === undefined) err('/' + k, '필수 항목이 없어요. 추가하세요.');
  }
  if (isObj(config.item)) {
    if (!/^[a-z0-9-]+$/.test(config.item.id ?? '')) {
      err('/item/id', `물체ID '${config.item.id ?? ''}'에 쓸 수 없는 글자가 있어요. 영문 소문자·숫자·하이픈만 쓰세요.`);
    }
    if (!config.item.name) err('/item/name', '물체 이름이 없어요. 추가하세요.');
  } else if (config.item !== undefined) err('/item', '{ "id": ..., "name": ... } 모양으로 적으세요.');

  if (isObj(config.model)) {
    if (typeof config.model.obj !== 'string' || !config.model.obj) err('/model/obj', 'OBJ 경로가 없어요. 추가하세요.');
    if (config.model.unit === undefined || config.model.unit === null) {
      note('/model/unit', '단위가 미정이에요. 좌표는 OBJ 그대로 두고, ott-plan에서 단위를 물어보세요. 정해지기 전에는 슬라이더에 단위를 못 붙여요.');
    } else if (!UNITS.includes(config.model.unit)) {
      err('/model/unit', `단위 '${config.model.unit ?? ''}'를 몰라요. ${UNITS.join(', ')} 중 하나를 쓰세요.`);
    }
  } else if (config.model !== undefined) err('/model', '{ "obj": ..., "unit": ... } 모양으로 적으세요.');

  if (config.parts !== undefined && !isObj(config.parts)) err('/parts', '파츠 이름을 키로 하는 { } 객체여야 해요.');

  // 파츠 ↔ OBJ
  if (model && isObj(config.parts)) {
    const real = new Map(model.parts.map((p) => [p.name, p]));
    const roles = new Map();
    const namedParts = model.parts.filter((p) => p.name !== '');
    if (namedParts.length === 1) {
      note('/parts', `파츠가 '${namedParts[0].name}' 하나뿐이라 늘이기만 할 수 있어요. 파츠별 이동·간섭 한계·파츠별 두께 하한·분해 보기는 쓸 수 없어요(구간 소진 한계와 형상 유지는 그대로예요). 쪼개려면 그룹을 나눠 다시 내보내세요. 자동으로 쪼개지 않아요.`);
    }
    for (const p of model.parts) {
      if (p.candidate) {
        // 조각이 하나뿐이면 어차피 파츠 하나로 처리하므로 후보 알림은 위 알림과 겹쳐 생략한다
        if (model.parts.length > 1) note('/parts/' + esc(p.name), `후보 '${p.name}'은 그룹이 없는 OBJ에서 이어진 면 묶음으로 뽑은 것이라 미정이에요. ott-plan에서 어떤 파츠인지 물어보세요.`);
        if (!(p.name in config.parts)) continue;
      }
      if (p.name === '') {
        note('/parts', 'OBJ에 이름 없는 그룹(첫 g 앞의 면)이 있어요. 파츠로 만들지 않아요. ott-plan에서 어떻게 할지 물어보세요.');
      } else if (!(p.name in config.parts)) err('/parts', `OBJ의 파츠 '${p.name}'이 빠졌어요. 추가하세요.`);
    }
    for (const [name, part] of Object.entries(config.parts)) {
      const at = '/parts/' + esc(name);
      const geo = real.get(name);
      if (!geo || name === '') {
        const names = model.parts.filter((p) => p.name).map((p) => p.name).join(', ');
        err(at, `OBJ에 '${name}'이 없어요. OBJ의 원래 이름을 쓰세요: ${names}`);
        continue;
      }
      if (!isObj(part)) {
        err(at, '{ "role": ..., "box": ... } 모양으로 적으세요.');
        continue;
      }
      if (!part.role) err(at + '/role', '역할 이름이 없어요. 추가하세요.');
      else if (roles.has(part.role)) err(at + '/role', `역할 이름 '${part.role}'이 '${roles.get(part.role)}'과 겹쳐요. 번호를 다르게 붙이세요.`);
      else roles.set(part.role, name);

      const box = boxOf(geo.positions);
      const want = box.flat();
      const got = Array.isArray(part.box) ? part.box.flat() : null;
      if (!got || got.length !== 6 || got.some((v, i) => !(Math.abs(v - want[i]) <= BOX_TOLERANCE))) {
        err(at + '/box', `OBJ와 어긋나요. ${JSON.stringify(box.map((p) => p.map(round)))}로 적으세요.`);
      }
    }
  }

  // marks: 가리키는 경로가 있어야 한다
  if (config.marks !== undefined) {
    if (!isObj(config.marks)) err('/marks', '경로를 키로 하는 { } 객체여야 해요.');
    else {
      for (const [path, mark] of Object.entries(config.marks)) {
        const at = '/marks/' + esc(path);
        const pending = path === '/model/unit'; // 미정인 단위는 값이 없어도 표시할 수 있다
        if (!path.startsWith('/') || (resolvePointer(config, path) === undefined && !pending)) {
          err(at, `가리키는 항목 '${path}'이 없어요. 있는 항목의 경로를 적으세요.`);
        }
        if (!isObj(mark) || (mark.open === undefined) === (mark.user === undefined)) {
          err(at, 'open(미정인 이유)과 user(사람이 정함) 중 하나만 적으세요.');
        }
      }
    }
  }
  return out;
}

export const formatFinding = (f) => `[${f.level}] ${f.path}: ${f.msg}`;
