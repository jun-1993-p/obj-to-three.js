// review의 값·형상 점검. Node 엔진으로만 돈다(화면 확인은 브라우저 쪽 review가 따로 한다).
// 설정 검사(check)를 오류 없이 통과한 설정·모델·확장 묶음을 받는다.
//
// 슬라이더마다 세 점(한계의 최솟값·가운데·최댓값, 다른 슬라이더는 원본 값)에서 본다. 연동(also)은 그 슬라이더와
// 함께 움직인 치수까지 본다. 슬라이더끼리의 모든 조합은 돌지 않는다.
//  (a) 잰 치수: 모든 슬라이더·연동의 재는 곳(from·to)에 있던 꼭짓점을 변형 결과에서 다시 재어 슬라이더 값과 견준다.
//      재는 곳에 꼭짓점이 없으면 형상에서 잴 수 없으므로 엔진이 잰 값과 견주고 알린다.
//  (b) 형상 유지: keep 축에서 파츠의 꼭짓점이 모두 같은 만큼만 옮겨졌는지. 확장이 새 면을 돌려줘 꼭짓점 수가
//      달라지면 꼭짓점을 짝지을 수 없으므로 그 축의 상자 길이로 견준다.
//  (c) 간섭: 그 값에서 엔진이 막는 원인(간섭·구간 소진·부착 관계)이 없는지.
//  (d) 한계 너머: 최솟값·최댓값에서 BEYOND_MM 더 간 값이 한계로 맞춰지고, 바깥 범위 안이면 실제로 막히는지.
//  확장이 있으면 점마다 두 번 실행 비교(extensionTrial)를 하고, 오류는 파일 이름과 함께 그 확장 항목 경로로 알린다.
import {
  AXES, BOX_TOLERANCE, ExtensionError, UNIT_MM, clampValues, deform, extensionTrial, limits, measure, whyBlocked,
} from './engine.mjs';
import { esc } from './config-check.mjs';

export const VALUE_TOLERANCE_MM = 0.01;
export const BEYOND_MM = 0.1;

const fmt = (v) => String(Math.round(v * 100) / 100);
const POINT_NAMES = ['최솟값', '가운데', '최댓값'];

