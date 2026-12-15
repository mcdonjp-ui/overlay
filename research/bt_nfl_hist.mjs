// NFL history test bed (Dec 2026): point-in-time ratings from each season's own games, tested
// against nflverse's closing lines, 2006-2026. Node, no packages:
//   mkdir nfldata && cd nfldata
//   curl -LO https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv
//   for s in $(seq 2006 2026); do curl -L -o st$s.csv \
//     https://github.com/nflverse/nflverse-data/releases/download/stats_team/stats_team_week_$s.csv; done
//   NFL_DATA=nfldata node research/bt_nfl_hist.mjs
// What it found (weeks 4+, 4,402 games with a closing spread):
//   - The closing line misses the final margin by 13.2 points (RMSE); every rating of ours by 13.8-14.0.
//   - Against the closing spread every rating is 48-49% at 1+ and 3+ points off, in every era
//     (2006-12, 2013-19, 2020-26): points, EPA, and points with non-offensive touchdowns, fumble
//     recoveries, field-goal kicking or interceptions taken out as luck. Fading any of those "lucks"
//     is about 50% too. A team starting a different quarterback than usual: 49%.
//   - Wind is the exception (outdoor games, closing totals, wind measured at kickoff): unders won
//     686-558 (55%) at 10+ mph, 2006-2025, 14 of 20 seasons; 10-16 mph 59% in 2016-25. Calm games
//     are about even. With Open-Meteo's forecasts instead (bt_nfl_wind.mjs): 9+ mph
//     same-day forecast 137-92 (2022-26), day-before forecast 98-71 (2024-26). That's NFL 3.3's rule.
import fs from 'fs';
const D = process.env.NFL_DATA || 'nfldata';

export function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f.length || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift();
  return rows.filter(r => r.length === head.length).map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const SAME = { STL: 'LA', SD: 'LAC', OAK: 'LV' };
export const tid = t => SAME[t] || t;
const n = v => (v === '' || v == null ? 0 : +v);
const FGP = [['0_19', .99], ['20_29', .97], ['30_39', .92], ['40_49', .82], ['50_59', .67], ['60_', .40]];

export function load(from = 2006, to = 2026) {
  const games = parseCSV(fs.readFileSync(`${D}/games.csv`, 'utf8'))
    .filter(g => g.game_type === 'REG' && +g.season >= from && +g.season <= to);
  const out = [];
  for (let s = from; s <= to; s++) {
    const st = new Map();
    for (const r of parseCSV(fs.readFileSync(`${D}/st${s}.csv`, 'utf8'))) if (r.season_type === 'REG') st.set(`${r.game_id}|${r.team}`, r);
    // league rates for the season (expected interceptions)
    let att = 0, ints = 0;
    for (const r of st.values()) { att += n(r.attempts); ints += n(r.passing_interceptions); }
    const intRate = ints / att;
    for (const g of games.filter(x => +x.season === s)) {
      const H = st.get(`${g.game_id}|${g.home_team}`), A = st.get(`${g.game_id}|${g.away_team}`);
      const side = (T) => {
        if (!T) return null;
        const plays = n(T.attempts) + n(T.carries) + n(T.sacks_suffered);
        let fgx = 0, fgm = 0;
        for (const [b, p] of FGP) { const m = n(T[`fg_made_${b}`]), x = n(T[`fg_missed_${b}`]); fgm += m; fgx += (m + x) * p; }
        const fum = n(T.fumbles_total) - n(T.fumbles_out_of_bounds);
        return {
          epa: n(T.passing_epa) + n(T.rushing_epa), plays,
          nonoff: n(T.def_tds) + n(T.special_teams_tds),
          fumLuck: n(T.fumbles_lost_total) - 0.5 * Math.max(0, fum), // lost more than half: unlucky
          fgLuck: fgm - fgx,                                          // made more than expected: lucky
          intLuck: n(T.passing_interceptions) - n(T.attempts) * intRate, // threw more than expected: unlucky
          yds: n(T.passing_yards) + n(T.rushing_yards) - n(T.sack_yards_lost),
        };
      };
      const played = g.result !== '';
      out.push({
        id: g.game_id, s, wk: +g.week, date: g.gameday, h: tid(g.home_team), a: tid(g.away_team),
        neutral: g.location === 'Neutral', played,
        hs: played ? +g.home_score : null, as: played ? +g.away_score : null,
        res: played ? +g.result : null, line: g.spread_line === '' ? null : +g.spread_line,
        tot: g.total_line === '' ? null : +g.total_line,
        hr: +g.home_rest || 7, ar: +g.away_rest || 7, div: g.div_game === '1',
        hq: g.home_qb_name, aq: g.away_qb_name,
        H: side(H), A: side(A),
      });
    }
  }
  return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
}

