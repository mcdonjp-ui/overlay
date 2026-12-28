// NFL winner study (Dec 28, 2026): who wins, and how sure can we be? Node, no packages; data as in
// bt_nfl_hist.mjs:  NFL_DATA=nfldata node research/bt_nfl_win.mjs
import fs from 'fs';
import { load, solve, M, parseCSV } from './bt_nfl_hist.mjs';
const D = process.env.NFL_DATA || 'nfldata';

// ---- logistic regression (Newton, small ridge), no intercept: every input is home minus away
const sig = z => 1 / (1 + Math.exp(-z));
export function fitLogit(X, y, lam = 1e-3, w = null) {
  const k = X[0].length; let b = new Array(k).fill(0);
  for (let it = 0; it < 25; it++) {
    const H = Array.from({ length: k }, () => new Array(k + 1).fill(0));
    X.forEach((x, n) => { const p = sig(x.reduce((s, v, i) => s + v * b[i], 0)), q = p * (1 - p), wt = w ? w[n] : 1; for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) H[i][j] += wt * q * x[i] * x[j]; H[i][k] += wt * (y[n] - p) * x[i]; } });
    for (let i = 0; i < k; i++) { H[i][i] += lam; H[i][k] -= lam * b[i]; }
    for (let i = 0; i < k; i++) { let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(H[r][i]) > Math.abs(H[p][i])) p = r; [H[i], H[p]] = [H[p], H[i]]; for (let r = 0; r < k; r++) if (r !== i) { const f = H[r][i] / H[i][i]; for (let c = i; c <= k; c++) H[r][c] -= f * H[i][c]; } }
    const d = H.map((r, i) => r[k] / r[i]); b = b.map((v, i) => v + d[i]); if (Math.max(...d.map(Math.abs)) < 1e-7) break;
  }
  return b;
}
export const pOf = (b, x) => sig(x.reduce((s, v, i) => s + v * b[i], 0));
export function score(P) { // [{p, y}] -> accuracy, log loss, buckets
  let ll = 0, ok = 0; const B = [[.5, .55], [.55, .6], [.6, .65], [.65, .7], [.7, .8], [.8, 1.01]].map(r => ({ r, n: 0, w: 0, s: 0 }));
  for (const { p, y } of P) { const q = Math.min(.999, Math.max(.001, p)); ll -= y ? Math.log(q) : Math.log(1 - q); const c = Math.max(q, 1 - q), win = (q >= .5) === !!y; if (win) ok++; const b = B.find(x => c >= x.r[0] && c < x.r[1]); b.n++; b.s += c; if (win) b.w++; }
  return { n: P.length, acc: ok / P.length, ll: ll / P.length, b: B.filter(x => x.n).map(x => `${Math.round(100 * x.r[0])}s ${x.w}/${x.n}=${(100 * x.w / x.n).toFixed(0)}% (said ${(100 * x.s / x.n).toFixed(0)})`).join(', ') };
}
const show = (k, r) => `${k.padEnd(26)} n${r.n} right ${(100 * r.acc).toFixed(1)}%  log loss ${r.ll.toFixed(4)}`;

// ---- quarterbacks: passing EPA a dropback of the starter, games before this one, recent ones more,
// pulled to a replacement level; in points a game against the league
export function qbValues(G, { K = 220, half = 22, rep = -0.09, scale = 20 } = {}) {
  const hist = new Map(); // qb -> [{t, epa, db}]
  let lgE = 0, lgD = 1; const byDate = G.slice().sort((x, y) => (x.date < y.date ? -1 : 1));
  const val = (q, t) => { const L = hist.get(q) || []; let e = K * rep, d = K; let n = 0; for (let i = L.length - 1; i >= 0; i--) { const w = Math.pow(0.5, n / half) * Math.pow(0.75, t.s - L[i].s); e += w * (L[i].epa); d += w * L[i].db; n++; } return e / d; };
  let i = 0;
  while (i < byDate.length) {
    let j = i; const key = `${byDate[i].s}|${byDate[i].wk}`; while (j < byDate.length && `${byDate[j].s}|${byDate[j].wk}` === key) j++;
    const lg = lgE / lgD;
    if (byDate[i].s === 2026 && !globalThis.QB26) { // each quarterback's weighted history before 2026: [EPA over the league, dropbacks]
      globalThis.QB26 = {}; globalThis.QBLG = lg.toFixed(4);
      for (const [q, L] of hist) { let e = 0, d = 0, n = 0; for (let k = L.length - 1; k >= 0; k--) { const w = Math.pow(0.5, n / half) * Math.pow(0.75, 2026 - L[k].s); e += w * L[k].epa; d += w * L[k].db; n++; } if (d >= 40 && L[L.length - 1].s >= 2024) globalThis.QB26[q] = [Math.round(e * 10) / 10, Math.round(d)]; }
    }
    for (let k = i; k < j; k++) { const g = byDate[k]; g.qh = scale * (val(g.hq, g)); g.qa = scale * (val(g.aq, g)); }
    for (let k = i; k < j; k++) { const g = byDate[k]; if (!g.played || !g.H || !g.A) continue; for (const [q, S] of [[g.hq, g.H], [g.aq, g.A]]) { if (!S.db) continue; if (!hist.has(q)) hist.set(q, []); hist.get(q).push({ s: g.s, epa: S.pepa - lg * S.db, db: S.db }); lgE += S.pepa; lgD += S.db; } }
    lgE *= 0.985; lgD *= 0.985; i = j;
  }
}

