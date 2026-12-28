// College football model 5.1 (Dec 28, 2026; 6.1): who wins.
//   Overlay's own team ratings (every FBS margin this season, adjusted for opponents, from 70% of last
//   season) and TeamRankings, weighted by how well each has called winners, with injuries and home field.
//   60% of the final chance is ours, 40% DraftKings' price.
//   Tested on 1,374 games, 2025 and 2026 to Dec 27, fitted on earlier games only (research/bt_win.js):
//   72.4% of winners, 70.8% in the big games, 42 of 63 bowls. College Football Data's play-by-play value,
//   success rates and Elo added nothing on twelve seasons (research/bt_cfb_epa.mjs): our margins and
//   TeamRankings already hold it. Nothing has beaten the spread. Totals: wind has. With 12+ mph at kickoff,
//   unders won 729 of 1,316 against the closing total since 2015 (55%), in ten of twelve seasons; calm games
//   are 50-50 (research/bt_cfb_wind.mjs). So an open-air game with 12+ mph forecast is the under at 55.
import { registerModel, clip, logit } from '../model.js';
import { CFB_RATE } from '../ratings.js';

// Overlay's final 2025 ratings (points better than an average FBS team), the start of 2026.
export const NCAAF_PRIOR = { season: 2025, teams: {
  2: 8.9, 5: -15.8, 6: -12.3, 8: 4.6, 9: 6, 12: 12, 16: -8.1, 21: 4.4, 23: -14.2, 24: -4.1, 25: -3.7, 26: -2.2,
  30: 18.8, 36: -12.2, 38: -4.7, 41: -5.2, 48: -13.2, 52: 9.9, 55: -10.1, 57: 5.2, 58: 13.2, 59: 6.2, 61: 19.7, 62: -2.1,
  66: 7.2, 68: 4.4, 77: 5.3, 84: 37.1, 87: 27.9, 96: 2.6, 97: 10, 98: -6.4, 99: 7.7, 103: -8.5, 113: -35, 120: -0.6,
  127: 1.6, 130: 14.2, 135: 0.5, 142: 11.3, 145: 19.2, 150: 6.3, 151: 6.4, 152: 7, 153: -8.4, 154: 4.2, 158: 5.8, 164: 1.6,
  166: -16.4, 167: 1.1, 183: -11.9, 189: -14.8, 193: -6.7, 194: 29.5, 195: -2.6, 197: -15.3, 201: 16.1, 202: -14.1, 204: -13.6, 213: 15.7,
  218: -7.8, 221: 9, 228: 6.9, 235: 2.7, 238: 18.5, 239: 1, 242: -19.2, 245: 18.2, 248: 4.8, 249: 12, 251: 14.8, 252: 15.6,
  254: 23, 256: 12.8, 258: 10.3, 259: -3.7, 264: 17.4, 265: 5.3, 275: 3.2, 276: -8, 277: -5.2, 278: -2.2, 290: -12.2, 295: 6,
  309: -12.8, 324: -16.5, 326: -2.3, 328: -1.3, 333: 18, 338: -5.4, 344: 2.1, 349: 0, 356: 11.9, 2005: -6.7, 2006: -20.9, 2026: -14.7,
  2032: -11.6, 2050: -20.5, 2084: -15, 2116: -2.7, 2117: -11.3, 2132: 2.4, 2199: -13.9, 2226: -13.9, 2229: -12, 2247: -21.1, 2294: 19.6, 2305: 3.5,
  2306: 7.9, 2309: -18.8, 2335: -10.2, 2348: -4.6, 2390: 25.3, 2393: -17.2, 2426: 1.6, 2429: -22.9, 2433: -23.1, 2439: 0.8, 2440: -12.2, 2459: -15,
  2483: 27.7, 2509: -2.9, 2534: -26.7, 2567: 12.3, 2572: -9.5, 2579: 6.2, 2623: -12, 2628: 8.8, 2633: 10.8, 2636: 3.1, 2638: -18.7, 2641: 27.6,
  2649: 5.9, 2653: -7.9, 2655: 3.9, 2711: -0.8, 2751: -10.6,
} };

registerModel({
  league: 'ncaaf', version: '5.1', label: 'College football model', K: 8.93,
  sources: ['TeamRankings', 'ESPN FPI', 'DRatings', 'Last five games'],
  inputs: ['our own team ratings from every FBS game this season', 'TeamRankings', 'missing players', 'home field'],
  tests: { all: [995, 1374], big: [470, 664], hi: [815, 1053], since: 'since 2025' },
  spreadZ: x => 0.15 * x.fresh * clip(x.gap, 10) / 10,
  totalZ(x) {
    const I = x.input;
    if (I.outdoor !== false && Number.isFinite(I.wind) && I.wind >= 12 && Number.isFinite(I.hoursToStart) && I.hoursToStart <= 30) return { z: -logit(0.55), kind: 'wind', mph: Math.round(I.wind), rec: [729, 587] };
    return 0.05 * clip(x.gap, 10) / 10;
  },
  project(I, { L, hfa, wAdj, injH, injA }) {
    // 4.1: injuries (the season leaders above all) move every source but DRatings.
    const parts = [], inj = injH - injA;
    const R = I.ratings || {}, h = R.home, a = R.away;
    if (I.tr && Number.isFinite(I.tr.home) && Number.isFinite(I.tr.away)) {
      parts.push({ key: 'tr', label: 'TeamRankings', margin: I.tr.home - I.tr.away + hfa + inj, w: 2 });
    }
    if (h && a && Number.isFinite(h.fpi) && Number.isFinite(a.fpi)) parts.push({ key: 'fpi', label: 'ESPN FPI', margin: h.fpi - a.fpi + hfa + inj, w: 1 });
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts, w: 1 });
    }
    const rh = I.recent?.home, ra = I.recent?.away, lg = L.lgFallback;
    if (rh && ra) parts.push({ key: 'recent', label: 'Last five games', total: (rh.off + ra.def - lg) + (ra.off + rh.def - lg) + wAdj });
    // 6.0: Overlay's rating and TeamRankings, weighted by how well each has called winners.
    const O = I.overlay, home = I.neutral ? 0 : 1, K = 8.93, H3 = CFB_RATE.hfa;
    const r0 = O && Number.isFinite(O.home) && Number.isFinite(O.away) ? O.home - O.away : null, tr = parts.find(x => x.key === 'tr'), t0 = tr ? I.tr.home - I.tr.away : null;
    if (r0 != null) parts.push({ key: 'overlay', label: 'Overlay ratings', margin: r0 + H3 * home + inj, w: 8 });
    const [wo, wt, wh] = r0 != null && t0 != null ? [0.0302, 0.0756, 0.0045] : r0 != null ? [0.1078, 0, 0.0266] : [0, 0.1017, 0.0157];
    if (r0 == null && t0 == null) return { parts, pickable: false };
    const pieces = [r0 != null ? { key: 'team', label: 'Our team ratings', pts: K * wo * r0 } : null, t0 != null ? { key: 'tr', label: 'TeamRankings', pts: K * wt * t0 } : null,
      { key: 'missing', label: 'Missing players', pts: K * (wo + wt) * inj }, { key: 'home', label: 'Home field', pts: K * home * ((wo + wt) * H3 + wh) }].filter(Boolean);
    return { parts, win: { z: pieces.reduce((t, x) => t + x.pts, 0) / K, pieces } };
  },
});
