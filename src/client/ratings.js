// Overlay's own team ratings, built from raw game results. Pure functions: nothing here fetches
// or reads the clock, so the same games always give the same ratings.
//
// College basketball: KenPom-style adjusted efficiency (points scored and allowed per 100
// possessions) and tempo, from the score, possessions and box score of every Division I game
// (Bart Torvik's season game file). Each game is adjusted for the opponent and home court, older
// games count a little less, and last season's final ratings, pulled a quarter of the way back to
// average, start every team off worth four games.
// 4.3 (college basketball 7.0): shooting luck comes out first. Half of the gap between a team's
// threes and free throws in a game and its own season rate (shrunk toward the league's) is taken
// back off its points, since a hot or cold shooting night says little about the next game.
// NFL: a points-margin rating. Each team's margins, adjusted for the opponent and home field,
// starting from half of last season's rating worth three games.
//
// Tested on two seasons of DraftKings lines (research/bt_ratings.js): the college basketball
// ratings are about as accurate as the best free source from December on, and both carry a share
// of their sport's blend.

// ---------------------------------------------------------------- college basketball
// Torvik's super_sked rows: [1] date M/D/YY, [3] matchup ("A at B" when B is home, "A vs. B" on a
// neutral floor), [8] first team, [14] second team, [25] possessions, [27] / [28] points, [50] the
// box score ("date,minutes,team,team," then FGM FGA 3PM 3PA FTM FTA OREB DREB REB AST STL BLK TO PF
// PTS for each team).
const BOX = ['fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'reb', 'ast', 'stl', 'blk', 'to', 'pf', 'pts'];
function boxOf(r, g) {
  const b = String(r[50] || '').split(',');
  if (b.length < 34) return;
  const s1 = {}, s2 = {};
  BOX.forEach((k, i) => { s1[k] = Number(b[4 + i]); s2[k] = Number(b[19 + i]); });
  if (!BOX.every(k => Number.isFinite(s1[k]) && Number.isFinite(s2[k]))) return;
  // The box names its teams; line them up with t1/t2 and check the points.
  if (b[2] === g.t1 && b[3] === g.t2 && s1.pts === g.p1 && s2.pts === g.p2) { g.b1 = s1; g.b2 = s2; }
  else if (b[2] === g.t2 && b[3] === g.t1 && s1.pts === g.p2 && s2.pts === g.p1) { g.b1 = s2; g.b2 = s1; }
}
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
    const g = { date, t1: String(r[8]), t2: String(r[14]), home: / at /.test(String(r[3])) ? 't2' : null, p1, p2, poss };
    boxOf(r, g);
    out.push(g);
  }
  return out;
}
// Division I: teams with at least `min` games in a season's file (the others turn up once or twice).
export function d1From(logs, min = 12) {
  const c = new Map();
  for (const g of logs) for (const t of [g.t1, g.t2]) c.set(t, (c.get(t) || 0) + 1);
  return new Set([...c].filter(([, n]) => n >= min).map(([t]) => t));
}
export const EFF = { hca: 2.4, tau: 60, floor: 0.4, k: 4, keep: 0.75, newGap: 6, pk0: 2, iters: 20,
  // shooting luck: share of the gap taken off (a3 threes, aft free throws), and how many attempts of
  // the league's rate each team's own rate starts with (k3, kft)
  luck: { a3: 0.5, aft: 0.5, k3: 250, kft: 100 } };
