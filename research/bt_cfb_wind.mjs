// Wind and college football totals (Dec 28, 2026; James: College Football Data). Every FBS game 2015-26 with
// its closing total and the wind measured at kickoff, from sportsdataverse-data's cfb_matchup_line files
// (built from CollegeFootballData.com). Node, no packages:
//   CFB_DATA=cfb node research/bt_cfb_wind.mjs        (cml_<season>.csv as in bt_cfb_epa.mjs)
// What it found (domes left out):
//   12+ mph: unders 729-587 (55.4%), ten of twelve seasons above even; 2015-20 412-342, 2021-26 317-245
//   by speed: 0-10 mph 3042-3055, 10-12 497-463, 12-14 315-233, 14-17 210-167, 17-21 134-139, 21+ 70-48
//   against the opening total (2021 on): 332-229 (59%)
// Same story as the NFL (bt_nfl_wind.mjs). There, forecasts did as well as the measured wind; the college
// forecasts weren't tested, so ncaaf.js asks for 12 mph in the forecast, which reads about a mile an hour low.
import fs from 'fs';
import { parseCSV } from './bt_nfl_hist.mjs';
const D = process.env.CFB_DATA || 'cfb', G = [];
for (let s = 2015; s <= 2026; s++) for (const x of parseCSV(fs.readFileSync(`${D}/cml_${s}.csv`, 'utf8'))) {
  const n = k => (x[k] === '' || x[k] === 'NA' ? NaN : +x[k]), hs = n('home_points'), as = n('away_points'); if (!Number.isFinite(hs)) continue;
  G.push({ s, wk: +x.week, neutral: /true/i.test(x.neutral_site), dome: /true/i.test(x.home_dome), pts: hs + as, t: n('over_under'), o: n('over_under_open'), w: n('wind_speed') });
}
const rec = (Z, line = 't') => { let u = 0, o = 0; for (const g of Z) { const L = g[line]; if (!Number.isFinite(L) || g.pts === L) continue; g.pts < L ? u++ : o++; } return `${u}-${o} ${(100 * u / (u + o || 1)).toFixed(1)}%`; };
const out = G.filter(g => !(g.dome && !g.neutral) && Number.isFinite(g.w));
console.log('unders, every outdoor game:', rec(out), '| domes', rec(G.filter(g => g.dome && !g.neutral)));
for (const [a, b] of [[0, 10], [10, 12], [12, 14], [14, 17], [17, 21], [21, 60]]) console.log(`  ${a}-${b} mph:`, rec(out.filter(g => g.w >= a && g.w < b)));
const W = out.filter(g => g.w >= 12);
console.log('12+ mph:', rec(W), '| 2015-20', rec(W.filter(g => g.s <= 2020)), '| 2021-26', rec(W.filter(g => g.s >= 2021)), '| opening total, 2021-26', rec(W.filter(g => g.s >= 2021), 'o'), '| neutral sites', rec(W.filter(g => g.neutral)));
console.log('by season:', [...new Set(out.map(g => g.s))].map(s => `${s} ${rec(W.filter(g => g.s === s))}`).join(' | '));
