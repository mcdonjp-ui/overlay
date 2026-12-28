// NFL 4.1 (Dec 28, 2026; James: nflverse). Two things its player files add to the winner model:
//   1. quarterbacks' running: the value of a run fitted on nflverse's rushing EPA, from numbers Sleeper's
//      game logs carry too (carries, yards, touchdowns, every fumble lost);
//   2. missing starters: a player who was on the field for a share of his team's snaps this season and
//      didn't play counts that share, whatever his position (snap counts, 2013 on).
// Node, no packages. NFL_DATA as in bt_nfl_hist.mjs; NFL_PLAYERS: a folder with nflverse-data's
//   stats_player_week_<season>.csv saved as p<season>.csv and snap_counts_<season>.csv as sc<season>.csv
//   NFL_DATA=nfldata NFL_PLAYERS=nflp node research/bt_nfl_41.mjs            (EXPORT=1 prints the site's priors)
// What it found (2,834 games, 2016 to Dec 2026, each season fitted on the ones before it): our own number went
// from 64.5% of winners to 65.5% (log loss .6267 to .6189, 3.9 standard errors); mixed 60/40 with the price,
// 1879 of 2834 (66.3%), 71.6% at 60 or more. A full-time starter who's out is worth about a point, the same at
// every position, and it holds in weeks 4 to 16 alone (not just teams resting players at the end). Splitting it
// by position, or counting only players who just got hurt, was worse. The closing price still knows more (66.7%).
import fs from 'fs';
import { load, solve, parseCSV } from './bt_nfl_hist.mjs';
import { fitLogit, pOf, score } from './bt_nfl_win.mjs';
const D = process.env.NFL_DATA || 'nfldata', PD = process.env.NFL_PLAYERS || 'nflp', FIRST = 2009, LAST = 2026;
export const RUN = [-0.387, 0.097, 1.67, -3.853]; // rushing EPA from carries, yards, touchdowns, fumbles lost (2009-26, r2 0.61)
const G = load(FIRST, LAST), raw = new Map(parseCSV(fs.readFileSync(`${D}/games.csv`, 'utf8')).map(r => [r.game_id, r])), N = r => k => +r[k] || 0;
const GROUP = /^(T|G|C|OL|OT|OG|WR|TE|RB|HB|FB|DE|DT|NT|DL|LB|OLB|ILB|CB|DB|S|FS|SS)$/;
// ---- quarterback lines and who sat out, by game and team
const QB = new Map(), MISS = new Map();
for (let s = FIRST; s <= LAST; s++) for (const r of parseCSV(fs.readFileSync(`${PD}/p${s}.csv`, 'utf8'))) {
  if (r.season_type !== 'REG') continue; const n = N(r), db = n('attempts') + n('sacks_suffered');
  if (r.position !== 'QB' && db < 5) continue; if (!(db + n('carries') > 0)) continue;
  const e = 0.09 * (n('passing_yards') + 20 * n('passing_tds') - 45 * n('passing_interceptions') - Math.abs(n('sack_yards_lost')) - 5.6 * db), run = RUN[0] * n('carries') + RUN[1] * n('rushing_yards') + RUN[2] * n('rushing_tds') + RUN[3] * (n('rushing_fumbles_lost') + n('sack_fumbles_lost'));
  const k = `${r.game_id}|${r.team}`; if (!QB.has(k)) QB.set(k, []); QB.get(k).push({ q: r.player_display_name, pass: e, run, db, car: n('carries') });
}
for (let s = 2013; s <= LAST; s++) {
  const T = new Map(); for (const r of parseCSV(fs.readFileSync(`${PD}/sc${s}.csv`, 'utf8'))) { const pct = Math.max(+r.offense_pct || 0, +r.defense_pct || 0); if (r.game_type !== 'REG' || !(pct > 0) || !GROUP.test(r.position)) continue; if (!T.has(r.team)) T.set(r.team, new Map()); const W = T.get(r.team), k = +r.week; if (!W.has(k)) W.set(k, { id: r.game_id, m: new Map() }); W.get(k).m.set(r.pfr_player_id || r.player, pct); }
  for (const [t, W] of T) { const sum = new Map(); let n = 0; for (const wk of [...W.keys()].sort((a, b) => a - b)) { const g = W.get(wk); if (n >= 3) { let x = 0; for (const [id, v] of sum) if (!g.m.has(id) && v / n >= 0.15) x += v / n; MISS.set(`${g.id}|${t}`, x); } n++; for (const [id, p] of g.m) sum.set(id, (sum.get(id) || 0) + p); } }
}
for (const g of G) { const r = raw.get(g.id), h = `${g.id}|${r.home_team}`, a = `${g.id}|${r.away_team}`; g.mh = +r.home_moneyline || null; g.ma = +r.away_moneyline || null; g.QH = QB.get(h) || []; g.QA = QB.get(a) || []; g.miss = MISS.has(h) && MISS.has(a) ? MISS.get(a) - MISS.get(h) : 0; }
// ---- a quarterback's points a play over the league, recent games counting more, pulled to a backup's
const O = { K: 250, half: 22, rep: -0.09, scale: 20, yr: 0.75 }; let QB26 = null, LG = 0, LGN = 0;
function rates(val, wt, { K, half, rep, yr } = O) {
  const hist = new Map(), V = new Map(), by = G.slice().sort((x, y) => x.s - y.s || x.wk - y.wk); let lgE = 0, lgD = 1e-9, i = 0;
  const of = (q, s) => { const L = hist.get(q) || []; let e = K * rep, d = K; for (let j = L.length - 1, n = 0; j >= 0; j--, n++) { const w = Math.pow(0.5, n / half) * Math.pow(yr, s - L[j].s); e += w * L[j].e; d += w * L[j].d; } return e / d; };
  while (i < by.length) { let j = i; while (j < by.length && by[j].s === by[i].s && by[j].wk === by[i].wk) j++; const lg = lgE / lgD; if (by[i].s === LAST && by[i].wk === 1 && wt === ALLP) LGN = lgD;
    if (by[i].s === LAST && by[i].wk === 1 && wt === ALLP) { LG = lg; QB26 = {}; for (const [q, L] of hist) { let e = 0, d = 0; for (let k = L.length - 1, n = 0; k >= 0; k--, n++) { const w = Math.pow(0.5, n / half) * Math.pow(yr, LAST - L[k].s); e += w * L[k].e; d += w * L[k].d; } if (d >= 40 && L[L.length - 1].s >= LAST - 2) QB26[q] = [Math.round(e * 10) / 10, Math.round(d)]; } }
    for (let k = i; k < j; k++) V.set(by[k], [of(by[k].hq, by[k].s), of(by[k].aq, by[k].s)]);
    for (let k = i; k < j; k++) if (by[k].played) for (const x of [...by[k].QH, ...by[k].QA]) { const d = wt(x), e = val(x); if (!(d > 0)) continue; if (!hist.has(x.q)) hist.set(x.q, []); hist.get(x.q).push({ s: by[k].s, e: e - lg * d, d }); lgE += e; lgD += d; }
    lgE *= 0.985; lgD *= 0.985; i = j; }
  return V;
}
const ALLP = x => x.db + x.car, pass = rates(x => x.pass, x => x.db, { ...O, K: 220 }), both = rates(x => x.pass + x.run, ALLP);
for (const g of G) { const p = pass.get(g), b = both.get(g); g.q0 = 20 * (p[0] - p[1]); g.q1 = O.scale * (b[0] - b[1]); }
// ---- each team without its quarterback: margins less the quarterbacks, recent weeks counting more
const hfaOf = s => { const p = G.filter(g => g.played && !g.neutral && g.s < s && g.s >= s - 3); return p.length ? p.reduce((a, g) => a + g.res, 0) / p.length : 2.5; }, fin = {};
for (let s = FIRST; s <= LAST; s++) { const hfa = hfaOf(s), S = G.filter(g => g.s === s);
  for (const [key, f] of [['r0', g => g.res - g.q0], ['r1', g => g.res - g.q1]]) { const prior = new Map([...(fin[key] || [])].map(([t, v]) => [t, 0.65 * v])); if (s === LAST) fin[key + 'P'] = prior;
    for (const wk of [...new Set(S.map(g => g.wk))]) { const r = solve(S.filter(g => g.wk < wk && g.played), { hfa, prior, k: 8, f, w: g => Math.pow(0.5, (wk - g.wk) / 12) }); for (const g of S) if (g.wk === wk) g[key] = (r.get(g.h) || 0) - (r.get(g.a) || 0); }
    fin[key] = solve(S.filter(g => g.played), { hfa, prior, k: 8, f }); } }
