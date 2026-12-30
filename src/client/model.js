import { missChance } from './injuries.js';
// Overlay Model v2 — deterministic. The same inputs always produce the same projection,
// pick and confidence. Nothing here is random and nothing reads the clock.

// Each sport's model has its own version (see src/client/models/). This is the shared core's.
export const MODEL_VERSION = '6.1';

// hfa: home edge (points / goals). sigM / sigT: spread of game margins / totals around the
// projection. k: games of regression toward the prior. keep: share of last season's
// above/below-average scoring carried into this season. fullGp: games before the current
// season gets full trust.
export const LEAGUES = {
  nfl:   { key: 'nfl',   label: 'NFL',   espn: 'football/nfl',                       odds: 'americanfootball_nfl',   kind: 'football',   rating: 'standings', hfa: 1.6,  sigM: 13.0, sigT: 13.5, k: 6,  keep: 0.45, lgFallback: 22.0, pi: 'fpi',  fullGp: 8,  days: 7 },
  ncaaf: { key: 'ncaaf', label: 'NCAAF', espn: 'football/college-football',          odds: 'americanfootball_ncaaf', kind: 'football',   rating: 'fpi',       hfa: 2.6,  sigM: 15.5, sigT: 16.5, k: 3,               lgFallback: 28.0,             days: 7 },
  nba:   { key: 'nba',   label: 'NBA',   espn: 'basketball/nba',                     odds: 'basketball_nba',         kind: 'basketball', rating: 'standings', hfa: 2.2,  sigM: 12.0, sigT: 18.0, k: 12, keep: 0.55, lgFallback: 114.5, pi: 'bpi', fullGp: 20, days: 2 },
  ncaab: { key: 'ncaab', label: 'NCAAB', espn: 'basketball/mens-college-basketball', odds: 'basketball_ncaab',       kind: 'basketball', rating: 'bpi',       hfa: 3.2,  sigM: 10.5, sigT: 15.5,                     lgFallback: 75.0,             days: 2 },
  nhl:   { key: 'nhl',   label: 'NHL',   espn: 'hockey/nhl',                         odds: 'icehockey_nhl',          kind: 'hockey',     rating: 'standings', hfa: 0.17, sigM: 2.35, sigT: 2.3,  k: 30, keep: 0.5,  lgFallback: 3.05,  fullGp: 25, days: 2 },
};
export const LEAGUE_ORDER = ['nfl', 'ncaaf', 'nba', 'ncaab', 'nhl'];

// Confidence sets the ceiling for a grade; how many sources back the pick decides whether it
// holds (see gradeTier).
export const TIERS = [
  { key: 'strong', label: '★★★', min: 68 },
  { key: 'solid',  label: '★★',  min: 58 },
  { key: 'lean',   label: '★',   min: 48 },
  { key: 'pass',   label: 'No bet', min: 0 },
];
export function tierFor(conf) {
  if (conf == null) return { key: 'none', label: 'No line' };
  return TIERS.find(t => conf >= t.min);
}

// ---------------------------------------------------------------- math helpers
export function phi(z) { // standard normal CDF (Abramowitz–Stegun 26.2.17, |err| < 7.5e-8)
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-z * z / 2);
  const p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}
