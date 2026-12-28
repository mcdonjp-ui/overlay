// NFL model 4.1 (Dec 28, 2026; 6.1): who wins, from the teams, tonight's quarterbacks and who's missing.
//   Each quarterback is rated on his passing and running game by game (Sleeper; ratings.js solveNflQb: recent
//   games count more, new and backup quarterbacks start from a backup's level). Each team is rated on its
//   margins with both quarterbacks taken out, recent weeks counting more, from 65% of last season. Every
//   other starter who's out costs about a point, by his share of the snaps (nflverse; injuries.js). 60% of
//   the final chance is ours, 40% DraftKings' price.
//   Tested on 2,834 games, 2016-26, each season fitted on earlier ones only (research/bt_nfl_41.mjs): 66.3% of
//   winners. Our number alone got 65.5%, up from 64.5% before the quarterbacks' running and the missing
//   starters went in; DraftKings-style closing prices 66.7%. A 70s score won 77%. Against the closing spread
//   every version is a coin flip (48%), so spread scores sit at 50-51. Totals: only wind has beaten them, 9+
//   mph forecast at kickoff in an open stadium: unders 455-395 since 2006, 135-75 when our own total was 2+
//   points under too.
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
// 6.0: each team at the end of 2025 with its quarterbacks taken out, at 65% (ratings.js solveNflQb; 6.1's numbers).
export const NFL_TEAM_PRIOR = { season: 2025, teams: { PHI: 1.9, DAL: -2.1, LAC: 0.6, KC: 1.1, ATL: -1.4, TB: -0.6, CLE: -2.6, CIN: -1.6, IND: 1.5, MIA: -2.5, JAX: 3, CAR: -2.1, NE: 2.1, LV: -5.1, NO: -2, ARI: -2.5, NYJ: -5.4, PIT: 0.7, WAS: -2.3, NYG: -1.8, DEN: 2.1, TEN: -4, SEA: 5, SF: 1.6, GB: 0.9, DET: 2.5, LAR: 4.2, HOU: 3.1, BUF: 2.4, BAL: 1, CHI: 0.7, MIN: 1.9 } };
// 6.0: each quarterback's play before 2026: [points over the league, plays], recent games counting more
// (research/bt_nfl_41.mjs, EXPORT=1); lg: the league's average then. Names as playerKey() gives them.
export const NFL_QB_PRIOR = { season: 2025, lg: 0.0265, q: {
  "joe flacco": [-35.9, 485], "matthew stafford": [77.3, 658], "aaron rodgers": [11.5, 598], "josh johnson": [-5.3, 82], "andy dalton": [-22.7, 290],
  "tyrod taylor": [-15.8, 253], "russell wilson": [-3.6, 480], "kirk cousins": [-3.1, 537], "geno smith": [-40, 627], "teddy bridgewater": [-2.1, 164],
  "jimmy garoppolo": [2.7, 241], "jameis winston": [-10.5, 316], "marcus mariota": [7.1, 324], "carson wentz": [-23.4, 363],
  "dak prescott": [47.8, 670], "jacoby brissett": [-18, 508], "jared goff": [71.6, 672], "deshaun watson": [-22.7, 341], "philip rivers": [1, 206],
  "mitchell trubisky": [0.8, 178], "cooper rush": [-33.7, 230], "taylor heinicke": [-9.8, 192], "patrick mahomes": [40, 731],
  "lamar jackson": [86.6, 579], "josh allen": [78.6, 685], "sam darnold": [21.6, 557], "baker mayfield": [21.5, 668], "joshua dobbs": [-25.9, 211],
  "nick mullens": [-4.1, 119], "kyle allen": [-15.6, 84], "gardner minshew": [-34.1, 338], "kyler murray": [3.9, 565], "daniel jones": [-0.7, 571],
  "mason rudolph": [-14.4, 213], "jarrett stidham": [-4, 69], "tim boyle": [-23.8, 86], "brandon allen": [-21.5, 81], "drew lock": [-16, 200],
  "derek carr": [29, 405], "joe burrow": [39.6, 619], "justin herbert": [28.1, 690], "jalen hurts": [38.2, 646], "brett rypien": [-16.4, 52],
  "tua tagovailoa": [-0.3, 549], "tyler huntley": [-15, 227], "zach wilson": [-39.3, 241], "trey lance": [-19.4, 116], "trevor lawrence": [22, 653],
  "mac jones": [-21, 464], "jordan love": [55.4, 523], "justin fields": [-13.3, 455], "davis mills": [-15.6, 277], "mike white": [-10.6, 80],
  "malik willis": [19.3, 106], "kenny pickett": [-31.2, 222], "bailey zappe": [-26.6, 136], "skylar thompson": [-14.2, 56], "brock purdy": [63.6, 504],
  "desmond ridder": [-24.2, 212], "sam howell": [-35.9, 244], "bryce young": [-35.7, 544], "cj stroud": [13.3, 554], "jake browning": [-14.1, 191],
  "anthony richardson": [-6.9, 201], "dorian thompson robinson": [-42, 118], "aidan oconnell": [-12.9, 255], "tyson bagent": [-8.7, 65],
  "tommy devito": [-12.9, 119], "will levis": [-34.4, 260], "caleb williams": [19.1, 578], "bo nix": [14.6, 601], "jayden daniels": [18.9, 420],
  "drake maye": [60.7, 491], "spencer rattler": [-32, 301], "michael penix": [10.1, 251], "tanner mckee": [-0.6, 66], "joe milton": [-1, 40],
  "chris oladokun": [-20.3, 50], "cam ward": [-47.6, 368], "jj mccarthy": [-22.6, 199], "dillon gabriel": [-18.6, 140], "jaxson dart": [11.7, 290],
  "max brosmer": [-32.6, 64], "tyler shough": [0.9, 265], "quinn ewers": [-4.3, 71], "riley leonard": [-6.6, 54], "shedeur sanders": [-25, 174],
  "brady cook": [-45.5, 130] } };

