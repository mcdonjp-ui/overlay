// NBA model. Five sources, averaged:
//   ESPN BPI, team efficiency (points per 100 possessions on offense and defense, and pace, from
//   every team's box scores), TeamRankings' predictive rating, DRatings' game projection, and
//   season scoring. Injuries to key players move the sources that don't already know about them.
// Picks: our number 5+ points from DraftKings' spread is a Lean (a small sample: 18-11 against
// the opening lines this season; smaller gaps lost). The under after the total drops from where
// it opened is the one market pattern that held up over two seasons.
import { registerModel, totalDrop } from '../model.js';

registerModel({
  league: 'nba', version: '3.1', label: 'NBA model',
  sources: ['ESPN BPI', 'Team efficiency', 'TeamRankings', 'DRatings', 'Season scoring'],
  edge: {
    spread: [{ lean: 5, solid: null, rec: { lean: [18, 11] }, about: '' }],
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
    return { parts };
  },
});
