// NBA winner model (Dec 28, 2026): player stats from Sleeper's game logs. Each team is its players'
// value for the minutes they'd play tonight, plus what's left of its margins once the players on the
// floor are taken out. Load after bt_win.js and bt_nba.js.
(function () {
  const W = window.WX, NB = window.NB;
  const LUCK = { a3: 1, aft: 1, k3: 500, kft: 200 };
  NB.S = NB.S || {};
  NB.join = s => { const M = NB.S[s].map; let n = 0; for (const g of NB.G[s]) { const h = M.get(`${g.et}|${W.slt('nba', g.ha)}`), a = M.get(`${g.et}|${W.slt('nba', g.aa)}`); if (h && a && h.P.length >= 7 && a.P.length >= 7) { g.Ph = h.P; g.Pa = a.P; n++; } } return n; };
  // days since each side's last game
  NB.rest = s => { const L = new Map(); for (const g of NB.G[s].slice().sort((x, y) => (x.et < y.et ? -1 : 1))) { const d = t => { const p = L.get(t); return p ? Math.min(5, (Date.parse(g.et) - Date.parse(p)) / 864e5) : 5; }; g.rh = d(g.h); g.ra = d(g.a); L.set(g.h, g.et); L.set(g.a, g.et); } };
  NB.O = { c: 0.3, e: 0, K: 300, Kpm: 1500, avg: 0.36, rep: 0.28, fill: 0.25, carry: 0.4, keep: 0.5, last: 10, floor: 8 };
  NB.players = (seasons, opt = {}) => {
    const o = { ...NB.O, ...opt }, R = { hca: 2.2, k: opt.k || 6, tau: opt.tau || 40, floor: 0.3 };
    let st = new Map(), prevR = new Map();
    for (const s of seasons) {
      const games = NB.G[s].filter(g => g.Ph), dates = [...new Set(games.map(g => g.et))].sort();
      for (const p of st.values()) { p.gs *= o.carry; p.m *= o.carry; p.pr *= o.carry; p.L = p.L.slice(-5); }
      const prior = new Map([...prevR].map(([t, v]) => [t, v * o.keep]));
      const V = new Map(), val = id => { let v = V.get(id); if (v === undefined) { const p = st.get(id) || { gs: 0, m: 0, pr: 0 }; v = o.c * 48 * ((p.gs + o.K * o.rep) / (p.m + o.K) - o.avg) + o.e * 48 * p.pr / (p.m + o.Kpm); V.set(id, v); } return v; };
      const TT = P => { let t = 0; for (const x of P) t += val(x.id) * x.m / 48; return t; };
      const tonight = P => { let E = 0; const L = []; for (const x of P) { const p = st.get(x.id); if (!p || !p.L.length) continue; const r = p.L.slice(-o.last), e = r.reduce((a, b) => a + b, 0) / r.length; if (e < o.floor) continue; L.push([x.id, e]); E += e; } const f = E > 240 ? 240 / E : Math.min(1.2, 240 / (E || 1)); let t = 0, used = 0; for (const [id, e] of L) { const m = Math.min(40, e * f); t += val(id) * m / 48; used += m; } return t + o.c * 48 * (o.fill - o.avg) * Math.max(0, 240 - used) / 48; };
      const solve = asOf => { const lf = NB.luck(games, asOf || '2099-01-01', LUCK); return NB.solve(games, asOf, { ...R, prior }, g => { const [ph, pa] = lf(g); return [ph - TT(g.Ph), pa - TT(g.Pa)]; }); };
      for (const d of dates) {
        V.clear(); const r = solve(d), G = games.filter(g => g.et === d);
        for (const g of G) { g.tr = (r.get(g.h) || 0) - (r.get(g.a) || 0); g.th = tonight(g.Ph); g.ta = tonight(g.Pa); g.pl = g.th - g.ta; }
        for (const g of G) for (const [P, mg] of [[g.Ph, g.hs - g.as], [g.Pa, g.as - g.hs]]) for (const x of P) { let p = st.get(x.id); if (!p) st.set(x.id, p = { gs: 0, m: 0, pr: 0, L: [] }); p.gs += x.gs; p.m += x.m; p.pr += x.pm - mg * x.m / 48; p.L.push(x.m); if (p.L.length > 20) p.L.shift(); }
      }
      V.clear(); prevR = solve(null);
    }
  };
  const hm = g => (g.neutral ? 0 : 1), b2b = g => (g.ra === 1 ? 1 : 0) - (g.rh === 1 ? 1 : 0);
  NB.SETS = {
    'team rating (5.4)': g => (g.ov == null ? null : [g.ov / 10, hm(g)]),
    'team + players, one number': g => (g.pl == null ? null : [(g.tr + g.pl) / 10, hm(g)]),
    'team, players apart': g => (g.pl == null ? null : [g.tr / 10, g.pl / 10, hm(g)]),
    'team, players, back-to-back': g => (g.pl == null ? null : [g.tr / 10, g.pl / 10, hm(g), b2b(g)]),
  };
  NB.price = g => W.mk(g.mh1, g.ma1);
  // same games for every version: a team rating, player lines, after the first two weeks
  NB.win = (tests = [2026, 2027], fit = [2024, 2025, 2026, 2027], sets = NB.SETS) => {
    const ok = g => g.ov != null && g.pl != null && (g.et.slice(5) >= '11-05' || g.et.slice(5) < '08-01');
    const rows = W.rows(NB.G, fit, ok), out = {};
    for (const [k, x] of Object.entries(sets)) out[k] = W.walk(rows, x, tests);
    return out;
  };
})();
'nba players ready';
