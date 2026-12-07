// 작업 목록 항목 하나의 확인(Node). ott-build(체크하기 전)와 ott-review(다시 검사)가 같은 판정을 쓴다.
// verifyWorkItem(dir, config, item) → [{ level, path, msg }]. 오류가 없으면 그 항목은 통과다.
// item은 spec.mjs workPlan의 항목({ kind, ref?, text }). config는 spec.md 설정 블록과 같은 config.json이어야 한다.
// 화면이 실제로 그렇게 보이는지(브라우저)는 여기서 보지 않는다(screen-review.mjs의 screenBrowser).
import fs from 'node:fs';
import path from 'node:path';
import { parseObj } from './obj.mjs';
import { checkConfig, esc } from './config-check.mjs';
import { loadExtensions } from './ext-load.mjs';
import { reviewValues } from './review.mjs';
import { deform, limits, measure } from './engine.mjs';
import { BUILD_RECORD, screenProblems } from './lib.mjs';
import { coreHash } from './manifest.mjs';
import { screenStatic } from './screen-review.mjs';

const isUnder = (p, root) => p === root || p.startsWith(root + '/');
const keepPath = (p) => /^\/parts\/[^/]+\/(keep|anchor)(\/|$)/.test(p);
// 엔진이 변형·한계에 쓰지 않는 항목: 이 오류는 값을 돌려 보는 항목(슬라이더 등)을 막지 않는다(뒤 항목에서 고친다)
const ENGINE_FREE = ['/finishes', '/screen', '/layout', '/behaviors', '/cases', '/instruction', '/marks'];
const FOLLOW_TOLERANCE_MM = 0.01;

// OBJ를 파싱한다. 결과: { model } 또는 { model: null, error: 오류 한 건 }
export function parseProjectModel(dir, config) {
  try {
    return { model: parseObj(fs.readFileSync(path.resolve(dir, config.model.obj), 'utf8')) };
  } catch (e) {
    return { model: null, error: { level: '오류', path: '/model/obj', msg: `OBJ를 읽을 수 없어요(${e.code ?? e.message}). ott-setup부터 다시 하세요.` } };
  }
}

// 설정 검사(확장 파일 포함): ott.mjs check와 같은 판정. 결과 { findings, model, exts }
function checkAll(dir, config) {
  const { model, error } = parseProjectModel(dir, config);
  const out = error ? [error] : [];
  const loaded = loadExtensions(dir, config);
  for (const e of loaded.errors) out.push({ level: '오류', path: e.path, msg: e.msg });
  return { findings: [...checkConfig(config, model, loaded.exts), ...out], model, exts: loaded.exts };
}

export function verifyWorkItem(dir, config, item) {
  const out = [];
  const err = (p, msg) => out.push({ level: '오류', path: p, msg });
  const { findings, model, exts } = checkAll(dir, config);
  const errors = findings.filter((f) => f.level === '오류');
  const pick = (test) => errors.filter((f) => f.path === '/' || test(f.path));
  // 엔진으로 값을 돌려 보는 항목: 엔진이 쓰는 설정이 오류 없이 통과해야 돌릴 수 있다. 결과: 돌렸으면 true
  const engineReady = () => {
    const blocking = errors.filter((f) => !ENGINE_FREE.some((r) => isUnder(f.path, r)));
    if (blocking.length) {
      out.push(...blocking);
      return false;
    }
    if (config.model?.unit === undefined || config.model?.unit === null) {
      err('/model/unit', '단위가 미정이라 잰 치수를 확인할 수 없어요. ott-plan에서 단위를 정하세요.');
      return false;
    }
    return true;
  };
  const review = (test) => {
    if (engineReady()) out.push(...reviewValues(config, model, exts).findings.filter((f) => f.level === '오류' && test(f.path)));
  };
  const ref = item.ref === undefined ? '' : esc(String(item.ref));

  switch (item.kind) {
    case 'parts':
      out.push(...pick((p) => isUnder(p, '/item') || isUnder(p, '/model') || (isUnder(p, '/parts') && !keepPath(p) && !/^\/parts\/[^/]+\/hitboxes(\/|$)/.test(p))));
      break;
    case 'bands':
      out.push(...pick((p) => isUnder(p, '/bands')));
      break;
    case 'builtins':
      out.push(...pick((p) => isUnder(p, '/builtins')));
      break;
    case 'finishes':
      out.push(...pick((p) => isUnder(p, '/finishes')));
      break;
    case 'keep':
      review(keepPath);
      break;
    case 'slider':
      // '/sliders'는 한계를 계산하지 못한 것(모든 슬라이더에 걸림)
      review((p) => p === '/sliders' || isUnder(p, `/sliders/${ref}`));
      break;
    case 'follow':
      out.push(...pick((p) => isUnder(p, `/follows/${ref}`)));
      if (!out.length && engineReady()) out.push(...followProblems(config, model, exts, item.ref));
      break;
    case 'rule':
      // 부착 관계는 한계가 지킨다: 모든 슬라이더의 세 점에서 막히거나 한계를 넘는 곳이 없어야 한다
      out.push(...pick((p) => isUnder(p, `/rules/${ref}`)));
      if (!out.length) review((p) => isUnder(p, '/sliders'));
      break;
    case 'ext-transform':
    case 'ext-overlap':
      review((p) => p === '/extensions' || isUnder(p, `/extensions/${ref}`));
      break;
    case 'screen':
      if (!fs.existsSync(path.join(dir, 'screen'))) err('screen/', '화면 파일이 없어요. ott-build의 start를 다시 돌리면 기본 레이아웃을 복사해요.');
      else out.push(...screenProblems(dir), ...screenStatic(dir));
      break;
    case 'lib':
      out.push(...errors, ...screenProblems(dir));
      if (!out.some((f) => f.level === '오류')) out.push(...libProblems(dir, config));
      break;
    default:
      err('spec.md', `모르는 작업 종류 '${item.kind}'예요. ott-setup으로 core/와 스킬을 맞추세요.`);
  }
  return out;
}

