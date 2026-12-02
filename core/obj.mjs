// OBJ 파서. Node 내장 모듈만 쓴다. 빌드 때 Node에서 돌고 브라우저는 파싱하지 않는다(ADR-0004).
// 읽는 줄: v, g/o, f. 나머지(vt, vn, usemtl, mtllib, s, l, p ...)는 버린다.
//
// 결과: { parts: [{ name, positions }], warnings: [문장] }
//  - parts는 처음 나온 순서. 같은 이름의 그룹은 하나로 합친다.
//  - positions는 삼각형 꼭짓점을 펼친 좌표 배열 [x,y,z, x,y,z, ...] (OBJ 원래 값 그대로).
//  - 면은 첫 꼭짓점 기준 부채꼴 삼각형 (v1, vj, vj+1)로 쪼갠다.
//  - 첫 g/o보다 앞의 면은 이름 ''인 파츠로 담는다.
//  - 면이 하나도 없는 그룹은 결과에 넣지 않는다.

// model.js에 적을 파서 버전(ott-build 티켓에서 쓴다). 결과가 달라지면 올린다.
export const PARSER_VERSION = 1;

export function parseObj(text) {
  const vertices = []; // 평평한 [x,y,z,...]
  const byName = new Map();
  const warnings = [];
  let current = null;
  let badFaces = 0;

  const groupFor = (name) => {
    let g = byName.get(name);
    if (!g) byName.set(name, (g = []));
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
          current.push(vertices[3 * k], vertices[3 * k + 1], vertices[3 * k + 2]);
        }
      }
    }
  }
  if (badFaces) warnings.push(`범위 밖 꼭짓점 번호나 3개 미만 꼭짓점 때문에 읽지 못한 면이 ${badFaces}개 있어요.`);

  const parts = [];
  for (const [name, positions] of byName) if (positions.length) parts.push({ name, positions });
  return { parts, warnings };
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
