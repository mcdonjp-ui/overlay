// College basketball, box-score ratings research (4.3). Run in the Overlay tab (same origin as the
// worker; ESPN's web API is allowed by the page's CSP). Everything lands on window.BX; nothing is
// written to the site.
//   1. BX.load()   ESPN games with DraftKings' opening and closing spreads (2025-26 and 2026-27 to
//                  date) and Torvik's season game files, which carry each game's full box score.
//   2. BX.run(v)   point-in-time ratings for every game date under variant v, then accuracy against
//                  the final scores and records against DraftKings' lines, before and after Dec 20.
// Variants: the production solver (ratings.js EFF) on actual points, or on "luck-adjusted" points
// (three-point and free-throw shooting pulled back toward each team's own shrunk average), with an
// optional stretch of the projected margin.
//   3. BX.loadTR(season) TeamRankings' predictive ratings as of the day before each game (g.trm).
//   4. BX.sides(w)  records for a blend (w Overlay, 1 - w TeamRankings) by side and gap.
// What it found (Dec 2026), against DraftKings' opening lines, picks 3+ points off:
//   - The production ratings alone: ~51% after mid-December 2025-26 (why 6.1 stopped picking then).
//   - Shooting luck half taken out (a3 = aft = 0.5, k3 250, kft 100): underdogs 55-59% in every
//     stretch and every setting tried (a3 0.5-1, k3 100-500), so it isn't one lucky setting.
//   - 80% Overlay + 20% TeamRankings (7.0): underdogs 3-6 off 380-304, 6+ 219-139; favorites 52-51.
//     Favorites didn't win in any form tried (bigger gaps, all ratings agreeing, the moneyline).
//   - Every underdog won ~53%, so the ratings add ~4-5 points; against the closing line the edge
//     held in 2025-26 (~57%) but not so far in 2026-27 (~50%): bet early.
//   - A stretch of the margin (to undo the flat ratings) cut the record; Torvik's "pregame" line in
//     super_sked is recomputed after the games (70-79% "wins"), so it can't be tested, and Torvik's
//     dated archive (timemachine) answers 410 Gone.
//   - Dec 15 (7.1), on 2023-24 and 2024-25, which 7.0 was never tuned on (research/bt_ncaab_old.js):
//     underdogs 3-6 off went 398-398 at the opening line (52.7% over all four seasons): no longer
//     picks. Underdogs 6+ won 132-68 (299-176 over four seasons), favorites 3+ 82-67 (125-102).
//     Torvik's dated T-Rank (cbbdata) added nothing over TeamRankings, so 7.1 is 80/20.
//     Overlay's totals: 50% against the closing totals in every season (52-55% at the open).
// Run: paste this file into the Overlay tab's console, await BX.load(), then BX.attach(2026, v),
// BX.attach(2027, v) and BX.report(2026) / BX.report(2027), with v = { a3: .5, aft: .5, k3: 250, kft: 100 }.
window.BX = window.BX || {};
(function (BX) {
  const pool = async (items, n, fn) => { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; } } })); return out; };
  const days = (from, to) => { const out = []; for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10).replace(/-/g, '')); return out; };
  const etDate = iso => new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 10);
  const num = v => { if (v == null) return null; const s = String(v).trim(); if (/^(pk|even)$/i.test(s)) return 0; const n = parseFloat(s.replace(/^[ou]/i, '')); return Number.isFinite(n) ? n : null; };
  BX.status = BX.status || {};

  // ESPN games (finals only) with DraftKings' opening and closing home spreads
  BX.games = async (from, to) => {
    const H = d => `https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=basketball&league=mens-college-basketball&dates=${d}&groups=50&limit=400`;
    const res = await pool(days(from, to), 4, async d => { const j = await (await fetch(H(d), { credentials: 'omit' })).json(); return ((((j.sports || [])[0] || {}).leagues || [{}])[0] || {}).events || []; });
    const seen = new Set(), out = [];
    for (const evs of res) for (const e of evs || []) {
      if (!e || seen.has(e.id) || e.status !== 'post') continue;
      seen.add(e.id);
      const h = (e.competitors || []).find(c => c.homeAway === 'home'), a = (e.competitors || []).find(c => c.homeAway === 'away');
      if (!h || !a) continue;
      const o = e.odds || {}, ps = o.pointSpread || {}, tt = o.total || {};
      const ln = k => num(ps.home && ps.home[k] && ps.home[k].line), tl = k => num(tt.over && tt.over[k] && tt.over[k].line);
      const T = c => ({ id: String(c.id), loc: c.location || '', nm: c.name || '', dn: c.displayName || '' });
      out.push({ id: e.id, date: e.date, et: etDate(e.date), neutral: !!e.neutralSite, h: T(h), a: T(a), hs: +h.score, as: +a.score, spO: ln('open'), spC: ln('close') ?? num(o.spread),
        tO: tl('open'), tC: tl('close') ?? num(o.overUnder), book: (o.provider && (o.provider.displayName || o.provider.name)) || '' });
    }
    return out;
  };

  // Torvik's game file: score, possessions and box score ([50]: date, minutes, team 1, team 2, then
  // FGM FGA 3PM 3PA FTM FTA OREB DREB REB AST STL BLK TO PF PTS for each team, then possessions).
  const BOX = ['fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'reb', 'ast', 'stl', 'blk', 'to', 'pf', 'pts'];
  BX.logs = async season => {
    const j = await (await fetch(`/api/src/torvik?season=${season}&kind=sked`, { credentials: 'same-origin' })).json();
    const out = [];
    for (const r of j) {
      if (!Array.isArray(r) || r.length < 29) continue;
      const [m, d, y] = String(r[1] || '').split('/');
      const p1 = Number(r[27]), p2 = Number(r[28]), poss = Number(r[25]);
      if (!(p1 > 0 && p2 > 0 && poss > 40 && poss < 100) || !y) continue;
      const g = { date: `20${y.padStart(2, '0')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`, t1: String(r[8]), t2: String(r[14]), home: / at /.test(String(r[3])) ? 't2' : null, p1, p2, poss };
      const b = String(r[50] || '').split(',');
      if (b.length >= 34) {
        const s1 = {}, s2 = {};
        BOX.forEach((k, i) => { s1[k] = Number(b[4 + i]); s2[k] = Number(b[19 + i]); });
        const ok = s => BOX.every(k => Number.isFinite(s[k]));
        // the box lists the teams by name; line them up with t1/t2 and check the points
        if (ok(s1) && ok(s2)) {
          if (b[2] === g.t1 && b[3] === g.t2 && s1.pts === p1 && s2.pts === p2) { g.b1 = s1; g.b2 = s2; }
          else if (b[2] === g.t2 && b[3] === g.t1 && s1.pts === p2 && s2.pts === p1) { g.b1 = s2; g.b2 = s1; }
        }
      }
      out.push(g);
    }
    return out;
  };

  BX.load = async () => {
    const S = BX.status; S.state = 'loading'; S.t0 = Date.now();
    try {
      const [L25, L26, L27] = await Promise.all([2025, 2026, 2027].map(BX.logs));
      S.logs = [L25.length, L26.length, L27.length, L26.filter(g => g.b1).length, L27.filter(g => g.b1).length];
      BX.L = { 2025: L25, 2026: L26, 2027: L27 };
      BX.G = { 2026: await BX.games('2025-11-03', '2026-03-15') };
      S.g26 = BX.G[2026].length;
      BX.G[2027] = await BX.games('2026-11-02', '2026-12-13');
      S.g27 = BX.G[2027].length;
      S.state = 'ready'; S.secs = Math.round((Date.now() - S.t0) / 1000);
    } catch (e) { S.state = 'error'; S.err = String(e); }
  };

  // ---- names: Torvik's team names to ESPN ids
  const normTeam = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[.'’]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/ st$/, ' state');
  const TORVIK_IDS = { connecticut: '41', 'miami fl': '2390', mississippi: '145', 'mcneese state': '2377', 'illinois chicago': '82', 'sam houston state': '2534', seattle: '2547', 'appalachian state': '2026', 'texas a and m corpus chris': '357', 'cal st northridge': '2463', 'cal st fullerton': '2239', 'new orleans': '2443', 'southeastern louisiana': '2545', umkc: '140', liu: '112358', 'tennessee martin': '2630', 'cal baptist': '2856', 'cal st bakersfield': '2934', 'nicholls state': '2447', 'nebraska omaha': '2437', 'louisiana monroe': '2433', albany: '399', 'grambling state': '2755', 'usc upstate': '2908' };
  BX.names = (games, logs) => {
    const key = new Map();
    for (const g of games) for (const t of [g.h, g.a]) for (const nm of [t.loc, t.dn.endsWith(' ' + t.nm) ? t.dn.slice(0, -t.nm.length - 1) : t.dn]) { const k = normTeam(nm); if (k && !key.has(k)) key.set(k, t.id); }
    const nameOf = new Map();
    for (const g of logs) for (const n of [g.t1, g.t2]) { const k = normTeam(n); const id = TORVIK_IDS[k] || key.get(k); if (id && !nameOf.has(id)) nameOf.set(id, n); }
    return nameOf;
  };

  // ---- the solver: ratings.js solveEfficiency with each game's points chosen by `pts(g)`
  BX.EFF = { hca: 2.4, tau: 60, floor: 0.4, k: 4, keep: 0.75, newGap: 6, pk0: 2, iters: 20 };
  const d1From = (logs, min) => { const c = new Map(); for (const g of logs) for (const t of [g.t1, g.t2]) c.set(t, (c.get(t) || 0) + 1); return new Set([...c].filter(([, n]) => n >= min).map(([t]) => t)); };
  BX.solve = (games, opt = {}, pts = g => [g.p1, g.p2]) => {
    const o = { ...BX.EFF, ...opt };
    const asOf = o.asOf ? Date.parse(o.asOf) : Infinity;
    const G = games.filter(g => Date.parse(g.date) < asOf && (!o.d1 || (o.d1.has(g.t1) && o.d1.has(g.t2))));
    if (!G.length) return null;
    let lgE = 0, lgT = 0;
    const P = G.map(pts);
    G.forEach((g, i) => { lgE += 50 * (P[i][0] + P[i][1]) / g.poss; lgT += g.poss; });
    lgE /= G.length; lgT /= G.length;
    const teams = new Map();
    const T = name => { let t = teams.get(name); if (!t) { const pr = o.prior && o.prior.get(name); const base = pr || { o: lgE - o.newGap, d: lgE + o.newGap, t: lgT }; t = { o: base.o, d: base.d, t: base.t, pr: base, pk: pr ? o.k : o.pk0, games: [] }; teams.set(name, t); } return t; };
    const now = Number.isFinite(asOf) ? asOf : Math.max(...G.map(g => Date.parse(g.date))) + 864e5;
    G.forEach((g, i) => {
      const age = (now - Date.parse(g.date)) / 864e5, w = o.floor + (1 - o.floor) * Math.exp(-age / o.tau);
      const h1 = g.home === 't2' ? -1 : 0, [q1, q2] = P[i];
      T(g.t1).games.push({ opp: g.t2, o: 100 * q1 / g.poss - h1 * o.hca, d: 100 * q2 / g.poss + h1 * o.hca, pace: g.poss, w });
      T(g.t2).games.push({ opp: g.t1, o: 100 * q2 / g.poss + h1 * o.hca, d: 100 * q1 / g.poss - h1 * o.hca, pace: g.poss, w });
    });
    for (let it = 0; it < o.iters; it++) {
      const next = new Map();
      for (const [name, t] of teams) {
        let so = 0, sd = 0, st = 0, sw = 0;
        for (const x of t.games) { const op = teams.get(x.opp); so += x.w * x.o * lgE / op.d; sd += x.w * x.d * lgE / op.o; st += x.w * x.pace * lgT / op.t; sw += x.w; }
        next.set(name, { o: (so + t.pk * t.pr.o) / (sw + t.pk), d: (sd + t.pk * t.pr.d) / (sw + t.pk), t: (st + t.pk * t.pr.t) / (sw + t.pk) });
      }
      for (const [name, v] of next) Object.assign(teams.get(name), v);
    }
    return { teams, lgE, lgT, hca: o.hca };
  };
  BX.prior = (logs, keep, pts) => {
    const R = BX.solve(logs, { d1: d1From(logs, 12), tau: 1e9, floor: 1, newGap: 0, pk0: 1 }, pts);
    const p = new Map();
    for (const [n, t] of R.teams) p.set(n, { o: R.lgE + keep * (t.o - R.lgE), d: R.lgE + keep * (t.d - R.lgE), t: R.lgT + keep * (t.t - R.lgT) });
    return p;
  };
  BX.project = (R, h, a, neutral) => {
    const H = R.teams.get(h), A = R.teams.get(a);
    if (!H || !A) return null;
    const poss = H.t * A.t / R.lgT, e = neutral ? 0 : R.hca * poss / 100;
    const hp = H.o * A.d / R.lgE * poss / 100 + e, ap = A.o * H.d / R.lgE * poss / 100 - e;
    return { m: hp - ap, t: hp + ap };
  };

  // ---- luck-adjusted points: each side's threes and free throws pulled back toward its own season
  // rate to date, shrunk to the league's (k3 and kft pseudo-attempts). a3 and aft: how much of the
  // difference to remove (1 = all of it).
  BX.luck = (logs, asOf, v) => {
    const cut = Date.parse(asOf), S = new Map();
    let L3m = 0, L3a = 0, Lfm = 0, Lfa = 0;
    const add = (t, b) => { let s = S.get(t); if (!s) S.set(t, s = { tpm: 0, tpa: 0, ftm: 0, fta: 0 }); s.tpm += b.tpm; s.tpa += b.tpa; s.ftm += b.ftm; s.fta += b.fta; L3m += b.tpm; L3a += b.tpa; Lfm += b.ftm; Lfa += b.fta; };
    for (const g of logs) if (g.b1 && Date.parse(g.date) < cut) { add(g.t1, g.b1); add(g.t2, g.b2); }
    const l3 = L3m / L3a, lf = Lfm / Lfa;
    const x3 = t => { const s = S.get(t) || { tpm: 0, tpa: 0 }; return (s.tpm + v.k3 * l3) / (s.tpa + v.k3); };
    const xf = t => { const s = S.get(t) || { ftm: 0, fta: 0 }; return (s.ftm + v.kft * lf) / (s.fta + v.kft); };
    const adj = (p, b, t) => p - v.a3 * 3 * (b.tpm - b.tpa * x3(t)) - v.aft * (b.ftm - b.fta * xf(t));
    return g => (g.b1 ? [adj(g.p1, g.b1, g.t1), adj(g.p2, g.b2, g.t2)] : [g.p1, g.p2]);
  };

  // ---- point-in-time projections for one season. v: {a3, aft, k3, kft, keep, stretch, ...EFF overrides}
  BX.attach = (season, v = {}) => {
    const logs = BX.L[season], prevLogs = BX.L[season - 1], games = BX.G[season];
    const useLuck = v.a3 || v.aft;
    const lastDay = prevLogs.reduce((m, g) => (g.date > m ? g.date : m), '');
    const prevPts = useLuck ? BX.luck(prevLogs, lastDay + 'T23:59:59Z', v) : undefined;
    const prior = BX.prior(prevLogs, v.keep ?? BX.EFF.keep, prevPts);
    const nameOf = BX.names(games, logs);
    const d1 = new Set([...prior.keys(), ...d1From(logs, 6)]);
    const opt = { ...v, prior, d1 };
    const dates = [...new Set(games.map(g => g.et))].sort();
    let n = 0;
    for (const d of dates) {
      const R = BX.solve(logs, { ...opt, asOf: d }, useLuck ? BX.luck(logs, d, v) : undefined);
      for (const g of games) {
        if (g.et !== d) continue;
        g.ov = null; g.ovt = null;
        const hn = nameOf.get(g.h.id), an = nameOf.get(g.a.id);
        const p = R && hn && an ? BX.project(R, hn, an, g.neutral) : null;
        if (p) { g.ov = (v.stretch || 1) * p.m; g.ovt = p.t; n++; }
      }
    }
    return n;
  };

  // ---- report
  const rec = xs => { let w = 0, l = 0; for (const x of xs) { if (x > 0) w++; else if (x < 0) l++; } return { w, l }; };
  const fmt = r => `${r.w}-${r.l} ${r.w + r.l ? (100 * r.w / (r.w + r.l)).toFixed(1) : '–'}%`;
  BX.report = (season, f = g => g.ov) => {
    const md = g => g.et.slice(5);
    const all = BX.G[season].filter(g => f(g) != null && g.spO != null && g.spC != null);
    const parts = { early: all.filter(g => md(g) >= '08-01' && md(g) < '12-20'), late: all.filter(g => md(g) >= '12-20' || md(g) < '08-01') };
    const out = {};
    for (const [k, G] of Object.entries(parts)) {
      if (!G.length) continue;
      const rm = q => Math.sqrt(G.reduce((s, g) => s + (g.hs - g.as - q(g)) ** 2, 0) / G.length);
      const at = (lo, hi, line) => { const H = G.filter(g => { const x = Math.abs(f(g) + g[line]); return x >= lo && x < hi; }); return { r: rec(H.map(g => Math.sign(f(g) + g[line]) * (g.hs - g.as + g[line]))), dogs: H.filter(g => Math.sign(f(g) + g[line]) * g[line] > 0).length, n: H.length }; };
      // slope of the final margin on our projection (1 = right-sized; above 1 = ours is too flat)
      const xs = G.map(f), ys = G.map(g => g.hs - g.as), mx = xs.reduce((s, x) => s + x, 0) / xs.length, my = ys.reduce((s, y) => s + y, 0) / ys.length;
      let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
      const b = (lo, hi) => { const z = at(lo, hi, 'spO'); return `${fmt(z.r)} (dogs ${z.dogs}/${z.n})`; };
      out[k] = `n ${G.length} | miss ${rm(f).toFixed(2)} vs DK open ${rm(g => -g.spO).toFixed(2)} close ${rm(g => -g.spC).toFixed(2)} | slope ${(sxy / sxx).toFixed(2)} | vs open 3-4.5: ${b(3, 4.5)} 4.5-6: ${b(4.5, 6)} 6+: ${b(6, 99)} | vs close 4.5+: ${fmt(at(4.5, 99, 'spC').r)}`;
    }
    return out;
  };
})(window.BX);
// ---- TeamRankings' predictive ratings as of the day before each game (through the worker)
(function (BX) {
  const normName = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['\u2019`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const TR_ALIAS = { uconn: 'connecticut', usc: 'southern california', byu: 'brigham young', tcu: 'texas christian', ucf: 'central florida', lsu: 'louisiana state', smu: 'southern methodist', utep: 'texas el paso', utsa: 'texas san antonio', 'ole miss': 'mississippi', 'app state': 'appalachian state', uic: 'illinois chicago', 'seattle u': 'seattle', 'ut martin': 'tennessee martin', louisiana: 'ul lafayette', 'iu indianapolis': 'iu indy', 'boston university': 'boston u', 'se louisiana': 'southeastern louisiana', 'umass lowell': 'massachusetts lowell', umass: 'massachusetts', 'texas a and m corpus christi': 'texas am cc', ualbany: 'albany', 'long island university': 'liu' };
  const trCanon = s => { let n = normName(s).replace(/\ba and m\b/g, 'am').replace(/\ba and t\b/g, 'at'); if (TR_ALIAS[n]) n = TR_ALIAS[n]; n = n.replace(/^cal state /, 'csu ').replace(/^tenn /, 'tennessee '); return n.split(' ').map((w, i) => (w === 'st' && i > 0 ? 'state' : w)).join(' '); };
  const overlap = (a, b) => { const A = a.split(' '), B = b.split(' '); let hit = 0; for (const x of A) if (B.some(y => y === x || (x.length >= 3 && y.startsWith(x)) || (y.length >= 3 && x.startsWith(y)))) hit++; return hit / Math.max(A.length, B.length); };
  const parseTR = html => { const doc = new DOMParser().parseFromString(html, 'text/html'); const out = []; for (const tr of doc.querySelectorAll('table tbody tr')) { const td = tr.querySelectorAll('td'), a = td[1] && td[1].querySelector('a'); const v = td[2] ? Number(td[2].textContent.trim()) : NaN; if (!a || !Number.isFinite(v)) continue; out.push([((a.getAttribute('href') || '').split('/').filter(Boolean).pop() || '').replace(/-/g, ' '), v]); } return out; };
  const matchTR = (rows, teams) => {
    const byFull = new Map(rows.map(r => [normName(r[0]), r])), byCanon = new Map(rows.map(r => [trCanon(r[0]), r]));
    const used = new Set(), out = new Map(), later = [];
    for (const t of teams) { const r = byFull.get(normName(t.dn)) || byCanon.get(trCanon(t.dn)); if (r && !used.has(r[0])) { used.add(r[0]); out.set(t.id, r[1]); } else if (!r) later.push(t); }
    for (const t of later) {
      const mascot = normName(t.nm); if (!mascot || !t.dn.endsWith(t.nm)) continue;
      const loc = trCanon(t.dn.slice(0, -t.nm.length).trim());
      const c = rows.filter(r => !used.has(r[0]) && normName(r[0]).endsWith(` ${mascot}`)).map(r => ({ r, s: overlap(trCanon(normName(r[0]).slice(0, -mascot.length).trim()), loc) })).sort((x, y) => y.s - x.s);
      if (c[0] && c[0].s >= 0.3 && (!c[1] || c[0].s - c[1].s >= 0.15)) { used.add(c[0].r[0]); out.set(t.id, c[0].r[1]); }
    }
    return out;
  };
  BX.loadTR = async season => {
    const games = BX.G[season], teams = new Map();
    for (const g of games) for (const t of [g.h, g.a]) teams.set(t.id, t);
    const prevDay = et => new Date(Date.parse(et) - 864e5).toISOString().slice(0, 10);
    const dates = [...new Set(games.map(g => prevDay(g.et)))].sort();
    const maps = new Map(); let i = 0;
    const worker = async () => { while (i < dates.length) { const d = dates[i++]; try { const html = await (await fetch(`/api/src/teamrankings?league=ncaab&date=${d}`, { credentials: 'same-origin' })).text(); maps.set(d, matchTR(parseTR(html), [...teams.values()])); } catch (e) {} } };
    await Promise.all([worker(), worker(), worker()]);
    let n = 0;
    for (const g of games) { const m = maps.get(prevDay(g.et)); const rh = m && m.get(g.h.id), ra = m && m.get(g.a.id); g.trm = rh == null || ra == null ? null : rh - ra + (g.neutral ? 0 : 3.2); if (g.trm != null) n++; }
    return n;
  };
  // Records against the opening line for the blend w * Overlay + (1 - w) * TeamRankings (Overlay
  // alone when TeamRankings is missing): underdogs 3-6 and 6+ points off, favorites 3+.
  BX.sides = (w = 0.8) => {
    const md = g => g.et.slice(5), out = {};
    const f = g => (g.trm != null ? w * g.ov + (1 - w) * g.trm : g.ov);
    for (const [n, s, early] of [['2025-26 to Dec 19', 2026, true], ['2025-26 from Dec 20', 2026, false], ['2026-27', 2027, true]]) {
      const c = { dog: [0, 0], dog6: [0, 0], fav: [0, 0] };
      for (const g of BX.G[s] || []) {
        if (g.ov == null || g.spO == null || !(early ? md(g) >= '08-01' && md(g) < '12-20' : md(g) >= '12-20' || md(g) < '08-01')) continue;
        const x = f(g) + g.spO, dog = g.spO > 0 ? 1 : g.spO < 0 ? -1 : 0;
        if (!dog || Math.abs(x) < 3) continue;
        const r = Math.sign(x) * (g.hs - g.as + g.spO); if (!r) continue;
        const k = Math.sign(x) !== dog ? 'fav' : Math.abs(x) >= 6 ? 'dog6' : 'dog';
        c[k][r > 0 ? 0 : 1]++;
      }
      out[n] = Object.entries(c).map(([k, v]) => `${k} ${v[0]}-${v[1]}`).join(', ');
    }
    return out;
  };
})(window.BX);
'BX ready';