// 따라 바뀌는 치수: 슬라이더마다 한계의 최솟값·최댓값에서 재어, 어느 슬라이더로든 바뀌고 하한(min) 밑으로 가지 않는지
function followProblems(config, model, exts, id) {
  const f = config.follows[id];
  const at = `/follows/${esc(id)}`;
  const original = measure(config, f.measure);
  const lim = limits(config, model, {}, exts);
  let moved = false;
  for (const [sid, { min, max }] of Object.entries(lim)) {
    for (const v of [min, max]) {
      const got = measure(config, f.measure, deform(config, model, { [sid]: v }, exts).amounts);
      if (Math.abs(got - original) > FOLLOW_TOLERANCE_MM) moved = true;
      if (Number.isFinite(f.min) && got < f.min - FOLLOW_TOLERANCE_MM) {
        return [{ level: '오류', path: at, msg: `슬라이더 '${sid}' ${Math.round(v * 100) / 100}mm에서 ${Math.round(got * 100) / 100}mm로 하한 ${f.min}mm보다 짧아요. 구간이나 확장을 고치세요.` }];
      }
    }
  }
  return moved ? [] : [{ level: '오류', path: at, msg: '어느 슬라이더를 움직여도 바뀌지 않아요. 잰 곳이 늘이는 구간을 지나게 구간을 고치세요.' }];
}

// lib/가 지금 core/·OBJ·설정·화면·확장으로 만든 것인지
export function libProblems(dir, config) {
  const out = [];
  const rebuild = '`node core/ott.mjs build`로 다시 만드세요.';
  const lib = path.join(dir, 'lib');
  let record;
  try {
    record = JSON.parse(fs.readFileSync(path.join(lib, BUILD_RECORD), 'utf8'));
  } catch {
    return [{ level: '오류', path: 'lib/', msg: `lib/가 없거나 만든 기록(${BUILD_RECORD})이 없어요. ${rebuild}` }];
  }
  const stale = (p, why) => out.push({ level: '오류', path: p, msg: `${why} ${rebuild}` });
  if (record.core !== coreHash(path.join(dir, 'core'))) stale(`lib/${BUILD_RECORD}`, 'lib/를 만든 뒤 core/가 바뀌었어요.');
  if (record.obj !== config.model.hash) stale(`lib/${BUILD_RECORD}`, 'lib/를 만든 OBJ가 지금 OBJ와 달라요.');
  const configJs = `window.OTT_CONFIG = ${JSON.stringify(config)};`;
  const libConfig = path.join(lib, 'config.js');
  if (!fs.existsSync(libConfig) || !fs.readFileSync(libConfig, 'utf8').includes(configJs)) stale('lib/config.js', 'lib/의 설정이 지금 config.json과 달라요.');
  if (!fs.existsSync(path.join(lib, 'model.js'))) stale('lib/model.js', 'lib/model.js가 없어요.');
  // 화면 파일(index.html은 고정 코드 자리를 바꾸므로 빼고)과 확장 파일은 그대로 복사돼 있어야 한다
  const copies = [
    ...filesUnder(path.join(dir, 'screen')).filter((f) => f !== 'index.html').map((f) => [`screen/${f}`, f]),
    ...filesUnder(path.join(dir, 'ext')).map((f) => [`ext/${f}`, `ext/${f}`]),
  ];
  for (const [src, dst] of copies) {
    const a = path.join(dir, src);
    const b = path.join(lib, dst);
    if (!fs.existsSync(b) || !fs.readFileSync(a).equals(fs.readFileSync(b))) stale(`lib/${dst}`, `${src}가 lib/에 반영돼 있지 않아요.`);
  }
  return out;
}

function filesUnder(d, base = d) {
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    return e.isDirectory() ? filesUnder(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  });
}
