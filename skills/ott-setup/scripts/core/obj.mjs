// OBJ 파서. Node 내장 모듈만 쓴다. 빌드 때 Node에서 돌고 브라우저는 파싱하지 않는다(ADR-0004).
// 읽는 줄: v, g/o, f. 나머지(vt, vn, usemtl, mtllib, s, l, p ...)는 버린다.
//
// 결과: { parts: [{ name, positions }], warnings: [문장] }
//  - parts는 처음 나온 순서. 같은 이름의 그룹은 하나로 합친다.
//  - positions는 삼각형 꼭짓점을 펼친 좌표 배열 [x,y,z, x,y,z, ...] (OBJ 원래 값 그대로).
//  - 면은 첫 꼭짓점 기준 부채꼴 삼각형 (v1, vj, vj+1)로 쪼갠다.
//  - 첫 g/o보다 앞의 면은 이름 ''인 파츠로 담는다.
//  - 면이 하나도 없는 그룹은 결과에 넣지 않는다.
//  - 이름 있는 그룹이 하나도 없으면 연결 성분(꼭짓점 번호를 공유하는, 서로 이어진 면 묶음)마다
//    (면이 있는 이름 있는 그룹이 없으면 같은 취급)
//    후보 파츠 `조각 N`(candidate: true, 미정)을 낸다. 번호는 묶음의 첫 면이 나온 순서. 자동으로 더 쪼개지 않는다.

// model.js에 적을 파서 버전(ott-build 티켓에서 쓴다). 결과가 달라지면 올린다.
export const PARSER_VERSION = 2;

export function parseObj(text) {
  const vertices = []; // 평평한 [x,y,z,...]
  const byName = new Map();
  const warnings = [];
  let current = null;
  let badFaces = 0;

  const groupFor = (name) => {
    let g = byName.get(name);
    if (!g) byName.set(name, (g = { positions: [], tris: [] }));
    return g;
  };

  // `\` 줄 이음은 다음 줄과 합친다(CRLF도 처리).
  const lines = text.replace(/\\[ \t]*\r?\n/g, ' ').split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.charCodeAt(0) === 35) continue; // 빈 줄, # 주석
    const m = /^(\S+)\s*(.*)$/.exec(line);
    const key = m[1];
    const rest = m[2];
    if (key === 'v') {
      const p = rest.split(/\s+/);
      const xyz = [+p[0], +p[1], +p[2]];
      if (xyz.some(Number.isNaN)) {
        warnings.push(`숫자가 아닌 좌표가 있는 v 줄을 0으로 읽었어요: ${line}`);
        for (let a = 0; a < 3; a++) if (Number.isNaN(xyz[a])) xyz[a] = 0;
      }
      vertices.push(...xyz);
    } else if (key === 'g' || key === 'o') {
      current = groupFor(rest.trim());
    } else if (key === 'f') {
      const n = vertices.length / 3;
      const idx = [];
      let ok = true;
      for (const tok of rest.split(/\s+/)) {
        const i = parseInt(tok, 10); // "v/vt/vn"에서 앞 숫자만 읽힌다
        const k = i < 0 ? n + i : i - 1;
        if (!Number.isInteger(k) || k < 0 || k >= n) {
          ok = false;
          break;
        }
        idx.push(k);
      }
      if (!ok || idx.length < 3) {
        badFaces++;
        continue;
      }
      if (!current) current = groupFor('');
      for (let j = 1; j + 1 < idx.length; j++) {
        for (const k of [idx[0], idx[j], idx[j + 1]]) {
          current.positions.push(vertices[3 * k], vertices[3 * k + 1], vertices[3 * k + 2]);
        }
        current.tris.push([idx[0], idx[j], idx[j + 1]]);
      }
    }
  }
  if (badFaces) warnings.push(`범위 밖 꼭짓점 번호나 3개 미만 꼭짓점 때문에 읽지 못한 면이 ${badFaces}개 있어요.`);

  const parts = [];
  for (const [name, g] of byName) if (g.positions.length) parts.push({ name, positions: g.positions });
  if (parts.length && parts.every((p) => p.name === '')) return { parts: splitPieces(byName.get('')), warnings };
  return { parts, warnings };
}

// 면(삼각형)을 꼭짓점 번호 공유로 묶어 `조각 N` 후보로 낸다. 같은 입력이면 같은 순서.
function splitPieces({ positions, tris }) {
  const root = new Map(); // 꼭짓점 번호 → union-find 부모
  const find = (a) => {
    while (root.get(a) !== a) {
      root.set(a, root.get(root.get(a)));
      a = root.get(a);
    }
    return a;
  };
  for (const t of tris) for (const k of t) if (!root.has(k)) root.set(k, k);
  for (const t of tris) {
    for (const k of [t[1], t[2]]) {
      const a = find(t[0]);
      const b = find(k);
      if (a !== b) root.set(Math.max(a, b), Math.min(a, b));
    }
  }
  const order = new Map(); // 대표 꼭짓점 → 조각 번호(첫 면 순서)
  const pieces = [];
  tris.forEach((t, i) => {
    const r = find(t[0]);
    if (!order.has(r)) {
      order.set(r, pieces.length);
      pieces.push({ name: `조각 ${pieces.length + 1}`, candidate: true, positions: [] });
    }
    pieces[order.get(r)].positions.push(...positions.slice(9 * i, 9 * i + 9));
  });
  return pieces;
}

// 파츠 좌표의 바운딩박스 [[minx,miny,minz],[maxx,maxy,maxz]]
export function boxOf(positions) {
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const a = i % 3;
    if (positions[i] < mn[a]) mn[a] = positions[i];
    if (positions[i] > mx[a]) mx[a] = positions[i];
  }
  return [mn, mx];
}
