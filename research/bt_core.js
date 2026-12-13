// Backtest harness, run inside the Overlay tab (same origin as the worker; ESPN's web API is
// allowed by the page's CSP). Data lands on window.BT; nothing is written to the site.
window.BT = window.BT || { data: {} };
(function (BT) {
  const H = (s, l, d, x) => `https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=${s}&league=${l}&dates=${d}${x || ''}`;
  const SP = { nba: ['basketball', 'nba', ''], ncaab: ['basketball', 'mens-college-basketball', '&groups=50&limit=400'], nhl: ['hockey', 'nhl', ''], nfl: ['football', 'nfl', ''], ncaaf: ['football', 'college-football', '&groups=80&limit=300'] };
  const num = v => { if (v == null) return null; const s = String(v).trim(); if (/^(pk|even)$/i.test(s)) return 0; const n = parseFloat(s.replace(/^[ou]/i, '')); return Number.isFinite(n) ? n : null; };
  BT.pool = async (items, n, fn) => { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch (e) { out[k] = null; } } })); return out; };
  BT.days = (from, to) => { const out = []; for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10).replace(/-/g, '')); return out; };
  BT.etDate = iso => new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 10);
  BT.games = async (lk, from, to) => {
    const [s, l, x] = SP[lk];
    const res = await BT.pool(BT.days(from, to), 4, async d => { const j = await (await fetch(H(s, l, d, x), { credentials: 'omit' })).json(); return ((((j.sports || [])[0] || {}).leagues || [{}])[0] || {}).events || []; });
    const seen = new Set(), out = [];
    for (const evs of res) for (const e of evs || []) {
      if (!e || seen.has(e.id) || e.status !== 'post') continue;
      seen.add(e.id);
      const h = (e.competitors || []).find(c => c.homeAway === 'home'), a = (e.competitors || []).find(c => c.homeAway === 'away');
      if (!h || !a) continue;
      const o = e.odds || {}, ps = o.pointSpread || {}, tt = o.total || {}, ml = o.moneyline || {};
      const g2 = (x, k1, k2) => num(x && x[k1] && x[k1][k2] && (x[k1][k2].line ?? x[k1][k2].odds));
      const T = c => ({ id: String(c.id), ab: c.abbreviation, loc: c.location || '', nm: c.name || '', dn: c.displayName || '' });
      out.push({ id: e.id, lk, date: e.date, et: BT.etDate(e.date), neutral: !!e.neutralSite, h: T(h), a: T(a), hs: +h.score, as: +a.score,
        spC: g2(ps, 'home', 'close') ?? num(o.spread), spO: g2(ps, 'home', 'open'),
        toC: g2(tt, 'over', 'close') ?? num(o.overUnder), toO: g2(tt, 'over', 'open'),
        mlhC: g2(ml, 'home', 'close'), mlaC: g2(ml, 'away', 'close'), mlhO: g2(ml, 'home', 'open'), mlaO: g2(ml, 'away', 'open') });
    }
    return out;
  };
  // ---- names
  BT.normTeam = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[.'’]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/ st$/, ' state');
  BT.normName = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  BT.TORVIK_IDS = { connecticut: '41', 'miami fl': '2390', mississippi: '145', 'mcneese state': '2377', 'illinois chicago': '82', 'sam houston state': '2534', seattle: '2547', 'appalachian state': '2026', 'texas a and m corpus chris': '357', 'cal st northridge': '2463', 'cal st fullerton': '2239', 'new orleans': '2443', 'southeastern louisiana': '2545', umkc: '140', liu: '112358', 'tennessee martin': '2630', 'cal baptist': '2856', 'cal st bakersfield': '2934', 'nicholls state': '2447', 'nebraska omaha': '2437', 'louisiana monroe': '2433', albany: '399', 'grambling state': '2755', 'usc upstate': '2908' };
  // ---- Torvik: every game with T-Rank's pregame line ("Villanova -0.8, 74-73 (53%)")
  BT.torvik = async season => {
    const j = await (await fetch(`/api/src/torvik?season=${season}&kind=sked`, { credentials: 'same-origin' })).json();
    return j.map(r => {
      const [m, d, y] = String(r[1]).split('/');
      const pm = String(r[4] || '').match(/^(.*) (-?[\d.]+), (\d+)-(\d+) \((\d+)%\)/);
      return { date: `20${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`, t1: r[8], t2: r[14], at: / at /.test(String(r[3])), fav: pm ? pm[1] : null, line: pm ? Math.abs(+pm[2]) : null, fs: pm ? +pm[3] : null, ds: pm ? +pm[4] : null, wp: pm ? +pm[5] / 100 : null };
    }).filter(r => r.fav);
  };
  BT.attachTorvik = (games, rows) => {
    const key = new Map();
    for (const g of games) for (const t of [g.h, g.a]) for (const n of [t.loc, t.dn.endsWith(' ' + t.nm) ? t.dn.slice(0, -t.nm.length - 1) : t.dn]) { const k = BT.normTeam(n); if (k && !key.has(k)) key.set(k, t.id); }
    const idOf = n => { const k = BT.normTeam(n); return BT.TORVIK_IDS[k] || key.get(k) || null; };
    const byPair = new Map();
    for (const r of rows) { const i1 = idOf(r.t1), i2 = idOf(r.t2); if (!i1 || !i2) continue; byPair.set(`${r.date}|${[i1, i2].sort().join('|')}`, { r, i1, i2 }); }
    let n = 0;
    for (const g of games) {
      const pair = [g.h.id, g.a.id].sort().join('|');
      const dd = [g.et, new Date(Date.parse(g.et) - 864e5).toISOString().slice(0, 10), new Date(Date.parse(g.et) + 864e5).toISOString().slice(0, 10)];
      const hit = dd.map(d => byPair.get(`${d}|${pair}`)).find(Boolean);
      if (!hit) continue;
      const favId = idOf(hit.r.fav);
      const mHome = favId === g.h.id ? hit.r.line : favId === g.a.id ? -hit.r.line : null;
      if (mHome == null) continue;
      g.tv = { m: mHome, t: hit.r.fs + hit.r.ds, wp: hit.r.wp };
      n++;
    }
    return n;
  };
  // ---- TeamRankings predictive ratings as of a date
  const TR_ALIAS = { uconn: 'connecticut', usc: 'southern california', byu: 'brigham young', tcu: 'texas christian', ucf: 'central florida', lsu: 'louisiana state', smu: 'southern methodist', utep: 'texas el paso', utsa: 'texas san antonio', 'ole miss': 'mississippi', 'app state': 'appalachian state', uic: 'illinois chicago', 'seattle u': 'seattle', 'ut martin': 'tennessee martin', louisiana: 'ul lafayette', 'iu indianapolis': 'iu indy', 'boston university': 'boston u', 'se louisiana': 'southeastern louisiana', 'umass lowell': 'massachusetts lowell', umass: 'massachusetts', 'texas a and m corpus christi': 'texas am cc', ualbany: 'albany', 'long island university': 'liu', 'la clippers': 'los angeles clippers' };
  const trCanon = s => { let n = BT.normName(s).replace(/\ba and m\b/g, 'am').replace(/\ba and t\b/g, 'at'); if (TR_ALIAS[n]) n = TR_ALIAS[n]; n = n.replace(/^cal state /, 'csu ').replace(/^tenn /, 'tennessee '); return n.split(' ').map((w, i) => (w === 'st' && i > 0 ? 'state' : w)).join(' '); };
  const overlap = (a, b) => { const A = a.split(' '), B = b.split(' '); let hit = 0; for (const x of A) if (B.some(y => y === x || (x.length >= 3 && y.startsWith(x)) || (y.length >= 3 && x.startsWith(y)))) hit++; return hit / Math.max(A.length, B.length); };
  BT.parseTR = html => { const doc = new DOMParser().parseFromString(html, 'text/html'); const out = []; for (const tr of doc.querySelectorAll('table tbody tr')) { const td = tr.querySelectorAll('td'), a = td[1] && td[1].querySelector('a'); const v = td[2] ? Number(td[2].textContent.trim()) : NaN; if (!a || !Number.isFinite(v)) continue; out.push([((a.getAttribute('href') || '').split('/').filter(Boolean).pop() || '').replace(/-/g, ' '), v]); } return out; };
  BT.matchTR = (rows, teams) => {
    const byFull = new Map(rows.map(r => [BT.normName(r[0]), r])), byCanon = new Map(rows.map(r => [trCanon(r[0]), r]));
    const used = new Set(), out = new Map(), later = [];
    for (const t of teams) { const r = byFull.get(BT.normName(t.dn)) || byCanon.get(trCanon(t.dn)); if (r && !used.has(r[0])) { used.add(r[0]); out.set(t.id, r[1]); } else if (!r) later.push(t); }
    for (const t of later) {
      const mascot = BT.normName(t.nm); if (!mascot || !t.dn.endsWith(t.nm)) continue;
      const loc = trCanon(t.dn.slice(0, -t.nm.length).trim());
      const c = rows.filter(r => !used.has(r[0]) && BT.normName(r[0]).endsWith(` ${mascot}`)).map(r => ({ r, s: overlap(trCanon(BT.normName(r[0]).slice(0, -mascot.length).trim()), loc) })).sort((x, y) => y.s - x.s);
      if (c[0] && c[0].s >= 0.3 && (!c[1] || c[0].s - c[1].s >= 0.15)) { used.add(c[0].r[0]); out.set(t.id, c[0].r[1]); }
    }
    return out;
  };
  BT.attachTR = async (lk, games, hfa) => {
    const teams = new Map(); for (const g of games) for (const t of [g.h, g.a]) teams.set(t.id, t);
    const dates = [...new Set(games.map(g => new Date(Date.parse(g.et) - 864e5).toISOString().slice(0, 10)))].sort();
    const maps = new Map();
    await BT.pool(dates, 3, async d => { const html = await (await fetch(`/api/src/teamrankings?league=${lk}&date=${d}`, { credentials: 'same-origin' })).text(); maps.set(d, BT.matchTR(BT.parseTR(html), [...teams.values()])); });
    let n = 0;
    for (const g of games) { const m = maps.get(new Date(Date.parse(g.et) - 864e5).toISOString().slice(0, 10)); const rh = m && m.get(g.h.id), ra = m && m.get(g.a.id); if (rh == null || ra == null) continue; g.tr = { m: rh - ra + (g.neutral ? 0 : hfa) }; n++; }
    return { n, dates: dates.length, sizes: [...maps.values()].map(m => m.size) };
  };
  // ---- evaluation helpers
  BT.rec = list => { let w = 0, l = 0, p = 0; for (const x of list) { if (x > 0) w++; else if (x < 0) l++; else p++; } return { w, l, p, pct: w + l ? w / (w + l) : null }; };
  BT.fmt = r => `${r.w}-${r.l}${r.p ? '-' + r.p : ''} ${r.pct == null ? '' : (100 * r.pct).toFixed(1) + '%'}`;
  // side result for the home team against the closing spread: >0 home covered
  BT.atsHome = g => g.hs - g.as + g.spC;
  BT.ouRes = g => g.hs + g.as - g.toC;
  // OLS y = a + b x
  BT.ols = (xs, ys) => { const n = xs.length; const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n; let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; } const b = sxy / sxx, a = my - b * mx; let sse = 0; for (let i = 0; i < n; i++) sse += (ys[i] - a - b * xs[i]) ** 2; const se = Math.sqrt(sse / (n - 2) / sxx); return { a, b, se, n }; };
})(window.BT);
'BT ready'