// Each game's points with shooting luck taken out (see above), from each team's rates in the games
// before asOf. Returns a function game -> [points 1, points 2]; games without a box keep their score.
export function luckPoints(games, asOf, v = EFF.luck) {
  const cut = asOf ? Date.parse(asOf) : Infinity, S = new Map();
  let l3m = 0, l3a = 0, lfm = 0, lfa = 0;
  const add = (t, b) => {
    let s = S.get(t); if (!s) S.set(t, s = { tpm: 0, tpa: 0, ftm: 0, fta: 0 });
    s.tpm += b.tpm; s.tpa += b.tpa; s.ftm += b.ftm; s.fta += b.fta; l3m += b.tpm; l3a += b.tpa; lfm += b.ftm; lfa += b.fta;
  };
  for (const g of games) if (g.b1 && g.b2 && Date.parse(g.date) < cut) { add(g.t1, g.b1); add(g.t2, g.b2); }
  if (!(l3a > 0 && lfa > 0)) return g => [g.p1, g.p2];
  const L3 = l3m / l3a, LF = lfm / lfa, none = { tpm: 0, tpa: 0, ftm: 0, fta: 0 };
  const adj = (p, b, t) => {
    const s = S.get(t) || none;
    const x3 = (s.tpm + v.k3 * L3) / (s.tpa + v.k3), xf = (s.ftm + v.kft * LF) / (s.fta + v.kft);
    return p - v.a3 * 3 * (b.tpm - b.tpa * x3) - v.aft * (b.ftm - b.fta * xf);
  };
  return g => (g.b1 && g.b2 ? [adj(g.p1, g.b1, g.t1), adj(g.p2, g.b2, g.t2)] : [g.p1, g.p2]);
}
// games: from torvikGameLogs. opt: {asOf 'YYYY-MM-DD' (games before it), d1 (Set), prior (Map name ->
// {o, d, t}), and the EFF settings}. pts: each game's points (default: the score).
// Returns {teams: Map name -> {o, d, t, n}, lgE, lgT, hca}.
export function solveEfficiency(games, opt = {}, pts = g => [g.p1, g.p2]) {
  const o = { ...EFF, ...opt };
  const asOf = o.asOf ? Date.parse(o.asOf) : Infinity;
  const G = games.filter(g => Date.parse(g.date) < asOf && (!o.d1 || (o.d1.has(g.t1) && o.d1.has(g.t2))));
  if (!G.length) return null;
  const P = G.map(pts);
  let lgE = 0, lgT = 0;
  G.forEach((g, i) => { lgE += 50 * (P[i][0] + P[i][1]) / g.poss; lgT += g.poss; });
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
  G.forEach((g, i) => {
    const age = (now - Date.parse(g.date)) / 864e5;
    const w = o.floor + (1 - o.floor) * Math.exp(-age / o.tau);
    const h1 = g.home === 't2' ? -1 : 0; // the first team is the visitor in "A at B"
    const [q1, q2] = P[i];
    T(g.t1).games.push({ opp: g.t2, o: 100 * q1 / g.poss - h1 * o.hca, d: 100 * q2 / g.poss + h1 * o.hca, pace: g.poss, w });
    T(g.t2).games.push({ opp: g.t1, o: 100 * q2 / g.poss + h1 * o.hca, d: 100 * q1 / g.poss - h1 * o.hca, pace: g.poss, w });
  });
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
  const R = solveEfficiency(logs, { d1, tau: 1e9, floor: 1, newGap: 0, pk0: 1 }, luckPoints(logs));
  if (!R) return null;
  const p = new Map();
  for (const [n, t] of R.teams) p.set(n, { o: R.lgE + keep * (t.o - R.lgE), d: R.lgE + keep * (t.d - R.lgE), t: R.lgT + keep * (t.t - R.lgT) });
  return p;
}
// This season's ratings: Division I is last season's teams plus anyone with six games this season.
export function currentEfficiency(logs, prior, asOf) {
  const d1 = new Set([...(prior ? prior.keys() : []), ...d1From(logs, 6)]);
  return solveEfficiency(logs, { d1, prior, asOf }, luckPoints(logs, asOf));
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
// 4.9: college football uses the same solver on FBS-vs-FBS games: 3 points of home field, last
// season's final rating at 70% worth three games (research/bt_ncaaf.js; capping blowouts or weighting
// recent games only made it worse).
export const CFB_RATE = { hfa: 3, lam: 3, keep: 0.7 };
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

// ---------------------------------------------------------------- NBA (4.4)
// Each team's margins this season, adjusted for the opponent and home court, recent games counting
// more (a 40-day scale; the oldest keep 30%), starting from half of last season's rating worth six
// games. Two versions: plain, and with shooting luck taken out of each game's points (threes and
// free throws against the team's own rate, shrunk to the league's over 500 and 200 attempts). The
// gap between the two is the NBA's shooting-luck fade (models/nba.js; research/bt_nba_ml.js).
export const NBA_RATE = { hca: 2.2, k: 6, tau: 40, floor: 0.3, luck: { a3: 1, aft: 1, k3: 500, kft: 200 } };
// games: [{date 'YYYY-MM-DD', h, a, hs, as, neutral, bh: {tpm, tpa, ftm, fta}, ba}] (team ids).
export function nbaLuckPoints(games, v = NBA_RATE.luck) {
  const T = new Map();
  let l3m = 0, l3a = 0, lfm = 0, lfa = 0;
  const add = (t, b) => {
    let s = T.get(t); if (!s) T.set(t, s = { tpm: 0, tpa: 0, ftm: 0, fta: 0 });
    s.tpm += b.tpm; s.tpa += b.tpa; s.ftm += b.ftm; s.fta += b.fta; l3m += b.tpm; l3a += b.tpa; lfm += b.ftm; lfa += b.fta;
  };
  for (const g of games) if (g.bh && g.ba) { add(g.h, g.bh); add(g.a, g.ba); }
  if (!(l3a > 0 && lfa > 0)) return g => [g.hs, g.as];
  const L3 = l3m / l3a, LF = lfm / lfa, none = { tpm: 0, tpa: 0, ftm: 0, fta: 0 };
  const adj = (p, b, t) => {
    const s = T.get(t) || none;
    const x3 = (s.tpm + v.k3 * L3) / (s.tpa + v.k3), xf = (s.ftm + v.kft * LF) / (s.fta + v.kft);
    return p - v.a3 * 3 * (b.tpm - b.tpa * x3) - v.aft * (b.ftm - b.fta * xf);
  };
  return g => (g.bh && g.ba ? [adj(g.hs, g.bh, g.h), adj(g.as, g.ba, g.a)] : [g.hs, g.as]);
}
// Returns Map team id -> points better than an average team on a neutral floor. opt: {prior (Map id ->
// last season's rating, already halved), now (ms; recency is measured from it), and NBA_RATE settings}.
export function solveNba(games, opt = {}, pts = g => [g.hs, g.as]) {
  const o = { ...NBA_RATE, ...opt };
  const now = Number.isFinite(o.now) ? o.now : Date.now();
  const L = new Map(), add = (t, x) => { if (!L.has(t)) L.set(t, []); L.get(t).push(x); };
  for (const g of games) {
    const age = Math.max(0, (now - Date.parse(g.date)) / 864e5), w = o.floor + (1 - o.floor) * Math.exp(-age / o.tau);
    const [ph, pa] = pts(g), m = ph - pa - (g.neutral ? 0 : o.hca);
    add(String(g.h), { opp: String(g.a), m, w }); add(String(g.a), { opp: String(g.h), m: -m, w });
  }
  const prior = o.prior || new Map();
  for (const t of prior.keys()) if (!L.has(String(t))) L.set(String(t), []);
  const pr = t => Number(prior.get(t)) || 0;
  const r = new Map([...L.keys()].map(t => [t, pr(t)]));
  for (let it = 0; it < 60; it++) for (const [t, xs] of L) {
    let s = o.k * pr(t), n = o.k;
    for (const x of xs) { s += x.w * (x.m + r.get(x.opp)); n += x.w; }
    r.set(t, s / n);
  }
  return r;
}

// ---------------------------------------------------------------- totals (5.1)
// Overlay's own totals: each team's points scored and allowed this season, both adjusted for the
// opponent (home side +hfa/2 scored, away -hfa/2), starting from last season's (halved) worth k
// games, recent games counting more when tau is set. A game's total is 2 x the league's points per
// team + both offenses + both defenses. NFL: plain points, k 3, no recency (research: 13.97 points
// off the final total over 21 seasons, against 13.35 for the closing line and 14.7 for unadjusted
// season scoring); NBA: points with shooting luck out (NBA_RATE), k 6, tau 40.
// games: [{date?, h, a, hs, as, neutral}]; opt: {prior: Map id -> [o, d] (already halved), k, hfa,
// tau, floor, now}; pts(g) -> [home points, away points]. Returns {mu, O: Map, D: Map} or null.
export const TOTALS_NFL = { k: 3, hfa: 1.7, tau: 0, floor: 1 };
export const TOTALS_NBA = { k: 6, hfa: 2.2, tau: 40, floor: 0.3 };
export function solveOffDef(games, opt = {}, pts = g => [g.hs, g.as]) {
  const o = { k: 3, hfa: 0, tau: 0, floor: 1, iters: 40, ...opt };
  const now = Number.isFinite(o.now) ? o.now : Date.now();
  const X = new Map(), add = (t, x) => { if (!X.has(t)) X.set(t, []); X.get(t).push(x); };
  let mu = 0, wsum = 0;
  for (const g of games) {
    if (!g || !Number.isFinite(g.hs) || !Number.isFinite(g.as)) continue;
    const age = o.tau > 0 && g.date ? Math.max(0, (now - Date.parse(g.date)) / 864e5) : 0;
    const w = o.tau > 0 ? o.floor + (1 - o.floor) * Math.exp(-age / o.tau) : 1;
    const [ph, pa] = pts(g), e = g.neutral ? 0 : o.hfa / 2;
    if (!Number.isFinite(ph) || !Number.isFinite(pa)) continue;
    add(String(g.h), { opp: String(g.a), f: ph - e, a: pa + e, w });
    add(String(g.a), { opp: String(g.h), f: pa + e, a: ph - e, w });
    mu += w * (ph + pa); wsum += 2 * w;
  }
  if (!wsum) return null;
  mu /= wsum;
  const P = new Map();
  for (const [t, v] of o.prior || []) if (Array.isArray(v) && v.every(Number.isFinite)) P.set(String(t), v);
  for (const t of P.keys()) if (!X.has(t)) X.set(t, []);
  const pr = t => P.get(t) || [0, 0];
  const O = new Map(), D = new Map();
  for (const t of X.keys()) { O.set(t, pr(t)[0]); D.set(t, pr(t)[1]); }
  for (let it = 0; it < o.iters; it++) {
    for (const [t, xs] of X) {
      const [po, pd] = pr(t);
      let so = o.k * po, sd = o.k * pd, n = o.k;
      for (const x of xs) { so += x.w * (x.f - mu - D.get(x.opp)); sd += x.w * (x.a - mu - O.get(x.opp)); n += x.w; }
      O.set(t, so / n); D.set(t, sd / n);
    }
    let mo = 0, md = 0;
    for (const t of X.keys()) { mo += O.get(t); md += D.get(t); }
    mo /= X.size; md /= X.size;
    for (const t of X.keys()) { O.set(t, O.get(t) - mo); D.set(t, D.get(t) - md); }
  }
  return { mu, O, D };
}
// A game's total from solveOffDef's ratings (null when a team is missing).
export function offDefTotal(R, h, a) {
  if (!R || !R.O.has(String(h)) || !R.O.has(String(a))) return null;
  h = String(h); a = String(a);
  return 2 * R.mu + R.O.get(h) + R.D.get(a) + R.O.get(a) + R.D.get(h);
}

// ---------------------------------------------------------------- NHL (4.6)
// Overlay's own NHL rating (research/bt_nhl.js): each team's goal margins this season, adjusted for
// the opponent and home ice, recent games counting more, from half of last season's rating, with
// hockey's luck taken out: every goal against the shots that made it, at the shooter's rate plus the
// other goalie's goals-allowed rate less the league's, both pulled hard toward the league's (3,000
// shots of average each). A shootout counts as a tie.
export const NHL_RATE = { hca: 0.1, k: 8, tau: 45, floor: 0.3, luck: { a: 1, ksh: 3000, ksv: 3000 } };
// games: [{date 'YYYY-MM-DD', h, a, hs, as, neutral, so, sh, gh, sa, ga}] (team ids): sh / sa the home
// and away shots on goal (the other goalie's shots faced), gh / ga the goals past those goalies (no
// empty-net or shootout goals).
export function nhlLuckGoals(games, v = NHL_RATE.luck) {
  const plain = g => (g.so ? [Math.min(g.hs, g.as), Math.min(g.hs, g.as)] : [g.hs, g.as]);
  const has = g => [g.sh, g.gh, g.sa, g.ga].every(Number.isFinite);
  const T = new Map();
  let lg = 0, ls = 0;
  const add = (t, gf, sf, gaa, saa) => {
    let s = T.get(t); if (!s) T.set(t, s = { gf: 0, sf: 0, ga: 0, sa: 0 });
    s.gf += gf; s.sf += sf; s.ga += gaa; s.sa += saa;
  };
  for (const g of games) if (has(g)) { add(g.h, g.gh, g.sh, g.ga, g.sa); add(g.a, g.ga, g.sa, g.gh, g.sh); lg += g.gh + g.ga; ls += g.sh + g.sa; }
  if (!(ls > 0)) return plain;
  const L = lg / ls, none = { gf: 0, sf: 0, ga: 0, sa: 0 };
  const xsh = t => { const s = T.get(t) || none; return (s.gf + v.ksh * L) / (s.sf + v.ksh); };
  const xga = t => { const s = T.get(t) || none; return (s.ga + v.ksv * L) / (s.sa + v.ksv); };
  const x = (shooter, goalie) => Math.max(0.02, xsh(shooter) + xga(goalie) - L);
  return g => {
    const [ph, pa] = plain(g);
    if (!has(g)) return [ph, pa];
    return [ph - v.a * (g.gh - g.sh * x(g.h, g.a)), pa - v.a * (g.ga - g.sa * x(g.a, g.h))];
  };
}
// Returns Map team id -> goals a game better than an average team on neutral ice. opt as solveNba's.
export function solveNhl(games, opt = {}, pts = nhlLuckGoals(games)) {
  return solveNba(games, { ...NHL_RATE, ...opt }, pts);
}
// 5.2: starting goalies (research/bt_fix.js). Each game's shots and goals against go to the goalie
// ESPN lists as that team's starter (g.hg / g.ag). A goalie's goals per shot is pulled toward the
// league's by 3,000 shots, with half of last season's added (NHL_GOALIE_PRIOR in models/nhl.js).
export const NHL_GOALIE = { k: 3000, prior: 0.5 };
export function nhlGoalieStats(games) {
  const G = new Map(), T = new Map();
  let goals = 0, shots = 0, n = 0;
  const add = (M, k, ga, sa) => { if (!k) return; const s = M.get(String(k)) || [0, 0]; s[0] += ga; s[1] += sa; M.set(String(k), s); };
  for (const g of games) {
    if (![g.sh, g.gh, g.sa, g.ga].every(Number.isFinite)) continue;
    add(G, g.hg, g.ga, g.sa); add(G, g.ag, g.gh, g.sh);
    add(T, g.h, g.ga, g.sa); add(T, g.a, g.gh, g.sh);
    goals += g.ga + g.gh; shots += g.sa + g.sh; n++;
  }
  return { G, T, L: shots > 0 ? goals / shots : null, S: n > 0 ? shots / (2 * n) : null, n };
}
// Goals tonight's starters are worth to each side, against the team's own goaltending this season:
// (team's goals per shot - the starter's) x the league's shots a game. adj is home minus away (added
// to the home margin). Needs both starters; null otherwise.
export function nhlGoalieAdj(st, prior, h, a, hg, ag, o = NHL_GOALIE) {
  if (!st || !(st.L > 0) || !(st.S > 0) || !hg || !ag) return null;
  const L = st.L, P = prior || {};
  const gr = id => { const s = st.G.get(String(id)) || [0, 0], p = P[String(id)] || [0, 0]; return (s[0] + o.prior * p[0] + o.k * L) / (s[1] + o.prior * p[1] + o.k); };
  const tr = t => { const s = st.T.get(String(t)) || [0, 0]; return (s[0] + o.k * L) / (s[1] + o.k); };
  const home = (tr(h) - gr(hg)) * st.S, away = (tr(a) - gr(ag)) * st.S;
  return { home, away, adj: home - away };
}

// ================================================================ players (6.0)
// Who's on the floor (or under center) tonight, from Sleeper's game-by-game player stats. Tested in
// research/bt_win_nba.js and bt_win.js (NBA) and research/bt_nfl_win.mjs (NFL): taking each past game's
// players out of its margin leaves what the team itself adds, and tonight's players go back in.

// ---------------------------------------------------------------- NBA
// ESPN's team ids to Sleeper's team codes.
export const NBA_SLP = { 1: 'ATL', 2: 'BOS', 3: 'NOP', 4: 'CHI', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GSW', 10: 'HOU', 11: 'IND', 12: 'LAC', 13: 'LAL', 14: 'MIA', 15: 'MIL',
  16: 'MIN', 17: 'BKN', 18: 'NYK', 19: 'ORL', 20: 'PHI', 21: 'PHX', 22: 'POR', 23: 'SAC', 24: 'SAS', 25: 'OKC', 26: 'UTA', 27: 'WAS', 28: 'TOR', 29: 'MEM', 30: 'CHA' };
// c: points of margin per point of game score; K: minutes of a below-average player mixed into
// everyone's rate; avg / rep / fill: game score a minute of an average player, that mix and a
// replacement; last: games in a player's usual minutes; floor: fewer minutes than this don't count;
// carry: how much of last season's numbers he starts with.
export const NBA_PLAYERS = { c: 0.3, K: 300, avg: 0.36, rep: 0.28, fill: 0.25, last: 10, floor: 8, cap: 40, stretch: 1.2, carry: 0.4 };
export const statGameScore = s => (s.pts || 0) + 0.4 * (s.fgm || 0) - 0.7 * (s.fga || 0) - 0.4 * ((s.fta || 0) - (s.ftm || 0)) + 0.7 * (s.oreb || 0)
  + 0.3 * (s.dreb || 0) + (s.stl || 0) + 0.7 * (s.ast || 0) + 0.7 * (s.blk || 0) - 0.4 * (s.pf || 0) - (s.to || 0);
// logs: [{date 'YYYY-MM-DD', team, P: [[player id, minutes, game score], ...]}]; last: Map id ->
// [game score, minutes] for last season. value(id) is his points of margin per 48 minutes over an
// average player; st has each player's usual minutes, team and games.
export function nbaPlayerForm(logs, last, opt = {}) {
  const o = { ...NBA_PLAYERS, ...opt }, st = new Map(), days = new Map();
  for (const [id, v] of last || []) st.set(String(id), { gs: v[0] * o.carry, m: v[1] * o.carry, n: 0, L: [], team: null, at: '' });
  for (const g of logs.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    if (!days.has(g.team)) days.set(g.team, []);
    days.get(g.team).push(g.date);
    for (const [pid, m, gs] of g.P) {
      const id = String(pid);
      let p = st.get(id); if (!p) st.set(id, p = { gs: 0, m: 0, n: 0, L: [], team: null, at: '' });
      p.gs += gs; p.m += m; p.n++; p.team = g.team; p.at = g.date; p.L.push(m); if (p.L.length > o.last) p.L.shift();
    }
  }
  const usual = id => { const p = st.get(String(id)); return p && p.L.length ? p.L.reduce((a, b) => a + b, 0) / p.L.length : 0; };
  const value = id => { const p = st.get(String(id)) || { gs: 0, m: 0 }; return o.c * 48 * ((p.gs + o.K * o.rep) / (p.m + o.K) - o.avg); };
  return { st, days, usual, value, o };
}
// What a group of players is worth in one game, in points over an average team. men: [{id, min,
// play (the chance he plays, 1 by default)}]. A missing man's minutes go to the rest (up to 20% more
// each, 40 a man), then to a replacement.
export function nbaLineup(form, men) {
  const o = form.o, L = [];
  let E = 0;
  for (const x of men) { if (!(x.min >= o.floor)) continue; const e = x.min * (x.play ?? 1); if (e > 0) { L.push([x.id, e]); E += e; } }
  const f = E > 240 ? 240 / E : Math.min(o.stretch, 240 / (E || 1));
  let t = 0, used = 0;
  for (const [id, e] of L) { const m = Math.min(o.cap, e * f); t += form.value(id) * m / 48; used += m; }
  return t + o.c * 48 * (o.fill - o.avg) * Math.max(0, 240 - used) / 48;
}
// Each team without its players: solveNba on margins (shooting luck out) less what the players on
// the floor were worth. games as in solveNba (ESPN team ids). Returns {r: Map id -> rating, form,
// typ: Map id -> what the team's players usually add, games: how many had player logs}.
export function solveNbaPlayers(games, logs, { prior, last, now } = {}) {
  const form = nbaPlayerForm(logs, last), P = new Map(logs.map(l => [`${l.date}|${l.team}`, l.P]));
  const worth = list => { let t = 0; for (const [id, m] of list) t += form.value(id) * m / 48; return t; };
  const typ = new Map(), byTeam = new Map();
  for (const l of logs) { if (!byTeam.has(l.team)) byTeam.set(l.team, []); byTeam.get(l.team).push(l); }
  for (const [id, code] of Object.entries(NBA_SLP)) { const L = (byTeam.get(code) || []).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-20); if (L.length) typ.set(id, L.reduce((t, l) => t + worth(l.P), 0) / L.length); }
  const luck = nbaLuckPoints(games);
  let n = 0;
  const side = (g, t) => { const list = P.get(`${g.date}|${NBA_SLP[t]}`); if (list) { n++; return worth(list); } return typ.get(String(t)) || 0; };
  const memo = new Map(games.map(g => { const [ph, pa] = luck(g); return [g, [ph - side(g, g.h), pa - side(g, g.a)]]; }));
  return { r: solveNba(games, { prior, now }, g => memo.get(g)), form, typ, games: Math.round(n / 2) };
}

