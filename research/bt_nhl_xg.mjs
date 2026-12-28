// Hockey with expected goals (Dec 28, 2026; James: MoneyPuck). Would shot quality call more winners than
// what the site does now (goals with shooting and goalie luck taken out, from shots on goal)? Node, no
// packages. xg2.json (bt_nhl_xg_agg.py): one row a game, 2022-23 to 2025-26, from sportsdataverse-data's hockey
// play-by-play (nhl_pbp_lite, which has a chance of scoring on every shot): expected goals (x; x5 at five on
// five), goals and shots without empty nets, the starters, and each goalie's expected goals faced and
// allowed.   XG=nhl/xg2.json node research/bt_nhl_xg.mjs
// What it found (3,450 games, 2023-24 to 2025-26): expected goals make the chances a hair sharper (log loss
// .6683 to .6653 at best) and call no more winners (58.4% either way). Beside DraftKings' real prices and the
// missing skaters (bt_win_nhl.js's games, 2024-25 and 2025-26) there's nothing left of it: 57.2% against 58.4%
// alone, 57.6% against 59.1% mixed 60/40. So MoneyPuck stays a comparison on the game page.
import fs from 'fs';
import { solveNba, solveNhl, nhlLuckGoals, NHL_RATE, nhlGoalieStats, nhlGoalieAdj } from '../src/client/ratings.js';
import { fitLogit, pOf, score } from './bt_nfl_win.mjs';
const J = JSON.parse(fs.readFileSync(process.env.XG || 'xg2.json', 'utf8'));
const G = J.map(g => { const hs = g.g[0] + (g.so && g.res > 0 ? 1 : 0), as = g.g[1] + (g.so && g.res < 0 ? 1 : 0); return { ...g, hs, as, neutral: false, sh: g.sog[0], sa: g.sog[1], gh: g.ne[0], ga: g.ne[1], hg: g.G[0], ag: g.G[1] }; });
const o = { ...NHL_RATE }, KEEP = 0.5, seas = [...new Set(G.map(g => g.s))];
const pts = { live: nhlLuckGoals, xg: () => g => [g.x[0] * 1.0, g.x[1]], x5: () => g => [g.x5[0], g.x5[1]],
  mix: L => { const f = nhlLuckGoals(L); return g => { const a = f(g); return [(a[0] + g.x[0]) / 2, (a[1] + g.x[1]) / 2]; }; },
  mix3: L => { const f = nhlLuckGoals(L); return g => { const a = f(g); return [0.7 * a[0] + 0.3 * g.x[0], 0.7 * a[1] + 0.3 * g.x[1]]; }; } };
