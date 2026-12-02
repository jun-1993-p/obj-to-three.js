/* 확장 검사: 비스듬한 보강대는 상자 검사가 너무 일찍 막는다. 볼록 다각형이 실제로 겹치는지 본다. */
OTT.extension({
  contract: 1,
  overlap(a, b, ctx) {
    const pts = p => { const r = []; for (let i = 0; i < p.length; i += 3) r.push([p[i], p[i + 2]]); return r; };
    const A = pts(a.positions), B = pts(b.positions);
    for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
      const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % P.length];
      const n = [z0 - z1, x1 - x0], len = Math.hypot(...n);
      const span = Q => { const d = Q.map(([x, z]) => (x * n[0] + z * n[1]) / len); return [Math.min(...d), Math.max(...d)]; };
      const [a0, a1] = span(A), [b0, b1] = span(B);
      if (a1 <= b0 + 0.01 || b1 <= a0 + 0.01) return false;
    }
    return true;
  },
});
