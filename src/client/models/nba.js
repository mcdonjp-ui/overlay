// NBA model 4.3 (Dec 2026, 5.2): 80% Overlay's own rating, 20% five outside sources (ESPN
// BPI, team efficiency, TeamRankings, DRatings, season scoring, 4% each).
//   Overlay's rating (ratings.js, solveNba) is every team's margins this season, adjusted for the
//   opponent and home court, recent games counting more, with shooting luck taken out (threes and
//   free throws against each team's own rate). Injuries to key players move every source.
//   5.1: the total is Overlay's own totals rating (ratings.js solveOffDef: points scored and allowed
//   with the same shooting luck out, adjusted for the opponent, recent games counting more, from
//   half of last season's) with the efficiency, DRatings and scoring totals (about 87/13).
// Stars (research/bt_stars.js), from mid-November:
//   Spread: ★ when our number and the outside sources are on the same side of DraftKings' spread
//   (our rating alone was 51% at every gap). ★★ is the shooting-luck fade: when taking the luck out
//   moves a game 1.5+ points toward one side (both teams 10+ games in), that side at DraftKings'
//   spread, whatever the rest says: 255-207 against DraftKings' opening lines (2025-26 from Nov 15
//   and 2026-27 to Dec 15), strongest November to January. Bigger gaps did no better, so no ★★★.
//   Total: ★ when our total and the sources' are on the same side of DraftKings' total; ★★ when ours
//   is 4+ points off (210-158 against the opening totals; 412-394 closer than that). Totals move with
//   late injury news: against the closing total our totals were about even in 2025-26 and lost in
//   2026-27, so the earlier a total pick locks, the better. No ★★★.
// 4.3 (Dec 26, 5.2; research/bt_self.js and bt_fix.js, to Dec 25): only the shooting-luck fade picks.
//   It held at the closing lines (273-219 against the opening lines, 274-218 against the closing ones,
//   2025-26 from Nov 15 and 2026-27). Our rating's side alone went 645-599 / 629-615, and a back-to-back
//   adjustment or the line's move didn't change that, so no ★ from it. Totals are off: 42.6% against
//   the closing totals this season, and no split by gap or line move held in both seasons. Games on
//   national TV still get a pick (model.js picksFor).
import { registerModel } from '../model.js';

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

registerModel({
  league: 'nba', version: '4.3', label: 'NBA model',
  sources: ['Overlay ratings', 'ESPN BPI', 'Team efficiency', 'TeamRankings', 'DRatings', 'Season scoring'],
  stars: {
    // 4.3: the shooting-luck fade is the NBA pick; our rating alone makes none
    side(c, x) {
      const lg = x.P.luckGap;
      if (Number.isFinite(lg) && Math.abs(lg) >= 1.5) {
        return { side: lg > 0 ? 'home' : 'away', n: 2, kind: 'luck', gap: Math.abs(lg), rec: [273, 219], about: "against DraftKings' opening lines" };
      }
      return null;
    },
    // 4.3: no totals picks (they lost against the closing totals)
    total() { return null; },
  },
  // How picks (5.1): what earns ★★, with the test records.
  how: [
    { bet: 'Spread', two: 'shooting luck: 1.5+ points', rec2: [273, 219] },
    { bet: 'Total', note: 'off: lost against the final totals' },
  ],
  angles: [],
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
    // Without Overlay's rating it isn't the tested model: the number shows, but no picks.
    if (!(O && O.home && O.away && [O.home.luck, O.away.luck, O.home.plain, O.away.plain].every(Number.isFinite))) return { parts, pickable: false };
    for (const x of parts) x.w = 0.4;
    parts.push({ key: 'overlay', label: 'Overlay ratings', margin: O.home.luck - O.away.luck + hfa + inj, w: 8,
      ...(Number.isFinite(O.total) ? { total: O.total + injH + injA } : {}) });
    const enough = Math.min(O.home.n || 0, O.away.n || 0) >= 10;
    return { parts, luckGap: enough ? (O.home.luck - O.away.luck) - (O.home.plain - O.away.plain) : null };
  },
});
