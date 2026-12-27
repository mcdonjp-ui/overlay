// NHL model 4.0 (back in 5.2.1, Dec 27, 2026). The projection is 80% Overlay's own rating (ratings.js,
// solveNhl): every team's goal margins this season, adjusted for the opponent and home ice, from half
// of last season's, with hot and cold shooting and goaltending taken out (each goal against the shots
// that made it). The other 20% is MoneyPuck expected goals, actual goals for and against, and
// DRatings' game projection (which accounts for the expected goalies). The totals come from those three.
// Injuries to top scorers move the numbers; DRatings already has its own lineup.
// 5.2.1: every version replayed on the same games (research/bt_versions.js, Nov 15 on in 2025-26 and
// 2026-27, the moneyline at DraftKings' prices, the site's bet sizes): 4.0, favorites only, made money
// at both prices (+2.4 units at the opening prices, +6.0 at the closing ones); 4.1's ★ picks on any edge
// lost (-5.9 / -12.8) and 4.2's goalies didn't save them (-8.6 / -7.2). With the goalies the favorite
// rule did the same (1 unit a pick: +1.2 / +15.9 vs +4.7 / +12.0 without), so 4.0 runs as it was, its
// favorites rated ★★ like the favorite rule is today. The starters still show on the game page.
// 4.2 (Dec 26): tonight's starting goalies (ESPN lists the expected, then confirmed, starter). Each goalie's
// goals per shot this season (plus half of last season's, NHL_GOALIE_PRIOR, pulled toward the league's
// by 3,000 shots) against his own team's goaltending, times the league's shots a game, moves Overlay's
// margin (ratings.js nhlGoalieAdj). In research/bt_fix.js our win chances got more accurate in both
// seasons (log loss 0.6810 -> 0.6795 in 2025-26, better than DraftKings' closing 0.6807; 0.6758 ->
// 0.6754 in 2026-27), and the ★★ favorite rule found more winners at the closing prices (37-20 -> 45-23
// and 15-4 -> 19-5, about the same profit a pick). Against the opening prices it did no better, so it
// counts most once the starters are confirmed.
// Stars, on the moneyline (research/bt_nhl.js):
//   ★ when our win chance and the outside sources' both beat DraftKings' (without its margin) on the
//   same team, favorites or underdogs up to +150 (the gap to the price alone was about even: +3% in
//   2025-26, -8% in 2026-27).
//   ★★ a favorite (−120 to −300) whose win chance by our rating is 4+ points higher than DraftKings':
//   34-21 at DraftKings' opening prices (about $4.80 profit per $100; 38-19 at the closing prices),
//   late November 2025 to mid-December 2026. With plain goals instead of the luck-free rating it lost.
//   Too short a record for ★★★.
// Totals: no picks. Nothing beat the NHL's totals (plain or luck-free), the puck line, or rest.
import { registerModel } from '../model.js';
import { NHL_RATE } from '../ratings.js';

// Overlay's final 2025-26 ratings, halved (goals a game better than an average team on neutral
// ice, ESPN team ids): the start of 2026-27's.
export const NHL_PRIOR = { season: 2026, teams: {
  1: 0.02, 2: 0.12, 3: -0.19, 4: -0.32, 5: 0, 6: 0.14, 7: 0.41, 8: -0.04, 9: 0.11, 10: 0.05, 11: 0.02, 12: -0.01, 13: -0.15,
  14: 0.25, 15: 0.05, 16: 0.14, 17: 0.5, 18: -0.23, 19: -0.12, 20: 0.23, 21: -0.27, 22: -0.43, 23: 0.1, 25: -0.01, 26: -0.04,
  27: -0.12, 28: -0.11, 29: 0.03, 30: 0.1, 37: 0.19, 124292: -0.2, 129764: 0.14 } };
