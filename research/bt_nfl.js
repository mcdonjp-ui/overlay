// NFL research (4.5): Overlay's own NFL ratings from this season's games, tested against
// DraftKings. Run in the Overlay tab (ESPN's web API is allowed by the page's CSP; nflverse comes
// through the worker). Data lands on window.NF.
//   NF.load()       ESPN's header (scores, DraftKings' opening and closing spreads) and nflverse's
//                   team stats game by game for 2024 (priors), 2025 and 2026 to date.
//   NF.attach(s, v) point-in-time ratings before every game: g.pm (points margin), g.to (margin with
//                   part of the turnover luck taken out), g.ep (expected points added per play).
//   NF.report(...)  records against the opening and closing lines.
// What it found (Dec 2026; DraftKings' lines on ESPN start in week 12 of 2025, so 2025 is short):
//   - Against the closing line, every version is about a coin flip: points (2026 weeks 4-14: 57-60 at
//     1+ point off, 25-31 at 3+), EPA per play (60-55, 32-28), the two together, TeamRankings, and an
//     80/20 or 50/50 mix. All miss the final margin by more than the closing line (12.1-12.3 vs 11.6).
//   - Against ESPN's "opening" line the ratings win big (points 3.5+: 48-21 in 2026), but those
//     openers were posted about a week early: lines moved 3.3 points on average before kickoff in
//     2026 (1.65 in late 2025). The edge is knowing last week's results; DraftKings catches up fast.
//   - Taking turnover luck out made the ratings worse (fading it: 41-74 against the opener in 2026).
//   - The EPA rating, opponent-adjusted, is the most accurate of ours (12.14 in 2026).
window.NF = window.NF || {};
(function (NF) {
  const pool = async (items, n, fn) => { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; } } })); return out; };
  const days = (from, to) => { const out = []; for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10).replace(/-/g, '')); return out; };
  const etDate = iso => new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 10);
  const num = v => { if (v == null) return null; const s = String(v).trim(); if (/^(pk|even)$/i.test(s)) return 0; const n = parseFloat(s.replace(/^[ou+]/i, '')); return Number.isFinite(n) ? n : null; };
  NF.status = NF.status || {};
  // regular seasons; the week counts from the Tuesday before the opener
  NF.SEASONS = { 2024: ['2024-09-05', '2025-01-05'], 2025: ['2025-09-04', '2026-01-04'], 2026: ['2026-09-10', '2026-12-15'] };
  const ESPN2NV = { LAR: 'LA', WSH: 'WAS' };
  NF.header = async s => {
    const [from, to] = NF.SEASONS[s];
    const res = await pool(days(from, to), 4, async d => { const j = await (await fetch(`https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=football&league=nfl&dates=${d}`, { credentials: 'omit' })).json(); return ((((j.sports || [])[0] || {}).leagues || [{}])[0] || {}).events || []; });
    const tue = Date.parse(from) - 2 * 864e5, seen = new Set(), out = [];
    for (const evs of res) for (const e of evs || []) {
      if (!e || seen.has(e.id) || e.status !== 'post') continue;
      seen.add(e.id);
      const h = (e.competitors || []).find(c => c.homeAway === 'home'), a = (e.competitors || []).find(c => c.homeAway === 'away');
      if (!h || !a) continue;
      const ps = (e.odds || {}).pointSpread || {}, ln = k => num(ps.home && ps.home[k] && ps.home[k].line);
      const et = etDate(e.date);
      out.push({ id: String(e.id), s, date: e.date, et, wk: Math.floor((Date.parse(et) - tue) / (7 * 864e5)) + 1, neutral: !!e.neutralSite,
        h: ESPN2NV[h.abbreviation] || h.abbreviation, a: ESPN2NV[a.abbreviation] || a.abbreviation, hs: +h.score, as: +a.score,
        spO: ln('open'), spC: ln('close') ?? num((e.odds || {}).spread) });
    }
    return out.sort((x, y) => (x.date < y.date ? -1 : 1));
  };
  // nflverse weekly team stats: offense EPA and plays, turnovers, yards
  NF.nflv = async s => {
    const lines = (await (await fetch(`/api/src/nflverse?season=${s}&kind=week`)).text()).trim().split(/\r?\n/);
    const head = lines[0].split(','), ix = n => head.indexOf(n), out = new Map();
    for (const line of lines.slice(1)) {
      const r = line.split(','), v = n => +r[ix(n)] || 0;
      if (r[ix('season_type')] !== 'REG') continue;
      const plays = v('attempts') + v('carries') + v('sacks_suffered');
      out.set(`${+r[ix('week')]}|${r[ix('team')]}`, { opp: r[ix('opponent_team')], plays, epa: v('passing_epa') + v('rushing_epa'),
        yds: v('passing_yards') + v('rushing_yards') - v('sack_yards_lost'),
        tov: v('passing_interceptions') + v('sack_fumbles_lost') + v('rushing_fumbles_lost') + v('receiving_fumbles_lost') });
    }
    return out;
  };
  NF.load = async () => {
    const S = NF.status; S.state = 'loading'; S.t0 = Date.now();
    try {
      NF.G = {};
      for (const s of [2024, 2025, 2026]) {
        const [G, V] = await Promise.all([NF.header(s), NF.nflv(s)]);
        let n = 0;
        for (const g of G) { const H = V.get(`${g.wk}|${g.h}`), A = V.get(`${g.wk}|${g.a}`); if (H && A && H.opp === g.a && A.opp === g.h) { g.vh = H; g.va = A; n++; } }
        NF.G[s] = G; S[s] = `${G.length} games, ${n} with stats`;
      }
      S.state = 'ready'; S.secs = Math.round((Date.now() - S.t0) / 1000);
    } catch (e) { S.state = 'error'; S.err = String(e); }
  };

  // ---- ratings: r_t = (k * prior_t + sum w (m + r_opp)) / (k + sum w), m = the game's margin less home field
  NF.solve = (games, wk, o, mf) => {
    const L = new Map(), add = (t, x) => { if (!L.has(t)) L.set(t, []); L.get(t).push(x); };
    for (const g of games) {
      if (g.wk >= wk) continue;
      const m = mf(g); if (m == null) continue;
      const w = o.floor + (1 - o.floor) * Math.exp(-(wk - g.wk) / o.tau), mm = m - (g.neutral ? 0 : o.hfa);
      add(g.h, { opp: g.a, m: mm, w }); add(g.a, { opp: g.h, m: -mm, w });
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
  // each game's margin three ways (home minus away)
  NF.M = {
    pts: g => g.hs - g.as,
    // turnovers: each one given away swings about 4.5 points; a share `a` of the difference is luck
    to: (a = 1) => g => (g.vh ? g.hs - g.as + a * 4.5 * (g.vh.tov - g.va.tov) : null),
    // expected points added per play, times the league's plays a game (~62)
    epa: g => (g.vh && g.vh.plays > 20 && g.va.plays > 20 ? 62 * (g.vh.epa / g.vh.plays - g.va.epa / g.va.plays) : null),
  };
  NF.prior = (s, mf, keep, hfa) => {
    const G = NF.G[s - 1]; if (!G) return new Map();
    const r = NF.solve(G, 99, { hfa, k: 0.001, tau: 1e9, floor: 1 }, mf);
    const mean = [...r.values()].reduce((t, x) => t + x, 0) / r.size, p = new Map();
    for (const [t, x] of r) p.set(t, keep * (x - mean));
    return p;
  };
  // point-in-time ratings before each week, as home margins (with home field)
  NF.attach = (s, field, mf, v = {}) => {
    const o = { hfa: 1.7, k: 3, tau: 1e9, floor: 1, keep: 0.5, ...v };
    const prior = NF.prior(s, mf, o.keep, o.hfa), G = NF.G[s];
    for (const wk of [...new Set(G.map(g => g.wk))]) {
      const r = NF.solve(G, wk, { ...o, prior }, mf);
      for (const g of G) if (g.wk === wk) { const rh = r.get(g.h), ra = r.get(g.a); g[field] = rh == null || ra == null ? null : rh - ra + (g.neutral ? 0 : o.hfa); }
    }
  };
  // records for a projection f against the opening (spO) and closing (spC) lines, weeks 4+
  NF.report = (s, f, cuts = [1.5, 2.5, 3.5]) => {
    const G = NF.G[s].filter(g => g.wk >= 4 && f(g) != null && g.spO != null && g.spC != null);
    const rm = q => Math.sqrt(G.reduce((t, g) => t + (g.hs - g.as - q(g)) ** 2, 0) / G.length).toFixed(2);
    const out = [`n${G.length} miss ${rm(f)} vs open ${rm(g => -g.spO)} close ${rm(g => -g.spC)}`];
    for (const c of cuts) {
      let wo = 0, lo = 0, wc = 0, lc = 0;
      for (const g of G) {
        const xo = f(g) + g.spO; if (Math.abs(xo) < c) continue;
        const ro = Math.sign(xo) * (g.hs - g.as + g.spO), rc = Math.sign(xo) * (g.hs - g.as + g.spC);
        if (ro > 0) wo++; else if (ro < 0) lo++; if (rc > 0) wc++; else if (rc < 0) lc++;
      }
      out.push(`${c}+ open ${wo}-${lo} close ${wc}-${lc}`);
    }
    return out.join(' | ');
  };
  // the luck fade: bet the side a luck-free rating favors over the plain one by t+ points
  NF.fade = (s, f0, f1, cuts = [1, 2, 3]) => {
    const G = NF.G[s].filter(g => g.wk >= 4 && f0(g) != null && f1(g) != null && g.spO != null && g.spC != null);
    return cuts.map(c => {
      let wo = 0, lo = 0, wc = 0, lc = 0;
      for (const g of G) {
        const D = f1(g) - f0(g); if (Math.abs(D) < c) continue;
        const ro = Math.sign(D) * (g.hs - g.as + g.spO), rc = Math.sign(D) * (g.hs - g.as + g.spC);
        if (ro > 0) wo++; else if (ro < 0) lo++; if (rc > 0) wc++; else if (rc < 0) lc++;
      }
      return `${c}+ open ${wo}-${lo} close ${wc}-${lc}`;
    }).join(' | ');
  };
})(window.NF);
// ---- TeamRankings' NFL predictive ratings as of the day before each game (g.trm, home field 1.6)
(function (NF) {
  const MASCOT = { ARI: 'cardinals', ATL: 'falcons', BAL: 'ravens', BUF: 'bills', CAR: 'panthers', CHI: 'bears', CIN: 'bengals', CLE: 'browns', DAL: 'cowboys', DEN: 'broncos', DET: 'lions', GB: 'packers', HOU: 'texans', IND: 'colts', JAX: 'jaguars', KC: 'chiefs', LV: 'raiders', LAC: 'chargers', LA: 'rams', MIA: 'dolphins', MIN: 'vikings', NE: 'patriots', NO: 'saints', NYG: 'giants', NYJ: 'jets', PHI: 'eagles', PIT: 'steelers', SF: '49ers', SEA: 'seahawks', TB: 'buccaneers', TEN: 'titans', WAS: 'commanders' };
  const parse = html => { const doc = new DOMParser().parseFromString(html, 'text/html'); const out = []; for (const tr of doc.querySelectorAll('table tbody tr')) { const td = tr.querySelectorAll('td'), a = td[1] && td[1].querySelector('a'); const v = td[2] ? Number(td[2].textContent.trim()) : NaN; if (!a || !Number.isFinite(v)) continue; out.push([((a.getAttribute('href') || '').split('/').filter(Boolean).pop() || '').replace(/-/g, ' ').toLowerCase(), v]); } return out; };
  const prevDay = et => new Date(Date.parse(et) - 864e5).toISOString().slice(0, 10);
  NF.loadTR = async s => {
    const dates = [...new Set(NF.G[s].map(g => prevDay(g.et)))].sort(), maps = new Map(); let i = 0;
    const w = async () => { while (i < dates.length) { const d = dates[i++]; try { const rows = parse(await (await fetch(`/api/src/teamrankings?league=nfl&date=${d}`)).text()); const m = new Map(); for (const [ab, mc] of Object.entries(MASCOT)) { const r = rows.find(x => x[0].endsWith(' ' + mc)); if (r) m.set(ab, r[1]); } maps.set(d, m); } catch (e) {} } };
    await Promise.all([w(), w(), w()]);
    let n = 0; for (const g of NF.G[s]) { const m = maps.get(prevDay(g.et)); const rh = m && m.get(g.h), ra = m && m.get(g.a); g.trm = rh == null || ra == null ? null : rh - ra + (g.neutral ? 0 : 1.6); if (g.trm != null) n++; }
    return n;
  };
  // e.g. for (const s of [2025, 2026]) { NF.attach(s, 'pm', NF.M.pts); NF.attach(s, 'ep', NF.M.epa); }
  //      NF.report(2026, g => (g.pm + g.ep) / 2), NF.fade(2026, g => g.pm, g => g.ep)
})(window.NF);
'NF ready';
