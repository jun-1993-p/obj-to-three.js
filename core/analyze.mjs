// 형상 분석. 빌드·검사 때 Node에서만 돈다(조절기 화면에는 들어가지 않는다).
//
// 곡면 특징 후보: 파츠 하나의 한 축에서 좌표가 좁은 범위에 촘촘히 모인 곳(모깎기, 곡선, 둥근 모서리).
//  늘이는 구간이 지나가면 곡선이 찌그러지므로 형상 유지 후보다. 고칠지는 설정(keep)에 적은 대로다.
//  - 축마다 서로 다른 좌표(0.1mm 단위로 반올림)를 정렬해, 연달아 CURVE_COUNT개가 CURVE_SPAN_MM 안에 들면 그 범위를 후보로 본다.
//  - 좌표가 촘촘한지만 보므로, 잘게 나눈 평평한 면도 후보가 될 수 있다(알림이라 구현은 막지 않는다).
//  - 겹치거나 닿는 범위는 하나로 합친다. 결과 순서는 파츠 순서 → 축(x, y, z) → 범위 시작. 같은 입력이면 같은 결과다.
//  - 단위가 미정이면 OBJ 단위를 mm로 본다.
import { UNIT_MM } from './engine.mjs';

export const CURVE_COUNT = 5;
export const CURVE_SPAN_MM = 20;

// 결과: [{ part, axis, range: [시작, 끝] }] (OBJ 단위)
export function curveFeatures(config, model) {
  const scale = UNIT_MM[config?.model?.unit] ?? 1; // OBJ 단위 → mm
  const toMm = (v) => Math.round(v * scale * 10) / 10;
  const toObj = (mm) => mm / scale;
  const out = [];
  for (const p of model.parts) {
    if (p.name === '') continue;
    for (let a = 0; a < 3; a++) {
      const seen = new Set();
      for (let i = a; i < p.positions.length; i += 3) seen.add(toMm(p.positions[i]));
      const sorted = [...seen].sort((x, y) => x - y);
      let open = null; // 지금 넓히는 후보 범위(mm)
      for (let i = 0; i + CURVE_COUNT - 1 < sorted.length; i++) {
        const [lo, hi] = [sorted[i], sorted[i + CURVE_COUNT - 1]];
        if (hi - lo > CURVE_SPAN_MM) continue;
        if (open && lo <= open[1]) open[1] = Math.max(open[1], hi);
        else out.push({ part: p.name, axis: 'xyz'[a], mm: (open = [lo, hi]) });
      }
    }
  }
  return out.map(({ part, axis, mm }) => ({ part, axis, range: mm.map(toObj) }));
}
