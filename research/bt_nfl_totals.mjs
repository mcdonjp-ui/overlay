// NFL totals and star rules (5.1, Dec 16, 2026): Overlay's own totals rating (points scored and allowed,
// opponent-adjusted, from half of last season's) against nflverse's closing totals, 2006-2026, weeks 4+.
// Node, no packages: NFL_DATA=nfldata node research/bt_nfl_totals.mjs (files as in bt_nfl_hist.mjs).
// What it found (4,402 games):
//   - Final-total misses: closing line 13.35, our totals rating 13.97, an EPA total 15.51, unadjusted
//     season scoring 14.71, a 3.5 : 1 : 1 mix of ours, EPA and scoring 14.07.
//   - Our total against the closing total: 49% at every gap (0+, 2+, 4+, 6+), in every era; EPA 48.7%;
//     ours and EPA agreeing 48.1%; calm games with both agreeing 841-894. So: no NFL totals pick but the wind.
//   - Wind (measured at kickoff, open air): 10+ mph unders 590-470 (55.7%; 51 / 60 / 57% by era); with our
//     total also under 233-165 (58.5%); with our total 2+ under 135-75 (64.3%: 60.5 / 64.9 / 69.2%). With
//     the mix instead of ours alone, 2+ under went 134-88. NFL 3.4: wind 9+ mph forecast is ★★, plus our
//     total 2+ under is ★★★.
//   - Other totals patterns were about even or flipped by era: cold, domes, division games, prime time,
//     Thursdays, big totals, late season, big spreads.
//   - Sides: our points rating 49.8% against the closing spread at any gap; with the EPA rating agreeing 48.8%
//     (3+ off both 49.1%); home or road underdogs, division underdogs, rest edges about even.
import fs from 'fs';
import { parseCSV, load, attach, ats, fmt } from './bt_nfl_hist.mjs';

const G = load(2006, 2026);
const raw = new Map(parseCSV(fs.readFileSync(`${process.env.NFL_DATA || 'nfldata'}/games.csv`, 'utf8')).map(r => [r.game_id, r]));
for (const g of G) {
  const r = raw.get(g.id);
  g.T = g.played ? g.hs + g.as : null;
  g.roof = r.roof; g.temp = r.temp === '' ? null : +r.temp; g.wind = r.wind === '' ? null : +r.wind;
  g.wd = r.weekday; g.gt = r.gametime; g.ref = r.referee;
  g.mlh = r.home_moneyline === '' ? null : +r.home_moneyline; g.mla = r.away_moneyline === '' ? null : +r.away_moneyline;
  g.ov = r.over_odds === '' ? null : +r.over_odds; g.un = r.under_odds === '' ? null : +r.under_odds;
}
attach(G, ['pm', 'ep'], { k: 3, reg: 0.5 });