const fin = {}, GK = new Map(); // goalie -> {x, g, n} with a decay each season
let L0 = [];
const avg = {}; // each team's season-to-date expected-goal margin a game, as a season file gives it (no opponents, no recency)
for (const s of seas) {
  const S = G.filter(g => g.s === s), days = [...new Set(S.map(g => g.date))].sort();
  for (const v of GK.values()) { v.x *= 0.5; v.g *= 0.5; v.n *= 0.5; }
  const X = {}; for (const [t, v] of Object.entries(avg)) X[t] = { p: v.n ? v.m / v.n : 0, m: 0, n: 0 }; const xr = (t, k) => { const v = X[t] || { p: 0, m: 0, n: 0 }; return (v.m + k * 0.5 * v.p) / (v.n + k); };
  const lastSt = L0.length ? nhlGoalieStats(L0) : null, gPrior = lastSt ? Object.fromEntries(lastSt.G) : null, last = new Map();
  for (const d of days) {
    const past = S.filter(g => g.date < d), now = Date.parse(d + 'T12:00:00Z'), today = S.filter(g => g.date === d);
    for (const [k, f] of Object.entries(pts)) { const prior = new Map([...(fin[k] || [])].map(([t, v]) => [t, v * KEEP])), r = solveNba(past, { ...o, prior, now }, past.length ? f(past) : g => [g.hs, g.as]); for (const g of today) (g.t = g.t || {})[k] = (r.get(g.h) || 0) - (r.get(g.a) || 0); }
    for (const g of today) { g.t.av = xr(g.h, 12) - xr(g.a, 12); g.t.half = (g.t.live + g.t.av) / 2; g.t.av20 = xr(g.h, 20) - xr(g.a, 20); g.t.half20 = (g.t.live + g.t.av20) / 2; }
    const st = past.length ? nhlGoalieStats(past) : null;
    for (const g of today) {
      const a = st ? nhlGoalieAdj(st, gPrior, g.h, g.a, g.hg, g.ag) : null; g.gk = a ? a.adj : 0;
      const val = id => { const v = GK.get(id) || { x: 0, g: 0, n: 0 }; return (v.x - v.g) / (v.n + 1500) * 29; }; // goals a game saved over expected
      g.gsax = val(g.hg) - val(g.ag);
      const rest = t => { const p = last.get(t); return p && (now - p) < 1.6 * 864e5 ? 1 : 0; }; g.b2b = rest(g.a) - rest(g.h);
    }
    for (const g of today) { last.set(g.h, now); last.set(g.a, now); for (const [t, m] of [[g.h, g.x[0] - g.x[1]], [g.a, g.x[1] - g.x[0]]]) { const v = X[t] = X[t] || { p: 0, m: 0, n: 0 }; v.m += m; v.n++; } for (const [id, v] of Object.entries(g.gl)) { const q = GK.get(id) || { x: 0, g: 0, n: 0 }; q.x += v[1]; q.g += v[2]; q.n += v[3]; GK.set(id, q); } }
  }
  const all = Date.parse(days[days.length - 1] + 'T12:00:00Z') + 864e5;
  for (const [k, f] of Object.entries(pts)) { const prior = new Map([...(fin[k] || [])].map(([t, v]) => [t, v * KEEP])); fin[k] = solveNba(S, { ...o, prior, now: all }, f(S)); }
  L0 = S; for (const k of Object.keys(avg)) delete avg[k]; for (const [t, v] of Object.entries(X)) avg[t] = { m: v.m, n: v.n };
}
const SETS = { 'live: luck-free goals, goalies': g => [g.t.live, g.gk, 1, g.b2b], 'expected goals, goalies': g => [g.t.xg, g.gk, 1, g.b2b], 'expected goals, GSAx': g => [g.t.xg, g.gsax, 1, g.b2b], '5v5 expected goals, GSAx': g => [g.t.x5, g.gsax, 1, g.b2b],
  'half and half, goalies': g => [g.t.mix, g.gk, 1, g.b2b], 'half and half, GSAx': g => [g.t.mix, g.gsax, 1, g.b2b], '70/30, GSAx': g => [g.t.mix3, g.gsax, 1, g.b2b], 'live, GSAx': g => [g.t.live, g.gsax, 1, g.b2b], 'both apart, GSAx': g => [g.t.live, g.t.xg, g.gsax, 1, g.b2b], 'live, no goalies': g => [g.t.live, 1, g.b2b],
  'season file: xG a game, GSAx': g => [g.t.av, g.gsax, 1, g.b2b], 'season file: half and half, GSAx': g => [g.t.half, g.gsax, 1, g.b2b], 'season file: half and half, goalies': g => [g.t.half, g.gk, 1, g.b2b], 'season file: apart, GSAx': g => [g.t.live, g.t.av, g.gsax, 1, g.b2b],
  'season file 20: half, GSAx': g => [g.t.half20, g.gsax, 1, g.b2b], 'season file 20: half, both goalies': g => [g.t.half20, g.gsax, g.gk, 1, g.b2b] };
const E = G.filter(g => g.s > seas[0]), P = {}, first = g => g.date.slice(5) >= '11-01' || g.date.slice(5) < '08-01';
for (const [k, x] of Object.entries(SETS)) { P[k] = []; let b; for (const s of seas.slice(1)) { const months = [...new Set(E.filter(g => g.s === s).map(g => g.date.slice(0, 7)))].sort(); for (const m of months) { const tr = G.filter(g => first(g) && (g.s < s && g.s >= seas[0] || (g.s === s && g.date < m))); b = fitLogit(tr.map(x), tr.map(g => (g.res > 0 ? 1 : 0)), 1); for (const g of E) if (g.s === s && g.date.slice(0, 7) === m && first(g)) P[k].push({ g, p: pOf(b, x(g)), y: g.res > 0 ? 1 : 0 }); } }
  const r = score(P[k]); console.log(k.padEnd(32), `n${r.n} ${(100 * r.acc).toFixed(1)}% ll ${r.ll.toFixed(4)} | ${seas.slice(1).map(s => { const q = score(P[k].filter(z => z.g.s === s)); return `${s - 1}-${String(s).slice(2)} ${(100 * q.acc).toFixed(1)}% ${q.ll.toFixed(4)}`; }).join(' | ')} | w ${b.map(v => v.toFixed(2)).join(' ')}`); }
const base = P['live: luck-free goals, goalies'], L = z => -Math.log(z.y ? z.p : 1 - z.p);
for (const k of Object.keys(SETS)) { const d = P[k].map((z, i) => L(base[i]) - L(z)), m = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / d.length / d.length); console.log('  better than live by', (1000 * m).toFixed(2).padStart(6), '±', (1000 * sd).toFixed(2), ' ', k); }
