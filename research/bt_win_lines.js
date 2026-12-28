// The last pieces of the 6.0 winner study (Dec 28, 2026). Load after bt_win.js, bt_win_nba.js and
// bt_win_nhl.js, on the Overlay origin's robots.txt, with the sport harnesses' games in place.
//  1. NH.absent: what each hockey team is missing. A skater who has played for the team this season and
//     isn't in tonight's box counts for his scoring over a depth player (0.28 goals a point per game),
//     by the share of the team's games he has played; anyone gone 40+ games no longer counts. Sets
//     g.abs, away minus home, on every game of NH.G. It was worth 1.14 a goal in the winner model.
//  2. sideRows / totRows / CV: do our numbers beat the spread or the total? Rows are one bet a game at
//     the opening (spO, tO) or closing (spC, tC) line, pushes left out; CV fits each season on the
//     others and shows how often a chance of 50-52%, 52-54% ... came through.
// Results are in NOTES_6.0.md: early, college basketball spreads scored 55+ won 300 of 506 and totals
// 357 of 622, and NBA totals 84 of 147; against closing lines everything is about even. The NBA spread
// chance as shipped (nba.js spreadZ), at the opening line: 724-611 over every 2025-26 and 2026-27 game,
// 27-23 when it said 55 or more.
(function () {
  const WX = window.WX, NH = window.NH;
  window.clip = (x, c) => Math.max(-c, Math.min(c, x));
  NH.absent = (seasons, o = { K: 500, carry: 0.6 }) => {
    const st = new Map();
    for (const s of seasons) {
      for (const p of st.values()) { p.v *= o.carry; p.m *= o.carry; p.t = null; }
      const reg = new Map(), games = NH.G[s].filter(g => g.Ph).sort((x, y) => (x.et < y.et ? -1 : 1)), lg = { D: [0.6, 60], F: [1.7, 60] };
      for (const d of [...new Set(games.map(g => g.et))]) {
        const G = games.filter(g => g.et === d);
        const val = p => { const k = p.pos === 'D' ? 'D' : 'F', a = lg[k][0] / lg[k][1], r = (p.v + o.K * a * 0.85) / (p.m + o.K); return Math.max(0, r - a * 0.7) * p.e; };
        for (const g of G) {
          const side = (t, P) => {
            const on = new Set(P.map(x => x.id)); let z = 0;
            for (const [id, q] of reg.get(t) || []) { const p = st.get(id); if (!p || p.t !== t || on.has(id) || q.n < 5) continue; const gone = q.tg - q.last; z += 0.28 * val(p) * Math.min(1, q.n / Math.max(5, q.tg)) * (gone > 40 ? 0 : 1); }
            return z;
          };
          g.abs = side(g.a, g.Pa) - side(g.h, g.Ph);
        }
        for (const g of G) for (const [t, P] of [[g.h, g.Ph], [g.a, g.Pa]]) {
          let R = reg.get(t); if (!R) reg.set(t, R = new Map());
          for (const q of R.values()) q.tg++;
          for (const x of P) {
            if (x.pos === 'G') continue;
            let p = st.get(x.id); if (!p) st.set(x.id, p = { v: 0, m: 0, e: x.m, pos: x.pos });
            p.v += x.g + x.a; p.m += x.m; p.e = 0.85 * p.e + 0.15 * x.m; p.t = t; p.pos = x.pos;
            let q = R.get(x.id); if (!q) R.set(x.id, q = { n: 0, tg: 1, last: 0 });
            q.n++; q.last = q.tg;
            const k = x.pos === 'D' ? 'D' : 'F'; lg[k][0] += x.g + x.a; lg[k][1] += x.m;
          }
        }
      }
    }
  };
  // G: {season: games}; ln: 'spO' | 'spC' (home spread) or 'tO' | 'tC'; get(g): our margin or total.
  window.sideRows = (G, seasons, ln, get, ok = () => true) => seasons.flatMap(s => (G[s] || []).filter(g => g[ln] != null && ok(g) && g.hs - g.as + g[ln] !== 0 && get(g) != null).map(g => ({ s, d: g.et, g, L: g[ln], v: get(g), y: g.hs - g.as + g[ln] > 0 ? 1 : 0 })));
  window.totRows = (G, seasons, ln, get, ok = () => true) => seasons.flatMap(s => (G[s] || []).filter(g => g[ln] != null && ok(g) && g.hs + g.as - g[ln] !== 0 && get(g) != null).map(g => ({ s, d: g.et, g, L: g[ln], v: get(g), y: g.hs + g.as - g[ln] > 0 ? 1 : 0 })));
  // sets: {name: row => [inputs]}, e.g. { gap: r => [clip(r.v + r.L, 8) / 10] } for spreads.
  window.CV = (rowsF, sets, name) => {
    const o = [];
    for (const [k, x] of Object.entries(sets)) {
      const D = rowsF.map(r => ({ ...r, X: x(r) })).filter(r => r.X && r.X.every(Number.isFinite)), seas = [...new Set(D.map(r => r.s))], P = [], bs = [];
      for (const s of seas) {
        const tr = D.filter(r => r.s !== s), te = D.filter(r => r.s === s); if (tr.length < 100) continue;
        const b = WX.fit(tr.map(r => r.X), tr.map(r => r.y), 2); bs.push(b.map(v => v.toFixed(2)).join('/'));
        for (const r of te) P.push({ p: WX.p(b, r.X), y: r.y });
      }
      const r = WX.score(P);
      const B = [[.5, .52], [.52, .54], [.54, .56], [.56, .58], [.58, 1]].map(([a, z]) => { const q = P.filter(v => { const c = Math.max(v.p, 1 - v.p); return c >= a && c < z; }), w = q.filter(v => (v.p >= .5) === !!v.y).length; return q.length ? `${Math.round(100 * a)}+ ${w}/${q.length} ${(100 * w / q.length).toFixed(0)}` : ''; }).filter(Boolean).join(' ');
      o.push(`${name} ${k}: n${r.n} ${(100 * r.acc).toFixed(1)}% ll ${r.ll.toFixed(4)} | ${B} | w ${bs.join(' , ')}`);
    }
    return o.join('\n');
  };
})();
'lines ready';
