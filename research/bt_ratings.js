// Overlay's own college basketball ratings, point in time, from raw game logs (scores and
// possessions in Torvik's season game file). Run in the research tab after bt_core.
// v2: Division I games only, gentler recency weights (old games keep a floor), unknown teams
// start below average, and the projection's home edge matches the solver's.
(function (BT) {
  // game logs: [{date, t1, t2, home: 't2'|null, p1, p2, poss}]
  BT.gameLogs = rows => rows.map(r => {
    const [m, d, y] = String(r[1]).split('/');
    const date = `20${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    const p1 = Number(r[27]), p2 = Number(r[28]), poss = Number(r[25]);
    const at = / at /.test(String(r[3]));
    return { date, t1: String(r[8]), t2: String(r[14]), home: at ? 't2' : null, p1, p2, poss };
  }).filter(g => g.p1 > 0 && g.p2 > 0 && g.poss > 40 && g.poss < 100);
  // Division I: teams with at least `min` games in a season's logs (others play a D1 team once or twice)
  BT.d1From = (logs, min = 12) => { const c = new Map(); for (const g of logs) for (const t of [g.t1, g.t2]) c.set(t, (c.get(t) || 0) + 1); return new Set([...c].filter(([, n]) => n >= min).map(([t]) => t)); };
  // KenPom-style multiplicative adjusted efficiency and tempo with home court, recency weights
  // and a prior (team -> {o, d, t}) worth `k` games.
  BT.solve = (games, opt = {}) => {
    const hca = opt.hca ?? 1.4;            // points per 100 possessions each way at home
    const tau = opt.tau ?? 60;             // recency scale in days
    const floor = opt.floor ?? 0.4;        // oldest games still count this much
    const k = opt.k ?? 4;                  // prior strength, in games
    const asOf = opt.asOf ? Date.parse(opt.asOf) : Infinity;
    const d1 = opt.d1 || null;
    const G = games.filter(g => Date.parse(g.date) < asOf && (!d1 || (d1.has(g.t1) && d1.has(g.t2))));
    if (!G.length) return null;
    let lgE = 0, lgT = 0;
    for (const g of G) { lgE += 50 * (g.p1 + g.p2) / g.poss; lgT += g.poss; }
    lgE /= G.length; lgT /= G.length;
    const newGap = opt.newGap ?? 6;        // a team with no prior starts this far below average each way
    const teams = new Map();
    const T = name => { let t = teams.get(name); if (!t) { const pr = opt.prior && opt.prior.get(name); const base = pr || { o: lgE - newGap, d: lgE + newGap, t: lgT }; t = { o: base.o, d: base.d, t: base.t, pr: base, pk: pr ? k : (opt.pk0 ?? 2), games: [] }; teams.set(name, t); } return t; };
    const now = Number.isFinite(asOf) ? asOf : Math.max(...G.map(g => Date.parse(g.date))) + 864e5;
    for (const g of G) {
      const age = (now - Date.parse(g.date)) / 864e5;
      const w = floor + (1 - floor) * Math.exp(-age / tau);
      const h1 = g.home === 't2' ? -1 : 0;   // t1 is the away team when the game is "t1 at t2"
      T(g.t1).games.push({ opp: g.t2, o: 100 * g.p1 / g.poss - h1 * hca, d: 100 * g.p2 / g.poss + h1 * hca, pace: g.poss, w });
      T(g.t2).games.push({ opp: g.t1, o: 100 * g.p2 / g.poss + h1 * hca, d: 100 * g.p1 / g.poss - h1 * hca, pace: g.poss, w });
    }
    for (let it = 0; it < (opt.iters ?? 20); it++) {
      const next = new Map();
      for (const [name, t] of teams) {
        let so = 0, sd = 0, st = 0, sw = 0;
        for (const x of t.games) { const op = teams.get(x.opp); so += x.w * x.o * lgE / op.d; sd += x.w * x.d * lgE / op.o; st += x.w * x.pace * lgT / op.t; sw += x.w; }
        next.set(name, { o: (so + t.pk * t.pr.o) / (sw + t.pk), d: (sd + t.pk * t.pr.d) / (sw + t.pk), t: (st + t.pk * t.pr.t) / (sw + t.pk) });
      }
      for (const [name, v] of next) Object.assign(teams.get(name), v);
    }
    const out = new Map();
    for (const [name, t] of teams) out.set(name, { o: t.o, d: t.d, t: t.t, n: t.games.length });
    return { teams: out, lgE, lgT, hca };
  };
  // projected home margin and total; the home edge is the solver's (per 100 each way) at the game's pace
  BT.project = (R, home, away, neutral) => {
    const h = R.teams.get(home), a = R.teams.get(away);
    if (!h || !a) return null;
    const poss = h.t * a.t / R.lgT;
    const e = neutral ? 0 : R.hca * poss / 100;
    const hp = h.o * a.d / R.lgE * poss / 100 + e;
    const ap = a.o * h.d / R.lgE * poss / 100 - e;
    return { m: hp - ap, t: hp + ap };
  };
  // regress last season's final ratings toward the average for a preseason prior
  BT.priorFrom = (R, keep = 0.6) => { const p = new Map(); for (const [n, t] of R.teams) p.set(n, { o: R.lgE + keep * (t.o - R.lgE), d: R.lgE + keep * (t.d - R.lgE), t: R.lgT + keep * (t.t - R.lgT) }); return p; };
  // attach our projections to ESPN games (with DraftKings lines): ratings as of each game's date
  BT.attachOurs = (games, logs, opt, field = 'ov') => {
    const key = new Map();
    for (const g of games) for (const t of [g.h, g.a]) for (const nm of [t.loc, t.dn.endsWith(' ' + t.nm) ? t.dn.slice(0, -t.nm.length - 1) : t.dn]) { const k2 = BT.normTeam(nm); if (k2 && !key.has(k2)) key.set(k2, t.id); }
    const idOf = n => { const k2 = BT.normTeam(n); return BT.TORVIK_IDS[k2] || key.get(k2) || null; };
    const nameOf = new Map();
    for (const g of logs) for (const n of [g.t1, g.t2]) { const id = idOf(n); if (id && !nameOf.has(id)) nameOf.set(id, n); }
    const dates = [...new Set(games.map(g => g.et))].sort();
    let n = 0;
    for (const d of dates) {
      const R = BT.solve(logs, { ...opt, asOf: d });
      for (const g of games.filter(x => x.et === d)) {
        delete g[field];
        const hn = nameOf.get(g.h.id), an = nameOf.get(g.a.id);
        if (!R || !hn || !an) continue;
        const p = BT.project(R, hn, an, g.neutral);
        if (!p) continue;
        g[field] = p; n++;
      }
    }
    return { n, mapped: nameOf.size };
  };
  // compact report: accuracy against the final score, bias at home, and picks at 2+ points off the line
  BT.quick = (G, f) => {
    const H = G.filter(g => f(g) != null && g.spO != null && g.spC != null);
    const rm = q => Math.sqrt(H.reduce((s, g) => s + (g.hs - g.as - q(g)) ** 2, 0) / H.length);
    const nn = H.filter(g => !g.neutral);
    const bias = nn.reduce((s, g) => s + f(g) + g.spC, 0) / (nn.length || 1);
    const xs = H.map(f), ys = H.map(g => -g.spC), fit = BT.ols(xs, ys);
    const at = (cut, line) => BT.fmt(BT.rec(H.filter(g => Math.abs(f(g) + g[line]) >= cut).map(g => Math.sign(f(g) + g[line]) * (g.hs - g.as + g[line]))));
    return `n ${H.length} rmse ${rm(f).toFixed(2)} (open ${rm(g => -g.spO).toFixed(2)} close ${rm(g => -g.spC).toFixed(2)}) home bias ${bias.toFixed(2)} slope ${fit.b.toFixed(2)} | 2+ open ${at(2, 'spO')} close ${at(2, 'spC')} | 4+ open ${at(4, 'spO')}`;
  };
})(window.BT);
'ratings v2 ready'