// margin functions (home minus away, points scale)
export const M = {
  pm: g => g.res,
  ep: g => g.H.epa - g.A.epa,
  nonoff: g => g.res - 7 * (g.H.nonoff - g.A.nonoff),
  fum: g => g.res + 4 * (g.H.fumLuck - g.A.fumLuck),
  fg: g => g.res - 3 * (g.H.fgLuck - g.A.fgLuck),
  int: g => g.res + 4.5 * (g.H.intLuck - g.A.intLuck),
};
M.luck = g => g.res - 7 * (g.H.nonoff - g.A.nonoff) + 4 * (g.H.fumLuck - g.A.fumLuck) - 3 * (g.H.fgLuck - g.A.fgLuck);
M.luckI = g => M.luck(g) + 4.5 * (g.H.intLuck - g.A.intLuck);

// least-squares team ratings with a prior worth k games; w(g) recency weight
export function solve(games, { hfa, prior = new Map(), k = 3, f = M.pm, w = () => 1, cap = 99 }) {
  const teams = new Set(); for (const g of games) { teams.add(g.h); teams.add(g.a); }
  for (const t of prior.keys()) teams.add(t);
  const r = new Map([...teams].map(t => [t, prior.get(t) || 0]));
  const by = new Map([...teams].map(t => [t, []]));
  for (const g of games) {
    const m = Math.max(-cap, Math.min(cap, f(g))), wt = w(g), e = g.neutral ? 0 : hfa;
    by.get(g.h).push([g.a, m - e, wt]); by.get(g.a).push([g.h, -(m - e), wt]);
  }
  for (let it = 0; it < 60; it++) {
    for (const t of teams) {
      let num = k * (prior.get(t) || 0), den = k;
      for (const [o, m, wt] of by.get(t)) { num += wt * (m + r.get(o)); den += wt; }
      r.set(t, num / den);
    }
    let mean = 0; for (const v of r.values()) mean += v; mean /= r.size;
    for (const t of teams) r.set(t, r.get(t) - mean);
  }
  return r;
}

// point-in-time projections for every game: proj[key](g) = home margin projection
export function attach(G, keys, opt = {}) {
  const { k = 3, reg = 0.5, half = 0, cap = 99 } = opt;
  const seasons = [...new Set(G.map(g => g.s))].sort();
  const finals = {}; // key -> season -> Map
  const hfaOf = s => {
    const prev = G.filter(g => g.played && !g.neutral && g.s < s && g.s >= s - 3);
    return prev.length ? prev.reduce((a, g) => a + g.res, 0) / prev.length : 2.5;
  };
  for (const g of G) g.p = g.p || {};
  for (const s of seasons) {
    const hfa = hfaOf(s), S = G.filter(g => g.s === s);
    for (const g of S) g.hfa = hfa;
    const weeks = [...new Set(S.map(g => g.wk))].sort((a, b) => a - b);
    for (const key of keys) {
      const f = M[key];
      const last = (finals[key] || {})[s - 1];
      const prior = new Map(); if (last) for (const [t, v] of last) prior.set(t, v * reg);
      for (const wk of weeks) {
        const past = S.filter(g => g.wk < wk && g.played && g.H && g.A);
        const w = half ? (g => Math.pow(0.5, (wk - g.wk) / half)) : () => 1;
        const r = solve(past, { hfa, prior, k, f, w, cap });
        for (const g of S.filter(x => x.wk === wk)) g.p[key] = (r.get(g.h) || 0) - (r.get(g.a) || 0) + (g.neutral ? 0 : hfa);
      }
      const all = S.filter(g => g.played && g.H && g.A);
      if (all.length) { (finals[key] = finals[key] || {})[s] = solve(all, { hfa, prior, k, f, cap }); }
    }
  }
}