// 결과: { findings: [{ level, path, msg }], points: [보고 문장] }
export function reviewValues(config, model, exts = {}) {
  const findings = [];
  const points = [];
  const seen = new Set();
  // 같은 곳·같은 검사의 문제는 처음 한 번만 알린다(세 점에서 되풀이되기 쉽다)
  const add = (level, key, path, msg) => {
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ level, path, msg });
  };
  const sliders = Object.entries(config.sliders ?? {});
  if (!sliders.length) return { findings, points };
  const scale = UNIT_MM[config.model?.unit];
  if (scale === undefined) {
    add('알림', 'unit', '/model/unit', '단위가 미정이라 슬라이더 값·형상 점검을 못 했어요. ott-plan에서 단위를 정하세요.');
    return { findings, points };
  }
  const entries = Array.isArray(config.extensions) ? config.extensions : [];
  const extPath = (file) => {
    const i = entries.findIndex((e) => e?.file === file);
    return i < 0 ? '/extensions' : `/extensions/${i}/file`;
  };
  // 확장 오류·어긋남: 파일 이름이 든 문장 뒤에 고치는 방법을 붙인다
  const extFound = (file, msg) => add('오류', `ext|${msg}`, extPath(file), `${msg} ${file}을 고치세요(예외·형식 오류 없이, 같은 입력에 같은 답).`);

  const original = Object.fromEntries(sliders.map(([id, s]) => [id, measure(config, s.measure)]));
  // 슬라이더 값 묶음에서 맞아야 할 치수 [{ path, measure, target }]
  const targets = (values) => sliders.flatMap(([id, s]) => {
    const v = id in values ? values[id] : original[id];
    return [
      { path: `/sliders/${esc(id)}/measure`, measure: s.measure, target: v },
      ...(s.also ?? []).map((o, k) => ({ path: `/sliders/${esc(id)}/also/${k}/measure`, measure: o.measure, target: (measure(config, o.measure) * v) / original[id] })),
    ];
  });
  const namedParts = model.parts.map((p, k) => [p, k]).filter(([p]) => p.name !== '');

  let lim;
  try {
    lim = limits(config, model, {}, exts);
  } catch (e) {
    add('오류', 'limits', '/sliders', `한계를 계산할 수 없어요(${e.message}). check 결과를 보고 설정을 고치세요.`);
    return { findings, points };
  }

  for (const [id, s] of sliders) {
    const at = `/sliders/${esc(id)}`;
    const { min, max, minWhy, maxWhy } = lim[id];
    for (const why of [minWhy, maxWhy]) {
      if (why.kind === 'ext') extFound(why.file, `슬라이더 '${id}'의 한계가 확장 오류에서 멈췄어요. ${why.detail}`);
      if (why.kind === 'solve') add('오류', `${id}|solve`, at, `원본 값에서 풀 수 없어요(${why.label}). 재는 곳이나 adjust를 고치세요.`);
    }
    const vals = [min, (min + max) / 2, max];
    const alsoText = (s.also ?? []).map((o) => {
      const r = (v) => fmt((measure(config, o.measure) * v) / original[id]);
      return ` / 연동 슬라이더 치수 ${o.measure.axis} ${vals.map(r).join(' · ')}`;
    }).join('');
    points.push(`점검 ${id}(${s.label ?? id}): ${vals.map((v, i) => `${POINT_NAMES[i]} ${fmt(v)}`).join(' · ')}${alsoText} (mm)`);

    vals.forEach((v, i) => {
      const where = `슬라이더 '${id}' ${POINT_NAMES[i]} ${fmt(v)}mm에서`;
      const values = { [id]: v };
      let r;
      try {
        r = deform(config, model, values, exts);
      } catch (e) {
        if (!(e instanceof ExtensionError)) throw e;
        extFound(e.file, `${where} ${e.message}`);
        return;
      }
      // (a) 잰 치수
      for (const t of targets(values)) {
        const got = shapeMeasure(config, model, r, t.measure);
        if (!got) {
          add('알림', `${t.path}|noshape`, t.path, `재는 곳(${t.measure.axis} ${t.measure.from}, ${t.measure.to})에 꼭짓점이 없어 형상에서 잴 수 없어요. 엔진이 잰 값만 봤어요. 파츠 면이 있는 곳을 재게 하세요.`);
          const e = measure(config, t.measure, r.amounts);
          if (Math.abs(e - t.target) > VALUE_TOLERANCE_MM) {
            add('오류', `${t.path}|${id}|value`, t.path, `${where} 잰 치수가 ${fmt(e)}mm인데 ${fmt(t.target)}mm여야 해요. 슬라이더끼리 같은 치수를 정하는지 보고 재는 곳이나 adjust를 고치세요.`);
          }
          continue;
        }
        const [lo, hi] = got.map((g) => g * scale);
        if (Math.max(Math.abs(lo - t.target), Math.abs(hi - t.target)) > VALUE_TOLERANCE_MM) {
          const shown = Math.abs(hi - lo) <= VALUE_TOLERANCE_MM ? fmt(lo) : `${fmt(lo)}~${fmt(hi)}`;
          add('오류', `${t.path}|${id}|value`, t.path, `${where} 형상에서 잰 치수가 ${shown}mm인데 ${fmt(t.target)}mm여야 해요. 재는 곳(from·to)의 꼭짓점이 구간과 다르게 움직여요(형상 유지·내장 변형·확장 변형). 재는 곳이나 그 파츠의 변형을 고치세요.`);
        }
      }
      // (b) 형상 유지
      for (const [p, k] of namedParts) {
        const keep = config.parts?.[p.name]?.keep;
        if (typeof keep !== 'string') continue;
        const q = r.parts[k].positions;
        for (const ax of keep) {
          const grew = keepStretch(p.positions, q, AXES[ax]) * scale;
          if (grew > VALUE_TOLERANCE_MM) {
            const path = `/parts/${esc(p.name)}/keep`;
            add('오류', `${path}|${ax}`, path, `${where} 형상 유지 파츠 '${p.name}'이 ${ax}로 ${fmt(grew)}mm 늘거나 찌그러졌어요. 그 파츠를 늘이는 변형(내장 변형·확장 변형)을 고치세요.`);
          }
        }
      }
      // (c) 간섭
      const why = whyBlocked(config, model, values, exts);
      if (why?.kind === 'ext') extFound(why.file, `${where} ${why.detail}`);
      else if (why) add('오류', `${id}|blocked`, at, `${where} 막혀요(${why.label}). 한계가 막는 값을 지나쳤어요. 구간·간섭용 상자를 고치세요.`);
      // 확장: 두 번 실행 비교
      if (entries.length) for (const f of extensionTrial(config, model, values, exts)) extFound(f.file, `${where} ${f.msg}`);
    });

    // (d) 한계 너머
    const outer = [Number.isFinite(s.min) ? s.min : original[id], Number.isFinite(s.max) ? s.max : original[id]];
    for (const [end, dir, why, name] of [[min, -1, minWhy, '최솟값'], [max, 1, maxWhy, '최댓값']]) {
      if (why.kind === 'ext') continue; // 위에서 알렸다
      const beyond = end + dir * BEYOND_MM;
      const clamped = clampValues(config, model, { [id]: beyond }, exts)[id];
      if (!(Math.abs(clamped - end) <= VALUE_TOLERANCE_MM)) {
        add('오류', `${id}|clamp|${dir}`, at, `${name} ${fmt(end)}mm 너머 ${fmt(beyond)}mm가 ${fmt(clamped)}mm로 맞춰져 한계를 넘어요. 구간·간섭용 상자를 고치세요.`);
      }
      if (beyond >= outer[0] && beyond <= outer[1] && !whyBlocked(config, model, { [id]: beyond }, exts)) {
        add('오류', `${id}|early|${dir}`, at, `${name} ${fmt(end)}mm(${why.label}) 너머 ${fmt(beyond)}mm가 막히지 않아요. 한계가 막는 것 없이 멈췄어요. 확장이 같은 입력에 같은 답을 내는지 보세요.`);
      }
    }
  }
  return { findings, points };
}

