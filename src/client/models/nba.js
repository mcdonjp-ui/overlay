// NBA model 5.0 (Dec 28, 2026; 6.0): who wins, from the players who are playing tonight.
//   Every player's value comes from his own stats, game by game (Sleeper; ratings.js nbaPlayerForm). A
//   team is its players' value for the minutes they'll play tonight, plus what its results say once the
//   players on the floor are taken out (shooting luck out too). Injured players are simply not in tonight's
//   lineup, and their minutes go to their teammates. 60% of the final chance is that, 40% DraftKings' price.
//   Tested on 2,601 games (2024-25 to Dec 27, 2026; research/bt_win_nba.js, fitted month by month on
//   earlier games only): it called 69.6% of winners, 66.3% on national TV; the 5.x rating alone got 67.4%.
//   Our own number, without the price, was right 69.0% of the time where DraftKings' favorite won 68.3%.
//   Against the spread it's about even (51% at the closing line), so spread scores stay near 50. Totals:
//   picks scored 55+ against the opening total won 84 of 147; nothing beat the closing one.
//   Without the player stats it falls back to the team rating (solveNba), then to the outside sources.
import { registerModel, lerp, clip } from '../model.js';

// Overlay's final 2025-26 ratings, halved (points better than an average team on a neutral floor,
// ESPN team ids): the start of 2026-27. Next season starts from season scoring until this is refreshed.
export const NBA_PRIOR = { season: 2026, teams: {
  1: 1.1, 2: 3.6, 3: -2.3, 4: -2.7, 5: 1.8, 6: -2.8, 7: 2.4, 8: 3.7, 9: -0.3, 10: 2.3, 11: -3.9, 12: 0.4, 13: 0.7, 14: 1.1, 15: -3.2,
  16: 1.4, 17: -5, 18: 3, 19: 0.3, 20: -0.3, 21: 0.7, 22: -0.3, 23: -4.9, 24: 3.9, 25: 5.4, 26: -4.2, 27: -5.9, 28: 1.3, 29: -3, 30: 2.1 } };
// 5.1: 2025-26's offense and defense (points a game scored and allowed against an average team,
// [o, d], halved), the start of 2026-27's totals rating.
export const NBA_TOT_PRIOR = { season: 2026, teams: {
  1: [1.5, 0.3], 2: [-0.5, -4.2], 3: [0, 2.2], 4: [0.5, 3], 5: [1.9, 0], 6: [-0.7, 1.9], 7: [3.2, 0.7], 8: [0.9, -2.9], 9: [-0.5, -0.3],
  10: [-0.4, -2.9], 11: [-1.4, 2.4], 12: [-1, -1.5], 13: [0.3, -0.5], 14: [2.7, 1.6], 15: [-2.4, 0.6], 16: [1, -0.5], 17: [-4.8, 0],
  18: [0.5, -2.7], 19: [0.1, -0.3], 20: [0.2, 0.3], 21: [-1.5, -2.4], 22: [-0.1, 0], 23: [-2.2, 2.6], 24: [2.1, -2], 25: [1.6, -3.9],
  26: [1.2, 5.2], 27: [-1.2, 4.6], 28: [-0.5, -1.8], 29: [-0.5, 2.5], 30: [0, -2.2] } };
// 6.0: the same ratings with each team's players taken out (what the team itself adds), halved.
export const NBA_TEAM_PRIOR = { season: 2026, teams: { 1: 1, 2: 2.8, 3: -2.6, 4: -1.8, 5: 1.6, 6: -2.5, 7: 0.5, 8: 2.1, 9: 0.2, 10: 1.2, 11: -2.9, 12: 0.9, 13: -0.3, 14: 0.9, 15: -1.3,
  16: 0.9, 17: -2.4, 18: 2.7, 19: 0.2, 20: -0.6, 21: 0.9, 22: 0.6, 23: -1.9, 24: 2.1, 25: 3.8, 26: -2.7, 27: -3.9, 28: 0.5, 29: -2.4, 30: 2.3 } };