const dec = am => (am > 0 ? 1 + am / 100 : 1 + 100 / -am), lo = p => Math.log(p / (1 - p)), hm = g => (g.neutral ? 0 : 1), mk = g => { const h = 1 / dec(g.mh), a = 1 / dec(g.ma); return lo(h / (h + a)); };
const E = G.filter(g => g.played && g.res !== 0 && g.mh && g.ma && g.hq && g.aq), y = g => (g.res > 0 ? 1 : 0);
const SETS = { '4.0: teams, passing': g => [g.r0 / 10, g.q0 / 10, hm(g)], '+ quarterbacks\' running': g => [g.r1 / 10, g.q1 / 10, hm(g)], '4.1: + missing starters': g => [g.r1 / 10, g.q1 / 10, hm(g), g.miss], 'price alone': g => [mk(g)] };
const P = {}, FROM = 2016;
for (const [k, x] of Object.entries(SETS)) { P[k] = []; for (let s = FROM; s <= LAST; s++) { const tr = E.filter(g => g.s < s && g.s >= Math.max(2013, s - 8)), b = fitLogit(tr.map(x), tr.map(y)); for (const g of E) if (g.s === s) P[k].push({ g, p: pOf(b, x(g)), y: y(g) }); }
  const r = score(P[k]), B = P[k].map(z => ({ ...z, p: 1 / (1 + Math.exp(-(0.6 * lo(z.p) + 0.4 * mk(z.g)))) })), m = score(B), w = Z => { const n = Z.filter(z => (z.p >= .5) === !!z.y).length; return `${n}/${Z.length} ${(100 * n / Z.length).toFixed(1)}%`; }, bet = B.filter(z => (z.p >= .5 ? z.g.mh : z.g.ma) >= -400), ret = bet.reduce((t, z) => t + ((z.p >= .5) === !!z.y ? dec(z.p >= .5 ? z.g.mh : z.g.ma) - 1 : -1), 0) / bet.length;
  console.log(k.padEnd(26), `ours ${(100 * r.acc).toFixed(1)}% ll ${r.ll.toFixed(4)} | 60/40 ${w(B)} ll ${m.ll.toFixed(4)} | 60+ ${w(B.filter(z => Math.max(z.p, 1 - z.p) >= .595))} | -400 or better ${w(bet)} ${(100 * ret).toFixed(1)}%`); if (k.startsWith('4.1')) console.log('   ' + m.b); }
