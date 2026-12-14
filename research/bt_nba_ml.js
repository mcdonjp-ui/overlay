// NBA machine-learning research (4.4), after bt_nba.js: each game's pregame features, then ridge
// regression fitted on one stretch of games and tested on games it never saw, against DraftKings'
// opening lines. Needs NB.G with full box scores (g.fh, g.fa: ESPN's summary for each game), our
// rating margins (g.ov luck-adjusted, g.pm plain, from NB.attach) and TeamRankings (g.trm).
// What it found (Dec 2026), against DraftKings' opening lines:
//   - Our NBA rating alone (opponent-adjusted margins, shooting luck out): ~50-53% at every gap; it
//     misses the final margin by 14.9 a game where the opening line misses by 14.4 (2025-26).
//   - NB.fitResidual (the model learns the line's misses from our rating, the plain rating and
//     TeamRankings against the line, the four factors, three-point rate and rest):
//       trained on 2025-26, tested on 2026-27 to Dec 13: a little sharper than the line (13.69 vs
//       13.81); 61-51 at 1+ point of disagreement, 27-18 at 2+.
//       trained on Nov-Jan 2025-26, tested on Feb-Apr: worse than the line (14.76 vs 14.43);
//       166-169 at 1+, 101-115 at 2+. So: not reliable yet.
//   - What the fits lean on: our rating's disagreement with the line (+0.6 a point), offensive
//     rebounding, rest; TeamRankings' disagreement gets a negative weight (the line is usually right).
//   - Not tried yet: who's playing (player minutes in the box scores), a third season.
(function (NB) {
  const KEYS = ['fga', 'fgm', 'tpm', 'tpa', 'fta', 'ftm', 'orb', 'drb', 'tov'];
  const possOf = b => b.fga - b.orb + b.tov + 0.44 * b.fta;
  // Season-to-date four factors and rest for both teams, from games before each date (g.F).
  NB.features = s => {
    const G = NB.G[s], acc = new Map();
    const A = t => { let T = acc.get(t); if (!T) { T = { n: 0, poss: 0, last: null }; for (const k of KEYS) { T[k] = 0; T['o_' + k] = 0; } acc.set(t, T); } return T; };
    const rate = T => (T.n < 1 ? null : {
      efgO: (T.fgm + 0.5 * T.tpm) / T.fga, efgD: (T.o_fgm + 0.5 * T.o_tpm) / T.o_fga,
      tovO: T.tov / T.poss, tovD: T.o_tov / T.poss,
      orbO: T.orb / (T.orb + T.o_drb), orbD: T.o_orb / (T.o_orb + T.drb),
      ftO: T.ftm / T.fga, ftD: T.o_ftm / T.o_fga, tpaO: T.tpa / T.fga, tpaD: T.o_tpa / T.o_fga,
      pace: T.poss / T.n, n: T.n });
    const rest = (T, d) => (T.last ? Math.min(4, Math.round((Date.parse(d) - Date.parse(T.last)) / 864e5)) : 4);
    for (const d of [...new Set(G.map(g => g.et))].sort()) {
      const today = G.filter(g => g.et === d);
      for (const g of today) g.F = { h: rate(A(g.h)), a: rate(A(g.a)), rh: rest(A(g.h), d), ra: rest(A(g.a), d) };
      for (const g of today) for (const [t, b, o] of [[g.h, g.fh, g.fa], [g.a, g.fa, g.fh]]) {
        const T = A(t); T.last = d;
        if (!b || !o) continue;
        T.n++; T.poss += possOf(b);
        for (const k of KEYS) { T[k] += b[k]; T['o_' + k] += o[k]; }
      }
    }
  };
  // One game's feature vector (home minus away, each side's offense against the other's defense).
  NB.FEATS = ['market', 'ours', 'plain', 'tr', 'shooting', 'turnovers', 'offReb', 'freeThrows', 'threeRate', 'restDiff', 'b2bDiff'];
  NB.x = g => {
    const h = g.F.h, a = g.F.a, m = (o1, d2, o2, d1) => 100 * ((o1 + d2) / 2 - (o2 + d1) / 2);
    return [-g.spO, g.ov, g.pm, g.trm,
      m(h.efgO, a.efgD, a.efgO, h.efgD), -m(h.tovO, a.tovD, a.tovO, h.tovD), m(h.orbO, a.orbD, a.orbO, h.orbD),
      m(h.ftO, a.ftD, a.ftO, h.ftD), m(h.tpaO, a.tpaD, a.tpaO, h.tpaD),
      g.F.rh - g.F.ra, (g.F.ra === 1 ? 1 : 0) - (g.F.rh === 1 ? 1 : 0)];
  };
  NB.rows = (s, from, to) => NB.G[s].filter(g => g.F && g.F.h && g.F.a && g.F.h.n >= 5 && g.F.a.n >= 5 && g.spO != null && g.ov != null && g.pm != null && g.trm != null
    && g.et >= from && g.et <= to).map(g => ({ g, x: NB.x(g), y: g.hs - g.as }));
  // Ridge regression on standardized features (the intercept isn't penalized).
  const solve = (A, b) => {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  };
  NB.ridge = (rows, cols, lam) => {
    const X = rows.map(r => cols.map(j => r.x[j])), y = rows.map(r => r.y), p = cols.length;
    const mu = cols.map((_, j) => X.reduce((s, r) => s + r[j], 0) / X.length);
    const sd = cols.map((_, j) => Math.sqrt(X.reduce((s, r) => s + (r[j] - mu[j]) ** 2, 0) / X.length) || 1);
    const Z = X.map(r => r.map((v, j) => (v - mu[j]) / sd[j])), ym = y.reduce((s, v) => s + v, 0) / y.length;
    const A = Array.from({ length: p }, () => Array(p).fill(0)), bv = Array(p).fill(0);
    Z.forEach((z, i) => { for (let j = 0; j < p; j++) { bv[j] += z[j] * (y[i] - ym); for (let k = 0; k < p; k++) A[j][k] += z[j] * z[k]; } });
    for (let j = 0; j < p; j++) A[j][j] += lam;
    const b = solve(A, bv);
    return { cols, b, predict: x => ym + cols.reduce((s, c, j) => s + b[j] * (x[c] - mu[j]) / sd[j], 0),
      // points of final margin per one unit of each feature
      per: cols.map((c, j) => `${NB.FEATS[c]} ${(b[j] / sd[j]).toFixed(2)}`).join(', ') };
  };
  // Out of sample: how far off the final margins, and records when the model and the opening line
  // disagree by at least t points (bet the side the model likes, at the opening line).
  NB.test = (model, rows) => {
    const rm = f => Math.sqrt(rows.reduce((s, r) => s + (r.y - f(r)) ** 2, 0) / rows.length).toFixed(2);
    const out = [`n${rows.length} miss ${rm(r => model.predict(r.x))} vs open ${rm(r => -r.g.spO)}`];
    for (const t of [1, 2, 3]) {
      let w = 0, l = 0, dw = 0, dl = 0;
      for (const r of rows) {
        const diff = model.predict(r.x) + r.g.spO; if (Math.abs(diff) < t) continue;
        const res = Math.sign(diff) * (r.y + r.g.spO); if (!res) continue;
        const dog = Math.sign(diff) * r.g.spO > 0;
        if (res > 0) { w++; if (dog) dw++; } else { l++; if (dog) dl++; }
      }
      out.push(`${t}+: ${w}-${l}${w + l ? ` (${(100 * w / (w + l)).toFixed(1)}%)` : ''} dogs ${dw}-${dl}`);
    }
    return out.join(' | ');
  };
})(window.NB);
// ---- the line's misses: y - line from each source's disagreement with the line plus the
// matchup and rest features, no intercept (the line itself is the anchor).
(function (NB) {
  NB.RES = ['ours-mkt', 'plain-mkt', 'tr-mkt', 'shooting', 'turnovers', 'offReb', 'freeThrows', 'threeRate', 'restDiff', 'b2bDiff'];
  const xr = x => [x[1] - x[0], x[2] - x[0], x[3] - x[0], x[4], x[5], x[6], x[7], x[8], x[9], x[10]];
  const solve = (A, b) => { const n = b.length, M = A.map((r, i) => [...r, b[i]]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } } return M.map((r, i) => r[n] / r[i]); };
  NB.fitResidual = (rows, cols, lam = 10) => {
    const X = rows.map(r => cols.map(j => xr(r.x)[j])), y = rows.map(r => r.y - r.x[0]), p = cols.length;
    const sd = cols.map((_, j) => Math.sqrt(X.reduce((s, r) => s + r[j] ** 2, 0) / X.length) || 1);
    const Z = X.map(r => r.map((v, j) => v / sd[j]));
    const A = Array.from({ length: p }, () => Array(p).fill(0)), bv = Array(p).fill(0);
    Z.forEach((z, i) => { for (let j = 0; j < p; j++) { bv[j] += z[j] * y[i]; for (let k = 0; k < p; k++) A[j][k] += z[j] * z[k]; } });
    for (let j = 0; j < p; j++) A[j][j] += lam;
    const b = solve(A, bv);
    return { pr: x => { const v = xr(x); return cols.reduce((s, c, j) => s + b[j] * v[c] / sd[j], 0); }, per: cols.map((c, j) => `${NB.RES[c]} ${(b[j] / sd[j]).toFixed(2)}`).join(', ') };
  };
  NB.testResidual = (m, rows) => {
    const rm = f => Math.sqrt(rows.reduce((s, r) => s + f(r) ** 2, 0) / rows.length).toFixed(2);
    const out = [`miss ${rm(r => r.y - r.x[0] - m.pr(r.x))} vs line ${rm(r => r.y - r.x[0])}`];
    for (const t of [1, 2, 3]) { let w = 0, l = 0; for (const r of rows) { const d = m.pr(r.x); if (Math.abs(d) < t) continue; const res = Math.sign(d) * (r.y + r.g.spO); if (res > 0) w++; else if (res < 0) l++; } out.push(`${t}+ ${w}-${l}`); }
    return out.join(' | ');
  };
  // e.g. NB.testResidual(NB.fitResidual(NB.rows(2026, '2025-11-15', '2026-04-12'), [0, 1, 2]), NB.rows(2027, '2026-11-10', '2026-12-13'))
})(window.NB);
'NB ML ready';