// ---- offense/defense points ratings, point in time by week (prior: last season's, halved, worth k games)
function solveOD(games, prior, k, hfa) {
  const teams = new Set(); for (const g of games) { teams.add(g.h); teams.add(g.a); } for (const t of prior.keys()) teams.add(t);
  let mu = 0, n = 0; for (const g of games) { mu += g.hs + g.as; n += 2; } mu = n ? mu / n : 22;
  const O = new Map(), D = new Map();
  for (const t of teams) { const p = prior.get(t) || { o: 0, d: 0 }; O.set(t, p.o); D.set(t, p.d); }
  const by = new Map([...teams].map(t => [t, []]));
  for (const g of games) {
    const e = g.neutral ? 0 : hfa / 2;
    by.get(g.h).push({ o: g.a, f: g.hs - e, a: g.as + e });
    by.get(g.a).push({ o: g.h, f: g.as + e, a: g.hs - e });
  }
  for (let it = 0; it < 40; it++) {
    for (const t of teams) {
      const p = prior.get(t) || { o: 0, d: 0 };
      let so = k * p.o, sd = k * p.d, c = k;
      for (const x of by.get(t)) { so += x.f - mu - D.get(x.o); sd += x.a - mu - O.get(x.o); c++; }
      O.set(t, so / c); D.set(t, sd / c);
    }
    let mo = 0, md = 0; for (const t of teams) { mo += O.get(t); md += D.get(t); } mo /= teams.size; md /= teams.size;
    for (const t of teams) { O.set(t, O.get(t) - mo); D.set(t, D.get(t) - md); }
  }
  return { O, D, mu };
}
{
  const seasons = [...new Set(G.map(g => g.s))].sort();
  let last = null;
  for (const s of seasons) {
    const S = G.filter(g => g.s === s), weeks = [...new Set(S.map(g => g.wk))].sort((a, b) => a - b);
    const prior = new Map(); if (last) for (const t of last.O.keys()) prior.set(t, { o: last.O.get(t) * 0.5, d: last.D.get(t) * 0.5 });
    const prevMu = last ? last.mu : 22;
    for (const wk of weeks) {
      const past = S.filter(g => g.wk < wk && g.played);
      const R = past.length ? solveOD(past, prior, 3, S[0].hfa || 2) : { O: new Map(), D: new Map(), mu: prevMu };
      const mu = past.length >= 32 ? R.mu : prevMu;
      for (const g of S.filter(x => x.wk === wk)) {
        const o = t => (R.O.get(t) ?? (prior.get(t) || {}).o ?? 0), d = t => (R.D.get(t) ?? (prior.get(t) || {}).d ?? 0);
        g.pt = 2 * mu + o(g.h) + d(g.a) + o(g.a) + d(g.h);
      }
    }
    const all = S.filter(g => g.played);
    if (all.length) last = solveOD(all, prior, 3, S[0].hfa || 2);
  }
}
// ---- EPA totals (season to date, unadjusted): points = lg pts + (off epa/play - lg + def epa/play allowed - lg) * plays
{
  for (const s of [...new Set(G.map(g => g.s))]) {
    const S = G.filter(g => g.s === s);
    for (const wk of [...new Set(S.map(g => g.wk))]) {
      const past = S.filter(g => g.wk < wk && g.played && g.H && g.A);
      if (past.length < 32) continue;
      const acc = new Map(), add = (t, k, v) => { const a = acc.get(t) || { oe: 0, op: 0, de: 0, dp: 0, n: 0 }; a[k] += v; acc.set(t, a); return a; };
      let le = 0, lp = 0, pts = 0, gn = 0;
      for (const g of past) {
        add(g.h, 'oe', g.H.epa); add(g.h, 'op', g.H.plays); add(g.h, 'de', g.A.epa); add(g.h, 'dp', g.A.plays).n++;
        add(g.a, 'oe', g.A.epa); add(g.a, 'op', g.A.plays); add(g.a, 'de', g.H.epa); add(g.a, 'dp', g.H.plays).n++;
        le += g.H.epa + g.A.epa; lp += g.H.plays + g.A.plays; pts += g.hs + g.as; gn += 2;
      }
      const lgE = le / lp, lgP = pts / gn, ppg = lp / gn;
      for (const g of S.filter(x => x.wk === wk)) {
        const H = acc.get(g.h), A = acc.get(g.a); if (!H || !A) continue;
        const hp = lgP + (H.oe / H.op - lgE + A.de / A.dp - lgE) * ((H.op / H.n + A.dp / A.n) / 2);
        const ap = lgP + (A.oe / A.op - lgE + H.de / H.dp - lgE) * ((A.op / A.n + H.dp / H.n) / 2);
        g.et = hp + ap; void ppg;
      }
    }
  }
}

