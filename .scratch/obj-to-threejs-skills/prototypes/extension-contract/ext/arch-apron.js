/* 확장 변형: 아치의 솟은 높이가 폭에 비례해야 한다. 늘이는 구간으로는 높이가 그대로다. */
OTT.extension({
  contract: 1,
  transform(part, ctx) {
    const out = ctx.base; // 구간·내장 변형을 이미 적용한 좌표
    const ratio = ctx.values.w / ctx.defaults.w;
    const { endZ } = ctx.params; // 설정 JSON에서 받은 값: 아치 양 끝의 원래 z
    const dz = ctx.base[5] - part.positions[5]; // 윗변이 옮겨진 양
    for (let i = 6; i < out.length; i += 3) { // 처음 두 점은 윗변, 나머지가 아치
      out[i + 2] = endZ + (part.positions[i + 2] - endZ) * ratio + dz;
    }
    return out;
  },
});
