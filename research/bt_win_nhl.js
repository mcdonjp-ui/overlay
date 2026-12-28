// NHL winner model (Dec 28, 2026): player stats from Sleeper's game logs plus tonight's goalies. Each
// team is its skaters' scoring for the ice time they'd get, what's left of its luck-free margins, and
// its starting goalie. Load after bt_win.js, bt_nhl.js and bt_fix.js (goalies).
(function () {
  const W = window.WX, NH = window.NH;
  const LUCK = { a: 1, ksh: 3000, ksv: 3000 };
  NH.S = NH.S || {};
  NH.join = s => { const M = NH.S[s].map; let n = 0; for (const g of NH.G[s]) { const h = M.get(`${g.et}|${W.slt('nhl', g.ha)}`), a = M.get(`${g.et}|${W.slt('nhl', g.aa)}`); if (h && a && h.P.length >= 14 && a.P.length >= 14) { g.Ph = h.P; g.Pa = a.P; n++; } } return n; };
  NH.rest = s => { const L = new Map(); for (const g of NH.G[s].slice().sort((x, y) => (x.et < y.et ? -1 : 1))) { const d = t => { const p = L.get(t); return p ? Math.min(5, (Date.parse(g.et) - Date.parse(p)) / 864e5) : 5; }; g.rh = d(g.h); g.ra = d(g.a); L.set(g.h, g.et); L.set(g.a, g.et); } };
  NH.O = { cg: 0.5, ca: 0.25, cs: 0.03, cpm: 0.15, K: 400, carry: 0.6, keep: 0.5, last: 10 };
  // a skater's value per 60 minutes over his position's average: goals, assists, shots, plus-minus
  NH.players = (seasons, opt = {}) => {
    const o = { ...NH.O, ...opt }, R = { hca: 0.1, k: opt.k || 8, tau: opt.tau || 45, floor: 0.3 };
    const st = new Map(); let prevR = new Map(), lg = { D: { m: 1, v: 0 }, F: { m: 1, v: 0 } };
    const raw = x => o.cg * x.g + o.ca * x.a + o.cs * x.sog;
    for (const s of seasons) {
      const games = NH.G[s].filter(g => g.Ph), dates = [...new Set(games.map(g => g.et))].sort();
      for (const p of st.values()) { p.v *= o.carry; p.m *= o.carry; p.pr *= o.carry; p.L = p.L.slice(-5); }
      const prior = new Map([...prevR].map(([t, v]) => [t, v * o.keep]));
      const V = new Map(), val = (id, pos) => { let v = V.get(id); if (v === undefined) { const p = st.get(id) || { v: 0, m: 0, pr: 0 }, k = pos === 'D' ? 'D' : 'F', a = lg[k].v / lg[k].m; v = 60 * ((p.v + o.K * a * 0.85) / (p.m + o.K) - a) + o.cpm * 60 * p.pr / (p.m + 1500); V.set(id, v); } return v; };
      const TT = P => { let t = 0; for (const x of P) if (x.pos !== 'G') t += val(x.id, x.pos) * x.m / 60; return t; };
      const tonight = P => { let E = 0; const L = []; for (const x of P) { if (x.pos === 'G') continue; const p = st.get(x.id), r = p ? p.L.slice(-o.last) : [], e = r.length ? r.reduce((a, b) => a + b, 0) / r.length : 9; L.push([x, e]); E += e; } const f = 298 / (E || 1); let t = 0; for (const [x, e] of L) t += val(x.id, x.pos) * e * f / 60; return t; };
      const solve = asOf => { const lf = NH.luck(games, asOf || '2099-01-01', LUCK); return NH.solve(games, asOf, { ...R, prior }, g => { const [ph, pa] = lf(g); return [ph - TT(g.Ph), pa - TT(g.Pa)]; }); };
      for (const d of dates) {
        V.clear(); const r = solve(d), G = games.filter(g => g.et === d);
        for (const g of G) { g.tr = (r.get(g.h) || 0) - (r.get(g.a) || 0); g.pl = tonight(g.Ph) - tonight(g.Pa); }
        for (const g of G) for (const [P, mg] of [[g.Ph, g.hs - g.as], [g.Pa, g.as - g.hs]]) for (const x of P) { if (x.pos === 'G') continue; let p = st.get(x.id); if (!p) st.set(x.id, p = { v: 0, m: 0, pr: 0, L: [] }); const v = raw(x), k = x.pos === 'D' ? 'D' : 'F'; p.v += v; p.m += x.m; p.pr += x.pm - mg * x.m / 60; p.L.push(x.m); if (p.L.length > 20) p.L.shift(); lg[k].v += v; lg[k].m += x.m; }
      }
      V.clear(); prevR = solve(null);
    }
  };
  const hm = g => (g.neutral ? 0 : 1), b2b = g => (g.ra === 1 ? 1 : 0) - (g.rh === 1 ? 1 : 0);
  NH.SETS = {
    'team rating (4.0)': g => (g.ov == null ? null : [g.ov, hm(g)]),
    'team + goalies (4.2)': g => (g.ov == null ? null : [g.ov, g.gadj || 0, hm(g)]),
    'team, players': g => (g.pl == null ? null : [g.tr, g.pl, hm(g)]),
    'team, players, goalies': g => (g.pl == null ? null : [g.tr, g.pl, g.gadj || 0, hm(g)]),
    'team, players, goalies, back-to-back': g => (g.pl == null ? null : [g.tr, g.pl, g.gadj || 0, hm(g), b2b(g)]),
    'team, goalies, back-to-back': g => (g.ov == null ? null : [g.ov, g.gadj || 0, hm(g), b2b(g)]),
  };
  NH.price = g => W.mk(g.mlhC, g.mlaC);
  NH.win = (tests = [2025, 2026, 2027], fit = [2024, 2025, 2026, 2027], sets = NH.SETS) => {
    const ok = g => g.ov != null && g.tr != null && g.pl != null && (g.et.slice(5) >= '10-25' || g.et.slice(5) < '08-01');
    const rows = W.rows(NH.G, fit, ok), out = {};
    for (const [k, x] of Object.entries(sets)) out[k] = W.walk(rows, x, tests);
    return out;
  };
})();
'nhl players ready';
