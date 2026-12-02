// 버릴 코드(프로토타입). 지어낸 상품 "벽 선반": 옆판 2, 선반 2, 손잡이 1.
// 사례 상품에 없는 항목(형상 유지, 연동, 확장 변형, 제약, 값 목록)을 보여 주려고 만든 것.
(function (root) {
  const box = (x0, y0, z0, x1, y1, z1) => {
    const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    return [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
      .flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(v));
  };
  const geo = {
    '바디1': box(-40, -12, 0, -38, 12, 60),
    '바디2': box(38, -12, 0, 40, 12, 60),
    '바디3': box(-38, -12, 10, 38, 12, 12),
    '바디4': box(-38, -12, 40, 38, 12, 42),
    '바디5': box(-3, -13, 40.5, 3, -12, 41.5),
  };
  const config = {
    format: 1,
    product: { id: 'wall-shelf', name: '벽 선반' },
    model: { obj: 'obj/wall-shelf.obj', unit: 'cm', up: 'z', front: 0 },
    done: { plan: true },
    instruction: '폭이랑 깊이는 같은 비율로, 높이도. 옆판 두께도 바꿀 수 있게.',
    parts: {
      '바디1': {   // hitboxes: 속이 비거나 파인 파츠를 간섭 검사용 상자 여러 개로 나눠 적는 자리
        role: '옆판 1', group: '옆판', box: [[-40, -12, 0], [-38, 12, 60]],
        hitboxes: [[[-40, -12, 0], [-38, 12, 30]], [[-40, -12, 30], [-38, 12, 60]]],
      },
      '바디2': { role: '옆판 2', group: '옆판', box: [[38, -12, 0], [40, 12, 60]] },
      '바디3': { role: '선반 1', group: '선반', box: [[-38, -12, 10], [38, 12, 12]] },
      '바디4': { role: '선반 2', group: '선반', box: [[-38, -12, 40], [38, 12, 42]] },
      '바디5': { role: '손잡이', group: '손잡이', box: [[-3, -13, 40.5], [3, -12, 41.5]], keep: 'xz' },
    },
    bands: {
      'side-left': { axis: 'x', range: [-39.9, -38.1], grow: 'board', moves: 'before', label: '왼쪽 옆판 두께' },
      'inner': { axis: 'x', range: [-30, 30], grow: 'inner', moves: 'both', label: '선반 길이 구간' },
      'side-right': { axis: 'x', range: [38.1, 39.9], grow: 'board', moves: 'after', label: '오른쪽 옆판 두께' },
      'depth': { axis: 'y', range: [-10, 10], grow: 'depth', moves: 'both', label: '깊이 구간' },
      'upper': { axis: 'z', range: [14, 38], grow: 'height', moves: 'after', label: '선반 사이 구간' },
    },
    builtins: [],
    extensions: [{ file: 'ext/curved-front.js', parts: ['바디3', '바디4'], params: { sag: 1.5 } }],
    sliders: {
      width: {
        label: '폭·깊이', measure: { axis: 'x', from: -40, to: 40 }, adjust: 'inner',
        also: [{ measure: { axis: 'y', from: -12, to: 12 }, adjust: 'depth' }], min: 500, max: 1400, step: 10,
      },
      height: { label: '높이', measure: { axis: 'z', from: 0, to: 60 }, adjust: 'height', min: 450, max: 1200, step: 10 },
      board: { label: '옆판 두께', measure: { axis: 'x', from: -40, to: -38 }, adjust: 'board', thickness: true, max: 36, step: 1, choices: [20, 24, 30, 36] },
    },
    follows: { shelf: { label: '선반 길이', measure: { axis: 'x', from: -38, to: 38 }, with: ['width', 'board'], min: 200 } },
    rules: [{ keep: 'inside', part: '바디5', of: '바디4', axis: 'x' }],
    finishes: [{ id: 'birch', name: '자작합판', color: '#c39d68', metalness: 0, roughness: 0.62 }],
    screen: { partList: false, submit: true },
    layout: { decisions: ['기본 레이아웃 그대로'] },
    marks: {
      '/sliders/width/also': { user: true },
      '/sliders/board/max': { open: '두께 상한은 근거가 없어 36mm로 둠' },
      '/parts/바디5/role': { open: '작은 막대라 손잡이로 추정', options: ['손잡이', '걸이 봉', '장식'] },
    },
  };
  const s = { '벽 선반 (지어낸 예시)': { config, geo } };
  if (typeof module !== 'undefined') module.exports = s; else root.CASES = Object.assign({}, root.CASES, s);
})(this);