const E = G.filter(g => g.wk >= 4 && g.played && g.tot != null);
const eras = [['06-12', g => g.s <= 2012], ['13-19', g => g.s >= 2013 && g.s <= 2019], ['20-26', g => g.s >= 2020]];
const rec = (list, pick) => { let w = 0, l = 0; for (const g of list) { const p = pick(g); if (!p) continue; const c = g.T - g.tot; if (c === 0) continue; ((p === 'o') === (c > 0)) ? w++ : l++; } return { w, l, pct: w + l ? w / (w + l) : 0 }; };
const show = r => `${r.w}-${r.l} ${(100 * r.pct).toFixed(1)}%`;
const byEra = (list, pick) => eras.map(([n, f]) => `${n} ${show(rec(list.filter(f), pick))}`).join(' | ') + ` | all ${show(rec(list, pick))}`;
const rm = (list, f) => { let s = 0, c = 0; for (const g of list) { const x = f(g); if (!Number.isFinite(x)) continue; s += (g.T - x) ** 2; c++; } return `${Math.sqrt(s / c).toFixed(2)} (${c})`; };
console.log('totals games', E.length, 'RMSE line', rm(E, g => g.tot), 'pts model', rm(E, g => g.pt), 'epa model', rm(E, g => g.et), 'avg', rm(E, g => (g.pt + g.et) / 2));
for (const [name, f] of [['pts', g => g.pt], ['epa', g => g.et], ['avg', g => (g.pt + g.et) / 2]]) {
  for (const t of [0, 2, 4, 6]) console.log(`${name} ${t}+ off:`, byEra(E, g => { const x = f(g); if (!Number.isFinite(x)) return null; const d = x - g.tot; return Math.abs(d) < t || d === 0 ? null : d > 0 ? 'o' : 'u'; }));
}
// both models agree (the star rule for totals: model + source on the same side)
console.log('pts+epa agree:', byEra(E, g => { if (!Number.isFinite(g.pt) || !Number.isFinite(g.et)) return null; const a = g.pt - g.tot, b = g.et - g.tot; return a * b > 0 ? (a > 0 ? 'o' : 'u') : null; }));
// ---- patterns (closing totals)
const outdoor = g => g.roof === 'outdoors' || g.roof === 'open';
const P = {
  'wind 10+ under': g => outdoor(g) && g.wind >= 10 ? 'u' : null,
  'cold <=32F under': g => outdoor(g) && g.temp != null && g.temp <= 32 ? 'u' : null,
  'cold <=40F & wind<10 under': g => outdoor(g) && g.temp != null && g.temp <= 40 && (g.wind ?? 0) < 10 ? 'u' : null,
  'dome over': g => g.roof === 'dome' || g.roof === 'closed' ? 'o' : null,
  'division under': g => g.div ? 'u' : null,
  'primetime under': g => (g.wd === 'Monday' || g.wd === 'Thursday' || (g.wd === 'Sunday' && g.gt >= '20:00')) ? 'u' : null,
  'thursday under': g => g.wd === 'Thursday' ? 'u' : null,
  'total 48+ under': g => g.tot >= 48 ? 'u' : null,
  'total <=38 over': g => g.tot <= 38 ? 'o' : null,
  'weeks 15+ under': g => g.wk >= 15 ? 'u' : null,
  'big spread 10+ under': g => Math.abs(g.line) >= 10 ? 'u' : null,
};
for (const [k, f] of Object.entries(P)) console.log(k.padEnd(28), byEra(E, f));
// pattern + model agree
for (const k of ['wind 10+ under', 'division under', 'primetime under', 'cold <=32F under']) {
  const f = P[k];
  console.log(`${k} & pts model under:`.padEnd(40), byEra(E, g => f(g) && Number.isFinite(g.pt) && g.pt < g.tot ? 'u' : null));
  console.log(`${k} & pts model over:`.padEnd(40), byEra(E, g => f(g) && Number.isFinite(g.pt) && g.pt > g.tot ? 'u' : null));
}
// ---- sides: Overlay points rating and EPA rating agree vs the closing spread
const S2 = G.filter(g => g.wk >= 4 && g.played && g.line != null);
const sideRec = (list, f) => { let w = 0, l = 0; for (const g of list) { const p = f(g); if (!p) continue; const c = g.res - g.line; if (c === 0) continue; ((p === 'h') === (c > 0)) ? w++ : l++; } return { w, l, pct: w + l ? w / (w + l) : 0 }; };
const sideEra = f => eras.map(([n, e]) => `${n} ${show(sideRec(S2.filter(e), f))}`).join(' | ') + ` | all ${show(sideRec(S2, f))}`;
console.log('side pm any gap:', sideEra(g => g.p.pm == null ? null : g.p.pm > g.line ? 'h' : g.p.pm < g.line ? 'a' : null));
console.log('side pm+ep agree:', sideEra(g => { const a = g.p.pm - g.line, b = g.p.ep - g.line; return a * b > 0 ? (a > 0 ? 'h' : 'a') : null; }));
console.log('side pm+ep agree 3+:', sideEra(g => { const a = g.p.pm - g.line, b = g.p.ep - g.line; return a * b > 0 && Math.abs(a) >= 3 && Math.abs(b) >= 3 ? (a > 0 ? 'h' : 'a') : null; }));
const SP = {
  'home dog': g => g.line < 0 ? 'h' : null,
  'road dog': g => g.line > 0 ? 'a' : null,
  'division dog': g => g.div ? (g.line > 0 ? 'a' : g.line < 0 ? 'h' : null) : null,
  'dog +7 or more': g => Math.abs(g.line) >= 7 ? (g.line > 0 ? 'a' : 'h') : null,
  'dog +3 to +6.5': g => Math.abs(g.line) >= 3 && Math.abs(g.line) < 7 ? (g.line > 0 ? 'a' : 'h') : null,
  'home off short rest dog': g => g.hr < 7 && g.line < 0 ? 'h' : null,
  'rest edge 3+ days': g => g.hr - g.ar >= 3 ? 'h' : g.ar - g.hr >= 3 ? 'a' : null,
};
for (const [k, f] of Object.entries(SP)) console.log(('side ' + k).padEnd(28), sideEra(f));