if (process.argv[1] && process.argv[1].endsWith('bt_nfl_win.mjs')) {
  const G = load(2006, 2026);
  // passing EPA and dropbacks, moneylines
  const st = new Map(); for (let s = 2006; s <= 2026; s++) for (const r of parseCSV(fs.readFileSync(`${D}/st${s}.csv`, 'utf8'))) st.set(`${r.game_id}|${r.team}`, r);
  const raw = new Map(parseCSV(fs.readFileSync(`${D}/games.csv`, 'utf8')).map(r => [r.game_id, r]));
  for (const g of G) { const r = raw.get(g.id); g.mh = +r.home_moneyline || null; g.ma = +r.away_moneyline || null; g.wday = r.weekday; g.time = r.gametime;
    for (const [S, t] of [[g.H, r.home_team], [g.A, r.away_team]]) { const x = st.get(`${g.id}|${t}`); if (S && x) { S.db = (+x.attempts || 0) + (+x.sacks_suffered || 0);
      // ANYA=1: the starter from plain passing numbers (adjusted net yards an attempt, about 0.09 EPA a yard), which Sleeper's game logs carry too
      S.pepa = process.env.ANYA ? 0.09 * ((+x.passing_yards || 0) + 20 * (+x.passing_tds || 0) - 45 * (+x.passing_interceptions || 0) - Math.abs(+x.sack_yards_lost || 0) - 5.6 * S.db) : +x.passing_epa || 0; } } }
  const opt = { k: +(process.env.K || 4), reg: +(process.env.REG || 0.5), tau: +(process.env.HALF || 12) };
  qbValues(G, { scale: +(process.env.QS || 20), K: +(process.env.QK || 220) });
  const hfaOf = s => { const p = G.filter(g => g.played && !g.neutral && g.s < s && g.s >= s - 3); return p.length ? p.reduce((a, g) => a + g.res, 0) / p.length : 2.5; };
  const F = { pm: g => g.res, ep: g => (g.H && g.A ? 0.5 * g.res + 0.5 * (g.H.epa - g.A.epa) : g.res), nq: g => (process.env.PTS ? g.res : 0.5 * g.res + 0.5 * (g.H.epa - g.A.epa)) - (g.qh - g.qa) };
  const fin = {};
  for (let s = 2006; s <= 2026; s++) {
    const hfa = hfaOf(s), S = G.filter(g => g.s === s);
    for (const [key, f] of Object.entries(F)) {
      const prior = new Map(); if (fin[key]) for (const [t, v] of fin[key]) prior.set(t, v * opt.reg);
      for (const wk of [...new Set(S.map(g => g.wk))]) {
        const past = S.filter(g => g.wk < wk && g.played && g.H && g.A), r = solve(past, { hfa, prior, k: opt.k, f, w: g => Math.pow(0.5, (wk - g.wk) / opt.tau) });
        for (const g of S) if (g.wk === wk) (g.p = g.p || {})[key] = (r.get(g.h) || 0) - (r.get(g.a) || 0);
      }
      fin[key] = solve(S.filter(g => g.played && g.H && g.A), { hfa, prior, k: opt.k, f });
      if (key === 'nq' && s === 2025) fin.nq25 = fin[key];
    }
    for (const g of S) g.hfa = hfa;
  }
  const dec = am => (am > 0 ? 1 + am / 100 : 1 + 100 / -am), imp = am => 1 / dec(am);
  const E = G.filter(g => g.played && g.res !== 0 && g.line != null && g.H && g.A && g.mh && g.ma);
  const hm = g => (g.neutral ? 0 : 1), lo = p => Math.log(p / (1 - p));
  const mk = g => { const h = imp(g.mh), a = imp(g.ma); return lo(h / (h + a)); };
  const SETS = { 'points': g => [g.p.pm / 10, hm(g)], 'points+EPA': g => [g.p.ep / 10, hm(g)], 'team + QB (one number)': g => [(g.p.nq + g.qh - g.qa) / 10, hm(g)], 'team, QB apart': g => [g.p.nq / 10, (g.qh - g.qa) / 10, hm(g)],
    'team, QB, rest': g => [g.p.nq / 10, (g.qh - g.qa) / 10, hm(g), (g.hr - g.ar) / 7], 'market (moneyline)': g => [mk(g)], 'market + ours': g => [mk(g), g.p.nq / 10, (g.qh - g.qa) / 10, hm(g)] };
  const from = +(process.env.FROM || 2012), P = {};
  for (const [k, x] of Object.entries(SETS)) {
    P[k] = [];
    for (let s = from; s <= 2026; s++) { const tr = E.filter(g => g.s < s && g.s >= s - 8), b = fitLogit(tr.map(x), tr.map(g => (g.res > 0 ? 1 : 0))); for (const g of E) if (g.s === s) P[k].push({ g, p: pOf(b, x(g)), y: g.res > 0 ? 1 : 0, b }); }
    const r = score(P[k]); console.log(show(k, r)); if (process.env.B) console.log('   ' + r.b, '\n   last weights', P[k][P[k].length - 1].b.map(v => v.toFixed(2)).join(' '));
  }
  { // our chance blended with the sportsbook's (in log-odds), by our share
    const A = P['team, QB apart'], M = P['market (moneyline)'], sh = w => A.map((a, i) => ({ g: a.g, y: a.y, p: 1 / (1 + Math.exp(-(w * lo(a.p) + (1 - w) * lo(M[i].p)))) }));
    console.log('blend with the price, our share:', [1, 0.8, 0.75, 0.6, 0.5, 0.35, 0.2, 0].map(w => { const r = score(sh(w)); return `${Math.round(100 * w)}% ${(100 * r.acc).toFixed(1)}% ${r.ll.toFixed(4)}`; }).join(' | '));
    { const F = sh(0.6), w = Z => { const k = Z.filter(r => (r.p >= .5) === !!r.y).length; return `${k}/${Z.length} ${(100 * k / Z.length).toFixed(1)}%`; }, hi = F.filter(r => Math.max(r.p, 1 - r.p) >= .6), bet = F.filter(r => (r.p >= .5 ? r.g.mh : r.g.ma) >= -400);
      const ret = Z => { let u = 0; for (const { g, p, y } of Z) u += (p >= .5) === !!y ? dec(p >= .5 ? g.mh : g.ma) - 1 : -1; return `${(100 * u / Z.length).toFixed(1)}%`; };
      console.log('60/40:', w(F), '| 60+', w(hi), '| price -400 or better', w(bet), ret(bet), '| and 60+', w(bet.filter(r => Math.max(r.p, 1 - r.p) >= .6)), ret(bet.filter(r => Math.max(r.p, 1 - r.p) >= .6)), '|', score(F).b, '| 2023-26', w(F.filter(r => r.g.s >= 2023))); }
    P.half = sh(0.5); P.q75 = sh(0.75); console.log('50/50:', score(P.half).b); console.log('75/25:', score(P.q75).b);
    // where ours and the price favor different teams: who's right?
    let us = 0, them = 0; A.forEach((a, i) => { if ((a.p >= .5) !== (M[i].p >= .5)) (a.p >= .5) === !!a.y ? us++ : them++; }); console.log('when we disagree with the favorite: we were right', us, 'the favorite', them);
  }
  { const x = SETS['team, QB apart'], b = fitLogit(E.filter(g => g.s >= 2014).map(x), E.filter(g => g.s >= 2014).map(g => (g.res > 0 ? 1 : 0))); console.log('weights 2014-26 (team/10, QB/10, home):', b.map(v => v.toFixed(3)).join(' ')); }
  if (process.env.EXPORT) { // for the site: margin per unit of log-odds, team priors and each quarterback's history at the start of 2026
    const x = SETS['team, QB apart'], b = [1.056, 2.418, 0.206], R = E.filter(g => g.s >= 2014), z = g => x(g).reduce((t, v, i) => t + v * b[i], 0);
    const k = R.reduce((t, g) => t + z(g) * g.res, 0) / R.reduce((t, g) => t + z(g) ** 2, 0); console.log('K', k.toFixed(3), 'sd', Math.sqrt(R.reduce((t, g) => t + (g.res - k * z(g)) ** 2, 0) / R.length).toFixed(2));
    console.log('PRIOR', JSON.stringify(Object.fromEntries([...fin.nq25].map(([t, v]) => [t, +(v * opt.reg).toFixed(1)]))));
    console.log('QB', JSON.stringify(globalThis.QB26)); console.log('LG', globalThis.QBLG);
    const last = G.filter(g => g.s === 2026 && g.played).slice(-6); console.log(last.map(g => `${g.a}@${g.h} ${g.aq} ${g.qa.toFixed(1)} ${g.hq} ${g.qh.toFixed(1)} nq ${g.p.nq.toFixed(1)}`).join(' | '));
  }
  const roi = (P, f = () => true) => { let u = 0, n = 0; for (const { g, p, y } of P) { if (!f(g, p)) continue; n++; const h = p >= .5, win = h === !!y; u += win ? dec(h ? g.mh : g.ma) - 1 : -1; } return `${n} picks ${(100 * u / n).toFixed(1)}% return`; };
  console.log('flat bets on our winner:', roi(P['team, QB apart']), '| market favorite:', roi(P['market (moneyline)']), '| 2023-26:', roi(P['team, QB apart'], g => g.s >= 2023));
  { // against the closing spread: margins from the same inputs, walk-forward
    const ols = (X, Y) => { const k = X[0].length, H = Array.from({ length: k }, () => new Array(k + 1).fill(0)); X.forEach((x, n) => { for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) H[i][j] += x[i] * x[j]; H[i][k] += x[i] * Y[n]; } }); for (let i = 0; i < k; i++) H[i][i] += 1e-6; for (let i = 0; i < k; i++) for (let r = 0; r < k; r++) if (r !== i) { const f = H[r][i] / H[i][i]; for (let c = i; c <= k; c++) H[r][c] -= f * H[i][c]; } return H.map((r, i) => r[k] / r[i]); };
    const x = SETS['team, QB apart'], R = []; for (let s = from; s <= 2026; s++) { const tr = E.filter(g => g.s < s && g.s >= s - 8), b = ols(tr.map(x), tr.map(g => g.res)); for (const g of E) if (g.s === s) R.push({ g, m: x(g).reduce((t, v, i) => t + v * b[i], 0) }); }
    const rm = f => Math.sqrt(R.reduce((t, r) => t + (r.g.res - f(r)) ** 2, 0) / R.length).toFixed(2);
    const cut = [0, 1, 2, 3, 4, 6, 99], rec = (Z, f) => { let w = 0, l = 0; for (const r of Z) { const c = f(r) * (r.g.res - r.g.line); if (c > 0) w++; else if (c < 0) l++; } return `${w}-${l} ${(100 * w / (w + l)).toFixed(1)}%`; };
    console.log('miss: ours', rm(r => r.m), 'closing line', rm(r => r.g.line), '| our side vs the close', rec(R, r => Math.sign(r.m - r.g.line)), cut.slice(0, -1).map((c, i) => `${c}+ ${rec(R.filter(r => Math.abs(r.m - r.g.line) >= c && Math.abs(r.m - r.g.line) < cut[i + 1]), r => Math.sign(r.m - r.g.line))}`).join(' | '));
    console.log('2022-26 side:', rec(R.filter(r => r.g.s >= 2022), r => Math.sign(r.m - r.g.line)), '3+', rec(R.filter(r => r.g.s >= 2022 && Math.abs(r.m - r.g.line) >= 3), r => Math.sign(r.m - r.g.line)));
  }
  for (const s of [2022, 2023, 2024, 2025, 2026]) console.log(s, ['team, QB apart', 'market (moneyline)', 'market + ours'].map(k => { const r = score(P[k].filter(z => z.g.s === s)); return `${k} ${(100 * r.acc).toFixed(1)}% ${r.ll.toFixed(3)}`; }).join(' | '));
}
