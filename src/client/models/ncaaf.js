// College football model. The projection blends ESPN FPI (25%), TeamRankings' predictive rating
// (50%) and DRatings' game projection (25%); each team's last five games of scoring add to the
// totals. Weather moves the totals that don't already include it.
// Picks: our number against DraftKings' spread, 5+ points apart a Lean and 7+ a Solid, tested on
// the 2026 season against DraftKings' opening lines. Smaller gaps lost. No market pattern held up.
import { registerModel } from '../model.js';

registerModel({
  league: 'ncaaf', version: '3.1', label: 'College football model',
  sources: ['TeamRankings', 'ESPN FPI', 'DRatings', 'Last five games'],
  edge: {
    spread: [{ lean: 5, solid: 7, rec: { lean: [45, 36], solid: [38, 24] }, about: '' }],
  },
  angles: [],
  project(I, { L, hfa, wAdj, injH, injA }) {
    // 4.1: injuries (the season leaders above all) move every source but DRatings.
    const parts = [], inj = injH - injA;
    const R = I.ratings || {}, h = R.home, a = R.away;
    if (I.tr && Number.isFinite(I.tr.home) && Number.isFinite(I.tr.away)) {
      parts.push({ key: 'tr', label: 'TeamRankings', margin: I.tr.home - I.tr.away + hfa + inj, w: 2 });
    }
    if (h && a && Number.isFinite(h.fpi) && Number.isFinite(a.fpi)) parts.push({ key: 'fpi', label: 'ESPN FPI', margin: h.fpi - a.fpi + hfa + inj, w: 1 });
    if (I.dr && Number.isFinite(I.dr.homePts) && Number.isFinite(I.dr.awayPts)) {
      parts.push({ key: 'dr', label: 'DRatings', margin: I.dr.homePts - I.dr.awayPts, total: I.dr.homePts + I.dr.awayPts, w: 1 });
    }
    const rh = I.recent?.home, ra = I.recent?.away, lg = L.lgFallback;
    if (rh && ra) parts.push({ key: 'recent', label: 'Last five games', total: (rh.off + ra.def - lg) + (ra.off + rh.def - lg) + wAdj });
    return { parts };
  },
});
