// Star rules and totals research (5.1, Dec 16, 2026): what earns 1, 2 and 3 stars, and how to pick
// totals. Run in a same-origin page without the app's script policy (https://overlay.mcdonjp.workers.dev/robots.txt
// works: the worker serves it without a CSP, so the harness can be loaded through a file input and run):
//   college basketball: research/bt_box.js (BX; 2026-27 through Dec 15), then this file;
//     await BX.load(); BX.attach(2026, v); BX.attach(2027, v) with v = { a3: .5, aft: .5, k3: 250, kft: 100 };
//     await BX.loadTR(2026); await BX.loadTR(2027); BX.star([2026], 'dec+'), BX.star([2027], 'all'), BX.tot(...).
//   NBA: research/bt_nba.js with totals in NB.header (tO / tC from o.total) and 2026-27 to Dec 15, then this file;
//     await NB.load(); drop the All-Star games (team ids above 30); for s of [2026, 2027]: NB.attach(s, v),
//     NB.attachPlain(s, v), NB.attachTot(s, v) with v = { a3: 1, aft: 1, k3: 500, kft: 200 }; NB.tot([s]), NB.sides([s]).
//   NFL: research/bt_nfl_totals.mjs (Node, nflverse files).
// What it found (records against DraftKings' opening lines unless it says the close):
//   The ladder: ★ our number and the outside sources on the same side, ★★ plus a pattern that won,
//   ★★★ plus our number far off the line.
//   - College basketball spreads (2025-26 from December, 2026-27 to Dec 15; TeamRankings is the source):
//       agree, underdogs any gap and favorites 3+ off: ★ 838-747 (52.9%); with a pattern (an underdog of
//       +7.5 to +14, or an underdog 6+ points off) ★★ 258-193 (57.2%); and 3+ points off ★★★ 200-136 (59.5%).
//       The sources disagreeing: 47-48%. Agreeing favorites under 3 points off: 47%. At the close: ★ 52-54%,
//       ★★ 57-62%, ★★★ 55% / 47% (the edge is early).
//   - College basketball totals (Overlay's own total; no dated outside totals to test agreement):
//       closer than 4 points 2456-2295, 4-6 off 439-360, 6+ off 200-145. At the close: about 50% at every gap.
//       Totals that dropped or rose 2+ points from the open: about 51% at the close (no pattern).
//   - NBA spreads: our rating alone 51% at every gap; the shooting-luck fade (1.5+) 255-207 (55.2%), and
//       no better when our number agreed (55.3%) or at 3+ (54.5%).
//   - NBA totals (Overlay's offense and defense with shooting luck out, from half of last season's):
//       any gap 622-552, 4+ off 210-158 (57.1%; 412-394 closer). At the close 48.7% (2025-26) and 40.5%
//       (2026-27): totals move with late news, so pick them early. The under after a total drops 2+: 52.8%.
//       Without the All-Star games the model's totals are 1.3 points high; with them (4-team games to 40
//       points) every total was 8-10 points high.
//   - NFL: see bt_nfl_totals.mjs (no totals but the wind; ★★★ wind with our total 2+ under, 135-75).
(function (BX) {
  const sg = Math.sign;
  const fmt = o => `${o.w}-${o.l} ${o.w + o.l ? (100 * o.w / (o.w + o.l)).toFixed(1) : '-'}%`;
  const inWin = (g, win) => { const md = g.et.slice(5); return win === 'all' ? true : win === 'nov' ? md >= '08-01' && md < '12-01' : (md >= '12-01' || md < '08-01'); };
  BX.star = (seasons = [2026, 2027], win = 'dec+') => {
    const res = {};
    const add = (k, side, g, L) => { const r = side * (g.hs - g.as + L); if (!r) return; const o = res[k] || (res[k] = { w: 0, l: 0 }); r > 0 ? o.w++ : o.l++; };
    for (const s of seasons) for (const g of BX.G[s] || []) {
      if (g.ov == null || g.trm == null || !inWin(g, win)) continue;
      for (const ln of ['spO', 'spC']) {
        const L = g[ln]; if (L == null) continue;
        const tag = ln === 'spO' ? 'open' : 'close';
        const m = 0.8 * g.ov + 0.2 * g.trm, xm = m + L, side = sg(xm); if (!side) continue;
        const gap = Math.abs(xm), dogSide = L > 0 ? 1 : L < 0 ? -1 : 0, isDog = dogSide !== 0 && side === dogSide, isFav = dogSide !== 0 && side === -dogSide;
        const agree = sg(g.trm + L) === side, agreeO = sg(g.ov + L) === side;
        const spot = (isDog && gap >= 6) || (isFav && gap >= 3);
        const absL = Math.abs(L), midDog = isDog && absL >= 7.5 && absL < 14.5, quiet = g.spO != null && g.spC != null && g.spO === g.spC;
        const pat = spot || midDog;
        const moved = g.spO != null && g.spC != null ? -(g.spC - g.spO) * side : 0; // > 0: the line moved toward our side
        const A = (k, c = true) => { if (c) add(`${tag} ${k}`, side, g, L); };
        A('all games');
        A('1 agree (TR same side)', agree);
        A('  disagree', !agree);
        A('  agree, gap 1+', agree && gap >= 1); A('  agree, gap 2+', agree && gap >= 2); A('  agree, gap 3+', agree && gap >= 3);
        A('2 pattern (spot or mid dog)', pat);
        A('  spot dog6/fav3', spot); A('  mid dog 7.5-14', midDog); A('  mid dog quiet', midDog && quiet);
        A('2 pattern, TR disagrees', pat && !agree);
        A('3 pattern + agree', pat && agree);
        A('3? pattern + gap 6+', pat && gap >= 6); A('3? pattern + gap 8+', pat && gap >= 8);
        A('3? two patterns (spot & mid dog)', spot && midDog);
        A('3? pattern + line moved our way', pat && moved > 0); A('3? pattern + line moved against', pat && moved < 0);
        A('1? agree + line moved our way', agree && moved > 0); A('1? agree + line moved against', agree && moved < 0);
      }
    }
    return Object.fromEntries(Object.entries(res).sort(([a], [b]) => (a.startsWith('open') === b.startsWith('open') ? 0 : a.startsWith('open') ? -1 : 1)).map(([k, v]) => [k, fmt(v)]));
  };
  BX.tot = (seasons = [2026, 2027], win = 'dec+') => {
    const res = {};
    const add = (k, side, g, T) => { const r = side * (g.hs + g.as - T); if (!r) return; const o = res[k] || (res[k] = { w: 0, l: 0 }); r > 0 ? o.w++ : o.l++; };
    let se = { o: 0, c: 0, m: 0, n: 0 };
    for (const s of seasons) for (const g of BX.G[s] || []) {
      if (g.ovt == null || !inWin(g, win)) continue;
      if (g.tO != null && g.tC != null) { const a = g.hs + g.as; se.o += (a - g.tO) ** 2; se.c += (a - g.tC) ** 2; se.m += (a - g.ovt) ** 2; se.n++; }
      for (const ln of ['tO', 'tC']) {
        const T = g[ln]; if (T == null) continue;
        const tag = ln === 'tO' ? 'open' : 'close', x = g.ovt - T, side = sg(x); if (!side) continue;
        const gap = Math.abs(x), mv = g.tO != null && g.tC != null ? g.tC - g.tO : 0;
        const A = (k, c = true) => { if (c) add(`${tag} ${k}`, side, g, T); };
        for (const t of [0, 2, 4, 6, 8, 10]) A(`model ${t}+ off`, gap >= t);
        A('model over', side > 0); A('model under', side < 0);
        A('model + total moved our way', mv * side > 0); A('model + total moved against', mv * side < 0);
        A('model 4+ + moved our way', gap >= 4 && mv * side > 0);
      }
      // the move itself as a pattern at the close: total dropped 2+ -> under, rose 2+ -> over
      if (g.tO != null && g.tC != null) { const mv = g.tC - g.tO; for (const t of [1.5, 2, 3]) { if (mv <= -t) add(`close dropped ${t}+ -> under`, -1, g, g.tC); if (mv >= t) add(`close rose ${t}+ -> over`, 1, g, g.tC); } }
    }
    res['miss (RMSE) open/close/model'] = { w: 0, l: 0, txt: `${Math.sqrt(se.o / se.n).toFixed(2)} / ${Math.sqrt(se.c / se.n).toFixed(2)} / ${Math.sqrt(se.m / se.n).toFixed(2)} (${se.n})` };
    return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.txt || fmt(v)]));
  };
})(window.BX);
'BX star ready';

