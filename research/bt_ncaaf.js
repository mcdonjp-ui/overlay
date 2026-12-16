// College football research (4.9, Dec 2026): Overlay's own rating from every FBS game, tested on the
// 2023, 2024 and 2025 bowls and the 2024-26 regular seasons against the betting lines ESPN keeps.
// Run in the Overlay tab (ESPN's site API is allowed by the page's CSP); nothing is written to the site.
//   1. await CF.load()   every finished game with an FBS team, 2023 to 2026, from ESPN's header API by
//                        day (scores, neutral site, postseason, bowl name, DraftKings' open and close
//                        lines from December 2025 on).
//   2. Older lines: ESPN's core API keeps them (DraftKings for most of 2023, ESPN BET for 2024-25), but
//      the page's CSP blocks that host. Open a tab at
//      https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/events, paste the
//      body of COLLECT_ODDS (research/bt_ncaab_old.js, with the football paths and these dates), move
//      the rows to the Overlay origin through the URL fragment, then CF.mergeOdds(). Some ESPN BET rows
//      carry prices where lines belong; spreads over 70 and totals outside 25-110 are dropped.
//   3. CF.attach(season) gives each FBS-vs-FBS game the rating as of the day before (g.ov);
//      await CF.loadTR(season) adds TeamRankings' rating from the day before (g.trm).
//   4. CF.rec(games, f, 'spO' | 'spC', lo, hi): records picking the side f likes, by gap.
// What it found:
//   - The rating: scoring margins against FBS teams, 3 points of home field, 70% of last season worth
//     three games (ratings.js CFB_RATE). Capping blowouts (28 or 21) or weighting recent games made
//     the final-score miss worse; box scores (yards, turnovers, third downs; a regression explains
//     margins to 9.3 points) didn't beat the plain scores either.
//   - Final-score miss, 2024-26: before October ours 16.8 vs the closing line's 15.0, from October 15.6
//     vs 15.2, bowls 14.2 vs 13.1. TeamRankings: 15.6 / 15.5 in the same games.
//   - Regular season (2024-26, from October), picking our side vs the opening line: 3+ off 173-162,
//     5+ 93-82, 7+ 44-45 (TeamRankings 173-164, 66-58, 36-28); at the close every gap is under 51%.
//   - Bowls 2023-25 (134 FBS games, 80% ours + 20% TeamRankings), 3+ off: 33-31 at the opening
//     line, 37-36 at the close. 3-7 off: 28-22 and 27-20; 7+ off: 5-9 and 10-16. The line moves 3.5
//     points on average before a bowl (opt-outs, transfers, coaching changes), and the closing line
//     misses by 15.9 against our 17.2 outside the Playoff.
//   - College Football Playoff games (23): ours missed by 13.4, the closing line by 14.5; 3+ off went
//     7-2 at both lines. Regular-season games between two good teams (both rated 12+) went the other
//     way (24-35 at 2+), so the Playoff record may be luck.
//   - Bowl unders: 68-66 at the opening totals. Nothing there.
// 4.9 / college football 4.0: picks in every bowl at 3 to 7 points off, ★ (James's call after seeing
// this; 7+ off is skipped); no regular-season picks until it's retested.
window.CF = window.CF || { st: {}, G: {} };
(function (CF) {
  const pool = async (items, n, fn) => { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; for (let t = 0; t < 3; t++) { try { out[k] = await fn(items[k]); break; } catch (e) { out[k] = null; await new Promise(r => setTimeout(r, 400 * (t + 1))); } } } })); return out; };
  const days = (from, to) => { const out = []; for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10).replace(/-/g, '')); return out; };
  const etDate = iso => new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 10);
  const num = v => { if (v == null) return null; const s = String(v).trim(); if (/^(pk|even)$/i.test(s)) return 0; const n = parseFloat(s.replace(/^[ou]/i, '')); return Number.isFinite(n) ? n : null; };
  CF.pool = pool;
  CF.games = async (from, to) => {
    const H = d => `https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=football&league=college-football&dates=${d}&groups=80&limit=400`;
    const res = await pool(days(from, to), 6, async d => { const j = await (await fetch(H(d), { credentials: 'omit' })).json(); return ((((j.sports || [])[0] || {}).leagues || [{}])[0] || {}).events || []; });
    const seen = new Set(), out = [];
    for (const evs of res) for (const e of evs || []) {
      if (!e || seen.has(e.id) || e.status !== 'post') continue;
      seen.add(e.id);
      const h = (e.competitors || []).find(c => c.homeAway === 'home'), a = (e.competitors || []).find(c => c.homeAway === 'away');
      if (!h || !a || h.score === '' || a.score === '' || !Number.isFinite(+h.score) || !Number.isFinite(+a.score)) continue;
      const o = e.odds || {}, ps = o.pointSpread || {}, tt = o.total || {};
      const ln = k => num(ps.home && ps.home[k] && ps.home[k].line), tl = k => num(tt.over && tt.over[k] && tt.over[k].line);
      const T = c => ({ id: String(c.id), dn: c.displayName || '', nm: c.name || '', loc: c.location || '', ab: c.abbreviation || '' });
      out.push({ id: e.id, date: e.date, et: etDate(e.date), season: e.season, st: +e.seasonType, neutral: !!e.neutralSite, note: e.note || '', h: T(h), a: T(a), hs: +h.score, as: +a.score,
        spO: ln('open'), spC: ln('close') ?? num(o.spread), tO: tl('open'), tC: tl('close') ?? num(o.overUnder), book: (o.provider && o.provider.name) || '' });
    }
    return out.sort((x, y) => (x.date < y.date ? -1 : 1));
  };
  CF.load = async () => {
    const R = { 2023: ['2023-08-20', '2024-01-25'], 2024: ['2024-08-20', '2025-01-25'], 2025: ['2025-08-20', '2026-01-25'], 2026: ['2026-08-20', '2026-12-14'] };
    for (const [s, [f, t]] of Object.entries(R)) CF.G[s] = await CF.games(f, t);
  };
  CF.mergeOdds = (raw = localStorage.getItem('cf-odds') || '') => {
    const nS = v => { if (v === '' || v == null) return null; const x = +v; return Number.isFinite(x) && Math.abs(x) <= 70 ? x : null; };
    const nT = v => { if (v === '' || v == null) return null; const x = +v; return Number.isFinite(x) && x >= 25 && x <= 110 ? x : null; };
    const m = new Map(); for (const r of raw.split(';')) { const [id, a, b, c, d, p] = r.split(','); m.set(id, { spO: nS(a), spC: nS(b), tO: nT(c), tC: nT(d), book: p }); }
    let k = 0; for (const s of [2023, 2024, 2025]) for (const g of CF.G[s] || []) { if (g.spC != null && g.book === 'DraftKings') continue; const o = m.get(g.id); if (o) { Object.assign(g, o); k++; } }
    return k;
  };
  // FBS: teams with six or more games on the season's FBS boards
  CF.fbsOf = s => { const cnt = new Map(); for (const g of CF.G[s]) for (const t of [g.h.id, g.a.id]) cnt.set(t, (cnt.get(t) || 0) + 1); return new Set([...cnt].filter(([, n]) => n >= 6).map(([t]) => t)); };
  CF.ff = s => { const F = CF.fbsOf(s); return CF.G[s].filter(g => F.has(g.h.id) && F.has(g.a.id)); };
  CF.O = { hfa: 3, lam: 3, keep: 0.7, cap: 99, tau: 0, floor: 0.3, iters: 40 };
  // ratings.js solveMargins, with an as-of date, an optional blowout cap and recency weight
  CF.solve = (games, opt = {}) => {
    const o = { ...CF.O, ...opt }, prior = o.prior || new Map();
    const asOf = o.asOf ? Date.parse(o.asOf + 'T12:00:00Z') : Infinity;
    const L = new Map(); const add = (t, x) => { let a = L.get(t); if (!a) L.set(t, a = []); a.push(x); };
    for (const g of games) {
      const d = Date.parse(g.et + 'T12:00:00Z'); if (!(d < asOf)) continue;
      let m = g.hs - g.as; m = Math.max(-o.cap, Math.min(o.cap, m)); m -= g.neutral ? 0 : o.hfa;
      const age = Number.isFinite(asOf) ? (asOf - d) / 864e5 : 0, w = o.tau ? o.floor + (1 - o.floor) * Math.exp(-age / o.tau) : 1;
      add(g.h.id, { opp: g.a.id, m, w }); add(g.a.id, { opp: g.h.id, m: -m, w });
    }
    for (const t of prior.keys()) if (!L.has(t)) L.set(t, []);
    const r = new Map([...L.keys()].map(t => [t, o.keep * (prior.get(t) || 0)]));
    for (let it = 0; it < o.iters; it++) for (const [t, xs] of L) {
      let s = o.lam * o.keep * (prior.get(t) || 0), n = o.lam;
      for (const x of xs) { s += x.w * (x.m + r.get(x.opp)); n += x.w; }
      r.set(t, s / n);
    }
    return r;
  };
  CF.final = (s, opt = {}) => CF.solve(CF.ff(s), { ...opt, prior: null, lam: 0.5, tau: 0 });
  CF.attach = (s, opt = {}, key = 'ov') => {
    const o = { ...CF.O, ...opt }, G = CF.ff(s), prior = CF.G[s - 1] ? CF.final(s - 1, o) : null;
    let n = 0;
    for (const d of [...new Set(G.map(g => g.et))].sort()) {
      const r = CF.solve(G, { ...o, prior, asOf: d });
      for (const g of G) if (g.et === d) { const rh = r.get(g.h.id), ra = r.get(g.a.id); g[key] = rh == null || ra == null ? null : rh - ra + (g.neutral ? 0 : o.hfa); if (g[key] != null) n++; }
    }
    return n;
  };
  CF.rmse = (G, f) => Math.sqrt(G.reduce((s, g) => s + (g.hs - g.as - f(g)) ** 2, 0) / G.length);
  CF.rec = (G, f, L, lo, hi = 99) => { let w = 0, l = 0; for (const g of G) { const ln = g[L]; if (ln == null) continue; const x = f(g) + ln, ax = Math.abs(x); if (ax < lo || ax >= hi) continue; const r = Math.sign(x) * (g.hs - g.as + ln); if (r > 0) w++; else if (r < 0) l++; } return [w, l]; };
  // TeamRankings' predictive rating from the day before each game (through the worker); the name
  // matching is bt_box.js's (normName, trCanon, matchTR), with a few football aliases.
  CF.loadTR = async s => {
    const normName = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const AL = { uconn: 'connecticut', usc: 'southern california', byu: 'brigham young', tcu: 'texas christian', ucf: 'central florida', lsu: 'louisiana state', smu: 'southern methodist', utep: 'texas el paso', utsa: 'texas san antonio', 'ole miss': 'mississippi', 'app state': 'appalachian state', louisiana: 'ul lafayette', umass: 'massachusetts', 'ul monroe': 'louisiana monroe', fiu: 'florida intl', 'sam houston': 'sam houston state', unlv: 'nevada las vegas', uab: 'alabama birmingham' };
    const canon = x => { let n = normName(x).replace(/\ba and m\b/g, 'am'); if (AL[n]) n = AL[n]; return n.split(' ').map((w, i) => (w === 'st' && i > 0 ? 'state' : w)).join(' '); };
    const parse = html => { const doc = new DOMParser().parseFromString(html, 'text/html'); const out = []; for (const tr of doc.querySelectorAll('table tbody tr')) { const td = tr.querySelectorAll('td'), a = td[1] && td[1].querySelector('a'); const v = td[2] ? Number(td[2].textContent.trim()) : NaN; if (a && Number.isFinite(v)) out.push([((a.getAttribute('href') || '').split('/').filter(Boolean).pop() || '').replace(/-/g, ' '), v]); } return out; };
    const G = CF.ff(s), teams = new Map(); for (const g of G) for (const t of [g.h, g.a]) teams.set(t.id, t);
    const prevDay = et => new Date(Date.parse(et) - 864e5).toISOString().slice(0, 10);
    const maps = new Map();
    await CF.pool([...new Set(G.map(g => prevDay(g.et)))], 3, async d => {
      const rows = parse(await (await fetch(`/api/src/teamrankings?league=ncaaf&date=${d}`, { credentials: 'same-origin' })).text());
      const byFull = new Map(rows.map(r => [normName(r[0]), r])), byCanon = new Map(rows.map(r => [canon(r[0]), r])), m = new Map();
      for (const t of teams.values()) { const r = byFull.get(normName(t.dn)) || byCanon.get(canon(t.dn)); if (r) m.set(t.id, r[1]); }
      maps.set(d, m);
    });
    let n = 0;
    for (const g of G) { const m = maps.get(prevDay(g.et)); const rh = m && m.get(g.h.id), ra = m && m.get(g.a.id); g.trm = rh == null || ra == null ? null : rh - ra + (g.neutral ? 0 : CF.O.hfa); if (g.trm != null) n++; }
    return n;
  };
})(window.CF);
'CF ready';