const L = z => -Math.log(z.y ? z.p : 1 - z.p); for (const k of Object.keys(SETS)) { const d = P[k].map((z, i) => L(P['4.0: teams, passing'][i]) - L(z)), m = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / d.length ** 2); console.log('  better than 4.0 by', (1000 * m).toFixed(1).padStart(5), '±', (1000 * sd).toFixed(1), ' ', k); }
const T = E.filter(g => g.s >= 2014), x = SETS['4.1: + missing starters'], b = fitLogit(T.map(x), T.map(y)), z = g => x(g).reduce((t, v, i) => t + v * b[i], 0), K = T.reduce((t, g) => t + z(g) * g.res, 0) / T.reduce((t, g) => t + z(g) ** 2, 0);
console.log('weights 2014-26 (team/10, QB/10, home, starters):', b.map(v => v.toFixed(4)).join(' '), 'K', K.toFixed(3), '| a full-time starter is worth', (K * b[3]).toFixed(2), 'points');
if (process.env.EXPORT) { console.log('LG', LG.toFixed(4), 'weight', Math.round(LGN)); console.log('PRIOR', JSON.stringify(Object.fromEntries([...fin.r1P].map(([t, v]) => [t, +v.toFixed(1)])))); console.log('QB', JSON.stringify(QB26)); const last = G.filter(g => g.s === LAST && !g.played).slice(0, 8); console.log(last.map(g => `${g.a}@${g.h} wk${g.wk} team ${g.r1.toFixed(1)}`).join(' | ')); const w17 = G.filter(g => g.s === LAST && !g.played).map(g => g.wk), wk = Math.min(...w17); console.log('next', G.filter(g => g.s === LAST && g.wk === wk).map(g => `${g.a}@${g.h} ${g.r1.toFixed(2)}`).join(' ')); }