export function amToProb(a) {
  a = Number(a);
  if (!Number.isFinite(a) || a === 0 || (a > -100 && a < 100)) return null;
  return a < 0 ? (-a) / (-a + 100) : 100 / (a + 100);
}
export function amToDecimal(a) { a = Number(a); return a < 0 ? 1 + 100 / (-a) : 1 + a / 100; }
export function probToAm(p) {
  if (!(p > 0 && p < 1)) return null;
  return p >= 0.5 ? -Math.round(100 * p / (1 - p)) : Math.round(100 * (1 - p) / p);
}
export function median(arr) {
  const a = arr.filter(x => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const clip = (x, c) => clamp(x, -c, c);
export const lerp = (t, a, b) => a + (b - a) * t;
export const sigm = z => 1 / (1 + Math.exp(-z));
export const logit = p => { const q = clamp(p, 0.003, 0.997); return Math.log(q / (1 - q)); };
export const half = x => Math.round(x * 2) / 2;
export const r1 = x => Math.round(x * 10) / 10;

// ---------------------------------------------------------------- team-name matching
export function normName(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function tokenSet(s) { return new Set(normName(s).split(' ').filter(Boolean)); }
function jaccard(a, b) {
  const A = tokenSet(a), B = tokenSet(b);
  let i = 0; for (const t of A) if (B.has(t)) i++;
  const u = A.size + B.size - i;
  return u ? i / u : 0;
}
// team: ESPN team object {displayName, shortDisplayName, location, name}
export function teamSim(oddsName, team) {
  const o = normName(oddsName);
  if (!o || !team) return 0;
  if (o === normName(team.displayName)) return 1;
  const mascot = normName(team.name), loc = normName(team.location), short = normName(team.shortDisplayName);
  const mascotHit = !!mascot && (o === mascot || o.endsWith(' ' + mascot));
  let s = Math.max(jaccard(o, team.displayName), jaccard(o, `${team.location || ''} ${team.name || ''}`));
  let parts = mascotHit ? 0.55 : 0;
  if (loc && (o === loc || o.startsWith(loc + ' '))) parts += 0.45;
  else if (short && short !== mascot && o.startsWith(short + ' ')) parts += 0.4;
  s = Math.max(s, parts);
  // A shared city is not an identity (LA Lakers vs LA Clippers): without the nickname, stay under the bar.
  if (mascot && !mascotHit) s = Math.min(s, 0.45);
  return s;
}
// games: [{id, date, home:{team}, away:{team}}]; events: Odds API events. Greedy best-first,
// deterministic (stable sort, input order breaks ties).
export function matchOdds(games, events) {
  const cands = [];
  const WINDOW = 18 * 3600e3;
  for (const ev of events || []) {
    const t = Date.parse(ev.commence_time);
    if (!Number.isFinite(t)) continue;
    for (const g of games) {
      const dt = Math.abs(Date.parse(g.date) - t);
      if (!(dt <= WINDOW)) continue;
      const straight = Math.min(teamSim(ev.home_team, g.home.team), teamSim(ev.away_team, g.away.team));
      const crossed = Math.min(teamSim(ev.home_team, g.away.team), teamSim(ev.away_team, g.home.team));
      const swapped = crossed > straight;
      const score = swapped ? crossed : straight;
      if (score < 0.5) continue;
      cands.push({ ev, g, swapped, score: score + 0.05 * (1 - dt / WINDOW) });
    }
  }
  cands.sort((a, b) => b.score - a.score);
  const usedEv = new Set(), out = new Map();
  for (const c of cands) {
    if (usedEv.has(c.ev.id) || out.has(c.g.id)) continue;
    usedEv.add(c.ev.id);
    out.set(c.g.id, { event: c.ev, swapped: c.swapped });
  }
  return out;
}

// ---------------------------------------------------------------- market consensus
function bestBy(list, better) { let b = null; for (const x of list) if (!b || better(x, b)) b = x; return b; }
const decOf = p => amToDecimal(p);

// Sharper books count more in the consensus (their prices are copied into the medians):
// Pinnacle's lines are the market's benchmark; LowVig and BetOnline move early and keep low juice.
export const BOOK_WEIGHT = { pinnacle: 3, lowvig: 2, betonlineag: 2 };
export function buildMarket(ev, swapped) {
  if (!ev) return null;
  const H = swapped ? ev.away_team : ev.home_team;   // Odds API name of the ESPN home team
  const A = swapped ? ev.home_team : ev.away_team;
  const mlH = [], mlA = [], fair = [], sp = [], tot = [];
  const seen = { ml: new Set(), sp: new Set(), tot: new Set() };
  for (const bk of ev.bookmakers || []) {
    const w = BOOK_WEIGHT[bk.key] || 1, rep = (list, x) => { for (let i = 0; i < w; i++) list.push(x); };
    for (const mk of bk.markets || []) {
      const outs = mk.outcomes || [];
      if (mk.key === 'h2h') {
        const oh = outs.find(o => o.name === H), oa = outs.find(o => o.name === A);
        const ph = oh && amToProb(oh.price), pa = oa && amToProb(oa.price);
        if (ph && pa && outs.length === 2) {
          rep(mlH, { price: oh.price, book: bk.title });
          rep(mlA, { price: oa.price, book: bk.title });
          rep(fair, ph / (ph + pa));
          seen.ml.add(bk.title);
        }
      } else if (mk.key === 'spreads') {
        const oh = outs.find(o => o.name === H), oa = outs.find(o => o.name === A);
        if (oh && oa && Number.isFinite(oh.point) && Number.isFinite(oa.point) && amToProb(oh.price) && amToProb(oa.price)) {
          rep(sp, { hp: oh.point, hPrice: oh.price, ap: oa.point, aPrice: oa.price, book: bk.title });
          seen.sp.add(bk.title);
        }
      } else if (mk.key === 'totals') {
        const ov = outs.find(o => /^over$/i.test(o.name)), un = outs.find(o => /^under$/i.test(o.name));
        if (ov && un && Number.isFinite(ov.point) && amToProb(ov.price) && amToProb(un.price)) {
          rep(tot, { pt: ov.point, oPrice: ov.price, uPrice: un.price, book: bk.title });
          seen.tot.add(bk.title);
        }
      }
    }
  }
  const medPrice = list => { const p = median(list.map(x => amToProb(x))); return p == null ? null : probToAm(p); };
  const out = { books: Math.max(seen.ml.size, seen.sp.size, seen.tot.size), ml: null, spread: null, total: null,
    sharp: (ev.bookmakers || []).some(b => b.key === 'pinnacle') };

  if (fair.length) {
    const fh = median(fair);
    out.ml = {
      fairHome: fh, fairAway: 1 - fh,
      home: { price: medPrice(mlH.map(x => x.price)), best: bestBy(mlH, (x, b) => decOf(x.price) > decOf(b.price)) },
      away: { price: medPrice(mlA.map(x => x.price)), best: bestBy(mlA, (x, b) => decOf(x.price) > decOf(b.price)) },
    };
  }
  if (sp.length) {
    const line = half(median(sp.map(x => x.hp)));
    const at = sp.filter(x => x.hp === line);
    const src = at.length ? at : sp;
    const hPrice = medPrice(src.map(x => x.hPrice)), aPrice = medPrice(src.map(x => x.aPrice));
    const ph = amToProb(hPrice), pa = amToProb(aPrice);
    out.spread = {
      line, homeLine: line, awayLine: -line,
      home: { price: hPrice, best: bestBy(sp.map(x => ({ point: x.hp, price: x.hPrice, book: x.book })), (x, b) => x.point > b.point || (x.point === b.point && decOf(x.price) > decOf(b.price))) },
      away: { price: aPrice, best: bestBy(sp.map(x => ({ point: x.ap, price: x.aPrice, book: x.book })), (x, b) => x.point > b.point || (x.point === b.point && decOf(x.price) > decOf(b.price))) },
      fairHome: ph && pa ? ph / (ph + pa) : 0.5,
    };
  }
  if (tot.length) {
    const line = half(median(tot.map(x => x.pt)));
    const at = tot.filter(x => x.pt === line);
    const src = at.length ? at : tot;
    const oPrice = medPrice(src.map(x => x.oPrice)), uPrice = medPrice(src.map(x => x.uPrice));
    const po = amToProb(oPrice), pu = amToProb(uPrice);
    out.total = {
      line,
      over: { price: oPrice, best: bestBy(tot.map(x => ({ point: x.pt, price: x.oPrice, book: x.book })), (x, b) => x.point < b.point || (x.point === b.point && decOf(x.price) > decOf(b.price))) },
      under: { price: uPrice, best: bestBy(tot.map(x => ({ point: x.pt, price: x.uPrice, book: x.book })), (x, b) => x.point > b.point || (x.point === b.point && decOf(x.price) > decOf(b.price))) },
      fairOver: po && pu ? po / (po + pu) : 0.5,
    };
  }
  if (!out.ml && !out.spread && !out.total) return null;
  return out;
}

// ESPN's scoreboard carries one sportsbook's current line for free. Convert it into the event
// shape The Odds API returns, so buildMarket prices it the same way.
const amNum = v => { if (v == null) return null; const s = String(v).trim().toUpperCase(); if (s === 'EVEN' || s === 'EV') return 100; const x = Number(s.replace(/^\+/, '')); return Number.isFinite(x) && Math.abs(x) >= 100 ? x : null; };
const lineNum = v => { if (v == null || v === '') return null; if (/^(pk|even|ev)$/i.test(String(v).trim())) return 0; const x = Number(String(v).replace(/^[ou]/i, '')); return Number.isFinite(x) ? x : null; };
// DraftKings' opening and current numbers as ESPN carries them ("close" is the current line until
// the game starts). The picks are measured on exactly these numbers.
export function espnDkLines(o) {
  if (!o) return null;
  const ml = o.moneyline || {}, ps = o.pointSpread || {}, tt = o.total || {};
  const cur = x => (x && (x.close || x.current)) || {}, opn = x => (x && x.open) || {};
  let sh = lineNum(cur(ps.home).line);
  if (sh == null) sh = lineNum(o.spread);
  let tl = lineNum(cur(tt.over).line);
  if (tl == null) tl = lineNum(o.overUnder);
  const out = {
    book: (o.provider && (o.provider.displayName || o.provider.name)) || 'DraftKings',
    spread: sh == null ? null : { home: sh, homeOpen: lineNum(opn(ps.home).line), homePrice: amNum(cur(ps.home).odds), awayPrice: amNum(cur(ps.away).odds) },
    total: tl == null || !(tl > 0) ? null : { line: tl, open: lineNum(opn(tt.over).line), overPrice: amNum(cur(tt.over).odds), underPrice: amNum(cur(tt.under).odds) },
    ml: null,
  };
  const mh = amNum(cur(ml.home).odds), ma = amNum(cur(ml.away).odds);
  if (mh != null && ma != null) out.ml = { home: mh, away: ma, homeOpen: amNum(opn(ml.home).odds), awayOpen: amNum(opn(ml.away).odds) };
  return out.spread || out.total || out.ml ? out : null;
}
export function espnOddsEvent(o, homeName, awayName, date) {
  if (!o || !homeName || !awayName) return null;
  const cur = x => (x && (x.close || x.current || x.open)) || {};
  const ml = o.moneyline || {}, ps = o.pointSpread || {}, tt = o.total || {};
  const markets = [];
  const mh = amNum(cur(ml.home).odds), ma = amNum(cur(ml.away).odds);
  if (mh != null && ma != null) markets.push({ key: 'h2h', outcomes: [{ name: homeName, price: mh }, { name: awayName, price: ma }] });
  let sh = lineNum(cur(ps.home).line);
  if (sh == null) sh = lineNum(o.spread);             // ESPN's flat "spread" is the home team's line
  const shp = amNum(cur(ps.home).odds), sap = amNum(cur(ps.away).odds);
  if (sh != null && shp != null && sap != null) markets.push({ key: 'spreads', outcomes: [{ name: homeName, price: shp, point: sh }, { name: awayName, price: sap, point: sh === 0 ? 0 : -sh }] });
  let tl = lineNum(cur(tt.over).line);
  if (tl == null) tl = lineNum(o.overUnder);
  const op = amNum(cur(tt.over).odds), up = amNum(cur(tt.under).odds);
  if (tl != null && tl > 0 && op != null && up != null) markets.push({ key: 'totals', outcomes: [{ name: 'Over', price: op, point: tl }, { name: 'Under', price: up, point: tl }] });
  if (!markets.length) return null;
  const book = (o.provider && (o.provider.displayName || o.provider.name)) || 'ESPN';
  return { id: 'espn', commence_time: date, home_team: homeName, away_team: awayName, bookmakers: [{ key: 'espn', title: book, markets }] };
}

// Two line sources: the multi-book snapshot from The Odds API (refreshed sparingly, since credits
// are limited) and the one book ESPN carries live. A fresh snapshot is used as is. Once it's stale,
// each market stays on the multi-book consensus while its line still matches the live line, and
// only the markets that moved switch to the live number.
export function blendMarkets(books, live, ageMin, freshMin = 120) {
  const all = v => ({ ml: v, spread: v, total: v });
  if (!books && !live) return null;
  if (!books) return { ...live, books: 1, src: 'live', from: all('live'), checked: true };
  if (!live || !(ageMin > freshMin)) return { ...books, src: 'books', from: all('books'), checked: !!live };
  const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
  const out = { books: books.books, ml: null, spread: null, total: null, from: {}, checked: true };
  for (const k of ['ml', 'spread', 'total']) {
    const a = books[k], b = live[k];
    let keep;
    if (!b) { keep = !!a; if (a) out.checked = false; }   // nothing live to compare: the snapshot is all there is
    else if (!a) keep = false;
    else if (k === 'ml') keep = near(a.fairHome, b.fairHome, 0.03);
    else if (k === 'spread') keep = a.homeLine === b.homeLine && near(a.fairHome, b.fairHome, 0.04);
    else keep = a.line === b.line && near(a.fairOver, b.fairOver, 0.04);
    out[k] = keep ? a : b;
    out.from[k] = out[k] ? (keep ? 'books' : 'live') : null;
  }
  const used = Object.values(out.from).filter(Boolean);
  out.src = used.every(x => x === 'books') ? 'books' : used.every(x => x === 'live') ? 'live' : 'mixed';
  if (out.src === 'live') out.books = 1;
  return out;
}

// ---------------------------------------------------------------- team ratings
// rows: Map teamId -> {gp, pf, pa}. Returns {teams: Map id -> {off, def, gp, prior}, lg}.
export function standingsRatings(cur, prev, L) {
  const avg = m => { let p = 0, g = 0; for (const t of m.values()) if (t.gp > 0) { p += t.pf; g += t.gp; } return g > 0 ? p / g : null; };
  const lgCur = avg(cur), lgPrev = avg(prev);
  const curGames = [...cur.values()].reduce((s, t) => s + (t.gp || 0), 0);
  // Early in a season the current league average is noisy; lean on last season's.
  const base = lgCur != null && lgPrev != null ? (lgCur * curGames + lgPrev * 200) / (curGames + 200)
    : (lgCur ?? lgPrev ?? L.lgFallback);
  const teams = new Map();
  for (const id of new Set([...cur.keys(), ...prev.keys()])) {
    const c = cur.get(id), p = prev.get(id);
    let offP = base, defP = base;
    if (p && p.gp > 0 && lgPrev) {
      offP = base + L.keep * (p.pf / p.gp - lgPrev);
      defP = base + L.keep * (p.pa / p.gp - lgPrev);
    }
    const gp = c && c.gp > 0 ? c.gp : 0;
    teams.set(id, {
      off: gp ? (c.pf + L.k * offP) / (gp + L.k) : offP,
      def: gp ? (c.pa + L.k * defP) / (gp + L.k) : defP,
      gp, prior: !!(p && p.gp > 0),
    });
  }
  return { teams, lg: base };
}

// last5: [{for, against}] scored/allowed in recent games; regressed toward lg.
export function recentRating(last5, lg, k) {
  const g = (last5 || []).filter(x => Number.isFinite(x.for) && Number.isFinite(x.against));
  if (g.length < 3) return null;
  const n = g.length, f = g.reduce((s, x) => s + x.for, 0), a = g.reduce((s, x) => s + x.against, 0);
  return { off: (f + k * lg) / (n + k), def: (a + k * lg) / (n + k), n };
}

// ---------------------------------------------------------------- injuries
const INJ = {
  nfl: { cap: 6, cats: { passingLeader: 4.0, rushingLeader: 0.8, receivingLeader: 0.8 } },
  nba: { cap: 6, cats: { pointsPerGame: 3.5, rating: 1.5, reboundsPerGame: 1.2, assistsPerGame: 1.2 } },
  nhl: { cap: 0.35, cats: { points: 0.18, goals: 0.10, assists: 0.06 } },
};
// The chance a listed player misses the game (injuries.js).
export function statusWeight(status) { return missChance(status); }
// 3.x's injury weight for a team leader (by his most valuable category in ESPN's box), used when a
// player's own numbers can't be loaded.
export function leaderWeight(leagueKey, leaders, name) {
  const t = INJ[leagueKey], key = normName(name);
  if (!t || !key) return 0;
  let w = 0;
  for (const l of leaders || []) if (normName(l.name) === key) w = Math.max(w, t.cats[l.cat] || 0);
  return w;
}
// leaders: [{cat, name}] for the team; injuries: [{name, status, pos}]. Each player is
// counted once, at his most valuable leader category.
export function injuryImpact(leagueKey, leaders, injuries) {
  const t = INJ[leagueKey];
  if (!t || !leaders || !injuries || !injuries.length) return { adj: 0, flagged: [] };
  const byName = new Map();
  for (const inj of injuries) byName.set(normName(inj.name), inj);
  const seen = new Set(), flagged = [];
  let adj = 0;
  const ordered = [...leaders].sort((a, b) => (t.cats[b.cat] || 0) - (t.cats[a.cat] || 0));
  for (const l of ordered) {
    const w = t.cats[l.cat];
    const key = normName(l.name);
    if (!w || !key || seen.has(key)) continue;
    seen.add(key);
    const inj = byName.get(key);
    if (!inj) continue;
    const sw = statusWeight(inj.status);
    if (!sw) continue;
    adj -= w * sw;
    flagged.push({ name: inj.name, pos: inj.pos || '', status: inj.status, cat: l.cat, pts: r1(w * sw) });
  }
  return { adj: Math.max(-t.cap, adj), flagged };
}

// ---------------------------------------------------------------- weather (outdoor football)
const SNOW_IDS = new Set([19, 20, 21, 22, 23, 24, 25, 26, 29, 43, 44]);
export function weatherAdjustment(w) {
  if (!w) return 0;
  let a = 0;
  const gust = Number(w.gust), precip = Number(w.precip), temp = Number(w.temp), cond = Number(w.cond);
  if (gust >= 25) a -= 3; else if (gust >= 20) a -= 2; else if (gust >= 15) a -= 1;
  if (precip >= 70) a -= 1; else if (precip >= 50) a -= 0.5;
  if (SNOW_IDS.has(cond)) a -= 0.5;
  if (Number.isFinite(temp)) { if (temp <= 20) a -= 1; else if (temp <= 32) a -= 0.5; }
  return Math.max(-4, a);
}

// ---------------------------------------------------------------- outcome probabilities
function poissonPmf(l, n) { const out = [Math.exp(-l)]; for (let k = 1; k <= n; k++) out.push(out[k - 1] * l / k); return out; }
// Hockey: regulation goals ~ Poisson; ties go to OT/shootout (+1 goal to the winner);
// some one-goal games get an empty-net goal late.
export function hockeyDist(lh, la) {
  const N = 14, ENG = 0.38, OT_HOME = 0.52;
  const ph = poissonPmf(lh * 0.95, N), pa = poissonPmf(la * 0.95, N);
  const cells = new Map();
  const add = (m, t, p) => { const k = m + '|' + t; cells.set(k, (cells.get(k) || 0) + p); };
  for (let h = 0; h <= N; h++) for (let a = 0; a <= N; a++) {
    const p = ph[h] * pa[a];
    if (h === a) { add(1, h + a + 1, p * OT_HOME); add(-1, h + a + 1, p * (1 - OT_HOME)); }
    else if (h - a === 1) { add(2, h + a + 1, p * ENG); add(1, h + a, p * (1 - ENG)); }
    else if (a - h === 1) { add(-2, h + a + 1, p * ENG); add(-1, h + a, p * (1 - ENG)); }
    else add(h - a, h + a, p);
  }
  const list = [];
  let tot = 0;
  for (const [k, p] of cells) { const [m, t] = k.split('|').map(Number); list.push({ m, t, p }); tot += p; }
  for (const c of list) c.p /= tot;
  return list;
}
function distProbs(list, f) { // f(cell) -> 1 win, 0 push, -1 lose
  let win = 0, push = 0, lose = 0;
  for (const c of list) { const r = f(c); if (r > 0) win += c.p; else if (r < 0) lose += c.p; else push += c.p; }
  return { win, push, lose };
}

// ---------------------------------------------------------------- sport models
// Every sport has its own model (src/client/models/<sport>.js) with its own version number and
// its own sources. A model returns one projection per source ("parts"): margin is home points
// minus away points with the home edge included, total is combined points (goals in hockey).
// The core averages the parts, prices every bet against the market and grades the pick, so all
// five models are judged the same way.
const SPORT_MODELS = {};
export function registerModel(m) { SPORT_MODELS[m.league] = m; return m; }
export function sportModel(league) { return SPORT_MODELS[league] || null; }
export function ensemble(parts) {
  const avg = key => {
    let s = 0, w = 0;
    // 5.1: a part can weight its total differently from its margin (wt; Overlay's totals rating).
    for (const p of parts) { const v = p[key]; if (Number.isFinite(v)) { const k = key === 'total' && Number.isFinite(p.wt) ? p.wt : Number.isFinite(p.w) ? p.w : 1; s += v * k; w += k; } }
    return w > 0 ? s / w : null;
  };
  return { margin: avg('margin'), total: avg('total'),
    nSide: parts.filter(p => Number.isFinite(p.margin)).length, nTotal: parts.filter(p => Number.isFinite(p.total)).length };
}
// 5.1: the outside sources' own number: every source but Overlay's rating (and the checks a sport
// keeps out of its number), each counted once. ★ needs it on the same side as ours.
export function sourcesOf(parts, checks = []) {
  const xs = [...parts.filter(p => p.key !== 'overlay'), ...checks];
  const avg = k => { const v = xs.map(p => p[k]).filter(Number.isFinite); return v.length ? [v.reduce((a, b) => a + b, 0) / v.length, v.length] : [null, 0]; };
  const [margin, nMargin] = avg('margin'), [total, nTotal] = avg('total');
  return { margin, nMargin, total, nTotal, labels: xs.filter(p => Number.isFinite(p.margin) || Number.isFinite(p.total)).map(p => p.label) };
}
// ---------------------------------------------------------------- the projection
// input: {
//   league, neutral, market (from buildMarket) or null, labels: {home, away} (abbreviations),
//   injuries: {home:{adj,flagged}, away:...}, weather (normalized) or null, outdoor (bool),
//   trust: the model's share when its win chances are blended with the market's (0-1),
//   ...and whatever the sport's model reads (see src/client/models/).
// }
// 6.5: a sport whose winner scores ran high takes `t` off the favorite's chance (college basketball, 1.5 points).
// All of it from 53 to 80, less toward 50, none from 90 up, where they didn't run high. It never changes the side.
export function trimChance(p, t) {
  const f = Math.max(p, 1 - p), q = f - t * clamp((0.9 - f) / 0.1, 0, 1) * clamp((f - 0.5) / 0.03, 0, 1);
  return p >= 0.5 ? q : 1 - q;
}
export function projectGame(input) {
  const L = LEAGUES[input.league], S = SPORT_MODELS[input.league];
  if (!L || !S) return { ok: false, reason: 'no-model' };
  const neutral = !!input.neutral, hockey = L.kind === 'hockey';
  const hfa = neutral ? 0 : L.hfa;
  const injH = input.injuries?.home?.adj || 0, injA = input.injuries?.away?.adj || 0;
  const wAdj = input.outdoor && L.kind === 'football' ? weatherAdjustment(input.weather) : 0;
  const out = S.project(input, { L, hfa, injH, injA, wAdj }) || {};
  const parts = (out.parts || []).filter(p => Number.isFinite(p.margin) || Number.isFinite(p.total));
  const ens = ensemble(parts);
  const W = out.win && Number.isFinite(out.win.z) ? out.win : null; // 6.0: the sport's own winner model
  if (!W && ens.margin == null) return { ok: false, reason: 'no-ratings' };
  const X = linesOf(input), M = input.market, K = S.K;

  // ---- who wins: our chance and DraftKings' price, 60/40 (in log-odds; the share every sport's tests liked)
  const zOurs = W ? W.z : ens.margin / K;
  const fair = X.ml ? noVig(X.ml.home, X.ml.away) : Number.isFinite(M?.ml?.fairHome) ? M.ml.fairHome : X.spread && !hockey ? sigm(-X.spread.home / K) : null;
  const share = Number.isFinite(fair) ? OUR_SHARE : 1;
  const pOurs = sigm(zOurs), pMix = clamp(sigm(share * zOurs + (1 - share) * (share < 1 ? logit(fair) : 0)), 0.01, 0.99), pHome = S.trim ? trimChance(pMix, S.trim) : pMix;

  // ---- the score we'd expect, from the same blend, so it always agrees with who we say wins
  const rawMargin = K * zOurs, rawTotal = Number.isFinite(out.total) ? out.total : ens.total; // a sport's own tested total, else the sources' average
  const sTot = X.total ? X.total.line : null;
  const blendTo = (v, line) => (Number.isFinite(v) ? (Number.isFinite(line) ? OUR_SHARE * v + (1 - OUR_SHARE) * line : v) : null);
  let margin = !hockey && X.spread ? blendTo(rawMargin, -X.spread.home) : K * logit(pHome);
  const least = hockey ? 0.05 : 0.3;
  if ((pHome >= 0.5) !== (margin >= 0) || Math.abs(margin) < least) margin = pHome >= 0.5 ? least : -least;
  let total = blendTo(rawTotal, sTot);
  if (total == null && hockey) total = 2 * L.lgFallback;
  const homePts = total != null ? (total + margin) / 2 : null, awayPts = total != null ? (total - margin) / 2 : null;
  const dist = hockey ? hockeyDist(Math.max(0.5, homePts), Math.max(0.5, awayPts)) : null;
  const src = sourcesOf(parts);

  const model = { league: S.league, version: S.version, label: S.label };
  const proj = {
    homePts: homePts != null ? r1(homePts) : null, awayPts: awayPts != null ? r1(awayPts) : null,
    margin: r1(margin), total: total != null && rawTotal != null ? r1(total) : null,
    pHome, pAway: 1 - pHome, starters: out.starters || null, qbs: out.qbs || null,
    fairMl: { home: probToAm(pHome), away: probToAm(1 - pHome) },
    fairSpreadHome: half(-margin), pace: out.pace || null, lgBase: out.lgBase ?? null, model,
    ours: { pHome: pOurs, margin: r1(rawMargin), total: rawTotal != null ? r1(rawTotal) : null, players: !!(W && W.players) },
    price: { pHome: Number.isFinite(fair) ? fair : null, share: 1 - share },
    pieces: W ? W.pieces.map(p => ({ key: p.key, label: p.label, pts: Math.round(p.pts * 100) / 100 })) : [],
    parts: parts.map(p => ({ key: p.key, label: p.label, margin: Number.isFinite(p.margin) ? r1(p.margin) : null, total: Number.isFinite(p.total) ? r1(p.total) : null })),
    src: { margin: Number.isFinite(src.margin) ? r1(src.margin) : null, total: Number.isFinite(src.total) ? r1(src.total) : null, n: src.nMargin },
    adj: { injHome: r1(injH), injAway: r1(injA), weather: wAdj, hfa },
  };

  // ---- the three scores: who wins, the spread, the total
  const sc = scorePicks(S, input, { pickable: out.pickable !== false, pHome, pOurs, fair, margin: rawMargin, total: rawTotal, luckGap: out.luckGap, dist, X, shown: margin });
  // every bet on the game with its chance, for the table and the tracker form
  const bet = (p, price, line, pf) => { if (price == null || !amToProb(price)) return null; const be = amToProb(price), d = amToDecimal(price); return { price, line, p, pModel: p, pPush: 0, pFair: pf ?? null, be, edge: p - be, ev: p * d - 1, conf: Math.round(100 * p) }; };
  const bets = { ml: null, spread: null, total: null };
  if (X.ml) bets.ml = { home: bet(pHome, X.ml.home, null, fair), away: bet(1 - pHome, X.ml.away, null, Number.isFinite(fair) ? 1 - fair : null) };
  const both = (pk, side) => (pk ? (pk.side === side ? pk.p : 1 - pk.p) : null);
  if (X.spread) { const f = noVig(X.spread.homePrice, X.spread.awayPrice); bets.spread = { line: X.spread.home, home: sc.spread ? bet(both(sc.spread, 'home'), X.spread.homePrice, X.spread.home, f) : null, away: sc.spread ? bet(both(sc.spread, 'away'), X.spread.awayPrice, -X.spread.home, 1 - f) : null }; }
  if (X.total) { const f = noVig(X.total.overPrice, X.total.underPrice); bets.total = sc.total ? { line: X.total.line, over: bet(both(sc.total, 'over'), X.total.overPrice, X.total.line, f), under: bet(both(sc.total, 'under'), X.total.underPrice, X.total.line, 1 - f) } : { line: X.total.line, over: null, under: null, noModel: true }; }
  return { ok: true, proj, bets, best: sc.win, sp: sc.spread, tot: sc.total, model,
    winner: { side: pHome >= 0.5 ? 'home' : 'away', p: Math.max(pHome, 1 - pHome) } };
}
export const noVig = (a, b) => { const x = 1 / amToDecimal(a), y = 1 / amToDecimal(b); return x / (x + y); };

// ================================================================ one score (6.0)
// James's call: no more stars beside a confidence number. Every pick has one score, its chance of being
// right out of 100, and the same scale covers all three bets on a game: who wins, the spread and the
// total. A 65 should win about 65 times in 100 (each sport's tests: models/*.js).
//   Who wins: each sport's own model (its project() returns win.z, the log-odds that the home team wins,
//     built from that sport's best inputs), 60% ours and 40% DraftKings' price. It moves with the news
//     (injuries, starters, lines) until the game starts, like a forecast.
//   Spread and total: how far our number is from DraftKings' line, turned into a chance by what such gaps
//     did in tests (spreadZ / totalZ). They were worth something against an early line and nothing by game
//     time, so `fresh` fades from 1 (12+ hours out) to 0 (2 hours or less). Most sit near 50.
// A pick is one of our plays (play: true, listed and tracked at one unit) when it's a winner in a big
// game or one scored 60+, priced -400 or better (heavier favorites pay pennies), or a spread or total
// scored 55+.
export const OUR_SHARE = 0.6;
export const PLAY = { win: 60, line: 55, heavy: -400 };
export const PICK_TIER = { win: { key: 'win', label: 'Winner' }, line: { key: 'line', label: 'Spread or total' } };
export function freshness(hours, cur, open) {
  const f = Number.isFinite(hours) ? clamp((hours - 2) / 10, 0, 1) : 0;
  return Number.isFinite(cur) && Number.isFinite(open) && Math.abs(cur - open) >= 1 ? f / 2 : f;
}
function makePick(S, labels, b) {
  const priced = b.price != null && !!amToProb(b.price), d = priced ? amToDecimal(b.price) : null, be = priced ? 1 / d : null;
  const label = b.market === 'ml' ? `${labels[b.side]} to win` : b.market === 'spread' ? `${labels[b.side]} ${fmtLine(b.line)}` : `${b.side === 'over' ? 'Over' : 'Under'} ${b.line}`;
  return { market: b.market, side: b.side, label, price: priced ? b.price : null, line: b.line ?? null, p: b.p, pModel: b.pModel ?? b.p, pFair: b.pFair ?? null,
    be, edge: priced ? b.p - be : null, ev: priced ? b.p * d - 1 : null, conf: clamp(Math.round(b.p * 100), 50, 99), tier: PICK_TIER[b.market === 'ml' ? 'win' : 'line'],
    mv: `${S.league} ${S.version}`, basis: 'number', why: b.why || null, play: !!b.play };
}
// P: {pickable, pHome (the blended chance), pOurs, fair, margin and total (our own numbers, unblended),
// luckGap, dist (hockey's goals), X (linesOf), shown}. Returns {win, spread, total}, each a pick or null.
export function scorePicks(S, input, P) {
  const out = { win: null, spread: null, total: null };
  if (!S || P.pickable === false) return out;
  const labels = input.labels || { home: 'HOME', away: 'AWAY' }, L = LEAGUES[S.league], X = P.X || linesOf(input), hockey = L.kind === 'hockey', dk = input.dk || {};
  { // who wins
    const side = P.pHome >= 0.5 ? 'home' : 'away', p = side === 'home' ? P.pHome : 1 - P.pHome, price = X.ml ? X.ml[side] : null, ours = side === 'home' ? P.pOurs : 1 - P.pOurs;
    const pf = Number.isFinite(P.fair) ? (side === 'home' ? P.fair : 1 - P.fair) : null, score = Math.round(100 * p), ok = price != null && !!amToProb(price);
    const play = ok && price >= PLAY.heavy && (!!input.major || score >= PLAY.win);
    out.win = makePick(S, labels, { market: 'ml', side, price: ok ? price : null, p, pModel: ours, pFair: pf, play,
      why: { kind: 'win', big: !!input.major, ours: clamp(Math.round(100 * ours), 1, 99), price: pf != null ? clamp(Math.round(100 * pf), 1, 99) : null, heavy: ok && price < PLAY.heavy } });
  }
  if (X.spread) {
    const L0 = X.spread.home, f = noVig(X.spread.homePrice, X.spread.awayPrice), open = dk.spread ? dk.spread.homeOpen : null;
    let ph, why;
    if (hockey) { // the puck line: mostly DraftKings' own price
      const q = P.dist ? distProbs(P.dist, c => { const x = c.m + L0; return x > 0 ? 1 : x < 0 ? -1 : 0; }) : null;
      const pm = q ? q.win / (q.win + q.lose) : f; ph = 0.25 * pm + 0.75 * f; why = { kind: 'puck' };
    } else {
      const gap = P.margin + L0, fresh = freshness(input.hoursToStart, L0, open), z = S.spreadZ ? S.spreadZ({ gap, luck: Number.isFinite(P.luckGap) ? P.luckGap : 0, fresh, input, spread: L0 }) : 0;
      ph = sigm(z || (gap >= 0 ? 1e-6 : -1e-6)); why = { kind: 'spread', gap: r1(Math.abs(gap)), early: fresh > 0.5 };
    }
    const home = ph >= 0.5, p = home ? ph : 1 - ph, line = home ? L0 : -L0;
    out.spread = makePick(S, labels, { market: 'spread', side: home ? 'home' : 'away', line, price: home ? X.spread.homePrice : X.spread.awayPrice, p, pFair: home ? f : 1 - f,
      play: !hockey && Math.round(100 * p) >= PLAY.line, why: { ...why, our: r1(home ? P.margin : -P.margin), line } });
  }
  const mine = Number.isFinite(P.total); // our own total; a wind pick doesn't need one (6.1)
  if (X.total && (mine || (!hockey && Number.isFinite(input.wind)))) {
    const T = X.total.line, f = noVig(X.total.overPrice, X.total.underPrice), open = dk.total ? dk.total.open : null, gap = mine ? P.total - T : 0;
    let po, why;
    if (hockey) {
      const q = P.dist ? distProbs(P.dist, c => (c.t > T ? 1 : c.t < T ? -1 : 0)) : null;
      const pm = q ? q.win / (q.win + q.lose) : f; po = 0.25 * pm + 0.75 * f; why = { kind: 'goals' };
    } else {
      const fresh = freshness(input.hoursToStart, T, open), moved = Number.isFinite(open) ? Math.sign(gap) * (T - open) : 0;
      const r = S.totalZ ? S.totalZ({ gap, fresh, moved, input, spread: X.spread ? X.spread.home : null }) : 0, z = typeof r === 'number' ? r : r.z;
      if (!mine && !(r && r.kind === 'wind')) return out;
      po = sigm(z || (gap >= 0 ? 1e-6 : -1e-6));
      why = r && r.kind === 'wind' ? { kind: 'wind', mph: r.mph, rec: r.rec, gap: r1(Math.abs(gap)) } : { kind: 'total', gap: r1(Math.abs(gap)), early: fresh > 0.5, moved: moved >= 0.5 ? r1(moved) : null };
    }
    const over = po >= 0.5, p = over ? po : 1 - po;
    out.total = makePick(S, labels, { market: 'total', side: over ? 'over' : 'under', line: T, price: over ? X.total.overPrice : X.total.underPrice, p, pFair: over ? f : 1 - f,
      play: !hockey && Math.round(100 * p) >= PLAY.line, why: { ...why, our: mine ? r1(P.total) : null, line: T } });
  }
  return out;
}
// The lines a pick is made against: DraftKings' (what the tests used), else the consensus.
export function linesOf(input) {
  const dk = input.dk, M = input.market, out = { spread: null, total: null, ml: null };
  if (dk && dk.spread && Number.isFinite(dk.spread.home)) out.spread = { home: dk.spread.home, homePrice: dk.spread.homePrice ?? -110, awayPrice: dk.spread.awayPrice ?? -110 };
  else if (M && M.spread && Number.isFinite(M.spread.homeLine)) out.spread = { home: M.spread.homeLine, homePrice: M.spread.home.price, awayPrice: M.spread.away.price };
  if (dk && dk.total && Number.isFinite(dk.total.line)) out.total = { line: dk.total.line, overPrice: dk.total.overPrice ?? -110, underPrice: dk.total.underPrice ?? -110 };
  else if (M && M.total && Number.isFinite(M.total.line)) out.total = { line: M.total.line, overPrice: M.total.over.price, underPrice: M.total.under.price };
  if (dk && dk.ml && Number.isFinite(dk.ml.home) && Number.isFinite(dk.ml.away)) out.ml = { home: dk.ml.home, away: dk.ml.away };
  else if (M && M.ml && M.ml.home && M.ml.away) out.ml = { home: M.ml.home.price, away: M.ml.away.price };
  return out;
}
export function fmtLine(x) {
  if (x == null || !Number.isFinite(x)) return '';
  if (x === 0) return 'PK';
  return (x > 0 ? '+' : '−') + String(Math.abs(x)).replace(/\.0$/, '');
}
export function fmtPrice(p) {
  if (p == null || !Number.isFinite(Number(p))) return '';
  p = Math.round(Number(p));
  return p > 0 ? `+${p}` : `−${Math.abs(p)}`;
}

// Grade a stored pregame pick against a final score. Returns 'won' | 'lost' | 'push' | null.
export function gradePick(best, homeScore, awayScore) {
  if (!best || !Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return null;
  const m = homeScore - awayScore, t = homeScore + awayScore;
  let x;
  if (best.market === 'ml') x = best.side === 'home' ? m : -m;
  else if (best.market === 'spread') x = (best.side === 'home' ? m : -m) + best.line;
  else x = best.side === 'over' ? t - best.line : best.line - t;
  return x > 0 ? 'won' : x < 0 ? 'lost' : 'push';
}