// 재는 곳 from·to에 있던 꼭짓점(이름 있는 파츠, 꼭짓점 수가 그대로인 것만)을 변형 결과에서 다시 잰다.
// 결과 [가장 짧은, 가장 긴](OBJ 단위). 어느 쪽에도 꼭짓점이 없으면 null.
function shapeMeasure(config, model, r, m) {
  const a = AXES[m.axis];
  const from = [Infinity, -Infinity]; // 옮겨진 좌표의 [최소, 최대]
  const to = [Infinity, -Infinity];
  const put = (span, v) => { span[0] = Math.min(span[0], v); span[1] = Math.max(span[1], v); };
  model.parts.forEach((p, k) => {
    const q = r.parts[k].positions;
    if (p.name === '' || q.length !== p.positions.length) return;
    for (let i = a; i < q.length; i += 3) {
      if (Math.abs(p.positions[i] - m.from) <= BOX_TOLERANCE) put(from, q[i]);
      if (Math.abs(p.positions[i] - m.to) <= BOX_TOLERANCE) put(to, q[i]);
    }
  });
  if (from[0] === Infinity || to[0] === Infinity) return null;
  return [to[0] - from[1], to[1] - from[0]];
}

// 형상 유지 축 a에서 파츠가 늘거나 찌그러진 정도(OBJ 단위). 꼭짓점 수가 같으면 꼭짓점마다 옮겨진 거리의 차,
// 다르면(확장이 새 면을 돌려줌) 꼭짓점을 짝지을 수 없으므로 상자 길이의 차.
function keepStretch(before, after, a) {
  if (before.length === after.length) return width(spanOf(before.length, a, (i) => after[i] - before[i]));
  return Math.abs(width(spanOf(after.length, a, (i) => after[i])) - width(spanOf(before.length, a, (i) => before[i])));
}

// 축 a의 좌표 번호 i마다 value(i)를 모은 [최소, 최대]
function spanOf(length, a, value) {
  const span = [Infinity, -Infinity];
  for (let i = a; i < length; i += 3) {
    const v = value(i);
    if (v < span[0]) span[0] = v;
    if (v > span[1]) span[1] = v;
  }
  return span;
}
const width = ([lo, hi]) => hi - lo;
