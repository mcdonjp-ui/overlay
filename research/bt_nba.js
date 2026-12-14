// NBA research (4.4): Overlay's own NBA rating from this season's games, tested against DraftKings.
// Run in the Overlay tab (ESPN's web API is allowed by the page's CSP). Data lands on window.NB.
//   NB.load()        ESPN's header (scores, DraftKings opening and closing spreads) for 2024-25,
//                    2025-26 and 2026-27 to date, and the scoreboard's team shooting (3PM/3PA,
//                    FTM/FTA) for 2025-26 and 2026-27.
//   NB.attach(s, v)  point-in-time ratings for every game date of season s under variant v
//                    (g.ov = our home margin); NB.report(s) records against the opening line.
// The rating: each team's margins, adjusted for the opponent and home court, recent games counting
// more, starting from last season's (pulled toward average). Shooting luck (threes and free throws
// against the team's own rate, shrunk to the league's) can come out of each game's points first.
window.NB = window.NB || {};
(function (NB) {
  const pool = async (items, n, fn) => { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; } } })); return out; };
  const days = (from, to) => { const out = []; for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10).replace(/-/g, '')); return out; };
  const etDate = iso => new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 10);
  const num = v => { if (v == null) return null; const s = String(v).trim(); if (/^(pk|even)$/i.test(s)) return 0; const n = parseFloat(s.replace(/^[ou+]/i, '')); return Number.isFinite(n) ? n : null; };
  NB.status = NB.status || {};
  const SEASONS = { 2025: ['2024-10-22', '2025-04-13'], 2026: ['2025-10-21', '2026-04-12'], 2027: ['2026-10-15', '2026-12-13'] };

  NB.header = async (from, to) => {
    const res = await pool(days(from, to), 4, async d => { const j = await (await fetch(`https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=basketball&league=nba&dates=${d}`, { credentials: 'omit' })).json(); return ((((j.sports || [])[0] || {}).leagues || [{}])[0] || {}).events || []; });
    const seen = new Set(), out = [];
    for (const evs of res) for (const e of evs || []) {
      if (!e || seen.has(e.id) || e.status !== 'post') continue;
      seen.add(e.id);
      const h = (e.competitors || []).find(c => c.homeAway === 'home'), a = (e.competitors || []).find(c => c.homeAway === 'away');
      if (!h || !a || !(+h.score > 0)) continue;
      const o = e.odds || {}, ps = o.pointSpread || {}, ml = o.moneyline || {};
      const ln = k => num(ps.home && ps.home[k] && ps.home[k].line);
      const mo = (s, k) => num(ml[s] && ml[s][k] && (ml[s][k].odds ?? ml[s][k].line));
      out.push({ id: String(e.id), date: e.date, et: etDate(e.date), neutral: !!e.neutralSite, h: String(h.id), a: String(a.id), ha: h.abbreviation, aa: a.abbreviation,
        hs: +h.score, as: +a.score, spO: ln('open'), spC: ln('close') ?? num(o.spread), mlhO: mo('home', 'open'), mlaO: mo('away', 'open') });
    }
    return out;
  };
  // team shooting from the scoreboard, by event id: {home: {tpm, tpa, ftm, fta, fga, fgm}, away: ...}
  NB.box = async (from, to) => {
    const res = await pool(days(from, to), 4, async d => { const j = await (await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${d}`, { credentials: 'omit' })).json(); return j.events || []; });
    const out = new Map();
    for (const evs of res) for (const e of evs || []) {
      const c = ((e.competitions || [])[0] || {}).competitors || [];
      const get = x => { const s = new Map((x.statistics || []).map(t => [t.name, Number(t.displayValue)])); return { tpm: s.get('threePointFieldGoalsMade'), tpa: s.get('threePointFieldGoalsAttempted'), ftm: s.get('freeThrowsMade'), fta: s.get('freeThrowsAttempted'), fgm: s.get('fieldGoalsMade'), fga: s.get('fieldGoalsAttempted') }; };
      const h = c.find(x => x.homeAway === 'home'), a = c.find(x => x.homeAway === 'away');
      if (!h || !a) continue;
      const bh = get(h), ba = get(a);
      if ([bh, ba].every(b => Object.values(b).every(Number.isFinite))) out.set(String(e.id), { home: bh, away: ba });
    }
    return out;
  };
  NB.load = async () => {
    const S = NB.status; S.state = 'loading'; S.t0 = Date.now();
    try {
      NB.G = {};
      for (const s of [2025, 2026, 2027]) { NB.G[s] = await NB.header(...SEASONS[s]); S['g' + s] = NB.G[s].length; }
      for (const s of [2026, 2027]) {
        const B = await NB.box(...SEASONS[s]); let n = 0;
        for (const g of NB.G[s]) { const b = B.get(g.id); if (b) { g.bh = b.home; g.ba = b.away; n++; } }
        S['box' + s] = n;
      }
      S.state = 'ready'; S.secs = Math.round((Date.now() - S.t0) / 1000);
    } catch (e) { S.state = 'error'; S.err = String(e); }
  };

  // ---- luck: each side's points with part of its shooting luck taken out (rates from games before asOf)
  NB.luck = (games, asOf, v) => {
    const cut = Date.parse(asOf), T = new Map();
    let l3m = 0, l3a = 0, lfm = 0, lfa = 0;
    const add = (t, b) => { let s = T.get(t); if (!s) T.set(t, s = { tpm: 0, tpa: 0, ftm: 0, fta: 0 }); s.tpm += b.tpm; s.tpa += b.tpa; s.ftm += b.ftm; s.fta += b.fta; l3m += b.tpm; l3a += b.tpa; lfm += b.ftm; lfa += b.fta; };
    for (const g of games) if (g.bh && Date.parse(g.et) < cut) { add(g.h, g.bh); add(g.a, g.ba); }
    if (!(l3a > 0)) return g => [g.hs, g.as];
    const L3 = l3m / l3a, LF = lfm / lfa, none = { tpm: 0, tpa: 0, ftm: 0, fta: 0 };
    const adj = (p, b, t) => { const s = T.get(t) || none; const x3 = (s.tpm + v.k3 * L3) / (s.tpa + v.k3), xf = (s.ftm + v.kft * LF) / (s.fta + v.kft); return p - v.a3 * 3 * (b.tpm - b.tpa * x3) - v.aft * (b.ftm - b.fta * xf); };
    return g => (g.bh ? [adj(g.hs, g.bh, g.h), adj(g.as, g.ba, g.a)] : [g.hs, g.as]);
  };
  // ---- margins: r_t = (k * prior_t + sum w (m + r_opp)) / (k + sum w), m = margin less home court
  NB.solve = (games, asOf, o, pts = g => [g.hs, g.as]) => {
    const cut = asOf ? Date.parse(asOf) : Infinity;
    const G = games.filter(g => Date.parse(g.et) < cut);
    const now = Number.isFinite(cut) ? cut : Math.max(...G.map(g => Date.parse(g.et))) + 864e5;
    const L = new Map(), add = (t, x) => { if (!L.has(t)) L.set(t, []); L.get(t).push(x); };
    for (const g of G) {
      const age = (now - Date.parse(g.et)) / 864e5, w = o.floor + (1 - o.floor) * Math.exp(-age / o.tau);
      const [ph, pa] = pts(g), m = ph - pa - (g.neutral ? 0 : o.hca);
      add(g.h, { opp: g.a, m, w }); add(g.a, { opp: g.h, m: -m, w });
    }
    const prior = o.prior || new Map();
    for (const t of prior.keys()) if (!L.has(t)) L.set(t, []);
    const r = new Map([...L.keys()].map(t => [t, prior.get(t) || 0]));
    for (let it = 0; it < 60; it++) for (const [t, xs] of L) {
      let s = o.k * (prior.get(t) || 0), n = o.k;
      for (const x of xs) { s += x.w * (x.m + r.get(x.opp)); n += x.w; }
      r.set(t, s / n);
    }
    return r;
  };
  NB.prior = (games, keep, hca) => { const r = NB.solve(games, null, { hca, k: 0.001, tau: 1e9, floor: 1 }); const p = new Map(); for (const [t, v] of r) p.set(t, keep * v); return p; };
  NB.attach = (s, v = {}) => {
    const o = { hca: 2.2, k: 6, tau: 40, floor: 0.3, keep: 0.5, ...v };
    const prior = NB.prior(NB.G[s - 1], o.keep, o.hca);
    const games = NB.G[s], dates = [...new Set(games.map(g => g.et))].sort();
    let n = 0;
    for (const d of dates) {
      const r = NB.solve(games, d, { ...o, prior }, v.a3 || v.aft ? NB.luck(games, d, v) : undefined);
      for (const g of games) { if (g.et !== d) continue; const rh = r.get(g.h), ra = r.get(g.a); g.ov = rh == null || ra == null ? null : (rh - ra + (g.neutral ? 0 : o.hca)) * (v.stretch || 1); if (g.ov != null) n++; }
    }
    return n;
  };
  // ---- report against DraftKings' opening line (games from `from` on): accuracy, slope, and records
  // by side and gap (underdog = getting points)
  NB.report = (s, from = '11-15', f = g => g.ov) => {
    const G = NB.G[s].filter(g => f(g) != null && g.spO != null && g.spC != null && (g.et.slice(5) >= from || g.et.slice(5) < '08-01'));
    if (!G.length) return 'no games';
    const rm = q => Math.sqrt(G.reduce((t, g) => t + (g.hs - g.as - q(g)) ** 2, 0) / G.length).toFixed(2);
    const xs = G.map(f), ys = G.map(g => g.hs - g.as), mx = xs.reduce((t, x) => t + x, 0) / xs.length, my = ys.reduce((t, y) => t + y, 0) / ys.length;
    let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
    const c = {};
    for (const g of G) {
      const x = f(g) + g.spO, dog = g.spO > 0 ? 1 : g.spO < 0 ? -1 : 0, ax = Math.abs(x);
      if (!dog || ax < 2) continue;
      const k = `${Math.sign(x) === dog ? 'dog' : 'fav'}${ax < 4 ? '2-4' : ax < 6 ? '4-6' : '6+'}`;
      const r = Math.sign(x) * (g.hs - g.as + g.spO); if (!r) continue;
      (c[k] = c[k] || [0, 0])[r > 0 ? 0 : 1]++;
    }
    return `n${G.length} miss ${rm(f)}/${rm(g => -g.spO)}/${rm(g => -g.spC)} slope ${(sxy / sxx).toFixed(2)} | ` + Object.entries(c).sort().map(([k, v]) => `${k} ${v[0]}-${v[1]}`).join(' ');
  };
})(window.NB);
// ---- full box scores (turnovers and offensive rebounds too) from ESPN's summary, one per game:
// g.fh / g.fa = {fgm, fga, tpm, tpa, ftm, fta, orb, drb, tov, ast, stl, blk, pf}. Used by bt_nba_ml.js.
(function (NB) {
  NB.fullBox = async games => {
    let i = 0, ok = 0;
    const parse = t => { const m = new Map((t.statistics || []).map(s => [s.name, s.displayValue])); const pair = k => String(m.get(k) || '').split('-').map(Number); const [fgm, fga] = pair('fieldGoalsMade-fieldGoalsAttempted'), [tpm, tpa] = pair('threePointFieldGoalsMade-threePointFieldGoalsAttempted'), [ftm, fta] = pair('freeThrowsMade-freeThrowsAttempted'); return { fgm, fga, tpm, tpa, ftm, fta, orb: Number(m.get('offensiveRebounds')), drb: Number(m.get('defensiveRebounds')), tov: Number(m.get('totalTurnovers') ?? m.get('turnovers')), ast: Number(m.get('assists')), stl: Number(m.get('steals')), blk: Number(m.get('blocks')), pf: Number(m.get('fouls')) }; };
    const worker = async () => { while (i < games.length) { const g = games[i++]; try { const j = await (await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${g.id}`, { credentials: 'omit' })).json(); const ts = (j.boxscore || {}).teams || []; const H = ts.find(t => String(t.team.id) === g.h), A = ts.find(t => String(t.team.id) === g.a); if (H && A) { const bh = parse(H), ba = parse(A); if ([bh, ba].every(b => ['fga', 'fta', 'orb', 'drb', 'tov'].every(k => Number.isFinite(b[k])))) { g.fh = bh; g.fa = ba; ok++; } } } catch (e) {} } };
    await Promise.all(Array.from({ length: 6 }, worker));
    return ok;
  };
})(window.NB);
'NB ready';
