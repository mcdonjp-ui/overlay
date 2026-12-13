// NHL model. Three sources, averaged:
//   MoneyPuck expected goals (shot quality, adjusted for score and venue), actual goals for and
//   against, and DRatings' game projection (which accounts for the expected goalies).
// Both ratings are blended with last season early on. Injuries to top scorers move the two
// ratings; DRatings already has its own lineup.
// Picks: no rating or pattern beat the NHL line over two seasons, so the only pick is a
// moneyline favorite (−120 to −300) when our win chance is at least 4 points higher than
// DraftKings' (without its margin). Lean at most, and no longer every favorite.
import { registerModel } from '../model.js';

registerModel({
  league: 'nhl', version: '3.1', label: 'NHL model',
  sources: ['MoneyPuck xG', 'Goals for and against', 'DRatings'],
  edge: {
    mlFav: { lo: -300, hi: -120, lean: 0.04, solid: null, about: '' },
  },
  angles: [],
  project(I, { L, hfa, injH, injA }) {
    const parts = [];
    const goals = (h, a, lg) => {
      const hp = Math.max(0.5, h.off + a.def - lg + hfa / 2 + injH), ap = Math.max(0.5, a.off + h.def - lg - hfa / 2 + injA);
      return { margin: hp - ap, total: hp + ap };
    };
    const X = I.xgr;
    if (X && X.home && X.away && Number.isFinite(X.lg)) parts.push({ key: 'xg', label: 'MoneyPuck xG', ...goals(X.home, X.away, X.lg) });
    const R = I.ratings || {};
    if (R.home && R.away) parts.push({ key: 'goals', label: 'Goals for and against', ...goals(R.home, R.away, Number.isFinite(I.lg) ? I.lg : L.lgFallback) });
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts });
    }
    return { parts };
  },
});
