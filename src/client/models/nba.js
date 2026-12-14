// NBA model 4.0: 80% Overlay's own rating, 20% five outside sources (ESPN BPI, team efficiency,
// TeamRankings, DRatings, season scoring, 4% each).
//   Overlay's rating (ratings.js, solveNba) is every team's margins this season, adjusted for the
//   opponent and home court, recent games counting more, with shooting luck taken out (threes and
//   free throws against each team's own rate). Injuries to key players move every source.
// Picks:
//   - The shooting-luck fade: we also rate every team on its plain scores. When taking the luck out
//     moves a game 1.5+ points toward one side (both teams 10+ games in), bet that side at
//     DraftKings' spread, ★. Nothing fitted: 2025-26 from mid-November and 2026-27 to Dec 13, 268-212
//     against DraftKings' opening lines and 270-210 against the closing ones (research/bt_nba_ml.js);
//     strongest November to January, about even from February. Bigger gaps did no better.
//   - Our number against the spread never held up in the NBA (about even at every gap in 2025-26,
//     for our rating and TeamRankings alike), so 3.1's 5+ point rule is gone.
//   - The under after the total drops from where it opened, a market pattern that held up over two
//     seasons, can still pick on its own.
import { registerModel, totalDrop } from '../model.js';

// Overlay's final 2025-26 ratings, halved (points better than an average team on a neutral floor,
// ESPN team ids): the start of 2026-27. Next season starts from season scoring until this is refreshed.
export const NBA_PRIOR = { season: 2026, teams: {
  1: 1.1, 2: 3.6, 3: -2.3, 4: -2.7, 5: 1.8, 6: -2.8, 7: 2.4, 8: 3.7, 9: -0.3, 10: 2.3, 11: -3.9, 12: 0.4, 13: 0.7, 14: 1.1, 15: -3.2,
  16: 1.4, 17: -5, 18: 3, 19: 0.3, 20: -0.3, 21: 0.7, 22: -0.3, 23: -4.9, 24: 3.9, 25: 5.4, 26: -4.2, 27: -5.9, 28: 1.3, 29: -3, 30: 2.1 } };

registerModel({
  league: 'nba', version: '4.0', label: 'NBA model',
  sources: ['Overlay ratings', 'ESPN BPI', 'Team efficiency', 'TeamRankings', 'DRatings', 'Season scoring'],
  edge: {
    luckFade: { min: 1.5, games: 10, rec: [268, 212], about: 'strongest November to January' },
  },
  angles: [
    { key: 'total-drop', tier: 'lean', w: 210, l: 179, roi: 0.031, since: 'Dec 2025',
      name: 'Under, after the total dropped a point or more from its opening number',
      plain: 'games whose expected combined score dropped by at least a point before tipoff finished under it',
      test: dk => totalDrop(dk, 1) },
  ],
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
    // 4.0: Overlay's rating carries 80% (the other sources 4% each), and the gap between its
    // luck-free and plain versions is the shooting-luck fade (home-favoring points).
    const O = I.overlay;
    if (!(O && O.home && O.away && [O.home.luck, O.away.luck, O.home.plain, O.away.plain].every(Number.isFinite))) return { parts };
    for (const x of parts) x.w = 0.4;
    parts.push({ key: 'overlay', label: 'Overlay ratings', margin: O.home.luck - O.away.luck + hfa + inj, w: 8 });
    const enough = Math.min(O.home.n || 0, O.away.n || 0) >= 10;
    return { parts, luckGap: enough ? (O.home.luck - O.away.luck) - (O.home.plain - O.away.plain) : null };
  },
});
