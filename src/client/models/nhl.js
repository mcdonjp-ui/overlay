// NHL model 5.0 (Dec 28, 2026; 6.0): who wins.
//   Overlay's own team rating (goal margins with shooting and goalie luck taken out, recent games counting
//   more; ratings.js solveNhl), tonight's starting goalies, a team playing its second game in two nights,
//   and missing skaters by what they score (Sleeper). 60% of the final chance is ours, 40% DraftKings' price.
//   Tested on 2,821 games, 2024-25 to Dec 27, 2026, fitted on earlier games only (research/bt_win.js,
//   bt_win_nhl.js): 59.4% of winners, 62.2% on national TV (238 games). Hockey is the closest sport:
//   DraftKings' own favorites won 57% over the same stretch. Skaters' scoring added nothing beyond who's
//   missing. The puck line and total chances are mostly DraftKings' own (75%), since nothing beat them.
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
  league: 'nhl', version: '5.0', label: 'NHL model', K: 1.444,
  sources: ['MoneyPuck xG', 'Goals for and against', 'DRatings'],
  inputs: ['each team’s results with shooting and goalie luck taken out', 'tonight’s starting goalies', 'missing players, by what they score (Sleeper)', 'a second game in two nights', 'home ice'],
  tests: { all: [1676, 2821], big: [148, 238], hi: [724, 1114], since: 'since 2024' },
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
    // 6.0: the team rating, tonight's starting goalies, a second game in two nights, and missing skaters
    // by their scoring (Sleeper). Injured goalies aren't counted twice: the starters already say it.
    if (!haveO) return { parts, pickable: false };
    const home = I.neutral ? 0 : 1, K = 1.444, gk = O.goalie ? O.goalie.adj : 0, rest = (O.b2b ? (O.b2b.away ? 1 : 0) - (O.b2b.home ? 1 : 0) : 0);
    const io = (I.injuries?.home?.adjNoG ?? injH) - (I.injuries?.away?.adjNoG ?? injA);
    const team = 0.8416 * (O.home - O.away), hm = home * (0.8416 * NHL_RATE.hca + 0.049), g = 0.7693 * gk, r = 0.3058 * rest, miss = 1.1409 * io;
    return { parts, starters: O.goalie ? { home: O.goalie.home, away: O.goalie.away } : null, win: { z: team + hm + g + r + miss, pieces: [
      { key: 'team', label: 'Team results', pts: K * team }, { key: 'goalie', label: 'Starting goalies', pts: K * g }, { key: 'missing', label: 'Missing players', pts: K * miss },
      { key: 'rest', label: 'Rest', pts: K * r }, { key: 'home', label: 'Home ice', pts: K * hm }] } };
  },
});
