// NCAAB 8.1 (Dec 30, 2026): the live model's own formulas replayed on 2025-26 and 2026-27, to see why 8.0 started
// 8-15. Results are in NOTES_6.0.md. Run it on the Overlay origin's robots.txt after bt_box.js, with bt_box.js's
// games.push given two more groups of fields from the same scoreboard event: the moneylines (mhO, maO, mhC, maC:
// home and away, open and close) and rkh, rka, post, tv as in bt_win.js's XT. NC.go() loads both seasons (about a
// minute), then:
//   NC.rows(); NC.cut('sp', r => size)   spread picks scored 55+ at the opening line, cut by anything ('to': totals)
//   NC.win(r => band, r => ok)           winners by band: how many were right, what the scores said, the return
//   NC.table(0.015)                      the How picks work table, with that much off the winner's score
window.NC = { st: 'idle' };
(function (NC) {
  NC.go = async () => {
    try {
      NC.st = 'logs'; const [a, b, c] = await Promise.all([2025, 2026, 2027].map(BX.logs)); BX.L = { 2025: a, 2026: b, 2027: c };
      NC.st = 'games'; BX.G = { 2026: await BX.games('2025-11-03', '2026-04-07'), 2027: await BX.games('2026-11-02', '2026-12-29') };
      NC.st = 'attach'; await new Promise(r => setTimeout(r, 50)); const v = { a3: 0.5, aft: 0.5, k3: 250, kft: 100 };
      NC.n = [BX.attach(2026, v)]; await new Promise(r => setTimeout(r, 50)); NC.n.push(BX.attach(2027, v));
      NC.st = 'tr'; NC.t = [await BX.loadTR(2026), await BX.loadTR(2027)]; NC.st = 'done';
    } catch (e) { NC.st = 'error ' + String(e && e.stack || e).slice(0, 300); }
  };
  const sg = z => 1 / (1 + Math.exp(-z)), lo = p => Math.log(p / (1 - p)), clip = (x, c) => Math.max(-c, Math.min(c, x));
  const imp = am => (am > 0 ? 100 / (am + 100) : -am / (-am + 100)), pay = am => (am > 0 ? am / 100 : 100 / -am);
  // the 8.0 model on one game: our margin and total, the final chance, the spread and total scores at the opening line
  NC.row = g => {
    if (g.ov == null) return null; const home = g.neutral ? 0 : 1;
    const z = g.trm != null ? 0.0664 * g.ov + 0.0992 * g.trm - 0.0487 * home : 0.1734 * g.ov - 0.0919 * home, m = 6.611 * z;
    const r = { g, m, res: g.hs - g.as, tot: g.hs + g.as, s: g.et >= '2026-08' ? 2027 : 2026, md: g.et.slice(5) };
    const fair = (h, a) => (h && a ? imp(h) / (imp(h) + imp(a)) : null), f = fair(g.mhC, g.maC) ?? fair(g.mhO, g.maO);
    r.p = f == null ? sg(z) : sg(0.6 * z + 0.4 * lo(Math.min(0.995, Math.max(0.005, f)))); r.f = f; r.ours = sg(z);
    const h = r.p >= 0.5; r.wp = h ? r.p : 1 - r.p; r.wok = h === r.res > 0; r.price = h ? (g.mhC ?? g.mhO) : (g.maC ?? g.maO);
    if (g.spO != null) { const gap = m + g.spO, q = sg(0.641 * clip(gap, 8) / 10), hm = gap >= 0; r.sp = { gap, c: hm ? q : 1 - q, dog: hm ? g.spO > 0 : g.spO < 0, L: Math.abs(g.spO), y: Math.sign((hm ? 1 : -1) * (r.res + g.spO)), yc: g.spC == null ? null : Math.sign((hm ? 1 : -1) * (r.res + g.spC)), mv: g.spC == null ? null : (hm ? 1 : -1) * (g.spO - g.spC) }; }
    if (g.tO != null && g.ovt != null) { const gap = g.ovt - g.tO, q = sg(0.4 * clip(gap, 8) / 10), ov = gap >= 0; r.to = { gap, c: ov ? q : 1 - q, over: ov, y: Math.sign((ov ? 1 : -1) * (r.tot - g.tO)), mv: g.tC == null ? null : (ov ? 1 : -1) * (g.tC - g.tO), L: g.spO == null ? null : Math.abs(g.spO) }; }
    return r;
  };
  NC.rows = () => (NC.R = [2026, 2027].flatMap(s => BX.G[s].map(NC.row).filter(Boolean)));
  const rec = (xs, k = 'y') => { let w = 0, l = 0; for (const x of xs) { if (x[k] > 0) w++; else if (x[k] < 0) l++; } return `${w}-${l} ${w + l ? (100 * w / (w + l)).toFixed(1) : '-'}%`; };
  NC.rec = rec;
  // spread or total picks scored 55+ (rounded, as on the site) at the opening line, cut by `by(row)`
  NC.cut = (k, by, ok = () => true) => { const B = new Map(); for (const r of NC.R) { const x = r[k]; if (!x || Math.round(100 * x.c) < 55 || !ok(r)) continue; const b = by(r); if (b == null) continue; if (!B.has(b)) B.set(b, []); B.get(b).push(x); } return [...B].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([b, X]) => `${b}: ${rec(X)}${k === 'sp' ? ` (close ${rec(X, 'yc')})` : ''}`).join(' | '); };
  // winners the site counts: scored 60+, priced -400 or better
  NC.win = (by, ok = () => true) => { const B = new Map(); for (const r of NC.R) { if (r.price == null || !ok(r)) continue; const b = by(r); if (b == null) continue; const o = B.get(b) || { n: 0, w: 0, u: 0, s: 0 }; o.n++; o.s += r.wp; if (r.wok) { o.w++; o.u += pay(r.price); } else o.u--; B.set(b, o); } return [...B].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([b, o]) => `${b}: ${o.w}/${o.n} ${(100 * o.w / o.n).toFixed(1)}% said ${(100 * o.s / o.n).toFixed(1)} roi ${(100 * o.u / o.n).toFixed(1)}%`).join(' | '); };
})(window.NC);
(function (NC) {
  const COL = ['ESPN', 'ESPN2', 'ABC', 'CBS', 'FOX', 'Fox', 'NBC', 'FS1', 'TNT', 'TBS', 'truTV'];
  NC.big = g => g.post || g.tv.some(x => COL.includes(x)) || !!(g.rkh && g.rka) || (!!(g.rkh || g.rka) && (g.spC ?? g.spO) != null && Math.abs(g.spC ?? g.spO) <= 10);
  const cl = (x, a, b) => Math.max(a, Math.min(b, x));
  NC.trim = (f, t = 0.015) => f - t * cl((0.9 - f) / 0.1, 0, 1) * cl((f - 0.5) / 0.03, 0, 1);
  const pay = am => (am > 0 ? am / 100 : 100 / -am);
  NC.table = (t, ok = () => true) => { const T = { all: [0, 0], big: [0, 0], hi: [0, 0], counted: [0, 0], units: 0, said: 0, bigc: [0, 0] }; for (const r of NC.R) { if (r.f == null || !ok(r)) continue; const p = t ? NC.trim(r.wp, t) : r.wp, c = Math.round(100 * p), b = NC.big(r.g), add = k => { T[k][1]++; if (r.wok) T[k][0]++; }; add('all'); if (b) add('big'); if (c >= 60) add('hi'); if (r.price != null && r.price >= -400 && (b || c >= 60)) { add('counted'); T.said += p; T.units += r.wok ? pay(r.price) : -1; } } return Object.entries(T).filter(([, v]) => Array.isArray(v)).map(([k, v]) => `${k} ${v[0]}/${v[1]} ${(100 * v[0] / (v[1] || 1)).toFixed(1)}`).join(', ') + `, counted said ${(100 * T.said / T.counted[1]).toFixed(1)} roi ${(100 * T.units / T.counted[1]).toFixed(1)}`; };
})(window.NC);
NC.go();
