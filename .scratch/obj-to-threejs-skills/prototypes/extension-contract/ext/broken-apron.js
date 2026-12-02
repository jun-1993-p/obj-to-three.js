/* 일부러 고장 낸 확장 변형: 폭 140을 넘으면 숫자가 아닌 좌표가 나온다. */
OTT.extension({
  contract: 1,
  transform(part, ctx) {
    const out = ctx.base;
    if (ctx.values.w > 140) out[8] = Math.sqrt(140 - ctx.values.w);
    return out;
  },
});
