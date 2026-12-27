// Every model version, replayed on the same games (Dec 27, 2026): which one would have done best "if
// you looked at it today". Load after the sport harnesses (bt_box.js, bt_nba.js with totals, bt_nhl.js
// with bt_fix.js's goalies, bt_nfl.js, bt_ncaaf.js) and run <sport>.versions().
// Each version's own rules (the model files' notes and README history), at DraftKings' opening (O) and
// closing (C) lines, graded at -110 for spreads and totals and at the real price for moneylines, with
// the site's bet sizes (★ 0.5 unit, ★★ 1, ★★★ 2). What can't be replayed: the outside sources'
// agreement where no dated ratings are kept (TeamRankings stands in for the sources in college
// basketball, the NFL and college football; the NBA and NHL use our number alone), the major-game
// picks (no TV or ranking history), and anything from before a sport had Overlay's own rating.
// What it found (through Dec 26; units at the site's sizes, opening / closing lines):
//   College basketball (2025-26 from December, 2026-27): 7.0 +57.6 / -22.0, 7.1 +34.0 / -17.6,
//     7.2 +247.1 / -188.0 (its totals, every game, 52.7% / 50.0%), 7.3 +229.9 / -170.0, 7.4 +143.9 / +89.1
//     (57.4% / 55.0%; no totals at the open, they wait for the line to move). Best: 7.4.
//   NBA (from Nov 15): 4.0 +14.0 / +15.9, 4.1 +14.0 / +15.0, 4.2 +49.3 / -49.4, 4.3 +28.1 / +30.0
//     (the luck fade 274-221 / 275-220 at ★★). Best: 4.3.
//   NHL (moneyline, from Nov 15): 4.0 +2.4 / +6.0 (46-27 / 52-24), 4.1 -5.9 / -12.8, 4.2 -8.6 / -7.2.
//     The favorite rule with the goalies, 1 unit a pick: +1.2 / +15.9; without: +4.7 / +12.0. Best: 4.0.
//   NFL (2025 from week 12, 2026 weeks 4-16): 3.3 +19.5 / -11.1, 3.4 +50.2 / -22.1, 3.5 +20.8 / -5.1.
//     ESPN's opening NFL lines are posted a week early, before the last week's games, so only the close
//     counts: best 3.5.
//   College football (2025-26 bowls, 2026 from October, 2026-27 bowls to Dec 26): 4.0 +4.2 / +0.9
//     (17-7 / 14-11), 4.1 and 4.2 -3.5 / -21.4 (regular season 221-221 / 206-228), 4.3 +6.6 / -1.0
//     (26-19 / 21-22). Units about even with 4.3; 4.0 won more often at both lines: best 4.0.
//   Live, Dec 16-26 (the tracker): nba 4.1 6-3, 4.2 38-44; ncaab 7.1 6-6, 7.3 207-181; nfl 3.4 14-11-1;
//     nhl 4.1 14-15; ncaaf 4.2 6-11 (5.2's versions: a handful each so far).
(function () {
  const sg = Math.sign, STAKE = [0, 0.5, 1, 2];
  const dec = am => (am > 0 ? 1 + am / 100 : 1 + 100 / -am);
  const mk = () => ({ w: 0, l: 0, p: 0, u: 0, n: [0, 0, 0, 0] });
  // r > 0 won, < 0 lost, 0 push; price for moneylines (else -110)
  const add = (R, key, n, r, price) => {
    if (!n) return; const o = R[key] || (R[key] = mk()); const st = STAKE[n];
    o.n[n]++; if (r > 0) { o.w++; o.u += st * (price != null ? dec(price) - 1 : 100 / 110); } else if (r < 0) { o.l++; o.u -= st; } else o.p++;
  };
  const line = (k, o) => `${k}: ${o.w}-${o.l}${o.p ? '-' + o.p : ''} ${o.w + o.l ? (100 * o.w / (o.w + o.l)).toFixed(1) : '-'}% ${o.u >= 0 ? '+' : ''}${o.u.toFixed(1)}u (${o.n.slice(1).join('/')})`;
  const show = R => Object.keys(R).sort().map(k => line(k, R[k])).join('\n');
  window.VX = { add, show, STAKE };

  // ---- college basketball: 80% ours + 20% TeamRankings; 2025-26 from December, 2026-27 all
  if (window.BX) window.BX.versions = () => {
    const R = {};
    for (const s of [2026, 2027]) for (const g of BX.G[s] || []) {
      const md = g.et.slice(5); if (s === 2026 && !(md >= '12-01' || md < '08-01')) continue;
      if (g.ov != null && g.trm != null) for (const [ln, tag] of [['spO', 'O'], ['spC', 'C']]) {
        const L = g[ln]; if (L == null) continue;
        const m = 0.8 * g.ov + 0.2 * g.trm, xm = m + L, side = sg(xm); if (!side) continue;
        const gap = Math.abs(xm), dog = sg(L), isDog = dog !== 0 && side === dog, isFav = dog !== 0 && side === -dog, absL = Math.abs(L);
        const srcV = (g.trm + L) * side, agree = srcV > 0, r = side * (g.hs - g.as + L);
        const v70 = isDog && gap >= 6 ? 2 : (isDog || isFav) && gap >= 3 ? 1 : 0;
        const v71 = isDog && gap >= 6 ? 2 : isFav && gap >= 3 ? 1 : 0;
        const star1 = agree && (isDog || gap >= 3), mid = isDog && absL >= 7.5 && absL < 14.5;
        const pat72 = mid || (isDog && gap >= 6), pat73 = mid || (isDog && gap >= 6 && absL < 20);
        const v72 = !star1 ? 0 : !pat72 ? 1 : gap >= 3 ? 3 : 2, v73 = !star1 ? 0 : !pat73 ? 1 : gap >= 3 ? 3 : 2;
        const v74 = v73 === 1 && !(srcV >= 2 && gap >= 1) ? 0 : v73;
        for (const [v, n] of [['7.0', v70], ['7.1', v71], ['7.2', v72], ['7.3', v73], ['7.4', v74]]) { add(R, `${tag} ${v} sides`, n, r); add(R, `${tag} ${v} all`, n, r); }
      }
      if (g.ovt != null) for (const [ln, tag] of [['tO', 'O'], ['tC', 'C']]) {
        const T = g[ln]; if (T == null) continue;
        const x = g.ovt - T, side = sg(x); if (!side) continue;
        const gap = Math.abs(x), r = side * (g.hs + g.as - T);
        const v72 = gap >= 6 ? 3 : gap >= 4 ? 2 : 1;
        const toward = tag === 'C' && g.tO != null ? -side * (g.tO - g.tC) : 0;
        const v74 = tag === 'C' && toward >= 0.5 && gap >= 2 && gap < 6 ? (gap >= 4 ? 2 : 1) : 0;
        for (const [v, n] of [['7.2', v72], ['7.3', v72], ['7.4', v74]]) { add(R, `${tag} ${v} totals`, n, r); add(R, `${tag} ${v} all`, n, r); }
      }
    }
    return show(R);
  };

  // ---- NBA: from Nov 15; our luck-free rating (ov), plain (pm), totals (ot)
  if (window.NB) window.NB.versions = () => {
    const R = {};
    for (const s of [2026, 2027]) for (const g of NB.G[s] || []) {
      const md = g.et.slice(5); if (!(md >= '11-15' || md < '08-01')) continue;
      if (g.ov != null && g.pm != null) for (const [ln, tag] of [['spO', 'O'], ['spC', 'C']]) {
        const L = g[ln]; if (L == null) continue;
        const lg = g.ov - g.pm, fade = Math.abs(lg) >= 1.5 ? sg(lg) : 0, side = sg(g.ov + L);
        if (fade) { const r = fade * (g.hs - g.as + L); for (const [v, n] of [['4.0', 1], ['4.1', 1], ['4.2', 2], ['4.3', 2]]) { add(R, `${tag} ${v} sides`, n, r); add(R, `${tag} ${v} all`, n, r); } }
        else if (side) { const r = side * (g.hs - g.as + L); add(R, `${tag} 4.2 sides`, 1, r); add(R, `${tag} 4.2 all`, 1, r); }
      }
      if (g.ot != null) for (const [ln, tag] of [['tO', 'O'], ['tC', 'C']]) {
        const T = g[ln]; if (T == null) continue;
        const x = g.ot - T, side = sg(x); if (!side) continue;
        const r = side * (g.hs + g.as - T), n = Math.abs(x) >= 4 ? 2 : 1;
        add(R, `${tag} 4.2 totals`, n, r); add(R, `${tag} 4.2 all`, n, r);
      }
      // 4.0's under after a total drops 2+ from where it opened (at the closing total)
      if (g.tO != null && g.tC != null && g.tC - g.tO <= -2) { const r = -(g.hs + g.as - g.tC); add(R, 'C 4.0 totals', 1, r); add(R, 'C 4.0 all', 1, r); }
    }
    return show(R);
  };

  // ---- NHL moneyline: from Nov 15; ours = pWin(ov [+ goalies]); the sources' agreement isn't kept
  if (window.NH) window.NH.versions = () => {
    const R = {};
    for (const s of [2026, 2027]) for (const g of NH.G[s] || []) {
      const md = g.et.slice(5); if (!(md >= '11-15' || md < '08-01') || g.ov == null) continue;
      for (const tag of ['O', 'C']) {
        const mh = g['mlh' + tag], ma = g['mla' + tag]; if (mh == null || ma == null) continue;
        const fair = NH.noVig(mh, ma), y = g.hs > g.as ? 1 : 0;
        for (const [v, m] of [['4.0', g.ov], ['4.1', g.ov], ['4.2', g.ov + (g.gadj || 0)]]) {
          const e = NH.pWin(m) - fair, side = e > 0.005 ? 1 : e < -0.005 ? -1 : 0; if (!side) continue;
          const price = side > 0 ? mh : ma, won = side > 0 ? y === 1 : y === 0;
          const fav = price <= -120 && price >= -300 && Math.abs(e) >= 0.04;
          const n = v === '4.0' ? (fav ? 1 : 0) : fav ? 2 : price <= 150 ? 1 : 0;
          add(R, `${tag} ${v} ml`, n, won ? 1 : -1, price);
        }
      }
    }
    return show(R);
  };

  // ---- NFL sides: half ours (points), half TeamRankings (the source); weeks 4+. Wind unders are the
  // same picks in 3.3-3.5 (only their stakes differ) and can't be replayed here.
  if (window.NF) window.NF.versions = () => {
    const R = {};
    for (const s of [2025, 2026]) for (const g of NF.G[s] || []) {
      if (g.wk < 4 || g.pm == null || g.trm == null) continue;
      for (const [ln, tag] of [['spO', 'O'], ['spC', 'C']]) {
        const L = g[ln]; if (L == null) continue;
        const m = 0.5 * g.pm + 0.5 * g.trm, x = m + L, side = sg(x); if (!side) continue;
        const gap = Math.abs(x), agree = sg(g.trm + L) === side, r = side * (g.hs - g.as + L);
        const v33 = gap >= 3.5 ? 2 : gap >= 2.5 ? 1 : 0, v34 = !agree ? 0 : gap >= 3.5 ? 3 : gap >= 2.5 ? 2 : 1, v35 = agree ? 1 : 0;
        for (const [v, n] of [['3.3', v33], ['3.4', v34], ['3.5', v35]]) add(R, `${tag} ${v} sides`, n, r);
      }
    }
    return show(R);
  };

  // ---- college football sides: 80% ours + 20% TeamRankings; 2025-26 bowls, the 2026 regular season
  // from October and its bowls so far (DraftKings' lines on ESPN start in December 2025)
  if (window.CF) window.CF.versions = () => {
    const R = {};
    for (const s of [2025, 2026]) for (const g of CF.ff(s)) {
      if (g.ov == null || g.trm == null) continue;
      const post = g.st === 3, cfp = post && /college football playoff|\bcfp\b|national championship/i.test(g.note || '');
      if (!post && g.et.slice(5) < '10-01') continue;
      for (const [ln, tag] of [['spO', 'O'], ['spC', 'C']]) {
        const L = g[ln]; if (L == null) continue;
        const m = 0.8 * g.ov + 0.2 * g.trm, x = m + L, side = sg(x); if (!side) continue;
        const gap = Math.abs(x), agree = sg(g.trm + L) === side, r = side * (g.hs - g.as + L);
        const v40 = post && gap >= 3 && gap < 7 ? 1 : 0;
        const bowl = !agree ? 0 : gap >= 7 ? 0 : gap >= 3 ? 2 : 1;
        const v41 = !agree ? 0 : post ? bowl : 1;
        const v42 = !agree ? 0 : cfp ? (gap >= 3 ? 2 : 1) : post ? bowl : 1;
        const v43 = !post ? 0 : v42;
        const part = post ? 'bowls' : 'regular';
        for (const [v, n] of [['4.0', v40], ['4.1', v41], ['4.2', v42], ['4.3', v43]]) { add(R, `${tag} ${v} ${part}`, n, r); add(R, `${tag} ${v} all`, n, r); }
      }
    }
    return show(R);
  };
})();
'versions ready';
