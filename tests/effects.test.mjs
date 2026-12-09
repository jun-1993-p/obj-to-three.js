// 부수 효과 사실 보고(core/effects.mjs). 판정하지 않으므로 사실(표의 칸, 사실 줄, 지문)이 나오는지만 본다.
// 실험한 경우: 에이프런 두께를 모델 밖 구간으로 두면 아무것도 안 바뀜, 실제 자리면 에이프런만 크기 y,
// 지나는 다리를 묶지 않으면 다리도 크기 y, 고정한 다리 안쪽에서 늘이면 맞닿은 에이프런이 떨어짐.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixtures } from './helpers.mjs';
import { parseObj } from '../core/obj.mjs';
import { formatEffects, sideEffects } from '../core/effects.mjs';

const dir = path.join(fixtures, 'sized-table');
const model = parseObj(fs.readFileSync(path.join(dir, 'obj', 'test-sized-table.obj'), 'utf8'));
const base = () => JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
const LEGS = ['다리 1', '다리 2', '다리 3', '다리 4'];

// 에이프런 두께 슬라이더(원본 20mm). range가 없으면 모델 밖 자리표시 구간
function withApron(range, { keepLegs = false } = {}) {
  const c = base();
  c.bands.apron = { axis: 'y', range: range ?? [-202, -200], grow: 'apron', moves: 'after', label: '에이프런 두께' };
  c.sliders.apron = { label: '에이프런 두께', measure: range ? { axis: 'y', from: -30, to: -28 } : { axis: 'y', from: -202, to: -200 }, adjust: 'apron', max: 24, step: 1, thickness: true };
  if (keepLegs) for (const n of LEGS) Object.assign(c.parts[n], { keep: 'y', anchor: [c.parts[n].box[0][0] + 3, c.parts[n].box[0][1] < 0 ? -30 : 27, 33] });
  return c;
}
const slider = (fx, id) => fx.sliders.find((s) => s.id === id);

test('모델 밖 구간의 두께 슬라이더는 모양·배치를 바꾸지 않는다고 알린다(통째로 옮겨져도)', () => {
  for (const moves of ['after', 'before']) {
    const c = withApron(null);
    c.bands.apron.moves = moves;
    const fx = sideEffects(c, model);
    assert.equal(slider(fx, 'apron').none, true, moves);
    assert.ok(formatEffects(fx, c).includes('- 에이프런 두께: 어느 파츠의 크기도, 파츠끼리의 배치도 바뀌지 않아요.'), moves);
    assert.equal(slider(fx, 'width').none, false);
  }
});

test('실제 자리 구간이고 지나는 다리를 형상 유지로 묶으면 에이프런만 크기가 바뀐다', () => {
  const fx = sideEffects(withApron([-29.5, -28.5], { keepLegs: true }), model);
  const s = slider(fx, 'apron');
  assert.equal(s.none, false);
  assert.equal(s.cells['에이프런 1'], '크기 y');
  for (const n of LEGS) assert.doesNotMatch(s.cells[n], /크기/);
  assert.ok(s.lines.some((l) => /최댓값\(24mm\)에서 크기 바뀜: .*에이프런 1 y \+4mm/.test(l)), s.lines.join('\n'));
});

test('지나는 다리를 묶지 않으면 앞다리도 크기가 바뀐다고 표에 나온다', () => {
  const s = slider(sideEffects(withApron([-29.5, -28.5]), model), 'apron');
  assert.equal(s.cells['다리 1'], '크기 y');
  assert.equal(s.cells['다리 3'], '이동 y');
});

test('형상 유지로 묶은 다리 안쪽에서 늘이면 맞닿은 에이프런이 떨어진다고 알린다', () => {
  const c = base();
  c.bands.width.range = [-43, -41]; // 다리 1·3 안쪽(폭 0이 아닌 구간)
  c.bands.width.moves = 'after';
  for (const n of ['다리 1', '다리 3']) Object.assign(c.parts[n], { keep: 'x', anchor: [-45, c.parts[n].box[0][1] + 3, 33] });
  const s = slider(sideEffects(c, model), 'width');
  assert.ok(s.lines.some((l) => /다리 1–에이프런 1가 x축에서 [\d.]+mm 떨어짐/.test(l)), s.lines.join('\n'));
});

test('지문은 바깥 범위에 흔들리지 않고, 반응이 바뀌면 달라진다', () => {
  const a = sideEffects(withApron([-29.5, -28.5], { keepLegs: true }), model).print;
  const wider = withApron([-29.5, -28.5], { keepLegs: true });
  wider.sliders.height.max = 1000;
  wider.sliders.apron.max = 30;
  assert.equal(sideEffects(wider, model).print, a);
  assert.notEqual(sideEffects(withApron([-29.5, -28.5]), model).print, a);
});

test('단위가 미정이면 재지 않고 그 이유를 알린다', () => {
  const c = base();
  delete c.model.unit;
  const fx = sideEffects(c, model);
  assert.match(fx.skipped, /단위가 미정/);
  assert.deepEqual(formatEffects(fx, c), [`부수 효과: ${fx.skipped}`]);
});