// ---------------------------------------------------------------- NFL
// Each quarterback's points a play over the league: his passing (adjusted net yards an attempt, about
// 0.09 points a yard) and, since 6.1, his running (carries, yards, touchdowns, fumbles lost, worth what
// nflverse's play-by-play value says), recent games counting more (half after 22), pulled toward a
// backup's by 250 plays. q is points a game over an average starter. Teams are rated on margins with both quarterbacks
// taken out, recent weeks counting more (half after 12), from 65% of last season worth eight games.
export const NFL_QB = { K: 250, half: 22, rep: -0.09, scale: 20, base: 5.6, per: 0.09, run: [-0.387, 0.097, 1.67, -3.853], lgDrop: 0.985, lgN: 77000 };
export const NFL_TEAM = { k: 8, half: 12, hfa: 1.7, iters: 60 };
export const qbDropbacks = x => (x.att || 0) + (x.sk || 0);
const qbPlays = x => qbDropbacks(x) + (x.car || 0);
const qbPoints = (x, o) => o.per * ((x.yds || 0) + 20 * (x.td || 0) - 45 * (x.int || 0) - Math.abs(x.skYds || 0) - o.base * qbDropbacks(x))
  + o.run[0] * (x.car || 0) + o.run[1] * (x.ryd || 0) + o.run[2] * (x.rtd || 0) + o.run[3] * (x.fl || 0);
