// 합성 정상 모델(탁자, 의자)의 OBJ와 config.json을 만든다. 결과 파일은 커밋돼 있으니
// 모양을 바꿀 때만 `node tests/fixtures/make-fixtures.mjs`로 다시 만든다. 직접 만든 모양이라 저작권 문제가 없다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// 상자 하나 = 꼭짓점 8개 + 사각형 면 6개(바깥쪽이 앞면)
function boxShape([[x0, y0, z0], [x1, y1, z1]]) {
  const v = [
    [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
  ];
  const faces = [[1, 4, 3, 2], [5, 6, 7, 8], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8]];
  return { v, faces };
}

// xy 평면의 볼록 다각형(반시계 방향)을 z0~z1로 세운 기둥
function prismShape(poly, z0, z1) {
  const n = poly.length;
  const v = [...poly.map(([x, y]) => [x, y, z0]), ...poly.map(([x, y]) => [x, y, z1])];
  const faces = [
    poly.map((_, i) => n - i),
    poly.map((_, i) => n + i + 1),
    ...poly.map((_, i) => [i + 1, ((i + 1) % n) + 1, ((i + 1) % n) + n + 1, i + n + 1]),
  ];
  return { v, faces };
}

const shapeBox = ({ v }) => [0, 1].map((k) => [0, 1, 2].map((a) => (k ? Math.max : Math.min)(...v.map((p) => p[a]))));

function shapeObj(name, { v, faces }, base) {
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
  // 파츠는 [이름, 상자] 또는 [이름, 모양({ v, faces }), 더할 파츠 설정]
  let base = 0;
  for (const [name, geo, more] of parts) {
    const shape = Array.isArray(geo) ? boxShape(geo) : geo;
    // v 줄이 그룹 헤더 뒤에 오지만 OBJ는 전역 번호라 base로 이어 붙인다
    lines.push(...shapeObj(name, shape, base));
    base += shape.v.length;
    config.parts[name] = { role: name, box: shapeBox(shape), ...more };
  }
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
    apron: { label: '에이프런 길이', measure: { axis: 'x', from: -39, to: 39 } },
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

// 사분면 아핀 좌판(가운데 십자를 뺀 팔각형 판)과 형상 유지 손잡이가 있는 스툴. 원본: 좌판 한 변(x) 300, 높이 420(mm).
const quad = (sx, sy) => ({ a: [sx, sy * 15, 42], b: [sx * 15, sy, 42], c: [sx, sy, 42] });
build(path.join(here, 'stool'), 'test-stool', '시험용 스툴', [
  ['좌판', prismShape([[1, -15], [15, -1], [15, 1], [1, 15], [-1, 15], [-15, 1], [-15, -1], [-1, -15]], 40, 42)],
  ['다리 1', [[-15, -0.9, 0], [15, 0.9, 40]]],
  ['다리 2', [[-0.9, -15, 0], [0.9, 15, 40]]],
  ['손잡이', [[5, 5, 38], [7, 7, 39.5]], { keep: 'xyz' }],
], {
  bands: {
    xp: { axis: 'x', range: [2, 12], grow: 'arm', moves: 'after', label: '가로대' },
    xm: { axis: 'x', range: [-12, -2], grow: 'arm', moves: 'before', label: '가로대' },
    yp: { axis: 'y', range: [2, 12], grow: 'arm', moves: 'after', label: '가로대' },
    ym: { axis: 'y', range: [-12, -2], grow: 'arm', moves: 'before', label: '가로대' },
    leg: { axis: 'z', range: [5, 35], grow: 'leg', moves: 'after', label: '다리 직선부' },
  },
  builtins: [{ use: 'quadrant-affine', part: '좌판', points: [quad(-1, -1), quad(1, -1), quad(1, 1), quad(-1, 1)] }],
  sliders: {
    side: { label: '좌판 한 변', measure: { axis: 'x', from: -15, to: 15 }, adjust: 'arm', min: 200, max: 600, step: 1 },
    height: { label: '높이', measure: { axis: 'z', from: 0, to: 42 }, adjust: 'leg', min: 300, max: 800, step: 5 },
  },
});
