// NFL model. The projection blends five ratings, weighted by how well they predicted past games:
//   TeamRankings' predictive rating (35%), Overlay's own ratings (35%: every team's scoring
//   margins this season, adjusted for opponents and home field, starting from half of last
//   season's, see ratings.js), ESPN FPI (10%), nflverse play-by-play efficiency (10%) and
//   DRatings' game projection (10%). If this season's results can't be loaded, season scoring
//   stands in for Overlay's ratings.
// Injuries to key players move the sources that don't already know about them; weather moves
// the totals it doesn't already include.
// Picks: our number against DraftKings' spread, 2.5+ points apart a Lean and 3.5+ a Solid, tested
// on the 2025 and 2026 seasons against DraftKings' opening lines. No market pattern held up.
// 3.3 (Dec 2026): wind first. In an outdoor stadium with 9+ mph forecast at kickoff (Open-Meteo,
// averaged over the game's first four hours), the under at DraftKings' total, whatever our number
// says. Unders that windy won 98 of 169 against the closing total with the day-before forecast
// (2024-26), 137 of 229 with the same-day forecast (2022-26), and 55% of 1,244 games since 2006 on
// the wind measured at kickoff. Team ratings never beat the closing spread in 21 seasons (4,400
// games, every version about 48-49%), so the spread rule stays only as it was.
import { registerModel } from '../model.js';

// Overlay's final 2025 ratings (points better than an average team on a neutral field, ESPN team
// ids): the start of 2026's. Next season starts from season scoring until this is refreshed.
export const NFL_PRIOR = { season: 2025, teams: {
  1: -4, 2: 3.8, 3: -0.5, 4: -6.4, 5: -8.6, 6: -5.5, 7: 2.1, 8: 2.4, 9: -0.5, 10: -9.2, 11: 3.7, 12: 0.5, 13: -11.8, 14: 10.3,
  15: -7.3, 16: -0.8, 17: 5.1, 18: -6, 19: -5, 20: -13.5, 21: 1.2, 22: -5.7, 23: -1.9, 24: -0.8, 25: 3.6, 26: 13.1, 27: -2.2,
  28: -7.1, 29: -4.2, 30: 7.1, 33: -0.1, 34: 7.5 } };

registerModel({
  league: 'nfl', version: '3.3', label: 'NFL model',
  sources: ['TeamRankings', 'Overlay ratings', 'ESPN FPI', 'nflverse EPA', 'DRatings', 'Season scoring'],
  edge: {
    windUnder: { min: 9, hours: 30, rec: [98, 71], about: 'using the forecast from the day before' },
    spread: [{ lean: 2.5, solid: 3.5, rec: { lean: [22, 18], solid: [51, 32] }, about: '' }],
  },
  angles: [],
  project(I, { L, hfa, injH, injA, wAdj }) {
    const parts = [], inj = injH - injA;
    if (I.tr && Number.isFinite(I.tr.home) && Number.isFinite(I.tr.away)) {
      parts.push({ key: 'tr', label: 'TeamRankings', margin: I.tr.home - I.tr.away + hfa + inj, w: 3.5 });
    }
    const O = I.overlay, haveO = O && Number.isFinite(O.home) && Number.isFinite(O.away);
    if (haveO) parts.push({ key: 'overlay', label: 'Overlay ratings', margin: O.home - O.away + hfa + inj, w: 3.5 });
    // Season scoring for and against, blended with last season early on: the total always, and the
    // margin when Overlay's ratings aren't in.
    const R = I.ratings || {}, h = R.home, a = R.away, lg = Number.isFinite(I.lg) ? I.lg : L.lgFallback;
    if (h && a) {
      const hp = h.off + a.def - lg + hfa / 2 + injH, ap = a.off + h.def - lg - hfa / 2 + injA;
      parts.push(haveO ? { key: 'scoring', label: 'Season scoring', total: hp + ap + wAdj, w: 1 }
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
      parts.push({ key: 'epa', label: 'nflverse EPA', margin: hp - ap, total: hp + ap + wAdj, w: 1 });
    }
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts, w: 1 });
    }
    return { parts };
  },
});