// side record: pick home when proj - line >= t (home covers when res > line)
export function ats(G, proj, t, filt = () => true) {
  let w = 0, l = 0, p = 0;
  for (const g of G) {
    if (!g.played || g.line == null || !filt(g)) continue;
    const x = proj(g); if (x == null || !Number.isFinite(x)) continue;
    const d = x - g.line; if (Math.abs(d) < t) continue;
    const c = g.res - g.line; if (c === 0) { p++; continue; }
    (Math.sign(c) === Math.sign(d)) ? w++ : l++;
  }
  return { w, l, p, pct: w + l ? w / (w + l) : 0 };
}
export const fmt = r => `${r.w}-${r.l} (${(100 * r.pct).toFixed(1)}%)`;
export const rmse = (G, f) => { let s = 0, c = 0; for (const g of G) { if (!g.played || g.line == null) continue; const x = f(g); if (x == null) continue; s += (g.res - x) ** 2; c++; } return Math.sqrt(s / c); };


// ---- run: ratings and luck fades against the closing spread, by era
if (process.argv[1] && process.argv[1].endsWith('bt_nfl_hist.mjs')) {
  const G = load(2006, 2026);
  const keys = ['pm', 'ep', 'nonoff', 'fum', 'fg', 'int', 'luck', 'luckI'];
  attach(G, keys, { k: 3, reg: 0.5 });
  const E = G.filter(g => g.wk >= 4 && g.played && g.line != null);
  const eras = [['06-12', g => g.s <= 2012], ['13-19', g => g.s >= 2013 && g.s <= 2019], ['20-26', g => g.s >= 2020], ['all', () => true]];
  console.log('games', E.length, 'RMSE line', rmse(E, g => g.line).toFixed(2), keys.map(k => `${k} ${rmse(E, g => g.p[k]).toFixed(2)}`).join(' | '));
  for (const k of keys) console.log(k.padEnd(7), [1, 3].flatMap(t => eras.map(([n, f]) => `${n}@${t}+ ${fmt(ats(E, g => g.p[k], t, f))}`)).join(' | '));
  for (const k of keys.slice(2)) console.log(('fade ' + k).padEnd(11), [1, 2, 3].flatMap(t => eras.map(([n, f]) => `${n}@${t} ${fmt(ats(E, g => g.line + (g.p[k] - g.p.pm), t, f))}`)).join(' | '));
  // wind (outdoors, closing totals): unders by wind at kickoff
  const W = parseCSV(fs.readFileSync(`${D}/games.csv`, 'utf8')).filter(g => g.game_type === 'REG' && +g.season >= 2006 && +g.season <= 2025 && g.result !== '' && g.total_line !== '' && (g.roof === 'outdoors' || g.roof === 'open') && g.wind !== '');
  for (const [a, b] of [[0, 5], [5, 10], [10, 13], [13, 16], [16, 20], [20, 99], [10, 99]]) {
    let w = 0, l = 0; for (const g of W) { if (+g.wind < a || +g.wind >= b) continue; const c = +g.total_line - +g.total; if (c > 0) w++; else if (c < 0) l++; }
    console.log(`wind ${a}-${b} mph: unders ${w}-${l} (${(100 * w / (w + l)).toFixed(1)}%)`);
  }
}