// games: [{wk, h, a, hs, as, neutral}] (team keys); logs: [{wk, team, name, att, yds, td, int, sk, skYds,
// car, ryd, rtd, fl}], a quarterback's line in one game; prior: {name key: [points over the league, plays]}; key(name).
// Returns {r: Map team -> rating without its quarterback, q(name), starts: Map team -> [{wk, name}]}.
export function solveNflQb(games, logs, { prior = {}, teamPrior, lg0 = 0, key = s => s, ...opt } = {}) {
  const o = { ...NFL_QB, ...opt }, T = { ...NFL_TEAM, ...opt }, hist = new Map(), byWk = new Map(), starts = new Map();
  for (const x of logs) { if (!byWk.has(x.wk)) byWk.set(x.wk, []); byWk.get(x.wk).push(x); }
  let lgE = lg0 * o.lgN, lgD = o.lgN;
  const val = nm => {
    const k = key(nm), p = prior[k] || [0, 0], L = hist.get(k) || [], w0 = Math.pow(0.5, L.length / o.half);
    let e = o.K * o.rep + w0 * p[0], d = o.K + w0 * p[1];
    for (let j = 0; j < L.length; j++) { const w = Math.pow(0.5, (L.length - 1 - j) / o.half); e += w * L[j][0]; d += w * L[j][1]; }
    return e / d;
  };
  const adj = new Map();
  for (const wk of [...new Set([...byWk.keys(), ...games.map(g => g.wk)])].sort((a, b) => a - b)) {
    const rows = byWk.get(wk) || [], st = new Map();
    for (const x of rows) { const had = st.get(x.team); if (!had || qbDropbacks(x) > qbDropbacks(had)) st.set(x.team, x); }
    for (const [t, x] of st) { if (!starts.has(t)) starts.set(t, []); starts.get(t).push({ wk, name: x.name, db: qbDropbacks(x) }); }
    for (const g of games) if (g.wk === wk) { const h = st.get(g.h), a = st.get(g.a); adj.set(g, h && a ? o.scale * (val(h.name) - val(a.name)) : 0); }
    const lg = lgE / lgD;
    for (const x of rows) { const d = qbPlays(x); if (!(d > 0)) continue; const e = qbPoints(x, o), k = key(x.name); if (!hist.has(k)) hist.set(k, []); hist.get(k).push([e - lg * d, d]); lgE += e; lgD += d; }
    lgE *= o.lgDrop; lgD *= o.lgDrop;
  }
  const last = Math.max(0, ...games.map(g => g.wk)), L = new Map(), add = (t, x) => { if (!L.has(t)) L.set(t, []); L.get(t).push(x); };
  for (const g of games) { const w = Math.pow(0.5, (last + 1 - g.wk) / T.half), m = g.hs - g.as - (g.neutral ? 0 : T.hfa) - (adj.get(g) || 0); add(g.h, { opp: g.a, m, w }); add(g.a, { opp: g.h, m: -m, w }); }
  const pr = t => Number((teamPrior || {})[t]) || 0;
  for (const t of Object.keys(teamPrior || {})) if (!L.has(t)) L.set(t, []);
  const r = new Map([...L.keys()].map(t => [t, pr(t)]));
  for (let it = 0; it < T.iters; it++) {
    for (const [t, xs] of L) { let s = T.k * pr(t), n = T.k; for (const x of xs) { s += x.w * (x.m + r.get(x.opp)); n += x.w; } r.set(t, s / n); }
    let mean = 0; for (const v of r.values()) mean += v; mean /= r.size || 1;
    for (const t of r.keys()) r.set(t, r.get(t) - mean);
  }
  return { r, q: nm => o.scale * val(nm), backup: o.scale * o.rep, starts };
}
