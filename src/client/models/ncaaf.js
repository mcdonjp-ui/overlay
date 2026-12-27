// College football model 4.0 (back in 5.2.1, Dec 27, 2026): 80% Overlay's own rating, 20% TeamRankings.
//   Overlay's rating (ratings.js solveMargins with CFB_RATE) is every FBS team's scoring margins this
//   season against FBS teams (bowls included), adjusted for the opponent and 3 points of home field,
//   starting from 70% of last season's final rating worth three games (NCAAF_PRIOR). DRatings and
//   each team's last five games give the total. Injuries move Overlay and TeamRankings.
// Stars (5.1, model 4.1), against DraftKings' spread:
//   ★ when our number and TeamRankings are on the same side (all season; in the regular season every
//   gap was about even, for this rating and TeamRankings alike, so ★ is close to a coin flip).
//   ★★ in bowl games 3 to 7 points off (James's call, Dec 2026); bowls 7+ off are no pick at all (those
//   lost: the line knows about players opting out). No ★★★.
//   4.2 (Dec 17): College Football Playoff games (ESPN's note on the game) are played at full strength,
//   so no 7-point cutoff there: ★★ at 3+ points off (7-2 in the 2023-25 Playoffs, both lines).
//   Every bowl and Playoff game is a major game, so it always gets a pick (model.js picksFor).
//   No totals picks: neither our totals nor bowl unders beat the line.
// Tested on the 2023, 2024 and 2025 bowls (the opening lines ESPN keeps: DraftKings and ESPN BET),
// with each team's rating from the games before the bowl:
//   - 3+ points off: 33-31 at the opening line, 37-36 at the close. 3-7 off: 28-22 and 27-20;
//     7+ off: 5-9 and 10-16 (players opting out or transferring, which the line knows).
//   - College Football Playoff games, where teams play at full strength: 7-2 at 3+ (both lines).
//   - The regular season (2024-26, from October): every gap about even, for this rating and
//     TeamRankings alike; the final-score miss is 15.6 points vs the closing line's 15.2.
// 5.2.1: every version replayed on the same games (research/bt_versions.js: the 2025-26 bowls, the 2026
// regular season from October and this season's bowls so far, at DraftKings' lines, the site's bet
// sizes): 4.0, bowls 3 to 7 points off whatever TeamRankings says, won 17-7 at the opening lines and
// 14-11 at the closing ones; 4.3 (TeamRankings agreeing, ★ under 3 off, Playoff games 3+) went 26-19
// and 21-22, and 4.1 / 4.2's regular-season picks 221-221 and 206-228. About the same units as 4.3,
// but 4.0 won more often at both lines, so 4.0 runs again, its bowl picks rated ★★ (the bowl pattern),
// 33-25 over the 2023-26 bowls at the opening lines. Every bowl is a major game, so the rest still get
// a ★ (model.js picksFor).
// 4.3 (Dec 26, 5.2; research/bt_fix.js): no regular-season ★ picks. 80/20 at 3+ points off went
//   158-180 against the 2026 closing lines whatever the line's move, so in the regular season only
//   the major games get a pick (model.js picksFor). Bowls and the Playoff are as before.
// Without Overlay's rating the page falls back to 3.1's blend (TeamRankings 50%, ESPN FPI and
// DRatings 25% each) and makes no picks.
import { registerModel } from '../model.js';
import { CFB_RATE } from '../ratings.js';

// Overlay's final 2025 ratings (points better than an average FBS team on a neutral field, ESPN
// team ids): the start of 2026. Next season starts from scratch until this is refreshed.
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
  league: 'ncaaf', version: '4.0', label: 'College football model',
  sources: ['Overlay ratings', 'TeamRankings', 'DRatings', 'Last five games'],
  stars: {
    // 4.0: bowl and Playoff games 3 to 7 points off, nothing else
    side(c, x) {
      if (!c || c.market !== 'spread' || !x.post || c.gap < 3 || c.gap >= 7) return null;
      return { n: 2, pattern: 'bowl', rec: [33, 25], about: "in the 2023-26 bowls, at DraftKings' opening lines" };
    },
  },
  // How picks (5.1): what earns ★★, with the test record.
  how: [
    { bet: 'Spread', note: 'bowls only', two: 'bowl and Playoff games 3 to 7 points off', rec2: [33, 25] },
  ],
  angles: [],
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
    // 4.0: with Overlay's rating the number is Overlay 80% and TeamRankings 20%; DRatings and the
    // last five games only give the total.
    const O = I.overlay;
    if (O && Number.isFinite(O.home) && Number.isFinite(O.away)) {
      const ov = { key: 'overlay', label: 'Overlay ratings', margin: O.home - O.away + (I.neutral ? 0 : CFB_RATE.hfa) + inj, w: 8 };
      const keep = parts.filter(x => x.key === 'tr' || x.key === 'recent').concat(parts.filter(x => x.key === 'dr' && Number.isFinite(x.total)).map(x => ({ key: 'dr', label: x.label, total: x.total, w: x.w })));
      return { parts: [ov, ...keep] };
    }
    return { parts, pickable: false };
  },
});