// 4.2: each goalie's 2025-26 goals against and shots faced in the games ESPN listed him as the starter
// (ESPN athlete ids, 100+ shots): half of it is added to this season's (ratings.js nhlGoalieAdj).
export const NHL_GOALIE_PRIOR = { season: 2026, g: {
  3042109: [185, 1744], 3942065: [173, 1666], 4587952: [167, 1620], 4565234: [159, 1603], 4272888: [141, 1597], 4712036: [146, 1589],
  2590824: [154, 1556], 3020225: [164, 1550], 4588165: [174, 1532], 3151981: [145, 1525], 2976847: [134, 1511], 4894366: [139, 1505],
  3151297: [129, 1443], 4697394: [173, 1428], 4196914: [140, 1406], 4272674: [134, 1372], 3942073: [141, 1333], 2610321: [142, 1319],
  4268767: [153, 1319], 3942459: [125, 1309], 4341584: [157, 1276], 5571: [156, 1271], 4271575: [122, 1259], 4587909: [114, 1231],
  3069285: [134, 1229], 4697686: [118, 1181], 5452: [134, 1132], 5622: [89, 1122], 4576894: [117, 1035], 2590874: [128, 1029],
  4874737: [86, 1025], 5111: [96, 1012], 3654006: [95, 1004], 3114994: [93, 962], 3904177: [87, 924], 4233889: [84, 922],
  4996097: [97, 912], 4587994: [95, 904], 3036851: [79, 867], 2517899: [107, 849], 3151038: [98, 846], 3069266: [90, 835],
  5657: [75, 824], 3042020: [95, 814], 4319911: [68, 785], 4063522: [77, 781], 3067313: [82, 754], 4894729: [89, 754],
  4063288: [77, 732], 3025540: [69, 726], 4587815: [93, 716], 5734: [83, 702], 4587845: [82, 696], 3634: [75, 679],
  3042057: [74, 679], 4393408: [63, 667], 3939714: [77, 643], 3115546: [76, 642], 3942714: [80, 641], 3095975: [72, 592],
  3096217: [57, 553], 5188534: [69, 552], 3151137: [64, 546], 5174160: [44, 468], 4894703: [69, 467], 3114996: [55, 466],
  4064582: [48, 461], 5188437: [41, 448], 4736758: [42, 438], 5524: [44, 354], 3870: [32, 276], 5619: [31, 229],
  5188581: [24, 189], 4565259: [19, 189], 3042069: [15, 121], 3067862: [7, 118], 5104602: [8, 101] } };

registerModel({
  league: 'nhl', version: '4.0', label: 'NHL model',
  sources: ['Overlay ratings', 'MoneyPuck xG', 'Goals for and against', 'DRatings'],
  stars: {
    // 4.0: a favorite (−120 to −300) our win chance beats by 4+ points, nothing else
    side(c) {
      if (!c || c.market !== 'ml') return null;
      const fav = c.isFav && c.price >= -300 && c.price <= -120 && c.gap >= 0.04;
      return fav ? { n: 2, pattern: 'mlFav', rec: [46, 27], roi: 0.064, about: "at DraftKings' opening prices, Nov 2025 to Dec 2026" } : null;
    },
  },
  // How picks (5.1): what earns ★★, with the test record.
  how: [
    { bet: 'Moneyline', note: 'favorites only', two: 'favorites (−120 to −300) we like by 4+ points of win chance', rec2: [46, 27] },
  ],
  angles: [],
  project(I, { L, hfa, injH, injA }) {
    const parts = [];
    const O = I.overlay, haveO = !!(O && Number.isFinite(O.home) && Number.isFinite(O.away));
    const w = haveO ? 2 / 3 : 1; // with Overlay's rating in, the other three share 20%
    const goals = (h, a, lg) => {
      const hp = Math.max(0.5, h.off + a.def - lg + hfa / 2 + injH), ap = Math.max(0.5, a.off + h.def - lg - hfa / 2 + injA);
      return { margin: hp - ap, total: hp + ap };
    };
    const X = I.xgr;
    if (X && X.home && X.away && Number.isFinite(X.lg)) parts.push({ key: 'xg', label: 'MoneyPuck xG', ...goals(X.home, X.away, X.lg), w });
    const R = I.ratings || {};
    if (R.home && R.away) parts.push({ key: 'goals', label: 'Goals for and against', ...goals(R.home, R.away, Number.isFinite(I.lg) ? I.lg : L.lgFallback), w });
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts, w });
    }
    if (haveO) parts.push({ key: 'overlay', label: 'Overlay ratings', margin: O.home - O.away + (hfa ? NHL_RATE.hca : 0) + injH - injA, w: 8 });
    // The tested pick needs Overlay's rating; without it there's no pick. Tonight's starting goalies
    // are shown on the game page, not counted (5.2.1).
    const st = haveO && O.goalie ? { home: O.goalie.home, away: O.goalie.away } : null;
    return { parts, pickable: haveO, starters: st };
  },
});
