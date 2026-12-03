// 합성 정상 모델(탁자, 의자)의 OBJ와 config.json을 만든다. 결과 파일은 커밋돼 있으니
// 모양을 바꿀 때만 `node tests/fixtures/make-fixtures.mjs`로 다시 만든다. 직접 만든 모양이라 저작권 문제가 없다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// 상자 하나 = 꼭짓점 8개 + 사각형 면 6개(바깥쪽이 앞면)
function boxObj(name, [[x0, y0, z0], [x1, y1, z1]], base) {
  const v = [
    [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
  ];
  const faces = [[1, 4, 3, 2], [5, 6, 7, 8], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8]];
  const lines = [`g ${name}`, ...v.map((p) => `v ${p.join(' ')}`)];
  for (const f of faces) lines.push(`f ${f.map((i) => i + base).join(' ')}`);
  return lines;
}

function build(dir, id, label, parts, extra = {}) {
  const lines = [`# 합성 ${label}. make-fixtures.mjs가 만든다.`];
  const config = {
    item: { id, name: label },
    model: { obj: `obj/${id}.obj`, unit: 'cm', up: 'z', front: 0 },
    parts: {},
  };
  parts.forEach(([name, box], i) => {
    // v 줄이 그룹 헤더 뒤에 오지만 OBJ는 전역 번호라 base로 이어 붙인다
    lines.push(...boxObj(name, box, i * 8));
    config.parts[name] = { role: name, box };
  });
  Object.assign(config, extra);
  fs.mkdirSync(path.join(dir, 'obj'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'obj', `${id}.obj`), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config, null, 2) + '\n');
}

build(path.join(here, 'table'), 'test-table', '시험용 탁자', [
  ['상판', [[-45, -30, 67], [45, 30, 70]]],
  ['다리 1', [[-45, -30, 0], [-39, -24, 67]]],
  ['다리 2', [[39, -30, 0], [45, -24, 67]]],
  ['다리 3', [[-45, 24, 0], [-39, 30, 67]]],
  ['다리 4', [[39, 24, 0], [45, 30, 67]]],
]);

// 구간·슬라이더·따라 바뀌는 치수가 있는 탁자. 원본: 폭 900, 깊이 600, 높이 700, 상판 두께 30, 에이프런 780(mm).
build(path.join(here, 'sized-table'), 'test-sized-table', '치수 조절 탁자', [
  ['상판', [[-45, -30, 67], [45, 30, 70]]],
  ['다리 1', [[-45, -30, 0], [-39, -24, 67]]],
  ['다리 2', [[39, -30, 0], [45, -24, 67]]],
  ['다리 3', [[-45, 24, 0], [-39, 30, 67]]],
  ['다리 4', [[39, 24, 0], [45, 30, 67]]],
  ['에이프런 1', [[-39, -30, 60], [39, -28, 67]]],
], {
  bands: {
    width: { axis: 'x', range: [-30, 30], grow: 'width', moves: 'both', label: '상판·에이프런 가운데' },
    depth: { axis: 'y', range: [-20, 20], grow: 'depth', moves: 'both', label: '상판 깊이 가운데' },
    height: { axis: 'z', range: [10, 50], grow: 'height', moves: 'after', label: '다리 가운데' },
    top: { axis: 'z', range: [68, 69], grow: 'top', moves: 'after', label: '상판 두께 가운데' },
  },
  sliders: {
    width: {
      label: '폭·깊이', measure: { axis: 'x', from: -45, to: 45 }, adjust: 'width',
      also: [{ measure: { axis: 'y', from: -30, to: 30 }, adjust: 'depth' }], min: 600, max: 1400, step: 10,
    },
    height: { label: '높이', measure: { axis: 'z', from: 0, to: 70 }, adjust: 'height', min: 500, max: 900, step: 10 },
    top: { label: '상판 두께', measure: { axis: 'z', from: 67, to: 70 }, adjust: 'top', min: 20, max: 60, step: 1 },
  },
  follows: {
    apron: { label: '에이프런 길이', measure: { axis: 'x', from: -39, to: 39 }, with: ['width'] },
  },
});

build(path.join(here, 'chair'), 'test-chair', '시험용 의자', [
  ['좌판', [[-20, -20, 40], [20, 20, 44]]],
  ['등받이', [[-20, 16, 44], [20, 20, 85]]],
  ['다리 1', [[-20, -20, 0], [-16, -16, 40]]],
  ['다리 2', [[16, -20, 0], [20, -16, 40]]],
  ['다리 3', [[-20, 16, 0], [-16, 20, 40]]],
  ['다리 4', [[16, 16, 0], [20, 20, 40]]],
]);
