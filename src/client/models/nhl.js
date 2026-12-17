// NHL model 4.1 (Dec 2026, 5.1's stars). The projection is 80% Overlay's own rating (ratings.js,
// solveNhl): every team's goal margins this season, adjusted for the opponent and home ice, from half
// of last season's, with hot and cold shooting and goaltending taken out (each goal against the shots
// that made it). The other 20% is MoneyPuck expected goals, actual goals for and against, and
// DRatings' game projection (which accounts for the expected goalies). The totals come from those three.
// Injuries to top scorers move the numbers; DRatings already has its own lineup.
// Stars, on the moneyline (research/bt_nhl.js):
//   ★ when our win chance and the outside sources' both beat DraftKings' (without its margin) on the
//   same team, favorites or underdogs up to +150 (the gap to the price alone was about even: +3% in
//   2025-26, -8% in 2026-27).
//   ★★ a favorite (−120 to −300) whose win chance by our rating is 4+ points higher than DraftKings':
//   34-21 at DraftKings' opening prices (about $4.80 profit per $100; 38-19 at the closing prices),
//   late November 2025 to mid-December 2026. With plain goals instead of the luck-free rating it lost.
//   Too short a record for ★★★.
// Totals: no picks. Nothing beat the NHL's totals (plain or luck-free), the puck line, or rest.
import { registerModel, ML_DOG_MAX } from '../model.js';
import { NHL_RATE } from '../ratings.js';

// Overlay's final 2025-26 ratings, halved (goals a game better than an average team on neutral
// ice, ESPN team ids): the start of 2026-27's.
export const NHL_PRIOR = { season: 2026, teams: {
  1: 0.02, 2: 0.12, 3: -0.19, 4: -0.32, 5: 0, 6: 0.14, 7: 0.41, 8: -0.04, 9: 0.11, 10: 0.05, 11: 0.02, 12: -0.01, 13: -0.15,
  14: 0.25, 15: 0.05, 16: 0.14, 17: 0.5, 18: -0.23, 19: -0.12, 20: 0.23, 21: -0.27, 22: -0.43, 23: 0.1, 25: -0.01, 26: -0.04,
  27: -0.12, 28: -0.11, 29: 0.03, 30: 0.1, 37: 0.19, 124292: -0.2, 129764: 0.14 } };

registerModel({
  league: 'nhl', version: '4.1', label: 'NHL model',
  sources: ['Overlay ratings', 'MoneyPuck xG', 'Goals for and against', 'DRatings'],
  stars: {
    side(c) {
      if (!c || c.market !== 'ml' || !c.agree || c.price > ML_DOG_MAX) return null;
      const fav = c.isFav && c.price >= -300 && c.price <= -120 && c.gap >= 0.04;
      return fav ? { n: 2, pattern: 'mlFav', rec: [34, 21], roi: 0.048 } : { n: 1, note: 'the gap to the price alone was about even in tests' };
    },
  },
  // How picks (5.1): what earns ★★, with the test record.
  how: [
    { bet: 'Moneyline', two: 'favorites (−120 to −300) we like by 4+ points of win chance', rec2: [34, 21] },
  ],
  angles: [],
  project(I, { L, hfa, injH, injA }) {
    const parts = [];
    const O = I.overlay, haveO = !!(O && Number.isFinite(O.home) && Number.isFinite(O.away));
    const w = haveO ? 2 / 3 : 1; // with Overlay's rating in, the other three share 20%
    const goals = (h, a, lg) => {
      const hp = Math.max(0.5, h.off + a.def - lg + hfa / 2 + injH), ap = Math.max(0.5, a.off + h.def - lg - hfa / 2 + injA);
      return { margin: hp - ap, total: hp + ap };
    };
    const X = I.xgr;
    if (X && X.home && X.away && Number.isFinite(X.lg)) parts.push({ key: 'xg', label: 'MoneyPuck xG', ...goals(X.home, X.away, X.lg), w });
    const R = I.ratings || {};
    if (R.home && R.away) parts.push({ key: 'goals', label: 'Goals for and against', ...goals(R.home, R.away, Number.isFinite(I.lg) ? I.lg : L.lgFallback), w });
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts, w });
    }
    if (haveO) parts.push({ key: 'overlay', label: 'Overlay ratings', margin: O.home - O.away + (hfa ? NHL_RATE.hca : 0) + injH - injA, w: 8 });
    // The tested pick needs Overlay's rating; without it there's no pick.
    return { parts, pickable: haveO };
  },
});
