// College basketball model. The projection blends five ratings, weighted by how well they
// predicted past games:
//   TeamRankings' predictive rating (40%), Overlay's own ratings (20%: adjusted efficiency and
//   tempo built from every Division I score, see ratings.js), ESPN BPI (15%), Bart Torvik's
//   T-Rank (15%) and DRatings' game projection (10%).
// Picks (see pickFor in model.js):
//   - Our number against DraftKings' spread, from November to mid-December, when early lines
//     were softest: 3+ points apart is a Lean, 4.5+ a Solid. Tested on the 2025-26 and 2026-27
//     seasons against DraftKings' opening lines. From mid-December on, nothing beat the line, so
//     the patterns below are the only picks.
//   - Market patterns with long records at DraftKings' closing numbers.
import { registerModel, r1, dogIn, favMl } from '../model.js';
import { projectEfficiency } from '../ratings.js';

registerModel({
  league: 'ncaab', version: '6.1', label: 'College basketball model',
  sources: ['TeamRankings', 'Overlay ratings', 'ESPN BPI', 'Bart Torvik', 'DRatings'],
  edge: {
    spread: [
      { when: { from: '08-01', to: '12-20' }, lean: 3, solid: 4.5, rec: { lean: [76, 62], solid: [77, 49] },
        about: 'from November to mid-December' },
    ],
  },
  // Records at DraftKings' closing numbers. roi: return per unit at those prices. late: checked only
  // in the last 3 hours before tip-off ("unchanged since it opened" means little before that).
  angles: [
    { key: 'mid-dog-quiet', tier: 'strong', w: 164, l: 117, roi: 0.114, since: 'Dec 2025', late: 3,
      name: 'Underdog +7.5 to +14, line unchanged since it opened',
      plain: 'teams expected to lose by 7.5 to 14 points, when that expected margin had not changed since it was first set, stayed within it or won',
      test: dk => dogIn(dk, 7.5, 14.5, { quiet: true }) },
    { key: 'mid-dog', tier: 'solid', w: 395, l: 336, roi: 0.032, since: 'Dec 2025',
      name: 'Underdog +7.5 to +14',
      plain: 'teams expected to lose by 7.5 to 14 points stayed within that margin or won',
      test: dk => dogIn(dk, 7.5, 14.5, { quiet: false }) },
    { key: 'quiet-fav', tier: 'lean', w: 107, l: 54, roi: 0.037, since: 'Dec 2025', late: 3,
      name: 'Favorite −120 to −300, price unchanged since it opened',
      plain: 'clear but not overwhelming favorites, when that expectation had not changed since it was first set, won',
      test: dk => favMl(dk, -300, -120, { quiet: true }) },
  ],
  project(I, { L, hfa, injH, injA }) {
    // 4.1: injuries (each player by what he adds) move every source but DRatings, which has its own lineups.
    const parts = [], inj = injH - injA;
    const R = I.ratings || {}, h = R.home, a = R.away;
    let pace = null, lgBase = null;
    // TeamRankings: points better than an average team on a neutral floor.
    if (I.tr && Number.isFinite(I.tr.home) && Number.isFinite(I.tr.away)) {
      parts.push({ key: 'tr', label: 'TeamRankings', margin: I.tr.home - I.tr.away + hfa + inj, w: 4 });
    }
    // Overlay's own ratings carry their own home edge.
    const O = I.overlay;
    if (O && O.home && O.away && O.R) {
      const p = projectEfficiency(O.R, O.home, O.away, !!I.neutral);
      if (p && Number.isFinite(p.margin)) parts.push({ key: 'overlay', label: 'Overlay ratings', margin: p.margin + inj, total: p.total, w: 2 });
    }
    if (h && a && Number.isFinite(h.bpi) && Number.isFinite(a.bpi)) {
      // BPI rates teams at an average tempo. Expected possessions = home pace × away pace ÷ the
      // national average; points and the margin scale with them.
      const P = I.pace;
      const poss = P && [P.home, P.away, P.lg].every(x => Number.isFinite(x) && x > 40 && x < 110) ? (P.home * P.away) / P.lg : null;
      const scale = poss ? poss / P.lg : 1;
      // lg: points per team in an average game, fitted by the page to the slate's betting totals.
      const lg = Number.isFinite(I.lg) ? I.lg : L.lgFallback;
      const part = { key: 'bpi', label: 'ESPN BPI', margin: (h.bpi - a.bpi) * scale + hfa + inj, w: 1.5 };
      if ([h.bpiOff, h.bpiDef, a.bpiOff, a.bpiDef].every(Number.isFinite)) {
        part.total = (lg + h.bpiOff - a.bpiDef) * scale + (lg + a.bpiOff - h.bpiDef) * scale;
        if (Number.isFinite(I.lg)) lgBase = r1(I.lg);
      }
      if (poss) pace = { poss: r1(poss), home: r1(P.home), away: r1(P.away), lg: r1(P.lg) };
      parts.push(part);
    }
    // Torvik, KenPom-style: points per 100 possessions = own offense × opponent's defense ÷ the
    // D-I average, at the expected possessions.
    const T = I.torvik;
    if (T && T.home && T.away && T.lg && [T.home.oe, T.home.de, T.home.t, T.away.oe, T.away.de, T.away.t, T.lg.oe, T.lg.t].every(Number.isFinite)) {
      const possT = (T.home.t * T.away.t) / T.lg.t;
      const hp = (T.home.oe * T.away.de / T.lg.oe) * possT / 100 + hfa / 2;
      const ap = (T.away.oe * T.home.de / T.lg.oe) * possT / 100 - hfa / 2;
      parts.push({ key: 'torvik', label: 'Bart Torvik', margin: hp - ap + inj, total: hp + ap, w: 1.5 });
    }
    // DRatings projects the score itself (home court and site included).
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts, w: 1 });
    }
    return { parts, pace, lgBase };
  },
});
