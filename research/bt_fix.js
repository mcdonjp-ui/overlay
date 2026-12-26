// Fix hunt (Dec 26, 2026): does a pick still win when DraftKings' line has moved against it since it
// opened? Every sport, at the closing line, picks split by the move since the open (from our side):
//   with = the line moved toward our side 0.5+ (points; NHL: 2+ points of win chance), flat,
//   vs = moved against our side (vs0.5-1, vs1.5+). Load after the sport harnesses (bt_box.js,
//   bt_nba.js with totals, bt_nhl.js, bt_nfl.js, bt_ncaaf.js) and run each sport's fix().
// What it found (closing lines; college basketball December on, NBA and NHL from Nov 15):
//   - College basketball totals: the line moving toward our total is the signal. 4+ off and moved our way
//     59-38 (2025-26) and 25-15 (2026-27); 2+ off and moved our way 211-171 and 70-49; 4+ off flat or moved against:
//     357-387 and 88-110. 6+ off even after a move our way: 14-17 (our number is missing news).
//   - College basketball sides: no move filter (moved against 1.5+: 260-215 and 47-44, as good as the rest).
//     The 1 star needing the sources 2+ off: 527-412 vs 7.3's 912-795 (2025-26), 116-111 vs 198-203 (2026-27).
//   - NBA: luck fade by move 125-83 with / 67-60 flat / 48-33 vs 0.5-1 / 34-43 vs 1.5+ (both seasons): mixed
//     by season. Our rating's side about 50% in every bucket; a back-to-back adjustment (1.5 or 3 points)
//     changed nothing (49.9-51.1% at the close). Totals: no bucket held in both seasons (4+ off and moved our way 23-28, then 10-6): no fix.
//   - NHL (moneyline, closing price): line moves split nothing. Starting goalies (ESPN's scoreboard lists the
//     expected and confirmed starter): each goalie's goals per shot this season (+ half of last season's,
//     3,000 shots of league average) against his team's, times the league's shots a game, added to the
//     margin (w 1): log loss 0.6810 -> 0.6795 (2025-26; DraftKings' close 0.6807) and 0.6758 -> 0.6754
//     (2026-27; DraftKings 0.6699). Favorite rule at the close 37-20 -> 45-23 and 15-4 -> 19-5 (about the same
//     profit a pick, more picks); at the open 33-22 -> 41-31 (worse). Edge 3+ about even either way.
//   - NFL (half ours, half TeamRankings, weeks 4+): about 50% at the close in every move bucket (2.5+ off,
//     moved against 1.5+: 26-32).
//   - College football (80/20, 3+ off): 2026 regular season 158-180 at the close whatever the move; bowls tiny.
(function () {
  const sg = Math.sign;
  const CLS = ['with', 'flat', 'vs0.5-1', 'vs1.5+'];
  const cls = a => (a >= 1.5 ? 'vs1.5+' : a >= 0.5 ? 'vs0.5-1' : a <= -0.5 ? 'with' : 'flat');
  const put = (res, grp, c, won, u) => { if (won == null) return; const G = res[grp] || (res[grp] = {}); const o = G[c] || (G[c] = { w: 0, l: 0, u: 0 }); won ? o.w++ : o.l++; if (u != null) o.u += u; };
  const pct = o => (o ? `${o.w}-${o.l} ${o.w + o.l ? (100 * o.w / (o.w + o.l)).toFixed(0) : '-'}%${o.u ? ` roi${(100 * o.u / (o.w + o.l)).toFixed(0)}` : ''}` : '-');
  const show = res => Object.keys(res).sort().map(k => `${k}: ` + CLS.map(c => `${c} ${pct(res[k][c])}`).join(' | ')).join('\n');
  const res3 = r => (r > 0 ? true : r < 0 ? false : null);
  window.FIX = { cls, put, show, res3, CLS };

  // College basketball: 7.3 at the close (80% ours + 20% TeamRankings), and the proposed 1 star
  if (window.BX) window.BX.fix = (seasons = [2026, 2027]) => {
    const res = {};
    for (const s of seasons) for (const g of BX.G[s] || []) {
      const md = g.et.slice(5); if (!(md >= '12-01' || md < '08-01')) continue;
      if (g.ov != null && g.trm != null && g.spO != null && g.spC != null) {
        const L = g.spC, m = 0.8 * g.ov + 0.2 * g.trm, xm = m + L, side = sg(xm);
        if (side) {
          const gap = Math.abs(xm), dog = sg(L), isDog = dog !== 0 && side === dog, absL = Math.abs(L);
          const srcV = (g.trm + L) * side, star1 = srcV > 0 && (isDog || gap >= 3);
          const pat = (isDog && absL >= 7.5 && absL < 14.5) || (isDog && gap >= 6 && absL < 20);
          const n = !star1 ? 0 : !pat ? 1 : gap >= 3 ? 3 : 2, nNew = n >= 2 ? n : n === 1 && srcV >= 2 && gap >= 1 ? 1 : 0;
          const c = cls(side * (g.spC - g.spO)), won = res3(side * (g.hs - g.as + L));
          if (n) put(res, `${s} sides 7.3 all`, c, won);
          if (nNew) put(res, `${s} sides new 1-3`, c, won);
          if (n >= 2) put(res, `${s} sides 2-3 star`, c, won);
        }
      }
      if (g.ovt != null && g.tO != null && g.tC != null) {
        const x = g.ovt - g.tC, side = sg(x);
        if (side && Math.abs(x) >= 4) put(res, `${s} totals 4+`, cls(side * (g.tO - g.tC)), res3(side * (g.hs + g.as - g.tC)));
      }
    }
    return show(res);
  };

  // NBA: the luck fade and our rating's side, totals 4+ off
  if (window.NB) window.NB.fix = (seasons = [2026, 2027], from = '11-15') => {
    const res = {};
    for (const s of seasons) for (const g of NB.G[s] || []) {
      const md = g.et.slice(5); if (!(md >= from || md < '08-01')) continue;
      if (g.ov != null && g.pm != null && g.spO != null && g.spC != null) {
        const L = g.spC, lg = g.ov - g.pm, fade = Math.abs(lg) >= 1.5 ? sg(lg) : 0, side = sg(g.ov + L);
        if (fade) put(res, `${s} luck fade`, cls(fade * (g.spC - g.spO)), res3(fade * (g.hs - g.as + L)));
        if (side) put(res, `${s} rating side`, cls(side * (g.spC - g.spO)), res3(side * (g.hs - g.as + L)));
      }
      if (g.ot != null && g.tO != null && g.tC != null) {
        const x = g.ot - g.tC, side = sg(x);
        if (side && Math.abs(x) >= 4) put(res, `${s} totals 4+`, cls(side * (g.tO - g.tC)), res3(side * (g.hs + g.as - g.tC)));
        if (side) put(res, `${s} totals all`, cls(side * (g.tO - g.tC)), res3(side * (g.hs + g.as - g.tC)));
      }
    }
    return show(res);
  };

  // NHL moneyline at the closing price: our edge over the no-vig price; the move in our side's win chance
  if (window.NH) window.NH.fix = (seasons = [2026, 2027], from = '11-15') => {
    const res = {}, dec = am => (am > 0 ? 1 + am / 100 : 1 + 100 / -am);
    for (const s of seasons) for (const g of NH.G[s] || []) {
      const md = g.et.slice(5); if (!(md >= from || md < '08-01') || g.ov == null || g.mlhC == null || g.mlaC == null || g.mlhO == null || g.mlaO == null) continue;
      const fC = NH.noVig(g.mlhC, g.mlaC), fO = NH.noVig(g.mlhO, g.mlaO), ours = NH.pWin(g.ov), e = ours - fC;
      const side = e >= 0.03 ? 1 : -e >= 0.03 ? -1 : 0; if (!side) continue;
      const price = side > 0 ? g.mlhC : g.mlaC, won = side > 0 ? g.hs > g.as : g.as > g.hs, u = won ? dec(price) - 1 : -1;
      const moveAgainst = 100 * side * (fO - fC) / 2; // 2 points of win chance = one step
      const c = cls(moveAgainst);
      put(res, `${s} edge 3+`, c, won, u);
      if (price <= -120 && price >= -300 && Math.abs(e) >= 0.04) put(res, `${s} fav rule`, c, won, u);
      if (price > 0) put(res, `${s} dogs`, c, won, u);
    }
    return show(res);
  };

  // NFL sides at the close: half ours (points), half TeamRankings; weeks 4+
  if (window.NF) window.NF.fix = (seasons = [2025, 2026], cut = 1) => {
    const res = {};
    for (const s of seasons) for (const g of NF.G[s] || []) {
      if (g.wk < 4 || g.pm == null || g.spO == null || g.spC == null) continue;
      const m = g.trm != null ? 0.5 * g.pm + 0.5 * g.trm : g.pm, x = m + g.spC, side = sg(x);
      if (!side || Math.abs(x) < cut) continue;
      put(res, `${s} sides ${cut}+`, cls(side * (g.spC - g.spO)), res3(side * (g.hs - g.as + g.spC)));
    }
    return show(res);
  };

  // College football sides at the close: 80% ours + 20% TeamRankings, 3+ off
  if (window.CF) window.CF.fix = (seasons = [2025, 2026], cut = 3) => {
    const res = {};
    for (const s of seasons) for (const g of CF.ff(s)) {
      if (g.ov == null || g.spO == null || g.spC == null) continue;
      const m = g.trm != null ? 0.8 * g.ov + 0.2 * g.trm : g.ov, x = m + g.spC, side = sg(x);
      if (!side || Math.abs(x) < cut) continue;
      put(res, `${s} ${g.st === 3 ? 'bowls' : 'regular'} ${cut}+`, cls(side * (g.spC - g.spO)), res3(side * (g.hs - g.as + g.spC)));
    }
    return show(res);
  };
})();
// NHL starting goalies: NH.goalies() reads ESPN's probable/confirmed starter for every game into g.hg / g.ag;
// NH.attachG(s, kg, pw) sets g.gadj (home goals saved over the team's own goaltending, minus the away side's).
if (window.NH) {
  window.NH.goalies = async () => {
    const days = (from, to) => { const out = []; for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10).replace(/-/g, '')); return out; };
    const GO = new Map(), all = Object.keys(NH.G).flatMap(s => days(...NH.SEASONS[s])); let i = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (i < all.length) { const d = all[i++]; try {
      const j = await (await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=${d}`, { credentials: 'omit' })).json();
      for (const e of j.events || []) { const c = ((e.competitions || [])[0] || {}).competitors || []; const gid = x => { const p = (x.probables || []).find(q => q.name === 'probableStartingGoalie'); return p && p.athlete ? String(p.athlete.id) : null; }; const h = c.find(x => x.homeAway === 'home'), a = c.find(x => x.homeAway === 'away'); if (h && a) GO.set(String(e.id), { hg: gid(h), ag: gid(a) }); }
    } catch (e) {} } }));
    for (const s of Object.keys(NH.G)) for (const g of NH.G[s]) { const x = GO.get(g.id); if (x) { g.hg = x.hg; g.ag = x.ag; } }
    return GO.size;
  };
  window.NH.attachG = (s, kg = 3000, pw = 0.5) => {
    const P = new Map(); for (const g of NH.G[s - 1] || []) { if (g.sh == null) continue; for (const [gid, ga, sa] of [[g.hg, g.ga, g.sa], [g.ag, g.gh, g.sh]]) { if (!gid) continue; const p = P.get(gid) || { ga: 0, sa: 0 }; p.ga += ga; p.sa += sa; P.set(gid, p); } }
    const games = NH.G[s].slice().sort((x, y) => (x.et < y.et ? -1 : 1)), Gs = new Map(), Ts = new Map(); let lg = 0, ls = 0, nG = 0, i = 0;
    const add = (M, key, ga, sa) => { if (!key) return; const a = M.get(key) || { ga: 0, sa: 0 }; a.ga += ga; a.sa += sa; M.set(key, a); };
    while (i < games.length) {
      const d = games[i].et; let j = i; while (j < games.length && games[j].et === d) j++;
      const L = ls > 0 ? lg / ls : 0.1, S = nG > 0 ? ls / (2 * nG) : 29;
      const gr = id => { const a = Gs.get(id) || { ga: 0, sa: 0 }, p = P.get(id) || { ga: 0, sa: 0 }; return (a.ga + pw * p.ga + kg * L) / (a.sa + pw * p.sa + kg); };
      const tr = t => { const a = Ts.get(t) || { ga: 0, sa: 0 }; return (a.ga + 3000 * L) / (a.sa + 3000); };
      for (let k = i; k < j; k++) { const g = games[k]; g.gadj = g.hg && g.ag ? (tr(g.h) - gr(g.hg)) * S - (tr(g.a) - gr(g.ag)) * S : 0; }
      for (let k = i; k < j; k++) { const g = games[k]; if (g.sh == null) continue; add(Gs, g.hg, g.ga, g.sa); add(Gs, g.ag, g.gh, g.sh); add(Ts, g.h, g.ga, g.sa); add(Ts, g.a, g.gh, g.sh); lg += g.ga + g.gh; ls += g.sa + g.sh; nG++; }
      i = j;
    }
  };
}
'fix ready';
