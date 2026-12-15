// College basketball model 7.1: 80% Overlay's own ratings, 20% TeamRankings.
//   Overlay's ratings (ratings.js) are KenPom-style adjusted efficiency and tempo from every
//   Division I game this season (Bart Torvik's game files), with shooting luck taken out: half of
//   a team's hot or cold night from three and the free-throw line, against its own season rate,
//   comes off its points. TeamRankings' predictive rating is the other 20%.
// Picks (see pickFor in model.js), all season, against DraftKings' spread:
//   - An underdog 6+ points better than its line is ★★. A favorite 3+ points better is ★.
//   - Patterns no longer pick on their own; one that agrees with a pick adds a star.
// Tested on four seasons against the opening lines (research/bt_box.js, research/bt_ncaab_old.js):
// DraftKings' for 2023-24, 2025-26 and 2026-27 through Dec 14, ESPN BET's for 2024-25, games with
// both ratings. Underdogs 6+ points off won 299-176 (132-68 in 2023-25, which 7.0 was never tuned
// on), favorites 3+ won 125-102.
// 7.1 (Dec 2026), from the two older seasons:
//   - Underdogs 3 to 6 points off (7.0's ★) went 398-398, a coin flip that loses after the
//     sportsbook's cut (52.7% over all four seasons), so they're no longer picks.
//   - Torvik's day-by-day T-Rank (cbbdata, which stops after 2024-25) was less accurate than
//     TeamRankings in every stretch and added nothing to the picks (80/10/10 598-513 vs 80/20
//     600-518 at the open, 51.5% vs 52.1% at the close), so TeamRankings gets the whole 20%.
//     KenPom is the same kind of rating, so it isn't worth paying for.
// Without Overlay's ratings (its file failed to load) the page falls back to the 6.1 blend for
// the projection but makes no picks.
import { registerModel, r1, dogIn } from '../model.js';
import { projectEfficiency } from '../ratings.js';

registerModel({
  league: 'ncaab', version: '7.1', label: 'College basketball model',
  sources: ['Overlay ratings', 'TeamRankings'],
  edge: {
    spread: [
      // lean: null — underdogs have no ★ tier, only ★★ at 6+.
      { dog: { lean: null, solid: 6, rec: { solid: [299, 176] } },
        fav: { lean: 3, solid: null, rec: { lean: [125, 102] } }, about: '' },
    ],
  },
  // Patterns add a star to a pick from our number on the same side. Records at DraftKings' closing
  // numbers; roi: return per unit at those prices. late: checked only in the last 3 hours before
  // tip-off ("unchanged since it opened" means little before that).
  angles: [
    { key: 'mid-dog-quiet', tier: 'strong', w: 164, l: 117, roi: 0.114, since: 'Dec 2025', late: 3,
      name: 'Underdog +7.5 to +14, line unchanged since it opened',
      plain: 'teams expected to lose by 7.5 to 14 points, when that expected margin had not changed since it was first set, stayed within it or won',
      test: dk => dogIn(dk, 7.5, 14.5, { quiet: true }) },
    { key: 'mid-dog', tier: 'solid', w: 395, l: 336, roi: 0.032, since: 'Dec 2025',
      name: 'Underdog +7.5 to +14',
      plain: 'teams expected to lose by 7.5 to 14 points stayed within that margin or won',
      test: dk => dogIn(dk, 7.5, 14.5, { quiet: false }) },
    // 7.0 dropped the quiet moneyline favorite (−120 to −300, 107-54 since Dec 2025): patterns only add a
    // star to a pick from our number, and those are spreads, so it could never apply.
  ],
  project(I, { L, hfa, injH, injA }) {
    // 4.1: injuries (each player by what he adds) move every source but DRatings, which has its own lineups.
    const parts = [], inj = injH - injA;
    const R = I.ratings || {}, h = R.home, a = R.away;
    let pace = null, lgBase = null;
    // TeamRankings: points better than an average team on a neutral floor.
    if (I.tr && Number.isFinite(I.tr.home) && Number.isFinite(I.tr.away)) {
      parts.push({ key: 'tr', label: 'TeamRankings', margin: I.tr.home - I.tr.away + hfa + inj, w: 1 });
    }
    // Overlay's own ratings carry their own home edge.
    const O = I.overlay;
    if (O && O.home && O.away && O.R) {
      const p = projectEfficiency(O.R, O.home, O.away, !!I.neutral);
      if (p && Number.isFinite(p.margin)) parts.push({ key: 'overlay', label: 'Overlay ratings', margin: p.margin + inj, total: p.total, w: 8 });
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
      parts.push({ key: 'torvik', label: 'Bart Torvik', margin: hp - ap + inj, total: hp + ap, w: 1 });
    }
    // DRatings projects the score itself (home court and site included).
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts, w: 1 });
    }
    // 7.1: with Overlay's ratings, the number is Overlay 80%, TeamRankings 20%. Without them it
    // falls back to 6.1's blend (TeamRankings 4, BPI 1.5, Torvik 1.5, DRatings 1) and makes no
    // picks, since that isn't the tested model.
    if (parts.some(x => x.key === 'overlay')) return { parts: parts.filter(x => x.key === 'overlay' || x.key === 'tr').map(x => (x.key === 'tr' ? { ...x, w: 2 } : x)), pace, lgBase };
    const W6 = { tr: 4, bpi: 1.5, torvik: 1.5, dr: 1 };
    return { parts: parts.map(x => ({ ...x, w: W6[x.key] ?? x.w })), pace, lgBase, pickable: false };
  },
});