(function (NB) {
  const sg = Math.sign, fmt = o => `${o.w}-${o.l} ${o.w + o.l ? (100 * o.w / (o.w + o.l)).toFixed(1) : '-'}%`;
  // offense/defense points ratings: pts_h = mu + O_h + D_a + hca/2, pts_a = mu + O_a + D_h - hca/2
  NB.solveOD = (games, asOf, o, pts = g => [g.hs, g.as]) => {
    const cut = asOf ? Date.parse(asOf) : Infinity, G = games.filter(g => Date.parse(g.et) < cut);
    if (!G.length) return null;
    const now = Number.isFinite(cut) ? cut : Math.max(...G.map(g => Date.parse(g.et))) + 864e5;
    let mu = 0, wsum = 0; const X = new Map(), add = (t, x) => { if (!X.has(t)) X.set(t, []); X.get(t).push(x); };
    for (const g of G) {
      const age = (now - Date.parse(g.et)) / 864e5, w = o.floor + (1 - o.floor) * Math.exp(-age / o.tau);
      const [ph, pa] = pts(g), e = g.neutral ? 0 : o.hca / 2;
      add(g.h, { opp: g.a, f: ph - e, a: pa + e, w }); add(g.a, { opp: g.h, f: pa + e, a: ph - e, w });
      mu += w * (ph + pa); wsum += 2 * w;
    }
    mu /= wsum;
    const P = o.prior || new Map(); for (const t of P.keys()) if (!X.has(t)) X.set(t, []);
    const O = new Map(), D = new Map(); for (const t of X.keys()) { const p = P.get(t) || { o: 0, d: 0 }; O.set(t, p.o); D.set(t, p.d); }
    for (let it = 0; it < 40; it++) {
      for (const [t, xs] of X) { const p = P.get(t) || { o: 0, d: 0 }; let so = o.k * p.o, sd = o.k * p.d, n = o.k; for (const x of xs) { so += x.w * (x.f - mu - D.get(x.opp)); sd += x.w * (x.a - mu - O.get(x.opp)); n += x.w; } O.set(t, so / n); D.set(t, sd / n); }
      let mo = 0, md = 0; for (const t of X.keys()) { mo += O.get(t); md += D.get(t); } mo /= X.size; md /= X.size; for (const t of X.keys()) { O.set(t, O.get(t) - mo); D.set(t, D.get(t) - md); }
    }
    return { O, D, mu };
  };
  NB.attachTot = (s, v = {}) => {
    const o = { hca: 2.2, k: 6, tau: 40, floor: 0.3, keep: 0.5, ...v };
    const last = NB.solveOD(NB.G[s - 1], null, { ...o, k: 0.001, tau: 1e9, floor: 1 });
    const prior = new Map(); if (last) for (const t of last.O.keys()) prior.set(t, { o: o.keep * last.O.get(t), d: o.keep * last.D.get(t) });
    const games = NB.G[s], dates = [...new Set(games.map(g => g.et))].sort(); let n = 0;
    // back-to-backs: a team that played the day before
    const played = new Set(games.map(g => `${g.h}|${g.et}`).concat(games.map(g => `${g.a}|${g.et}`)));
    const prev = d => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);
    for (const d of dates) {
      const luck = v.a3 || v.aft ? NB.luck(games, d, v) : undefined;
      const R = NB.solveOD(games, d, { ...o, prior }, luck);
      const Rp = NB.solveOD(games, d, { ...o, prior });
      for (const g of games) {
        if (g.et !== d) continue;
        g.b2bH = played.has(`${g.h}|${prev(d)}`); g.b2bA = played.has(`${g.a}|${prev(d)}`);
        if (!R || !R.O.has(g.h) || !R.O.has(g.a)) { g.ot = null; continue; }
        g.ot = 2 * R.mu + R.O.get(g.h) + R.D.get(g.a) + R.O.get(g.a) + R.D.get(g.h);
        g.otp = Rp ? 2 * Rp.mu + Rp.O.get(g.h) + Rp.D.get(g.a) + Rp.O.get(g.a) + Rp.D.get(g.h) : null;
        n++;
      }
    }
    return n;
  };
  NB.tot = (seasons = [2026, 2027], from = '11-15', f = g => g.ot) => {
    const res = {}, add = (k, side, g, T) => { const r = side * (g.hs + g.as - T); if (!r) return; const x = res[k] || (res[k] = { w: 0, l: 0 }); r > 0 ? x.w++ : x.l++; };
    let se = { o: 0, c: 0, m: 0, n: 0 };
    for (const s of seasons) for (const g of NB.G[s] || []) {
      const md = g.et.slice(5); if (!(md >= from || md < '08-01')) continue;
      const m = f(g); if (m == null || !Number.isFinite(m)) continue;
      if (g.tO != null && g.tC != null) { const a = g.hs + g.as; se.o += (a - g.tO) ** 2; se.c += (a - g.tC) ** 2; se.m += (a - m) ** 2; se.n++; }
      const late = md >= '02-01' && md < '08-01';
      for (const ln of ['tO', 'tC']) {
        const T = g[ln]; if (T == null) continue;
        const tag = ln === 'tO' ? 'open' : 'close', x = m - T, side = sg(x); if (!side) continue;
        const gap = Math.abs(x), mv = g.tO != null && g.tC != null ? g.tC - g.tO : 0;
        const A = (k, c = true) => { if (c) add(`${tag} ${k}`, side, g, T); };
        for (const t of [0, 2, 4, 6, 8]) A(`model ${t}+ off`, gap >= t);
        A('model 4+ Nov-Jan', gap >= 4 && !late); A('model 4+ Feb-Apr', gap >= 4 && late);
        A('model over', side > 0); A('model under', side < 0);
        A('model + plain agree', g.otp != null && sg(g.otp - T) === side);
        A('model 4+ + plain agree', gap >= 4 && g.otp != null && sg(g.otp - T) === side);
        A('model + total moved our way', mv * side > 0); A('model + total moved against', mv * side < 0);
      }
      if (g.tO != null && g.tC != null) {
        const mv = g.tC - g.tO, side = sg(m - g.tC);
        for (const t of [1.5, 2, 3]) { if (mv <= -t) { add(`close dropped ${t}+ -> under`, -1, g, g.tC); if (side < 0) add(`close dropped ${t}+ & model under`, -1, g, g.tC); if (side > 0) add(`close dropped ${t}+ & model over (under bet)`, -1, g, g.tC); } if (mv >= t) add(`close rose ${t}+ -> over`, 1, g, g.tC); }
        if (g.b2bH && g.b2bA) add('close both on back-to-back -> under', -1, g, g.tC);
        if (g.b2bH !== g.b2bA) add('close one on back-to-back -> under', -1, g, g.tC);
      }
    }
    res['miss open/close/model'] = { txt: `${Math.sqrt(se.o / se.n).toFixed(2)} / ${Math.sqrt(se.c / se.n).toFixed(2)} / ${Math.sqrt(se.m / se.n).toFixed(2)} (${se.n})` };
    return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.txt || fmt(v)]));
  };
  // sides: luck-free rating vs the spread, the luck fade, and the two agreeing
  NB.sides = (seasons = [2026, 2027], from = '11-15') => {
    const res = {}, add = (k, side, g, L) => { const r = side * (g.hs - g.as + L); if (!r) return; const x = res[k] || (res[k] = { w: 0, l: 0 }); r > 0 ? x.w++ : x.l++; };
    for (const s of seasons) for (const g of NB.G[s] || []) {
      const md = g.et.slice(5); if (!(md >= from || md < '08-01') || g.ov == null || g.pm == null) continue;
      for (const ln of ['spO', 'spC']) {
        const L = g[ln]; if (L == null) continue;
        const tag = ln === 'spO' ? 'open' : 'close', side = sg(g.ov + L); if (!side) continue;
        const lg = g.ov - g.pm, fade = Math.abs(lg) >= 1.5 ? sg(lg) : 0, plainAgree = sg(g.pm + L) === side;
        const A = (k, c, sd = side) => { if (c) add(`${tag} ${k}`, sd, g, L); };
        A('rating side, all', true); A('rating + plain agree', plainAgree); A('rating + plain disagree', !plainAgree);
        A('luck fade 1.5+', !!fade, fade); A('luck fade + rating agree', !!fade && fade === side, fade); A('luck fade, rating disagrees', !!fade && fade !== side, fade);
        A('luck fade 3+', Math.abs(lg) >= 3, sg(lg));
      }
    }
    return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, fmt(v)]));
  };
  NB.attachPlain = (s, v = {}) => { const keep = {}; for (const g of NB.G[s]) keep[g.id] = g.ov; NB.attach(s, { ...v, a3: 0, aft: 0 }); for (const g of NB.G[s]) { g.pm = g.ov; g.ov = keep[g.id]; } };
})(window.NB);
'NB tot ready';
