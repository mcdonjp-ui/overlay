// NFL model 4.0 (Dec 28, 2026; 6.0): who wins, from the teams and tonight's quarterbacks.
//   Each quarterback is rated on his passing game by game (Sleeper; ratings.js solveNflQb: recent games
//   count more, new and backup quarterbacks start from a backup's level). Each team is rated on its
//   margins with both quarterbacks taken out, recent weeks counting more, from 65% of last season. 60% of
//   the final chance is ours, 40% DraftKings' price.
//   Tested on 3,596 games, 2012-26, fitted on earlier seasons only (research/bt_nfl_win.mjs): 66.1% of
//   winners (our number alone 64.6%, DraftKings-style closing prices 66.7%); a 70s score won 76%. The
//   quarterback is what helped most. Against the closing spread every version is a coin flip (48%), so
//   spread scores sit at 50-51. Totals: only wind has beaten them, 9+ mph forecast at kickoff in an open
//   stadium: unders 455-395 since 2006, 135-75 when our own total was 2+ points under too.
import { registerModel, clip, logit } from '../model.js';

export const NFL_PRIOR = { season: 2025, teams: {
  1: -4, 2: 3.8, 3: -0.5, 4: -6.4, 5: -8.6, 6: -5.5, 7: 2.1, 8: 2.4, 9: -0.5, 10: -9.2, 11: 3.7, 12: 0.5, 13: -11.8, 14: 10.3,
  15: -7.3, 16: -0.8, 17: 5.1, 18: -6, 19: -5, 20: -13.5, 21: 1.2, 22: -5.7, 23: -1.9, 24: -0.8, 25: 3.6, 26: 13.1, 27: -2.2,
  28: -7.1, 29: -4.2, 30: 7.1, 33: -0.1, 34: 7.5 } };
// 5.1: the same season's offense and defense (points a game scored and allowed against an average
// team, [o, d], halved), the start of 2026's totals rating.
export const NFL_TOT_PRIOR = { season: 2025, teams: {
  1: [-1, 0.4], 2: [2.4, 0], 3: [1, 0.7], 4: [0.8, 2.7], 5: [-3.4, -0.3], 6: [1.9, 3.6], 7: [0.1, -1.7], 8: [2.6, 0.4], 9: [-0.1, -0.9],
  10: [-2.1, 2], 11: [2.4, 0.6], 12: [-0.8, -1.7], 13: [-3.6, 1.1], 14: [3.5, -1.5], 15: [-1.6, 1], 16: [-1.3, -1.9], 17: [1.5, -0.9],
  18: [-2.5, -0.2], 19: [-0.5, 1.2], 20: [-2.6, 2.8], 21: [-0.5, -2.1], 22: [-0.6, 1.6], 23: [0, -0.4], 24: [-0.4, -1], 25: [1.4, -0.7],
  26: [2.5, -2.7], 27: [0.2, 0.6], 28: [-0.7, 1.6], 29: [-2.2, -0.2], 30: [2, -1.2], 33: [1.1, 0.1], 34: [0.4, -2.9] } };
// 6.0: each team at the end of 2025 with its quarterbacks taken out, at 65% (ratings.js solveNflQb).
export const NFL_TEAM_PRIOR = { season: 2025, teams: { PHI: 2, DAL: -2.2, LAC: 0.6, KC: 1.2, ATL: -1.7, TB: -0.6, CLE: -2.7, CIN: -1.7, IND: 1.6, MIA: -2.5, JAX: 3, CAR: -1.9, NE: 2.1, LV: -5.1, NO: -2.2, ARI: -2.4, NYJ: -5.2, PIT: 0.6, WAS: -2.2, NYG: -1.7, DEN: 2.2, TEN: -4.2, SEA: 4.8, SF: 1.6, GB: 0.8, DET: 2.2, LAR: 4.1, HOU: 3.2, BUF: 2.6, BAL: 1, CHI: 0.8, MIN: 2 } };
// 6.0: each quarterback's passing before 2026: [points over the league, dropbacks], recent games counting
// more (research/bt_nfl_win.mjs, EXPORT=1); lg: the league's average then. Names as playerKey() gives them.
export const NFL_QB_PRIOR = { season: 2025, lg: 0.0394, q: {
  "joe flacco": [-26.5, 528], "aaron rodgers": [9.6, 600], "matthew stafford": [86.2, 633], "josh johnson": [-0.9, 52], "andy dalton": [-14, 337],
  "russell wilson": [-2.1, 459], "kirk cousins": [9.6, 528], "tyrod taylor": [-54.8, 296], "geno smith": [-44.2, 600], "jimmy garoppolo": [12, 265],
  "jameis winston": [-20.4, 360], "marcus mariota": [-3.9, 304], "carson wentz": [-24.4, 347], "dak prescott": [43, 654], "jacoby brissett": [-16.5, 501],
  "jared goff": [84.3, 653], "philip rivers": [-2.7, 201], "deshaun watson": [-32.9, 330], "patrick mahomes": [10.1, 667], "sam darnold": [36, 526],
  "josh allen": [51.2, 570], "baker mayfield": [9, 620], "lamar jackson": [70, 487], "kyler murray": [-17.3, 500], "gardner minshew": [-23.6, 379],
  "daniel jones": [-14, 537], "mason rudolph": [-4.7, 257], "brandon allen": [-6.5, 60], "drew lock": [-12.6, 149], "derek carr": [22.6, 406], "joe burrow": [35.7, 611],
  "justin herbert": [13.5, 625], "tua tagovailoa": [-4.3, 546], "jalen hurts": [30.5, 528], "trevor lawrence": [14.4, 603], "mac jones": [-17, 475],
  "davis mills": [-13.4, 268], "justin fields": [-31.8, 392], "trey lance": [-14.9, 83], "cooper rush": [-23.1, 220], "jordan love": [61.1, 499],
  "tyler huntley": [-11.8, 138], "tim boyle": [-14.6, 90], "kenny pickett": [-36.8, 253], "bailey zappe": [-17.8, 109], "malik willis": [5.2, 56],
  "brock purdy": [55.9, 456], "joshua dobbs": [-24.5, 189], "bryce young": [-42.7, 487], "cj stroud": [3.9, 545], "anthony richardson": [-7.5, 134],
  "aidan oconnell": [-18.8, 248], "will levis": [-30.4, 197], "tommy devito": [-12.9, 167], "jake browning": [-18.8, 164], "mitchell trubisky": [2.5, 66],
  "caleb williams": [10.3, 518], "bo nix": [4.3, 530], "jayden daniels": [5.2, 325], "drake maye": [58, 431], "spencer rattler": [-35.2, 285],
  "jake haener": [-13.8, 59], "michael penix": [9.6, 261], "tanner mckee": [-2.3, 56], "cam ward": [-50.6, 368], "jj mccarthy": [-27.8, 190], "jaxson dart": [-6.5, 246],
  "dillon gabriel": [-32.3, 149], "tyler shough": [8.1, 220], "shedeur sanders": [-24.7, 150], "max brosmer": [-28.1, 42], "brady cook": [-16.1, 43],
  "quinn ewers": [-3.2, 60], "chris oladokun": [-14.3, 46] } };

