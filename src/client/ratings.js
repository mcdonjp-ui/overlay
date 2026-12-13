// Overlay's own team ratings, built from raw game results. Pure functions: nothing here fetches
// or reads the clock, so the same games always give the same ratings.
//
// College basketball: KenPom-style adjusted efficiency (points scored and allowed per 100
// possessions) and tempo, from the score and possessions of every Division I game (Bart Torvik's
// season game file). Each game is adjusted for the opponent and home court, older games count a
// little less, and last season's final ratings, pulled a quarter of the way back to average,
// start every team off worth four games.
// NFL: a points-margin rating. Each team's margins, adjusted for the opponent and home field,
// starting from half of last season's rating worth three games.
//
// Tested on two seasons of DraftKings lines (research/bt_ratings.js): the college basketball
// ratings are about as accurate as the best free source from December on, and both carry a share
// of their sport's blend.

// ---------------------------------------------------------------- college basketball
// Torvik's super_sked rows: [1] date M/D/YY, [3] matchup ("A at B" when B is home, "A vs. B" on a
// neutral floor), [8] first team, [14] second team, [25] possessions, [27] / [28] points.
export function torvikGameLogs(rows) {
  const out = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(r) || r.length < 29) continue;
    const md = String(r[1] || '').split('/');
    if (md.length !== 3) continue;
    const [m, d, y] = md;
    const p1 = Number(r[27]), p2 = Number(r[28]), poss = Number(r[25]);
    if (!(p1 > 0 && p2 > 0 && poss > 40 && poss < 100)) continue;
    const date = `20${y.padStart(2, '0')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    out.push({ date, t1: String(r[8]), t2: String(r[14]), home: / at /.test(String(r[3])) ? 't2' : null, p1, p2, poss });
  }
  return out;
}
// Division I: teams with at least `min` games in a season's file (the others turn up once or twice).
export function d1From(logs, min = 12) {
  const c = new Map();
  for (const g of logs) for (const t of [g.t1, g.t2]) c.set(t, (c.get(t) || 0) + 1);
  return new Set([...c].filter(([, n]) => n >= min).map(([t]) => t));
}
export const EFF = { hca: 2.4, tau: 60, floor: 0.4, k: 4, keep: 0.75, newGap: 6, pk0: 2, iters: 20 };
// games: from torvikGameLogs. opt: {asOf 'YYYY-MM-DD' (games before it), d1 (Set), prior (Map name ->
// {o, d, t}), and the EFF settings}. Returns {teams: Map name -> {o, d, t, n}, lgE, lgT, hca}.
export function solveEfficiency(games, opt = {}) {
  const o = { ...EFF, ...opt };
  const asOf = o.asOf ? Date.parse(o.asOf) : Infinity;
  const G = games.filter(g => Date.parse(g.date) < asOf && (!o.d1 || (o.d1.has(g.t1) && o.d1.has(g.t2))));
  if (!G.length) return null;
  let lgE = 0, lgT = 0;
  for (const g of G) { lgE += 50 * (g.p1 + g.p2) / g.poss; lgT += g.poss; }
  lgE /= G.length; lgT /= G.length;
  const teams = new Map();
  const T = name => {
    let t = teams.get(name);
    if (!t) {
      const pr = o.prior && o.prior.get(name);
      // A team with no prior (new to Division I, or a name that changed) starts below average.
      const base = pr || { o: lgE - o.newGap, d: lgE + o.newGap, t: lgT };
      t = { o: base.o, d: base.d, t: base.t, pr: base, pk: pr ? o.k : o.pk0, games: [] };
      teams.set(name, t);
    }
    return t;
  };
  const now = Number.isFinite(asOf) ? asOf : Math.max(...G.map(g => Date.parse(g.date))) + 864e5;
  for (const g of G) {
    const age = (now - Date.parse(g.date)) / 864e5;
    const w = o.floor + (1 - o.floor) * Math.exp(-age / o.tau);
    const h1 = g.home === 't2' ? -1 : 0; // the first team is the visitor in "A at B"
    T(g.t1).games.push({ opp: g.t2, o: 100 * g.p1 / g.poss - h1 * o.hca, d: 100 * g.p2 / g.poss + h1 * o.hca, pace: g.poss, w });
    T(g.t2).games.push({ opp: g.t1, o: 100 * g.p2 / g.poss + h1 * o.hca, d: 100 * g.p1 / g.poss - h1 * o.hca, pace: g.poss, w });
  }
  for (let it = 0; it < o.iters; it++) {
    const next = new Map();
    for (const [name, t] of teams) {
      let so = 0, sd = 0, st = 0, sw = 0;
      for (const x of t.games) {
        const op = teams.get(x.opp);
        so += x.w * x.o * lgE / op.d; sd += x.w * x.d * lgE / op.o; st += x.w * x.pace * lgT / op.t; sw += x.w;
      }
      next.set(name, { o: (so + t.pk * t.pr.o) / (sw + t.pk), d: (sd + t.pk * t.pr.d) / (sw + t.pk), t: (st + t.pk * t.pr.t) / (sw + t.pk) });
    }
    for (const [name, v] of next) Object.assign(teams.get(name), v);
  }
  const out = new Map();
  for (const [name, t] of teams) out.set(name, { o: t.o, d: t.d, t: t.t, n: t.games.length });
  return { teams: out, lgE, lgT, hca: o.hca };
}
// Last season's final ratings (every game counted the same), pulled toward average: next season's start.
export function efficiencyPrior(logs, keep = EFF.keep) {
  const d1 = d1From(logs);
  const R = solveEfficiency(logs, { d1, tau: 1e9, floor: 1, newGap: 0, pk0: 1 });
  if (!R) return null;
  const p = new Map();
  for (const [n, t] of R.teams) p.set(n, { o: R.lgE + keep * (t.o - R.lgE), d: R.lgE + keep * (t.d - R.lgE), t: R.lgT + keep * (t.t - R.lgT) });
  return p;
}
// This season's ratings: Division I is last season's teams plus anyone with six games this season.
export function currentEfficiency(logs, prior, asOf) {
  const d1 = new Set([...(prior ? prior.keys() : []), ...d1From(logs, 6)]);
  return solveEfficiency(logs, { d1, prior, asOf });
}
// Projected home margin and total from two teams' ratings; the home edge is the solver's
// (per 100 possessions each way) at the game's expected possessions.
export function projectEfficiency(R, h, a, neutral) {
  if (!R || !h || !a) return null;
  const poss = h.t * a.t / R.lgT;
  const e = neutral ? 0 : R.hca * poss / 100;
  const hp = h.o * a.d / R.lgE * poss / 100 + e;
  const ap = a.o * h.d / R.lgE * poss / 100 - e;
  return { margin: hp - ap, total: hp + ap, poss };
}

// ---------------------------------------------------------------- NFL
export const MARGIN = { hfa: 1.7, lam: 3, keep: 0.5, iters: 60 };
// games: [{h, a, hs, as, neutral}] (team ids, final scores). prior: Map id -> last season's rating.
// Returns Map id -> points better than an average team on a neutral field.
export function solveMargins(games, opt = {}) {
  const o = { ...MARGIN, ...opt };
  const prior = new Map();
  for (const [t, v] of o.prior || []) if (Number.isFinite(v)) prior.set(String(t), o.keep * v);
  const L = new Map();
  const add = (t, x) => { if (!L.has(t)) L.set(t, []); L.get(t).push(x); };
  for (const g of games) {
    if (!g || !Number.isFinite(g.hs) || !Number.isFinite(g.as)) continue;
    const m = g.hs - g.as - (g.neutral ? 0 : o.hfa);
    add(String(g.h), { opp: String(g.a), m });
    add(String(g.a), { opp: String(g.h), m: -m });
  }
  for (const t of prior.keys()) if (!L.has(t)) L.set(t, []);
  const r = new Map([...L.keys()].map(t => [t, prior.get(t) || 0]));
  for (let it = 0; it < o.iters; it++) {
    for (const [t, xs] of L) {
      let s = o.lam * (prior.get(t) || 0), n = o.lam;
      for (const x of xs) { s += x.m + r.get(x.opp); n++; }
      r.set(t, s / n);
    }
  }
  return r;
}
