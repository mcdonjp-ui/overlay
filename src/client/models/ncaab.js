// College basketball model 7.4 (Dec 2026, 5.2): 80% Overlay's own ratings, 10% TeamRankings,
// 10% Bart Torvik's T-Rank.
//   Overlay's ratings (ratings.js) are KenPom-style adjusted efficiency and tempo from every
//   Division I game this season (Bart Torvik's game files), with shooting luck taken out: half of
//   a team's hot or cold night from three and the free-throw line, against its own season rate,
//   comes off its points. TeamRankings' predictive rating and Torvik's adjusted efficiency and
//   tempo (barttorvik.com, the current season's T-Rank, read every six hours) are the other 20%.
//   7.2 adds Torvik back as the third source: in the 2023-25 test (research/bt_ncaab_old.js) 80/10/10
//   went 598-513 against the opening lines and 80/20 TeamRankings 600-518, so the number is as good
//   with three sources. ESPN BPI and DRatings are checks: they count when we ask whether the outside
//   sources agree, not in the number.
// The total is Overlay's (with Torvik's at about 11%).
// Stars (research/bt_stars.js), against DraftKings' opening lines, 2025-26 from December and 2026-27
// to Dec 15:
//   Spread: ★ when our number and the outside sources are on the same side: underdogs at any gap,
//   favorites 3+ points off (favorites closer than that lost, about 47%). ★★ adds a pattern: an
//   underdog of +7.5 to +14, or an underdog under +20 that is 6+ points better than its line. ★★★: a
//   ★★ pick 3+ points off. Records: ★ 946-835, ★★ 258-193, ★★★ 92-48. Picks where the sources
//   disagree went 47-48%.
//   7.3 (Dec 17): underdogs of +20 or more get no pattern star (★ at most). As ★★★ they went 108-88
//   against the opening lines and 95-96 against the closing ones, short of the rest (7.2 had them).
//   Total: ★ when our total and the sources' are on the same side of DraftKings' total; ★★ 4+ points
//   off; ★★★ 6+. Records (Overlay's total alone): closer than 4 2456-2295, 4-6 off 439-360, 6+ 200-145.
//   Both fade by tip-off: against the closing lines the totals were about 50% at every gap, so the
//   earlier a pick locks, the better.
// 7.4 (Dec 26, 5.2; research/bt_self.js and bt_fix.js, 2025-26 from December and 2026-27 to Dec 23):
//   Spread ★ also needs the outside sources 2+ points better than the line on our side, and our number
//   1+ off (★ underdogs under 1 point off went 168-198; ★ with the sources under 2 off was 51% at the
//   open and 50% at the close). Records against the opening lines: ★ 399-311, ★★ 273-210, ★★★ 100-51
//   (closing lines: 434-383, 272-194, 93-86).
//   Total: only when DraftKings' total has moved toward ours since it opened (the market agreeing): at
//   the closing totals ★ 2-4 points off 254-215, ★★ 4-6 off 88-55; totals that stayed put or moved
//   against ours lost (4+ off: 357-387 and 88-110), and 6+ off even after a move our way went 14-17
//   (our number is missing news), so no pick there.
//   Major games where our number and the sources disagree take the sources' side (51% at the closing
//   line; our number's side 48%).
import { registerModel, r1 } from '../model.js';
import { projectEfficiency } from '../ratings.js';

registerModel({
  league: 'ncaab', version: '7.4', label: 'College basketball model',
  sources: ['Overlay ratings', 'TeamRankings', 'Bart Torvik'],
  fallback: 'sources', // 7.4: a major game's pick when our number and the sources disagree (model.js picksFor)
  stars: {
    side(c) {
      if (!c || c.market !== 'spread' || !c.agree || !(c.isDog || c.gap >= 3)) return null;
      const mid = c.isDog && c.line >= 7.5 && c.line < 14.5, pat = mid || (c.isDog && c.gap >= 6 && c.line < 20);
      // 7.4: a ★ needs the sources 2+ points better than the line on our side, and our number 1+ off
      if (!pat && !(Number.isFinite(c.srcOur) && c.srcOur + c.line >= 2 && c.gap >= 1)) return null;
      const n = !pat ? 1 : c.gap >= 3 ? 3 : 2;
      return { n, pattern: pat ? (mid ? 'midDog' : 'bigDog') : null, far: n === 3, rec: [null, [399, 311], [273, 210], [100, 51]][n],
        about: "against DraftKings' opening lines" };
    },
    // 7.4: a total only when DraftKings' total has moved toward ours since it opened, 2 to 6 points off
    total(c, x) {
      if (!c || !c.agree) return null;
      const open = x && x.input && x.input.dk && x.input.dk.total ? x.input.dk.total.open : null;
      if (!Number.isFinite(open)) return null;
      const move = c.side === 'over' ? c.line - open : open - c.line;
      if (!(move >= 0.5) || c.gap < 2 || c.gap >= 6) return null;
      const n = c.gap >= 4 ? 2 : 1;
      return { n, pattern: n === 2 ? 'gap' : null, move: Math.round(move * 10) / 10, open, rec: n === 2 ? [88, 55] : [254, 215], about: "against DraftKings' closing totals" };
    },
  },
  // How picks (5.1): what earns ★★ and ★★★, with the test records.
  how: [
    { bet: 'Spread', rec1: [399, 311], two: 'underdogs of +7.5 to +14, or under +20 and 6+ points better than their line', rec2: [273, 210], three: '3+ points off', rec3: [100, 51] },
    { bet: 'Total', note: 'only when DraftKings’ total has moved toward ours', rec1: [254, 215], two: '4 to 6 points off', rec2: [88, 55] },
  ],
  angles: [],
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
    // Without Overlay's ratings it falls back to 6.1's blend (TeamRankings 4, BPI 1.5, Torvik 1.5,
    // DRatings 1) and makes no picks, since that isn't the tested model.
    // 7.2: with Overlay's ratings, Overlay 80%, TeamRankings 10%, Torvik 10%; BPI and DRatings are
    // checks (the sources' agreement), not part of the number.
    if (parts.some(x => x.key === 'overlay')) {
      const keep = new Set(['overlay', 'tr', 'torvik']);
      return { parts: parts.filter(x => keep.has(x.key)), checks: parts.filter(x => !keep.has(x.key)), pace, lgBase };
    }
    const W6 = { tr: 4, bpi: 1.5, torvik: 1.5, dr: 1 };
    return { parts: parts.map(x => ({ ...x, w: W6[x.key] ?? x.w })), pace, lgBase, pickable: false };
  },
});
