// College basketball model 8.1 (Dec 30, 2026; 6.5): who wins.
//   Overlay's own team ratings (points per possession on offense and defense, adjusted for opponents, with
//   shooting luck half taken out; ratings.js solveEfficiency) and TeamRankings, weighted by how well each
//   has called winners, with injuries and home court. 60% of the final chance is ours, 40% DraftKings' price.
//   Replayed on 6,367 games with a price, 2025-26 and 2026-27 to Dec 29 (research/bt_ncaab_81.js): 71.1% of
//   winners, 70.1% in the big games. The scores of the winners priced -400 or better ran high (68.8 said,
//   65.9% right), so 8.1 takes 1.5 points off (`trim`; James): 65.8% of the ones we count, up from 64.9%.
//   Spreads and totals: this is the one sport where our number has beaten DraftKings, but only early, and
//   not in blowouts. Against the opening line, picks scored 55+ with a spread under 25 won 501 of 846
//   spreads (59%) and 528 of 945 totals (56%); at 25 or more, 105-102 and 34-36, so 8.1 has no pick there. By
//   tip-off the line has caught up (50%), so both scores fade as game time gets close. A total that has
//   already moved our way keeps some of its edge.
import { registerModel, r1, lerp, clip } from '../model.js';
import { projectEfficiency } from '../ratings.js';

const blowout = x => Number.isFinite(x.spread) && Math.abs(x.spread) >= 25; // 8.1: no spread or total picks

registerModel({
  league: 'ncaab', version: '8.1', label: 'College basketball model', K: 6.611, trim: 0.015,
  sources: ['TeamRankings', 'ESPN BPI', 'Bart Torvik', 'DRatings'],
  inputs: ['our own team ratings from every box score this season, with shooting luck taken out', 'TeamRankings', 'missing players', 'home court'],
  tests: { all: [4528, 6367], big: [751, 1072], hi: [3603, 4614], since: 'since 2025' },
  line: { spread: [501, 846], total: [528, 945] },
  // 8.1 scores spreads and totals the way 8.0 did, so what 8.0 saved at its first line stands, except in a blowout.
  keeps: x => (blowout(x) ? null : 'ncaab 8.0'),
  spreadZ: x => (blowout(x) ? 0 : lerp(x.fresh, 0.1, 0.641) * clip(x.gap, 8) / 10),
  totalZ: x => (blowout(x) ? 0 : x.fresh * 0.4 * clip(x.gap, 8) + (1 - x.fresh) * (x.moved >= 0.5 ? 0.476 * clip(x.gap, 6) : 0)) / 10,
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
    // 6.0: Overlay's rating and TeamRankings, weighted by how well each has called winners; either one
    // alone if the other isn't in. The rest are for comparison.
    const home = I.neutral ? 0 : 1, K = 6.611, ov = parts.find(x => x.key === 'overlay'), tr = parts.find(x => x.key === 'tr');
    const p0 = ov ? projectEfficiency(O.R, O.home, O.away, true).margin : null, ice = ov ? ov.margin - inj - p0 : 0; // our own home edge
    const t0 = tr ? I.tr.home - I.tr.away : null, T3 = 3.2;
    const [wo, wt, wh] = ov && tr ? [0.0664, 0.0992, -0.0487] : ov ? [0.1734, 0, -0.0919] : [0, 0.1566, -0.0167];
    if (!ov && !tr) return { parts, pace, lgBase, pickable: false };
    const pieces = [ov ? { key: 'team', label: 'Our team ratings', pts: K * wo * p0 } : null, tr ? { key: 'tr', label: 'TeamRankings', pts: K * wt * t0 } : null,
      { key: 'missing', label: 'Missing players', pts: K * (wo + wt) * inj }, { key: 'home', label: 'Home court', pts: K * (wo * ice + wt * T3 * home + wh * home) }].filter(Boolean);
    const z = pieces.reduce((t, x) => t + x.pts, 0) / K;
    return { parts, pace, lgBase, total: ov && Number.isFinite(ov.total) ? ov.total : null, win: { z, pieces } }; // the total: ours alone, as tested
  },
});
