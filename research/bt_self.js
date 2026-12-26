// Self-check of the 5.1 star rules (Dec 24, 2026), run on robots.txt with bt_box.js (2026-27 to Dec 23),
// bt_nba.js (totals added to NB.header, 2026-27 to Dec 23), bt_stars.js, then this file:
//   await BX.load(); BX.attach(2026, v); BX.attach(2027, v) (v = { a3: .5, aft: .5, k3: 250, kft: 100 });
//   await BX.loadTR(2026); await BX.loadTR(2027); BX.self(); BX.selfTot();
//   await NB.load(); drop team ids over 30; NB.attach / attachPlain / attachTot (v = { a3: 1, aft: 1, k3: 500, kft: 200 }); NB.self().
// What it found (December on, 2025-26 and 2026-27; O = DraftKings' opening line, C = closing line):
//   College basketball sides: ★ 796-723 (52.4%) O / 807-760 (51.5%) C; ★★ 240-187 (56.2%) / 232-177 (56.7%);
//     ★★★ 58-35 (62.4%) / 71-61 (53.8%): the third star is early value, the second star holds at the close.
//     ★ underdogs under 1 point off: 168-198 O / 163-164 C. ★ split by how far the sources are off the line on
//     our side: under 2 points 487-463 O / 442-448 C, 2+ points 309-260 O / 365-312 C. ★ needing the sources
//     2+ off and ours 1+ off: 288-228 (55.8%) O / 340-285 (54.4%) C (about a third as many picks).
//     ★ underdogs of +20 or more: 137-118 O / 144-126 C (no worse than other ★ picks).
//     Sources disagreeing (the major-game fallback): our side 518-559 O / 488-506 C; the sources' side
//     517-501 / 476-457; the sources' side when they're 2+ off 47-33 / 49-42.
//   College basketball totals: under 4 off 2234-2044 O / 2041-2046 C; 4+ off 506-382 O / 529-550 C.
//   NBA sides: the luck fade 273-219 O / 274-218 C (both seasons); our rating alone 645-599 / 629-615.
//   NBA totals 4+ off: 2025-26 177-133 O / 193-179 C; 2026-27 42-31 O / 41-50 C (all gaps at the close 42.6%).
// Live, Dec 16-23 (589 picks): 284-261-1, -3.8u; lines moved toward the pick 153 times, against it 81.
(function () {
  const sg = Math.sign;
  const fmt = o => `${o.w}-${o.l} ${o.w + o.l ? (100 * o.w / (o.w + o.l)).toFixed(1) : '-'}%`;
  const inWin = (g, win) => { const md = g.et.slice(5); return win === 'all' ? true : (md >= '12-01' || md < '08-01'); };
  const BX = window.BX;
  // College basketball sides: the live 7.3 ladder, then the spots in question.
  BX.self = (seasons = [2026, 2027], win = 'dec+') => {
    const res = {};
    const add = (k, side, g, L) => { const r = side * (g.hs - g.as + L); if (!r) return; const o = res[k] || (res[k] = { w: 0, l: 0 }); r > 0 ? o.w++ : o.l++; };
    for (const s of seasons) for (const g of BX.G[s] || []) {
      if (g.ov == null || g.trm == null || !inWin(g, win)) continue;
      for (const ln of ['spO', 'spC']) {
        const L = g[ln]; if (L == null) continue;
        const tag = ln === 'spO' ? 'O' : 'C';
        const m = 0.8 * g.ov + 0.2 * g.trm, xm = m + L, side = sg(xm); if (!side) continue;
        const gap = Math.abs(xm), dogSide = L > 0 ? 1 : L < 0 ? -1 : 0;
        const isDog = dogSide !== 0 && side === dogSide, isFav = dogSide !== 0 && side === -dogSide, absL = Math.abs(L);
        const srcSide = sg(g.trm + L), agree = srcSide === side;
        const star1 = agree && (isDog || gap >= 3);
        const midDog = isDog && absL >= 7.5 && absL < 14.5, pat = midDog || (isDog && gap >= 6 && absL < 20);
        const n = !star1 ? 0 : !pat ? 1 : gap >= 3 ? 3 : 2;
        const A = (k, c, sd = side) => { if (c) add(`${tag} ${k}`, sd, g, L); };
        A('tier1', n === 1); A('tier2', n === 2); A('tier3', n === 3); A('any star', n > 0);
        // 1-star underdogs by the size of the line, and by how far off we are
        A('t1 dog L<7.5', n === 1 && isDog && absL < 7.5); A('t1 dog L14.5-20', n === 1 && isDog && absL >= 14.5 && absL < 20);
        A('t1 dog L20+', n === 1 && isDog && absL >= 20); A('any-star dog L20+', n > 0 && isDog && absL >= 20);
        A('t1 dog gap<1', n === 1 && isDog && gap < 1); A('t1 dog gap1-2', n === 1 && isDog && gap >= 1 && gap < 2);
        A('t1 dog gap2-3', n === 1 && isDog && gap >= 2 && gap < 3); A('t1 dog gap3+', n === 1 && isDog && gap >= 3);
        A('t1 fav (gap3+)', n === 1 && isFav);
        // the sources disagreeing: our side vs theirs
        A('disagree: ours', !agree); A('disagree: sources side', !agree && !!srcSide, srcSide);
        const sgap = Math.abs(g.trm + L);
        A('disagree, src 2+ off: sources', !agree && sgap >= 2, srcSide); A('disagree, src 2+ off: ours', !agree && sgap >= 2);
        A('disagree, dog ours', !agree && isDog); A('disagree, fav ours', !agree && isFav);
        // a stricter 1 star: skip 20+ dogs and dogs under 1 point off
        A('t1 rule B (no 20+, gap1+)', n === 1 && !(isDog && (absL >= 20 || gap < 1)));
      }
    }
    return Object.entries(res).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}: ${fmt(v)}`).join('\n');
  };
  // College basketball totals by exclusive gap
  BX.selfTot = (seasons = [2026, 2027], win = 'dec+') => {
    const res = {};
    const add = (k, side, g, T) => { const r = side * (g.hs + g.as - T); if (!r) return; const o = res[k] || (res[k] = { w: 0, l: 0 }); r > 0 ? o.w++ : o.l++; };
    for (const s of seasons) for (const g of BX.G[s] || []) {
      if (g.ovt == null || !inWin(g, win)) continue;
      for (const ln of ['tO', 'tC']) {
        const T = g[ln]; if (T == null) continue;
        const tag = ln === 'tO' ? 'O' : 'C', x = g.ovt - T, side = sg(x); if (!side) continue;
        const gap = Math.abs(x), b = gap < 2 ? 'a <2' : gap < 3 ? 'b 2-3' : gap < 4 ? 'c 3-4' : gap < 6 ? 'd 4-6' : 'e 6+';
        add(`${tag} ${b}`, side, g, T); add(`${tag} ${b} ${side > 0 ? 'over' : 'under'}`, side, g, T);
      }
    }
    return Object.entries(res).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}: ${fmt(v)}`).join('\n');
  };
})();
(function () {
  const sg = Math.sign, NB = window.NB;
  const fmt = o => `${o.w}-${o.l} ${o.w + o.l ? (100 * o.w / (o.w + o.l)).toFixed(1) : '-'}%`;
  // NBA sides: the luck fade at the open and the close, split by underdog / favorite
  NB.self = (seasons = [2026, 2027], from = '11-15') => {
    const res = {}, add = (k, side, g, L) => { const r = side * (g.hs - g.as + L); if (!r) return; const x = res[k] || (res[k] = { w: 0, l: 0 }); r > 0 ? x.w++ : x.l++; };
    for (const s of seasons) for (const g of NB.G[s] || []) {
      const md = g.et.slice(5); if (!(md >= from || md < '08-01') || g.ov == null || g.pm == null) continue;
      for (const ln of ['spO', 'spC']) {
        const L = g[ln]; if (L == null) continue;
        const tag = ln === 'spO' ? 'O' : 'C', side = sg(g.ov + L); if (!side) continue;
        const lg = g.ov - g.pm, fade = Math.abs(lg) >= 1.5 ? sg(lg) : 0, dogSide = sg(L);
        const A = (k, c, sd = side) => { if (c) add(`${tag} ${s} ${k}`, sd, g, L); };
        A('rating side', true); A('rating 2+ off', Math.abs(g.ov + L) >= 2);
        A('luck fade', !!fade, fade); A('luck fade on dog', !!fade && fade === dogSide, fade); A('luck fade on fav', !!fade && fade === -dogSide, fade);
      }
    }
    return Object.entries(res).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}: ${fmt(v)}`).join('\n');
  };
})();
'self ready';