registerModel({
  league: 'nfl', version: '4.0', label: 'NFL model', K: 7.281,
  sources: ['TeamRankings', 'Season scoring', 'ESPN FPI', 'nflverse EPA', 'DRatings'],
  inputs: ['tonight’s starting quarterbacks, by their passing game by game (Sleeper)', 'each team’s results with its quarterback taken out', 'other injuries', 'home field'],
  tests: { all: [2378, 3596], big: [2378, 3596], hi: [1677, 2342], since: 'since 2012' },
  spreadZ: x => 0.05 * clip(x.gap, 8) / 10,
  totalZ(x) {
    const I = x.input, W = 9;
    if (I.outdoor !== false && Number.isFinite(I.wind) && I.wind >= W && Number.isFinite(I.hoursToStart) && I.hoursToStart <= 30) {
      const far = x.gap <= -2; // our own total is 2+ under as well
      return { z: -logit(far ? 0.597 : 0.532), kind: 'wind', mph: Math.round(I.wind), rec: far ? [135, 75] : [455, 395] };
    }
    return 0.05 * clip(x.gap, 8) / 10;
  },
  project(I, { L, hfa, injH, injA, wAdj }) {
    const parts = [], inj = injH - injA;
    if (I.tr && Number.isFinite(I.tr.home) && Number.isFinite(I.tr.away)) {
      parts.push({ key: 'tr', label: 'TeamRankings', margin: I.tr.home - I.tr.away + hfa + inj, w: 3.5 });
    }
    const O = I.overlay, haveO = O && Number.isFinite(O.home) && Number.isFinite(O.away);
    // 5.1: Overlay's totals rating carries 80% of the total (wt), the others 20% between them.
    if (haveO) parts.push({ key: 'overlay', label: 'Overlay ratings', margin: O.home - O.away + hfa + inj, w: 3.5,
      ...(Number.isFinite(O.total) ? { total: O.total + injH + injA + wAdj, wt: 8 } : {}) });
    const wt = haveO && Number.isFinite(O.total) ? 2 / 3 : undefined;
    // Season scoring for and against, blended with last season early on: the total always, and the
    // margin when Overlay's ratings aren't in.
    const R = I.ratings || {}, h = R.home, a = R.away, lg = Number.isFinite(I.lg) ? I.lg : L.lgFallback;
    if (h && a) {
      const hp = h.off + a.def - lg + hfa / 2 + injH, ap = a.off + h.def - lg - hfa / 2 + injA;
      parts.push(haveO ? { key: 'scoring', label: 'Season scoring', total: hp + ap + wAdj, w: 1, wt }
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
      parts.push({ key: 'epa', label: 'nflverse EPA', margin: hp - ap, total: hp + ap + wAdj, w: 1, wt });
    }
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts, w: 1, wt });
    }
    // 6.0: tonight's quarterbacks, and each team's results with its quarterback taken out (O.qb).
    const home = I.neutral ? 0 : 1, K = 7.281, Q = O && O.qb;
    if (Q && [Q.home.r, Q.away.r, Q.home.q, Q.away.q].every(Number.isFinite)) {
      const io = (I.injuries?.home?.adjNoQb || 0) - (I.injuries?.away?.adjNoQb || 0);
      const team = 0.1056 * (Q.home.r - Q.away.r), qb = 0.2418 * (Q.home.q - Q.away.q), miss = 0.1056 * io, hm = 0.206 * home;
      return { parts, qbs: { home: Q.home, away: Q.away }, win: { z: team + qb + miss + hm, pieces: [
        { key: 'team', label: 'Team results', pts: K * team }, { key: 'qb', label: 'Quarterbacks', pts: K * qb }, { key: 'missing', label: 'Other injuries', pts: K * miss }, { key: 'home', label: 'Home field', pts: K * hm }] } };
    }
    if (haveO) {
      const team = 0.116 * (O.home - O.away), miss = 0.116 * inj, hm = 0.16 * home;
      return { parts, win: { z: team + miss + hm, pieces: [{ key: 'team', label: 'Team results', pts: K * team }, { key: 'missing', label: 'Injuries', pts: K * miss }, { key: 'home', label: 'Home field', pts: K * hm }] } };
    }
    return { parts, pickable: false };
  },
});
