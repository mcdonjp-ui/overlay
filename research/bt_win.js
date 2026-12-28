// Winner study (Dec 28, 2026): for every sport, who wins and how sure can we be? Run on the Overlay
// origin's robots.txt with the sport harnesses (each game push patched with window.XT: moneylines,
// ranks, national TV). bt_nfl_win.mjs is the NFL's (Node, 20 seasons).
(function () {
  const W = window.WX = window.WX || {};
  const Q = String.fromCharCode(63);
  const num = v => { const s = String(v ?? '').trim(); if (/^even$/i.test(s)) return 100; const x = parseFloat(s.replace(/^\+/, '')); return Number.isFinite(x) ? x : null; };
  window.XT = (e, h, a) => { const ml = (e.odds || {}).moneyline || {}, q = (s, k) => num(ml[s] && ml[s][k] && ml[s][k].odds);
    return { tO: num(((e.odds || {}).total || {}).over && e.odds.total.over.open && String(e.odds.total.over.open.line || '').replace(/^[ou]/i, '')), tC: num(((e.odds || {}).total || {}).over && e.odds.total.over.close && String(e.odds.total.over.close.line || '').replace(/^[ou]/i, '')) ?? num((e.odds || {}).overUnder), mh0: q('home', 'open'), ma0: q('away', 'open'), mh1: q('home', 'close'), ma1: q('away', 'close'), rkh: +h.rank || 0, rka: +a.rank || 0, post: String(e.seasonType) === '3', tv: (e.broadcasts || []).filter(b => b.isNational).map(b => b.shortName || b.name || '') }; };
  const COL = ['ESPN', 'ESPN2', 'ABC', 'CBS', 'FOX', 'Fox', 'NBC', 'FS1', 'TNT', 'TBS', 'truTV'];
  const TV = { nba: ['ESPN', 'ABC', 'NBC', 'Peacock', 'Prime Video', 'NBA TV', 'TNT'], nhl: ['ESPN', 'ABC', 'TNT', 'TBS', 'truTV'], ncaab: COL, ncaaf: COL };
  W.major = (lk, g) => { if (lk === 'nfl' || g.post) return true; if ((g.tv || []).some(x => TV[lk].includes(x))) return true; if (lk === 'ncaab' || lk === 'ncaaf') { const sp = g.spC ?? g.spO; return !!(g.rkh && g.rka) || (!!(g.rkh || g.rka) && sp != null && Math.abs(sp) <= 10); } return false; };
  const sig = z => 1 / (1 + Math.exp(-z)), lo = p => Math.log(p / (1 - p));
  W.sig = sig; W.lo = lo;
  const imp = am => (am > 0 ? 100 / (am + 100) : -am / (-am + 100)), dec = am => (am > 0 ? 1 + am / 100 : 1 + 100 / -am);
  W.dec = dec; W.imp = imp;
  W.mk = (h, a) => (h == null || a == null || !h || !a ? null : imp(h) / (imp(h) + imp(a)));
  // Newton's method logistic regression, no intercept (inputs are home minus away; add a home flag)
  W.fit = (X, y, lam = 1e-3, wt) => {
    const k = X[0].length; let b = new Array(k).fill(0);
    for (let it = 0; it < 25; it++) {
      const H = Array.from({ length: k }, () => new Array(k + 1).fill(0));
      for (let n = 0; n < X.length; n++) { const x = X[n]; let z = 0; for (let i = 0; i < k; i++) z += x[i] * b[i]; const p = sig(z), q = p * (1 - p), w = wt ? wt[n] : 1; for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) H[i][j] += w * q * x[i] * x[j]; H[i][k] += w * (y[n] - p) * x[i]; } }
      for (let i = 0; i < k; i++) { H[i][i] += lam; H[i][k] -= lam * b[i]; }
      for (let i = 0; i < k; i++) { let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(H[r][i]) > Math.abs(H[p][i])) p = r; [H[i], H[p]] = [H[p], H[i]]; for (let r = 0; r < k; r++) if (r !== i) { const f = H[r][i] / H[i][i]; for (let c = i; c <= k; c++) H[r][c] -= f * H[i][c]; } }
      const d = H.map((r, i) => r[k] / r[i]); b = b.map((v, i) => v + d[i]); if (Math.max(...d.map(Math.abs)) < 1e-7) break;
    }
    return b;
  };
  W.p = (b, x) => { let z = 0; for (let i = 0; i < b.length; i++) z += b[i] * x[i]; return sig(z); };
  const RNG = [[.5, .55], [.55, .6], [.6, .65], [.65, .7], [.7, .8], [.8, 1.01]];
  W.score = P => { let ll = 0, ok = 0; const B = RNG.map(r => ({ r, n: 0, w: 0, s: 0 })); for (const { p, y } of P) { const q = Math.min(.999, Math.max(.001, p)); ll -= y ? Math.log(q) : Math.log(1 - q); const c = Math.max(q, 1 - q), win = (q >= .5) === !!y; if (win) ok++; const b = B.find(x => c >= x.r[0] && c < x.r[1]); b.n++; b.s += c; if (win) b.w++; } return { n: P.length, acc: ok / P.length, ll: ll / P.length, b: B.filter(x => x.n).map(x => `${Math.round(100 * x.r[0])}s ${x.w}/${x.n}=${(100 * x.w / x.n).toFixed(0)}(${(100 * x.s / x.n).toFixed(0)})`).join(' ') }; };
  W.line = (k, P) => { if (!P.length) return `${k}: none`; const r = W.score(P); return `${k}: n${r.n} ${(100 * r.acc).toFixed(1)}% ll ${r.ll.toFixed(4)}`; };
  W.roi = (P, when = 1, f = () => true) => { let u = 0, n = 0; for (const { g, p, y } of P) { const h = g['mh' + when], a = g['ma' + when]; if (!h || !a || !f(g, p)) continue; n++; const hm = p >= .5; u += hm === !!y ? dec(hm ? h : a) - 1 : -1; } return n ? `${n} bets ${(100 * u / n).toFixed(1)}%` : 'no prices'; };
  // walk-forward: each test season from the seasons before it, plus its own games before the month
  W.walk = (rows, x, tests, lam = 1e-3) => { const out = []; for (const s of tests) { const T = rows.filter(r => r.s === s), months = [...new Set(T.map(r => r.d.slice(0, 7)))].sort(); for (const m of months) { const tr = rows.filter(r => (r.s < s || (r.s === s && r.d < m + '-01')) && x(r.g) != null); if (tr.length < 200) continue; const b = W.fit(tr.map(r => x(r.g)), tr.map(r => r.y), lam); for (const r of T) if (r.d.slice(0, 7) === m) { const v = x(r.g); if (v != null) out.push({ g: r.g, y: r.y, p: W.p(b, v), b, s }); } } } return out; };
  W.rows = (G, seasons, ok = () => true) => seasons.flatMap(s => (G[s] || []).filter(g => g.hs !== g.as && ok(g)).map(g => ({ s, d: g.et, g, y: g.hs > g.as ? 1 : 0 })));
  W.blend = (A, get, w) => A.map(r => { const m = get(r.g); return m == null ? r : { ...r, p: sig(w * lo(Math.min(.995, Math.max(.005, r.p))) + (1 - w) * lo(Math.min(.995, Math.max(.005, m)))) }; });

  // ---- Sleeper's weekly player files: every player's line in every game ({date|team -> players})
  const SLT = { nba: { GS: 'GSW', NO: 'NOP', NY: 'NYK', SA: 'SAS', UTAH: 'UTA', WSH: 'WAS' }, nhl: { UTAH: 'UTA' } };
  W.slt = (lk, ab) => SLT[lk][ab] || ab;
  W.sleeper = async (lk, yr, weeks) => {
    const out = new Map(); let i = 1, bad = 0;
    const one = async () => { while (i <= weeks) { const wk = i++; let L = null; for (let t = 0; t < 3 && !L; t++) { try { L = await (await fetch(`https://api.sleeper.com/stats/${lk}/${yr}/${wk}${Q}season_type=regular`, { credentials: 'omit' })).json(); } catch (e) { await new Promise(r => setTimeout(r, 500)); } } if (!Array.isArray(L)) { bad++; continue; }
      for (const x of L) { if (!x || !x.stats || !x.team || !x.date) continue; const k = `${x.date}|${x.team}`; let a = out.get(k); if (!a) out.set(k, a = { opp: x.opponent, P: [], T: null }); const s = x.stats, pos = x.player && x.player.position; if (pos === 'TEAM') { a.T = s; continue; }
        if (lk === 'nba') { if (s.sp > 0) a.P.push({ id: x.player_id, pos, m: s.sp / 60, gs: (s.pts || 0) + 0.4 * (s.fgm || 0) - 0.7 * (s.fga || 0) - 0.4 * ((s.fta || 0) - (s.ftm || 0)) + 0.7 * (s.oreb || 0) + 0.3 * (s.dreb || 0) + (s.stl || 0) + 0.7 * (s.ast || 0) + 0.7 * (s.blk || 0) - 0.4 * (s.pf || 0) - (s.to || 0), pm: s.plus_minus || 0, pts: s.pts || 0 }); }
        else if (s.gp > 0) a.P.push({ id: x.player_id, pos, m: (s.seconds_on_ice_total || (s.minutes_on_ice || 0) * 60) / 60, g: s.goals || 0, a: s.assists || 0, pm: s.plus_minus || 0, sog: s.shots_on_goal || s.shots || 0, sv: s.goalie_saves, sa: s.goalie_shots_against }); } } };
    await Promise.all([one(), one(), one(), one()]);
    return { map: out, bad };
  };
})();
'win ready';
