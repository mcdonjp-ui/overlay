// NFL model 3.5 (Dec 2026, 5.2). The projection blends five ratings, weighted by how well
// they predicted past games: TeamRankings' predictive rating (35%), Overlay's own ratings (35%: every
// team's scoring margins this season, adjusted for opponents and home field, starting from half of
// last season's, see ratings.js), ESPN FPI (10%), nflverse play-by-play efficiency (10%) and
// DRatings' game projection (10%). If this season's results can't be loaded, season scoring stands
// in for Overlay's ratings.
// The total is 80% Overlay's own totals rating (5.1, ratings.js solveOffDef: points scored and
// allowed, adjusted for the opponent, from half of last season's) and 20% season scoring, nflverse
// efficiency and DRatings. Over 21 seasons that rating missed final totals by 13.97 points, against
// 14.07 for a mix with the others and 14.71 for unadjusted season scoring.
// Injuries to key players move the sources that don't already know about them; weather moves the
// totals it doesn't already include.
// Stars (research/bt_stars.js):
//   Spread: ★ when our number and the outside sources are on the same side of DraftKings' spread
//   (over 21 seasons the ratings were 48-49% against the closing spread, so ★ is close to a coin
//   flip); ★★ 2.5+ points off, ★★★ 3.5+ (22-18 and 51-32 against DraftKings' early lines, 2025-26).
//   Total: only in the wind. An open-air game with 9+ mph forecast at kickoff (Open-Meteo, the first
//   four hours, a forecast at most 30 hours old) is the under, ★★; ★★★ when our own total is also
//   2+ points under the line. With the wind measured at kickoff, 2006-26: unders at 10+ mph won
//   590-470, and 135-75 when our total was 2+ under (60%+ in every era). Calm games: no totals pick
//   (our total and the sources agreeing went 841-894).
// 3.5 (Dec 26, 5.2; research/bt_fix.js): spreads stay at ★. The ★★ and ★★★ records were against ESPN's
//   early lines, posted about a week before kickoff; against the closing line every version of our
//   number is about even (49.8% over 21 seasons; 2025-26 and 2026 by the line's move since it opened:
//   48-55% in every bucket, 2.5+ off and moved against 1.5+ 26-32). Every NFL game is a major game, so
//   each still gets a pick; the wind unders are the NFL's ★★ and ★★★.
import { registerModel } from '../model.js';

// Overlay's final 2025 ratings (points better than an average team on a neutral field, ESPN team
// ids): the start of 2026's. Next season starts from season scoring until this is refreshed.
export const NFL_PRIOR = { season: 2025, teams: {
  1: -4, 2: 3.8, 3: -0.5, 4: -6.4, 5: -8.6, 6: -5.5, 7: 2.1, 8: 2.4, 9: -0.5, 10: -9.2, 11: 3.7, 12: 0.5, 13: -11.8, 14: 10.3,
  15: -7.3, 16: -0.8, 17: 5.1, 18: -6, 19: -5, 20: -13.5, 21: 1.2, 22: -5.7, 23: -1.9, 24: -0.8, 25: 3.6, 26: 13.1, 27: -2.2,
  28: -7.1, 29: -4.2, 30: 7.1, 33: -0.1, 34: 7.5 } };
// 5.1: the same season's offense and defense (points a game scored and allowed against an average
// team, [o, d], halved), the start of 2026's totals rating.
export const NFL_TOT_PRIOR = { season: 2025, teams: {
  1: [-1, 0.4], 2: [2.4, 0], 3: [1, 0.7], 4: [0.8, 2.7], 5: [-3.4, -0.3], 6: [1.9, 3.6], 7: [0.1, -1.7], 8: [2.6, 0.4], 9: [-0.1, -0.9],
  10: [-2.1, 2], 11: [2.4, 0.6], 12: [-0.8, -1.7], 13: [-3.6, 1.1], 14: [3.5, -1.5], 15: [-1.6, 1], 16: [-1.3, -1.9], 17: [1.5, -0.9],
  18: [-2.5, -0.2], 19: [-0.5, 1.2], 20: [-2.6, 2.8], 21: [-0.5, -2.1], 22: [-0.6, 1.6], 23: [0, -0.4], 24: [-0.4, -1], 25: [1.4, -0.7],
  26: [2.5, -2.7], 27: [0.2, 0.6], 28: [-0.7, 1.6], 29: [-2.2, -0.2], 30: [2, -1.2], 33: [1.1, 0.1], 34: [0.4, -2.9] } };

