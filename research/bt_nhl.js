// NHL research (4.6.0): Overlay's own NHL rating from this season's games, tested against DraftKings.
// Run in the Overlay tab (ESPN's web API is allowed by the page's CSP). Data lands on window.NH.
//   NH.load()         ESPN's header (scores, how each game ended, DraftKings' moneyline, puck line and
//                     total at the open and the close) for 2024-25, 2025-26 and 2026-27 to date, and
//                     the scoreboard's goalie numbers (saves, save %) for shots on goal both ways.
//   NH.attach(s, v)   point-in-time ratings before every game date of season s (g.ov: our home
//                     margin in goals; g.pl: the plain version, without the luck adjustment).
//   NH.ml(s, f, ...)  moneyline records and profit when our win chance beats DraftKings' price.
// The rating: each team's goal margins, adjusted for the opponent and home ice, recent games
// counting more, starting from half of last season's. Luck: goals against the shots that made
// them, the team's shooting and save rates pulled toward the league's (hockey's PDO).
// What it found (Dec 2026; DraftKings' prices on ESPN from Nov 25, 2025; 937 games in 2025-26 and
// 527 in 2026-27 to Dec 14; records from Nov 15 on):
//   - Taking the luck out helps a lot: log loss 0.6851 -> 0.6819 (2025-26) and 0.6787 -> 0.6659
//     (2026-27), with home ice at 0.1 goals (home teams won 52% and 51%, down from 56%) and 3,000
//     shots of league average in each rate (a: 1). DraftKings: 0.6817 / 0.6807 (open / close) in
//     2025-26, 0.6627 / 0.6569 in 2026-27. Its line moves toward our number before games (8% of the
//     gap; at 5+ points of win chance, 143 games moved our way and 89 against in 2025-26).
//   - The moneyline favorite rule (-120 to -300, our win chance 4+ points over the no-vig price):
//     34-21 at the opening prices (+4.8%), 38-19 at the closing ones (+13.7%) with the luck-free
//     rating; plain goals lose (-3% to -14%). Positive in 17 of 18 cells for home ice 0.05-0.15 and
//     a 3-5 point cut; negative with 0.25 home ice. Most of the profit is 2026-27's (12-4 at 4, 17-4 at 3).
//   - Nothing else held up in both seasons: the gap to the price on either side (2025-26 +3%,
//     2026-27 -8%), the luck fade alone, totals (plain or luck-free), betting against a team on
//     the second night of a back-to-back (-6% then +5%). Underdogs as a whole won money in 2025-26
//     (+3%) and lost in 2026-27 (-10% to -13%): the swings in a season are bigger than any edge.
window.NH = window.NH || {};
(function (NH) {
  const pool = async (items, n, fn) => { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; } } })); return out; };
  const days = (from, to) => { const out = []; for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10).replace(/-/g, '')); return out; };
  const etDate = iso => new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 10);
  const num = v => { if (v == null) return null; const s = String(v).trim(); if (/^(pk|even)$/i.test(s)) return s.toLowerCase() === 'even' ? 100 : 0; const n = parseFloat(s.replace(/^[ou+]/i, '')); return Number.isFinite(n) ? n : null; };
  NH.status = NH.status || {};
  NH.SEASONS = { 2025: ['2024-10-04', '2025-04-17'], 2026: ['2025-10-07', '2026-04-16'], 2027: ['2026-10-01', '2026-12-14'] };
  const pick = (x, s, k, f) => num(x && x[s] && x[s][k] && x[s][k][f]);
  NH.header = async (from, to) => {
    const res = await pool(days(from, to), 4, async d => { const j = await (await fetch(`https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=hockey&league=nhl&dates=${d}`, { credentials: 'omit' })).json(); return ((((j.sports || [])[0] || {}).leagues || [{}])[0] || {}).events || []; });
    const seen = new Set(), out = [];
    for (const evs of res) for (const e of evs || []) {
      if (!e || seen.has(e.id) || e.status !== 'post') continue;
      seen.add(e.id);
      const h = (e.competitors || []).find(c => c.homeAway === 'home'), a = (e.competitors || []).find(c => c.homeAway === 'away');
      if (!h || !a) continue;
      const det = String((e.fullStatus && e.fullStatus.type && e.fullStatus.type.detail) || e.summary || '');
      const o = e.odds || {}, ml = o.moneyline, ps = o.pointSpread, tt = o.total;
      out.push({ id: String(e.id), date: e.date, et: etDate(e.date), neutral: !!e.neutralSite, h: String(h.id), a: String(a.id), ha: h.abbreviation, aa: a.abbreviation,
        hs: +h.score, as: +a.score, end: /SO/.test(det) ? 'SO' : /OT/.test(det) ? 'OT' : 'REG', prov: (o.provider && o.provider.name) || '',
        mlhO: pick(ml, 'home', 'open', 'odds'), mlaO: pick(ml, 'away', 'open', 'odds'), mlhC: pick(ml, 'home', 'close', 'odds'), mlaC: pick(ml, 'away', 'close', 'odds'),
        plO: pick(ps, 'home', 'open', 'line'), plhO: pick(ps, 'home', 'open', 'odds'), plaO: pick(ps, 'away', 'open', 'odds'),
        plC: pick(ps, 'home', 'close', 'line'), plhC: pick(ps, 'home', 'close', 'odds'), plaC: pick(ps, 'away', 'close', 'odds'),
        toO: pick(tt, 'over', 'open', 'line'), ovO: pick(tt, 'over', 'open', 'odds'), unO: pick(tt, 'under', 'open', 'odds'),
        toC: pick(tt, 'over', 'close', 'line'), ovC: pick(tt, 'over', 'close', 'odds'), unC: pick(tt, 'under', 'close', 'odds') });
    }
    return out;
  };
  // goalie numbers from the scoreboard, by event id: shots each goalie faced and the goals past him
  // (no empty-net or shootout goals)
  NH.box = async (from, to) => {
    const res = await pool(days(from, to), 4, async d => { const j = await (await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=${d}`, { credentials: 'omit' })).json(); return j.events || []; });
    const out = new Map();
    for (const evs of res) for (const e of evs || []) {
      const c = ((e.competitions || [])[0] || {}).competitors || [];
      const get = x => { const s = new Map((x.statistics || []).map(t => [t.name, Number(t.displayValue)])); const sv = s.get('saves'), p = s.get('savePct'); if (!Number.isFinite(sv) || !Number.isFinite(p) || p <= 0) return null; const sa = Math.round(sv / p); return { sa, ga: Math.max(0, sa - sv) }; };
      const h = c.find(x => x.homeAway === 'home'), a = c.find(x => x.homeAway === 'away');
      if (!h || !a) continue;
      const bh = get(h), ba = get(a);
      if (bh && ba) out.set(String(e.id), { home: bh, away: ba });
    }
    return out;
  };
  NH.load = async () => {
    const S = NH.status; S.state = 'loading'; S.t0 = Date.now();
    try {
      NH.G = {};
      for (const s of [2025, 2026, 2027]) {
        const [G, B] = await Promise.all([NH.header(...NH.SEASONS[s]), NH.box(...NH.SEASONS[s])]);
        let n = 0;
        // home shots = the away goalie's shots faced; home goals on net = the goals past him
        for (const g of G) { const b = B.get(g.id); if (b) { g.sh = b.away.sa; g.gh = b.away.ga; g.sa = b.home.sa; g.ga = b.home.ga; n++; } }
        NH.G[s] = G; S['g' + s] = `${G.length} games, ${n} with shots, ${G.filter(g => g.mlhC != null).length} with closing prices`;
      }
      S.state = 'ready'; S.secs = Math.round((Date.now() - S.t0) / 1000);
    } catch (e) { S.state = 'error'; S.err = String(e); }
  };

  // ---- each game's goals two ways: plain (a shootout counts as a tie) and with luck taken out
  NH.plain = g => (g.end === 'SO' ? [Math.min(g.hs, g.as), Math.min(g.hs, g.as)] : [g.hs, g.as]);
  // luck: goals on net against the shots that made them. A shot's expected chance = the shooter's
  // rate to date + the other goalie's goals-allowed rate - the league's, each pulled toward the
  // league's (ksh / ksv shots of league average); share a of the difference comes out.
  NH.luck = (games, asOf, v) => {
    const cut = Date.parse(asOf), T = new Map();
    let lg = 0, ls = 0;
    const add = (t, gf, sf, gaa, saa) => { let s = T.get(t); if (!s) T.set(t, s = { gf: 0, sf: 0, ga: 0, sa: 0 }); s.gf += gf; s.sf += sf; s.ga += gaa; s.sa += saa; };
    for (const g of games) if (g.sh != null && Date.parse(g.et) < cut) { add(g.h, g.gh, g.sh, g.ga, g.sa); add(g.a, g.ga, g.sa, g.gh, g.sh); lg += g.gh + g.ga; ls += g.sh + g.sa; }
    if (!(ls > 0)) return NH.plain;
    const L = lg / ls, none = { gf: 0, sf: 0, ga: 0, sa: 0 };
    const xsh = t => { const s = T.get(t) || none; return (s.gf + v.ksh * L) / (s.sf + v.ksh); };
    const xga = t => { const s = T.get(t) || none; return (s.ga + v.ksv * L) / (s.sa + v.ksv); };
    const x = (sh, gk) => Math.max(0.02, xsh(sh) + xga(gk) - L);
    return g => {
      const [ph, pa] = NH.plain(g);
      if (g.sh == null) return [ph, pa];
      return [ph - v.a * (g.gh - g.sh * x(g.h, g.a)), pa - v.a * (g.ga - g.sa * x(g.a, g.h))];
    };
  };
  // ---- margins: r_t = (k * prior_t + sum w (m + r_opp)) / (k + sum w), m = margin less home ice
  NH.solve = (games, asOf, o, pts = NH.plain) => {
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
  NH.prior = (games, keep, hca, pts) => { const r = NH.solve(games, null, { hca, k: 0.001, tau: 1e9, floor: 1 }, pts); const p = new Map(); for (const [t, x] of r) p.set(t, keep * x); return p; };
  // point-in-time ratings for every game date: g.ov (with luck out, if v.a) and g.pl (plain)
  NH.attach = (s, v = {}) => {
    const o = { hca: 0.25, k: 8, tau: 45, floor: 0.3, keep: 0.5, ksh: 600, ksv: 1200, a: 0, ...v };
    const games = NH.G[s], dates = [...new Set(games.map(g => g.et))].sort();
    const prior0 = NH.prior(NH.G[s - 1], o.keep, o.hca);
    const prior1 = o.a ? NH.prior(NH.G[s - 1], o.keep, o.hca, NH.luck(NH.G[s - 1], '2099-01-01', o)) : prior0;
    for (const d of dates) {
      const r0 = NH.solve(games, d, { ...o, prior: prior0 });
      const r1 = o.a ? NH.solve(games, d, { ...o, prior: prior1 }, NH.luck(games, d, o)) : r0;
      for (const g of games) {
        if (g.et !== d) continue;
        const e = g.neutral ? 0 : o.hca, f = (r, t) => r.get(t);
        g.pl = f(r0, g.h) == null || f(r0, g.a) == null ? null : f(r0, g.h) - f(r0, g.a) + e;
        g.ov = f(r1, g.h) == null || f(r1, g.a) == null ? null : f(r1, g.h) - f(r1, g.a) + e;
      }
    }
  };

  // ---- prices
  const dec = am => (am > 0 ? 1 + am / 100 : 1 + 100 / -am);
  const imp = am => (am > 0 ? 100 / (am + 100) : -am / (-am + 100));
  NH.noVig = (a, b) => imp(a) / (imp(a) + imp(b));
  const phi = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), y = 1 - 0.3989423 * Math.exp(-x * x / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x >= 0 ? y : 1 - y; };
  NH.pWin = (m, sd = 2.2) => phi(m / sd); // home win chance from a goal margin (overtime splits as in the margin)
  // moneyline: bet the side our chance (blend of ours and the price: share `trust` ours) beats the
  // no-vig price by `t`, at the open (O) or the close (C). Returns records and profit per 100 staked.
  NH.ml = (s, f, t = 0.04, when = 'O', o = {}) => {
    const sd = o.sd || 2.2, from = o.from || '11-15';
    const G = NH.G[s].filter(g => f(g) != null && g['mlh' + when] != null && g['mla' + when] != null && (g.et.slice(5) >= from || g.et.slice(5) < '08-01'));
    const out = {};
    const add = (k, won, price) => { const r = out[k] = out[k] || { w: 0, l: 0, u: 0 }; if (won) { r.w++; r.u += dec(price) - 1; } else { r.l++; r.u -= 1; } };
    for (const g of G) {
      const mh = g['mlh' + when], ma = g['mla' + when], fair = NH.noVig(mh, ma), ours = NH.pWin(f(g), sd);
      const eh = ours - fair, side = eh >= t ? 'h' : -eh >= t ? 'a' : null;
      if (!side) continue;
      const price = side === 'h' ? mh : ma, won = side === 'h' ? g.hs > g.as : g.as > g.hs;
      const fav = price < 0 ? 'fav' : 'dog';
      add(fav, won, price); add('all', won, price);
    }
    return Object.entries(out).map(([k, r]) => `${k} ${r.w}-${r.l} roi ${(100 * r.u / (r.w + r.l)).toFixed(1)}%`).join(' | ');
  };
  // the luck fade on the moneyline: bet the side the luck-free rating likes more than the plain one
  NH.fade = (s, cut = 0.3, when = 'O', o = {}) => {
    const from = o.from || '11-15', out = { all: { w: 0, l: 0, u: 0 }, fav: { w: 0, l: 0, u: 0 }, dog: { w: 0, l: 0, u: 0 } };
    for (const g of NH.G[s]) {
      if (g.ov == null || g.pl == null || g['mlh' + when] == null || !(g.et.slice(5) >= from || g.et.slice(5) < '08-01')) continue;
      const D = g.ov - g.pl; if (Math.abs(D) < cut) continue;
      const side = D > 0 ? 'h' : 'a', price = g['ml' + side + when], won = side === 'h' ? g.hs > g.as : g.as > g.hs;
      for (const k of ['all', price < 0 ? 'fav' : 'dog']) { const r = out[k]; if (won) { r.w++; r.u += dec(price) - 1; } else { r.l++; r.u -= 1; } }
    }
    return Object.entries(out).map(([k, r]) => `${k} ${r.w}-${r.l} roi ${(100 * r.u / (r.w + r.l || 1)).toFixed(1)}%`).join(' | ');
  };
})(window.NH);
'NH ready';
