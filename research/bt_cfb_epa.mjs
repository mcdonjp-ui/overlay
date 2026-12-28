// College football with play-by-play value (Dec 28, 2026; James: College Football Data / cfbfastR). Node, no
// packages. Data from sportsdataverse-data's releases (built from CollegeFootballData.com and ESPN):
//   cfb_ratings_weekly_<season>.csv  opponent-adjusted points added a play (EPA), offense, defense and
//                                    special teams, as of the end of each week
//   cfb_matchup_line_<season>.csv    every FBS game with its result, closing spread and pregame Elo
//   CFB_DATA=cfb node research/bt_cfb_epa.mjs
// Our margin rating is the site's (ratings.js solveMargins, CFB_RATE); the question is whether the EPA rating
// (and Elo, talent, returning production) calls more winners beside it, season by season on earlier ones.
import fs from 'fs';
import { solveMargins, CFB_RATE } from '../src/client/ratings.js';
import { parseCSV } from './bt_nfl_hist.mjs';
import { fitLogit, pOf, score } from './bt_nfl_win.mjs';
const D = process.env.CFB_DATA || 'cfb', num = v => (v === '' || v == null || v === 'NA' ? null : +v);
export const SEASONS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];
export function load() {
  const G = [], W = new Map(); // season -> through_week -> team -> [net, off, def, st, fei, games, pace]
  for (const s of [2014, ...SEASONS]) { const m = new Map(); for (const x of parseCSV(fs.readFileSync(`${D}/crw_${s}.csv`, 'utf8'))) { const w = +x.through_week; if (!m.has(w)) m.set(w, new Map()); m.get(w).set(x.team_id, [num(x.adj_net), num(x.adj_off_epa), num(x.adj_def_epa), num(x.adj_st_epa), num(x.fei_net), +x.games, num(x.off_pace)]); } W.set(s, m); }
  for (const s of SEASONS) for (const x of parseCSV(fs.readFileSync(`${D}/cml_${s}.csv`, 'utf8'))) {
    const hs = num(x.home_points), as = num(x.away_points); if (hs == null || as == null || hs === as) continue;
    G.push({ s, id: x.game_id, wk: +x.week, post: x.season_type === 'postseason', d: x.start_date, h: x.home_team_id, a: x.away_team_id, ha: x.home_team, aa: x.away_team, neutral: /true/i.test(x.neutral_site), hs, as, res: hs - as,
      line: num(x.spread), open: num(x.spread_open), elo: (num(x.home_pregame_elo) - num(x.away_pregame_elo)) / 25, tal: ((num(x.home_talent) || 0) - (num(x.away_talent) || 0)) / 100, rp: (num(x.home_ovr_rtprod) ?? 0.6) - (num(x.away_ovr_rtprod) ?? 0.6), haveTal: num(x.home_talent) != null && num(x.away_talent) != null });
  }
  return { G: G.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)), W };
}
// each game's ratings as they stood before its week
export function attach({ G, W }, { k = 3, keep = 0.6 } = {}) {
  let prior = new Map();
  for (const s of SEASONS) {
    const S = G.filter(g => g.s === s), last = W.get(s - 1), end = last && last.get(Math.max(...last.keys())), cur = W.get(s), maxW = Math.max(...cur.keys());
    for (const key of [...new Set(S.map(g => (g.post ? 90 : g.wk)))].sort((a, b) => a - b)) {
      const wk = key === 90 ? 99 : key, past = S.filter(g => (g.post ? 99 : g.wk) < wk), r = solveMargins(past, { ...CFB_RATE, prior }), snap = cur.get(Math.min(maxW, wk - 1));
      const E = t => { const c = snap && snap.get(t), p = end && end.get(t), n = c ? c[5] : 0, v = i => ((c && c[i] != null ? n * c[i] : 0) + k * keep * (p && p[i] != null ? p[i] : (i === 0 ? -0.1 : 0))) / (n + k); return [v(0), v(4), v(3), n]; };
      for (const g of S) if ((g.post ? 90 : g.wk) === key) { const h = E(g.h), a = E(g.a); g.ov = (r.get(g.h) ?? -12) - (r.get(g.a) ?? -12); g.epa = h[0] - a[0]; g.fei = h[1] - a[1]; g.st = h[2] - a[2]; g.n = Math.min(h[3], a[3]); }
    }
    prior = solveMargins(S, { ...CFB_RATE, prior });
  }
  return G;
}
const hm = g => (g.neutral ? 0 : 1), lo = p => Math.log(p / (1 - p));
export const SETS = {
  'our margins (live)': g => [g.ov / 10, hm(g)],
  'EPA': g => [g.epa * 10, hm(g)],
  'FEI': g => [g.fei, hm(g)],
  'Elo': g => [g.elo / 10, hm(g)],
  'margins + EPA': g => [g.ov / 10, g.epa * 10, hm(g)],
  'margins + EPA + FEI': g => [g.ov / 10, g.epa * 10, g.fei, hm(g)],
  'margins + Elo': g => [g.ov / 10, g.elo / 10, hm(g)],
  'margins + EPA + Elo': g => [g.ov / 10, g.epa * 10, g.elo / 10, hm(g)],
  'margins + EPA + Elo + talent': g => [g.ov / 10, g.epa * 10, g.elo / 10, g.tal / 10, hm(g)],
  'margins + EPA + talent': g => [g.ov / 10, g.epa * 10, g.tal / 10, hm(g)],
  'closing spread': g => [-g.line / 10],
  'spread + margins + EPA': g => [-g.line / 10, g.ov / 10, g.epa * 10, hm(g)],
};
if (process.argv[1] && process.argv[1].endsWith('bt_cfb_epa.mjs')) {
  const data = load(), G = attach(data, { k: +(process.env.K || 3), keep: +(process.env.KEEP || 0.6) });
  const from = +(process.env.FROM || 2018), minWk = +(process.env.WK || 1), E = G.filter(g => g.line != null && Number.isFinite(g.elo) && (g.post || g.wk >= minWk));
  console.log('games', E.filter(g => g.s >= from).length, 'home favored', E.filter(g => g.line < 0).length, '/', E.length, 'fav wins', (100 * E.filter(g => g.line !== 0 && (g.line < 0) === (g.res > 0)).length / E.filter(g => g.line !== 0).length).toFixed(1));
  const P = {};
  for (const [k, x] of Object.entries(SETS)) { P[k] = []; let b;
    for (const s of SEASONS.filter(s => s >= from)) { const tr = E.filter(g => g.s < s); b = fitLogit(tr.map(x), tr.map(g => (g.res > 0 ? 1 : 0))); for (const g of E) if (g.s === s) P[k].push({ g, p: pOf(b, x(g)), y: g.res > 0 ? 1 : 0 }); }
    const r = score(P[k]), late = score(P[k].filter(z => z.g.post || z.g.wk >= 9)), now = score(P[k].filter(z => z.g.s >= 2024));
    console.log(k.padEnd(30), `${(100 * r.acc).toFixed(1)}% ll ${r.ll.toFixed(4)} | wk 9+ ${(100 * late.acc).toFixed(1)}% ${late.ll.toFixed(4)} | 2024-26 ${(100 * now.acc).toFixed(1)}% ${now.ll.toFixed(4)} | w ${b.map(v => v.toFixed(2)).join(' ')}`); }
  const base = P['our margins (live)'], L = z => -Math.log(z.y ? z.p : 1 - z.p);
  for (const k of Object.keys(SETS)) { const d = P[k].map((z, i) => L(base[i]) - L(z)), m = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / d.length / d.length); console.log('  better than live by', (1000 * m).toFixed(1).padStart(6), '±', (1000 * sd).toFixed(1), ' ', k); }
  const mk = P['closing spread']; for (const k of ['our margins (live)', 'margins + EPA', 'margins + EPA + Elo', 'margins + EPA + Elo + talent']) { const M = P[k].map((z, i) => ({ y: z.y, p: 1 / (1 + Math.exp(-(0.6 * lo(z.p) + 0.4 * lo(mk[i].p)))) })), r = score(M); console.log('60/40 with the line:', k.padEnd(30), (100 * r.acc).toFixed(1) + '%', r.ll.toFixed(4)); }
}