registerModel({
  league: 'nfl', version: '3.5', label: 'NFL model',
  sources: ['TeamRankings', 'Overlay ratings', 'ESPN FPI', 'nflverse EPA', 'DRatings', 'Season scoring'],
  stars: {
    // 3.5: ★ at most (a coin flip against the closing line in every test)
    side(c) {
      if (!c || c.market !== 'spread' || !c.agree) return null;
      return { n: 1, note: 'about a coin flip against the closing line in 21 seasons of tests' };
    },
    total(c, x) {
      const I = x.input, W = 9;
      if (!(I.outdoor !== false && Number.isFinite(I.wind) && I.wind >= W && Number.isFinite(I.hoursToStart) && I.hoursToStart <= 30)) return null;
      const far = !!(c && c.side === 'under' && c.gap >= 2);
      return { side: 'under', n: far ? 3 : 2, kind: 'wind', mph: Math.round(I.wind), cut: W, far, rec: far ? [135, 75] : [455, 395],
        about: 'with the wind measured at kickoff, 2006-26' };
    },
  },
  // How picks (5.1): what earns ★★ and ★★★, with the test records.
  how: [
    { bet: 'Spread', note: '★ only: a coin flip against the final line' },
    { bet: 'Total', note: 'only in the wind', two: '9+ mph of wind forecast at kickoff: the under', rec2: [455, 395], three: 'our total 2+ points under too', rec3: [135, 75] },
  ],
  angles: [],
  project(I, { L, hfa, injH, injA, wAdj }) {
    const parts = [], inj = injH - injA;
    if (I.tr && Number.isFinite(I.tr.home) && Number.isFinite(I.tr.away)) {
      parts.push({ key: 'tr', label: 'TeamRankings', margin: I.tr.home - I.tr.away + hfa + inj, w: 3.5 });
    }
    const O = I.overlay, haveO = O && Number.isFinite(O.home) && Number.isFinite(O.away);
    // 5.1: Overlay's totals rating carries 80% of the total (wt), the others 20% between them.
    if (haveO) parts.push({ key: 'overlay', label: 'Overlay ratings', margin: O.home - O.away + hfa + inj, w: 3.5,
      ...(Number.isFinite(O.total) ? { total: O.total + injH + injA + wAdj, wt: 8 } : {}) });
    const wt = haveO && Number.isFinite(O.total) ? 2 / 3 : undefined;
    // Season scoring for and against, blended with last season early on: the total always, and the
    // margin when Overlay's ratings aren't in.
    const R = I.ratings || {}, h = R.home, a = R.away, lg = Number.isFinite(I.lg) ? I.lg : L.lgFallback;
    if (h && a) {
      const hp = h.off + a.def - lg + hfa / 2 + injH, ap = a.off + h.def - lg - hfa / 2 + injA;
      parts.push(haveO ? { key: 'scoring', label: 'Season scoring', total: hp + ap + wAdj, w: 1, wt }
        : { key: 'scoring', label: 'Season scoring', margin: hp - ap, total: hp + ap + wAdj, w: 3.5 });
    }
    const fh = I.pi?.home?.fpi, fa = I.pi?.away?.fpi;
    if (Number.isFinite(fh) && Number.isFinite(fa)) parts.push({ key: 'fpi', label: 'ESPN FPI', margin: fh - fa + hfa + inj, w: 1 });
    // EPA: each side's points = league scoring + (its offense's EPA per play + the other
    // defense's EPA allowed per play, both against the league average) × its plays per game.
    const E = I.epa;
    if (E && E.home && E.away && E.lg && [E.home.off, E.home.def, E.home.plays, E.away.off, E.away.def, E.away.plays, E.lg.e, E.lg.pts].every(Number.isFinite)) {
      const pts = (o, d, plays) => E.lg.pts + (o - E.lg.e + d - E.lg.e) * plays;
      const hp = pts(E.home.off, E.away.def, E.home.plays) + hfa / 2 + injH;
      const ap = pts(E.away.off, E.home.def, E.away.plays) - hfa / 2 + injA;
      parts.push({ key: 'epa', label: 'nflverse EPA', margin: hp - ap, total: hp + ap + wAdj, w: 1, wt });
    }
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts, w: 1, wt });
    }
    // 5.1: without Overlay's ratings it isn't the tested model: the number shows, but no picks.
    return { parts, pickable: !!haveO };
  },
});