registerModel({
  league: 'nba', version: '5.0', label: 'NBA model', K: 7.416,
  sources: ['ESPN BPI', 'Team efficiency', 'TeamRankings', 'DRatings', 'Season scoring'],
  inputs: ['every player’s stats and minutes this season (Sleeper)', 'who’s out tonight', 'each team’s results with shooting luck taken out', 'home court'],
  tests: { all: [1810, 2601], big: [404, 609], hi: [1376, 1859], since: 'since 2024' },
  spreadZ: x => (lerp(x.fresh, 0, 0.3) * clip(x.gap, 8) + lerp(x.fresh, 0.2, 0.1) * clip(x.luck || 0, 5)) / 10,
  totalZ: x => x.fresh * 0.35 * clip(x.gap, 10) / 10,
  project(I, { L, hfa, injH, injA }) {
    const parts = [], inj = injH - injA;
    const bh = I.pi?.home?.bpi, ba = I.pi?.away?.bpi;
    if (Number.isFinite(bh) && Number.isFinite(ba)) parts.push({ key: 'bpi', label: 'ESPN BPI', margin: bh - ba + hfa + inj });
    // Efficiency: possessions = home pace × away pace ÷ league pace; each side scores its offense
    // rating × the other defense's rating ÷ the league rating, per 100 possessions.
    const E = I.eff;
    if (E && E.home && E.away && E.lg && [E.home.ortg, E.home.drtg, E.home.pace, E.away.ortg, E.away.drtg, E.away.pace, E.lg.rtg, E.lg.pace].every(Number.isFinite)) {
      const poss = (E.home.pace * E.away.pace) / E.lg.pace;
      const hp = (E.home.ortg * E.away.drtg / E.lg.rtg) * poss / 100 + hfa / 2 + injH;
      const ap = (E.away.ortg * E.home.drtg / E.lg.rtg) * poss / 100 - hfa / 2 + injA;
      parts.push({ key: 'eff', label: 'Team efficiency', margin: hp - ap, total: hp + ap });
    }
    if (I.tr && Number.isFinite(I.tr.home) && Number.isFinite(I.tr.away)) {
      parts.push({ key: 'tr', label: 'TeamRankings', margin: I.tr.home - I.tr.away + hfa + inj });
    }
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts });
    }
    const R = I.ratings || {}, h = R.home, a = R.away, lg = Number.isFinite(I.lg) ? I.lg : L.lgFallback;
    if (h && a) {
      const hp = h.off + a.def - lg + hfa / 2 + injH, ap = a.off + h.def - lg - hfa / 2 + injA;
      parts.push({ key: 'scoring', label: 'Season scoring', margin: hp - ap, total: hp + ap });
    }
    // 6.0: tonight's players and the team without them (O.lineup); else the team rating.
    const O = I.overlay, home = I.neutral ? 0 : 1, K = 7.416;
    if (!(O && O.home && O.away && [O.home.luck, O.away.luck, O.home.plain, O.away.plain].every(Number.isFinite))) return { parts, pickable: false };
    const enough = Math.min(O.home.n || 0, O.away.n || 0) >= 10, luckGap = enough ? (O.home.luck - O.away.luck) - (O.home.plain - O.away.plain) : null;
    const N = O.lineup;
    if (N && [N.home.r, N.away.r, N.home.t, N.away.t].every(Number.isFinite)) {
      const team = 0.1323 * (N.home.r - N.away.r), men = 0.1903 * (N.home.t - N.away.t), hm = 0.2029 * home, z = team + men + hm;
      // tonight's lineups against the usual ones: a missing star takes points off the total too
      const dT = (N.home.t - (N.home.typ ?? N.home.t)) + (N.away.t - (N.away.typ ?? N.away.t));
      const total = Number.isFinite(O.total) ? O.total + 0.4 * dT : null; // ours alone: what the tests used
      parts.push({ key: 'overlay', label: 'Overlay', margin: K * z, total, w: 8 });
      return { parts, luckGap, total, win: { z, players: true, pieces: [
        { key: 'players', label: 'Players tonight', pts: K * men }, { key: 'team', label: 'Team results', pts: K * team }, { key: 'home', label: 'Home court', pts: K * hm }] } };
    }
    const m = O.home.luck - O.away.luck + home * 2.2 + inj, z = 0.1544 * m - 0.1359 * home;
    const total = Number.isFinite(O.total) ? O.total + injH + injA : null;
    parts.push({ key: 'overlay', label: 'Overlay', margin: K * z, total, w: 8 });
    return { parts, luckGap, total, win: { z, pieces: [
      { key: 'team', label: 'Team results', pts: K * 0.1544 * (O.home.luck - O.away.luck) }, { key: 'missing', label: 'Missing players', pts: K * 0.1544 * inj },
      { key: 'home', label: 'Home court', pts: K * home * (0.1544 * 2.2 - 0.1359) }] } };
  },
});