registerModel({
  league: 'nfl', version: '4.1', label: 'NFL model', K: 7.202,
  sources: ['TeamRankings', 'Season scoring', 'ESPN FPI', 'nflverse EPA', 'DRatings'],
  inputs: ['tonight’s starting quarterbacks, by their passing and running game by game (Sleeper)', 'each team’s results with its quarterback taken out', 'missing starters, by how much they play (nflverse)', 'home field'],
  tests: { all: [1879, 2834], big: [1879, 2834], hi: [1383, 1931], since: 'since 2016' },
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
    // 6.1: only a missing quarterback moves the total: other starters are missed on both sides of the ball
    const qj = Number.isFinite(I.injuries?.home?.adjQb) && Number.isFinite(I.injuries?.away?.adjQb) ? I.injuries.home.adjQb + I.injuries.away.adjQb : injH + injA;
    if (I.tr && Number.isFinite(I.tr.home) && Number.isFinite(I.tr.away)) {
      parts.push({ key: 'tr', label: 'TeamRankings', margin: I.tr.home - I.tr.away + hfa + inj, w: 3.5 });
    }
    const O = I.overlay, haveO = O && Number.isFinite(O.home) && Number.isFinite(O.away);
    // 5.1: Overlay's totals rating carries 80% of the total (wt), the others 20% between them.
    if (haveO) parts.push({ key: 'overlay', label: 'Overlay ratings', margin: O.home - O.away + hfa + inj, w: 3.5,
      ...(Number.isFinite(O.total) ? { total: O.total + qj + wAdj, wt: 8 } : {}) });
    const wt = haveO && Number.isFinite(O.total) ? 2 / 3 : undefined;
    // Season scoring for and against, blended with last season early on: the total always, and the
    // margin when Overlay's ratings aren't in.
    const R = I.ratings || {}, h = R.home, a = R.away, lg = Number.isFinite(I.lg) ? I.lg : L.lgFallback;
    if (h && a) {
      const hp = h.off + a.def - lg + hfa / 2 + injH, ap = a.off + h.def - lg - hfa / 2 + injA;
      const total = hp + ap - injH - injA + qj + wAdj;
      parts.push(haveO ? { key: 'scoring', label: 'Season scoring', total, w: 1, wt }
        : { key: 'scoring', label: 'Season scoring', margin: hp - ap, total, w: 3.5 });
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
      parts.push({ key: 'epa', label: 'nflverse EPA', margin: hp - ap, total: hp + ap - injH - injA + qj + wAdj, w: 1, wt });
    }
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts, w: 1, wt });
    }
    // 6.0: tonight's quarterbacks, and each team's results with its quarterback taken out (O.qb).
    const home = I.neutral ? 0 : 1, K = 7.202, Q = O && O.qb;
    if (Q && [Q.home.r, Q.away.r, Q.home.q, Q.away.q].every(Number.isFinite)) {
      const io = (I.injuries?.home?.adjNoQb || 0) - (I.injuries?.away?.adjNoQb || 0);
      const team = 0.08932 * (Q.home.r - Q.away.r), qb = 0.25732 * (Q.home.q - Q.away.q), miss = 0.1387 * io, hm = 0.2248 * home; // (1.07 points a starter = .1484)
      return { parts, qbs: { home: Q.home, away: Q.away }, win: { z: team + qb + miss + hm, pieces: [
        { key: 'team', label: 'Team results', pts: K * team }, { key: 'qb', label: 'Quarterbacks', pts: K * qb }, { key: 'missing', label: 'Missing starters', pts: K * miss }, { key: 'home', label: 'Home field', pts: K * hm }] } };
    }
    if (haveO) {
      const team = 0.116 * (O.home - O.away), miss = 0.116 * inj, hm = 0.16 * home;
      return { parts, win: { z: team + miss + hm, pieces: [{ key: 'team', label: 'Team results', pts: K * team }, { key: 'missing', label: 'Injuries', pts: K * miss }, { key: 'home', label: 'Home field', pts: K * hm }] } };
    }
    return { parts, pickable: false };
  },
});
