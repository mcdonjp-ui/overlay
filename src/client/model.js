import { missChance } from './injuries.js';
// Overlay Model v2 — deterministic. The same inputs always produce the same projection,
// pick and confidence. Nothing here is random and nothing reads the clock.

// Each sport's model has its own version (see src/client/models/). This is the shared core's.
export const MODEL_VERSION = '5.2';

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
function coverProbs(mean, sd, line) { // side margin X ~ N(mean, sd); side covers if X + line > 0
  if (Number.isInteger(line)) {
    const lo = phi((-line - 0.5 - mean) / sd), hi = phi((-line + 0.5 - mean) / sd);
    return { win: 1 - hi, push: hi - lo, lose: lo };
  }
  const c = phi((-line - mean) / sd);
  return { win: 1 - c, push: 0, lose: c };
}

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

function priceIt(probs, price) {
  if (price == null || !amToProb(price)) return null;
  const be = amToProb(price), dec = amToDecimal(price);
  const denom = probs.win + probs.lose;
  const p = denom > 0 ? probs.win / denom : 0;
  return { pWin: probs.win, pPush: probs.push, p, be, edge: p - be, ev: probs.win * (dec - 1) - probs.lose, price };
}

// Confidence comes from the edge that is left after the model's win chance has been blended
// with the market's (see projectGame), so it is already conservative: at full input quality a
// Lean needs about 1.8 points of win probability over break-even, a Solid 2.4 and a Strong 3.2.
// A model that still disagrees with the market by a huge amount is more often missing news
// (injuries, lineups) than finding value, so trust tapers past 25 points of disagreement.
function confidenceOf(c, quality) {
  if (!c || !(c.edge > 0)) return 0;
  const base = 100 * (1 - Math.exp(-c.edge / 0.03));
  const d = Math.abs(c.disagree || 0);
  const div = d <= 0.25 ? 1 : Math.max(0.5, 1 - 2 * (d - 0.25));
  return Math.round(clamp(base * quality * div, 0, 99));
}
// Blend the model's chance that a side wins (pushes aside) with the market's no-vig chance.
// trust is the model's share: low early in a season, when ratings are noisy, higher later.
function blendProbs(probs, fair, trust) {
  const den = probs.win + probs.lose;
  const pm = den > 0 ? probs.win / den : 0;
  if (!(trust < 1) || !Number.isFinite(fair) || !(den > 0)) return { probs, pm };
  const pb = trust * pm + (1 - trust) * fair;
  return { probs: { win: pb * den, push: probs.push, lose: (1 - pb) * den }, pm };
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
// Input quality grows with the number of independent sources behind the projection.
export const qualityFor = (n, side) => (n <= 0 ? 0 : side ? Math.min(0.9, 0.74 + 0.04 * n) : Math.min(0.72, 0.5 + 0.06 * n));
// Whether one source's own numbers back a bet; null when it has no number for that bet.
// c: {market, side, line}.
export function partBacks(p, c) {
  if (c.market === 'total') return Number.isFinite(p.total) ? (c.side === 'over' ? p.total > c.line : p.total < c.line) : null;
  if (!Number.isFinite(p.margin)) return null;
  const m = c.side === 'home' ? p.margin : -p.margin;
  return m + (c.market === 'ml' ? 0 : c.line) > 0;
}
// How many sources back a bet on their own numbers.
export function agreement(parts, c) {
  let yes = 0, n = 0;
  for (const p of parts) { const v = partBacks(p, c); if (v == null) continue; n++; if (v) yes++; }
  return { yes, n };
}
// A Strong needs at least three sources and every one of them behind the pick, a Solid can have
// one dissent, a Lean needs a majority. A grade that doesn't hold drops a level.
export function gradeTier(conf, ag) {
  const at = k => TIERS.find(t => t.key === k);
  let t = tierFor(conf);
  if (!ag) return t;
  if (t.key === 'strong' && !(ag.n >= 3 && ag.yes === ag.n)) t = at('solid');
  if (t.key === 'solid' && !(ag.yes >= 2 && ag.yes >= ag.n - 1)) t = at('lean');
  if (t.key === 'lean' && !(ag.yes * 2 > ag.n)) t = at('pass');
  return t;
}
// A moneyline on an underdog priced longer than this is never the pick; the spread usually is.
export const ML_DOG_MAX = 150;

// ---------------------------------------------------------------- the projection
// input: {
//   league, neutral, market (from buildMarket) or null, labels: {home, away} (abbreviations),
//   injuries: {home:{adj,flagged}, away:...}, weather (normalized) or null, outdoor (bool),
//   trust: the model's share when its win chances are blended with the market's (0-1),
//   ...and whatever the sport's model reads (see src/client/models/).
// }
export function projectGame(input) {
  const L = LEAGUES[input.league], S = SPORT_MODELS[input.league];
  if (!L || !S) return { ok: false, reason: 'no-model' };
  const neutral = !!input.neutral;
  const hfa = neutral ? 0 : L.hfa;
  const injH = input.injuries?.home?.adj || 0, injA = input.injuries?.away?.adj || 0;
  const wAdj = input.outdoor && L.kind === 'football' ? weatherAdjustment(input.weather) : 0;
  const trust = Number.isFinite(input.trust) ? clamp(input.trust, 0, 1) : 1;
  const out = S.project(input, { L, hfa, injH, injA, wAdj }) || {};
  const parts = (out.parts || []).filter(p => Number.isFinite(p.margin) || Number.isFinite(p.total));
  const checks = (out.checks || []).filter(p => Number.isFinite(p.margin) || Number.isFinite(p.total));
  const ens = ensemble(parts);
  if (ens.margin == null) return { ok: false, reason: 'no-ratings' };
  const margin = ens.margin;
  let total = ens.total;
  if (total == null && L.kind === 'hockey') total = 2 * L.lgFallback;
  const homePts = total != null ? (total + margin) / 2 : null, awayPts = total != null ? (total - margin) / 2 : null;
  const qSide = out.qSide ?? qualityFor(ens.nSide, true), qTotal = ens.nTotal ? (out.qTotal ?? qualityFor(ens.nTotal, false)) : 0;

  // ---- outcome model
  let pHome, spreadProbs, totalProbs;
  const src = sourcesOf(parts, checks);
  if (L.kind === 'hockey') {
    const dist = hockeyDist(Math.max(0.5, homePts), Math.max(0.5, awayPts));
    pHome = distProbs(dist, c => (c.m > 0 ? 1 : -1)).win;
    // the sources' own win chance, on their margin (and total, else ours)
    if (Number.isFinite(src.margin)) {
      const st = Number.isFinite(src.total) ? src.total : total;
      src.pHome = distProbs(hockeyDist(Math.max(0.5, (st + src.margin) / 2), Math.max(0.5, (st - src.margin) / 2)), c => (c.m > 0 ? 1 : -1)).win;
    }
    spreadProbs = (side, line) => distProbs(dist, c => { const x = (side === 'home' ? c.m : -c.m) + line; return x > 0 ? 1 : x < 0 ? -1 : 0; });
    totalProbs = (side, line) => ens.total == null ? null : distProbs(dist, c => { const x = side === 'over' ? c.t - line : line - c.t; return x > 0 ? 1 : x < 0 ? -1 : 0; });
  } else {
    pHome = phi(margin / L.sigM);
    spreadProbs = (side, line) => coverProbs(side === 'home' ? margin : -margin, L.sigM, line);
    totalProbs = (side, line) => total == null ? null : coverProbs(side === 'over' ? total : -total, L.sigT, side === 'over' ? -line : line);
  }

  const model = { league: S.league, version: S.version, label: S.label };
  const proj = {
    homePts: homePts != null ? r1(homePts) : null, awayPts: awayPts != null ? r1(awayPts) : null,
    margin: r1(margin), total: total != null && ens.total != null ? r1(total) : null,
    pHome, pAway: 1 - pHome, goalie: out.goalie || null, starters: out.starters || null,
    fairMl: { home: probToAm(pHome), away: probToAm(1 - pHome) },
    fairSpreadHome: half(-margin), pace: out.pace || null, trust, lgBase: out.lgBase ?? null, model,
    parts: parts.map(p => ({ key: p.key, label: p.label, margin: Number.isFinite(p.margin) ? r1(p.margin) : null, total: Number.isFinite(p.total) ? r1(p.total) : null })),
    checks: checks.map(p => ({ key: p.key, label: p.label, margin: Number.isFinite(p.margin) ? r1(p.margin) : null, total: Number.isFinite(p.total) ? r1(p.total) : null })),
    src: { margin: Number.isFinite(src.margin) ? r1(src.margin) : null, total: Number.isFinite(src.total) ? r1(src.total) : null, n: src.nMargin },
    adj: { injHome: r1(injH), injAway: r1(injA), weather: wAdj, hfa },
  };

  // ---- price every bet against the consensus market
  // Each side's model chance is blended with the market's no-vig chance before pricing; the raw
  // model chance (pModel) and the market's (pFair) ride along for display.
  const M = input.market;
  const bets = { ml: null, spread: null, total: null };
  const cands = [];
  const priced = (probs, fair, price, q, extra = {}) => {
    const b = blendProbs(probs, fair, trust);
    const r = priceIt(b.probs, price);
    if (!r) return null;
    return Object.assign(r, { pModel: b.pm, pFair: Number.isFinite(fair) ? fair : null, disagree: Number.isFinite(fair) ? b.pm - fair : 0, q }, extra);
  };
  if (M?.ml) {
    const home = priced({ win: pHome, push: 0, lose: 1 - pHome }, M.ml.fairHome, M.ml.home.price, qSide);
    const away = priced({ win: 1 - pHome, push: 0, lose: pHome }, M.ml.fairAway, M.ml.away.price, qSide);
    if (home) cands.push({ market: 'ml', side: 'home', ref: home });
    if (away) cands.push({ market: 'ml', side: 'away', ref: away });
    bets.ml = { home, away };
  }
  if (M?.spread) {
    const home = priced(spreadProbs('home', M.spread.homeLine), M.spread.fairHome, M.spread.home.price, qSide, { line: M.spread.homeLine });
    const away = priced(spreadProbs('away', M.spread.awayLine), 1 - M.spread.fairHome, M.spread.away.price, qSide, { line: M.spread.awayLine });
    if (home) cands.push({ market: 'spread', side: 'home', ref: home });
    if (away) cands.push({ market: 'spread', side: 'away', ref: away });
    bets.spread = { line: M.spread.line, home, away };
  }
  if (M?.total && proj.total != null) {
    const po = totalProbs('over', M.total.line), pu = totalProbs('under', M.total.line);
    const over = po && priced(po, M.total.fairOver, M.total.over.price, qTotal, { line: M.total.line });
    const under = pu && priced(pu, 1 - M.total.fairOver, M.total.under.price, qTotal, { line: M.total.line });
    if (over) cands.push({ market: 'total', side: 'over', ref: over });
    if (under) cands.push({ market: 'total', side: 'under', ref: under });
    bets.total = { line: M.total.line, over, under };
  } else if (M?.total) {
    bets.total = { line: M.total.line, over: null, under: null, noModel: true };
  }

  // ---- the picks (see picksFor): best is the side (spread, or the moneyline in hockey), tot the total
  const pk = picksFor(S, input, { margin, total: proj.total, pHome, trust, pickable: out.pickable !== false, luckGap: out.luckGap, src, goalie: out.goalie || null });
  return { ok: true, proj, bets, best: pk.side, tot: pk.total, model, quality: { side: qSide, total: qTotal },
    winner: { side: pHome >= 0.5 ? 'home' : 'away', p: Math.max(pHome, 1 - pHome) } };
}
// The old way of picking, kept for reference and tests: grade each bet by model confidence and
// source agreement. (It lost: the sources' disagreements with the market were noise or worse.)
export function gradeCandidates(cands, parts) {
  for (const c of cands) {
    const b = c.ref;
    let conf = confidenceOf(b, b.q);
    // A moneyline on a team the model itself expects to lose is a long shot: real value can
    // exist, but it's a shakier play than a side or total with the same edge.
    if (c.market === 'ml' && b.p < 0.5) conf = Math.round(conf * (0.6 + 0.8 * b.p));
    const agree = agreement(parts, { market: c.market, side: c.side, line: b.line ?? 0 });
    const tier = gradeTier(conf, agree);
    // Keep the dial and the grade telling the same story when the sources pull a grade down.
    const above = TIERS[TIERS.indexOf(tier) - 1];
    if (above && conf >= above.min) conf = above.min - 1;
    Object.assign(b, { conf, tier, agree });
    Object.assign(c, b);
  }
  return cands;
}

// ---------------------------------------------------------------- market patterns
// A pattern is a kind of bet with a long record at DraftKings' closing numbers. Each sport's model
// lists its patterns, best first (see src/client/models/). These helpers find them in a game's
// DraftKings lines (dk, from espnDkLines).
// The underdog of the spread, when its line is in [lo, hi). quiet: true only if the line hasn't
// moved since it opened, false only if it has.
export function dogIn(dk, lo, hi, { quiet } = {}) {
  const s = dk && dk.spread;
  if (!s || s.home == null || s.home === 0) return null;
  const side = s.home > 0 ? 'home' : 'away', line = Math.abs(s.home);
  if (!(line >= lo && line < hi)) return null;
  const still = s.homeOpen != null && s.homeOpen === s.home;
  if ((quiet === true && !still) || (quiet === false && still)) return null;
  const price = side === 'home' ? s.homePrice : s.awayPrice;
  return { market: 'spread', side, line, price: price ?? -110 };
}
// The moneyline favorite priced between lo and hi (lo the heavier, e.g. -300 .. -120).
export function favMl(dk, lo, hi, { quiet } = {}) {
  const m = dk && dk.ml;
  if (!m || m.home == null || m.away == null || m.home === m.away) return null;
  const side = m.home < m.away ? 'home' : 'away', price = m[side];
  if (!(price <= hi && price >= lo)) return null;
  if (quiet && (side === 'home' ? m.homeOpen : m.awayOpen) !== price) return null;
  return { market: 'ml', side, line: null, price };
}
// The under, when the total has dropped at least `by` points since it opened.
export function totalDrop(dk, by) {
  const t = dk && dk.total;
  if (!t || t.line == null || t.open == null || !(t.open - t.line >= by)) return null;
  return { market: 'total', side: 'under', line: t.line, price: t.underPrice ?? -110 };
}
export const noVig = (a, b) => { const x = 1 / amToDecimal(a), y = 1 / amToDecimal(b); return x / (x + y); };
// The first of the sport's patterns that fits the game's DraftKings lines: {A, t} or null.
// A pattern about a line that hasn't moved (A.late) is only checked in the last few hours before
// the game: earlier, every line is still at its opening number, and a pick is locked when it
// first appears.
export function patternFor(S, dk, hoursToStart) {
  for (const A of (S && S.angles) || []) {
    if (A.late != null && !(Number.isFinite(hoursToStart) && hoursToStart <= A.late)) continue;
    const t = dk ? A.test(dk) : null;
    if (t && t.price != null) return { A, t };
  }
  return null;
}
const angleOf = A => ({ key: A.key, name: A.name, plain: A.plain, w: A.w, l: A.l, roi: A.roi ?? null, since: A.since });
// A pattern's chance that the bet wins.
function patternP(A, t, dk) {
  const n = A.w + A.l;
  if (t.market === 'ml') {
    // A moneyline's chance starts from the price itself (DraftKings, without its margin) and moves
    // by the pattern's past return, shrunk toward zero by sample size.
    const fair = noVig(dk.ml[t.side], dk.ml[t.side === 'home' ? 'away' : 'home']);
    return { p: clamp(fair * (1 + (A.roi || 0) * n / (n + 300)), 0.02, 0.98), fair };
  }
  // A spread or total is a coin flip until proven otherwise: the record, shrunk toward 50%.
  return { p: (A.w + 50) / (n + 100), fair: null };
}
// 3.1's picks: the first pattern that fits, at the pattern's own grade. Kept for tests.
export function pickAngle(S, dk, labels, hoursToStart) {
  const f = patternFor(S, dk, hoursToStart);
  if (!f) return null;
  const { p, fair } = patternP(f.A, f.t, dk);
  return makePick(S, labels, { ...f.t, p, pFair: fair, tier: f.A.tier, basis: 'pattern', angle: angleOf(f.A) });
}
function makePick(S, labels, b) {
  const d = amToDecimal(b.price), be = 1 / d;
  const label = b.market === 'ml' ? `${labels[b.side]} ML` : b.market === 'spread' ? `${labels[b.side]} ${fmtLine(b.line)}` : `${b.side === 'over' ? 'Over' : 'Under'} ${b.line}`;
  return { market: b.market, side: b.side, label, price: b.price, line: b.line ?? null, p: b.p, pModel: b.pModel ?? b.p, pFair: b.pFair ?? null,
    be, edge: b.p - be, ev: b.p * d - 1, conf: Math.round(b.p * 100), tier: TIERS.find(x => x.key === b.tier) || TIERS[TIERS.length - 1],
    mv: `${S.league} ${S.version}`, basis: b.basis, why: b.why || null, angle: b.angle || null };
}

// ---------------------------------------------------------------- the picks (5.1)
// Every game can have two picks, each worth 1 to 3 stars: a side (the spread; the moneyline in
// hockey) and a total. The ladder is the same in every sport:
//   ★   our number and the outside sources (sourcesOf) are on the same side of DraftKings' line;
//   ★★  ...and a pattern that won in past seasons fits the bet;
//   ★★★ ...and our number is far from the line.
// What counts as a pattern and as "far" is each sport's own, from its tests (the sport model's
// `stars.side` / `stars.total`, src/client/models/). A sport can also make a pick straight from a
// pattern of its own (the NBA's shooting luck, the NFL's wind), and leaves out bets that lost in
// testing. Picks are made against DraftKings' lines (what the tests used), else the consensus.
// A sport's projection can say it isn't the tested model (pickable: false, e.g. its own ratings
// failed to load); then there are no picks.
// Each rule gets the bet our number likes (c) and the game (x), and returns null (no pick) or
// {n: stars, side?: a different side (a pattern pick), kind?, rec?: [won, lost] in tests, ...}.
// 5.1.1: every major game gets a side pick (James: the weekend bettor's games always need one). When
// the rule makes none, a major game (input.major, from the page: every NFL game, bowls and playoffs,
// ranked matchups, national TV) gets our number's side at ★, except a hockey underdog past +150.
export const TIER_OF = ['pass', 'lean', 'solid', 'strong'];
const shrunk = rec => (rec[0] + 50) / (rec[0] + rec[1] + 100);
// The game's month and day on the US East Coast ("12-07"), for rules that only hold part of a season.
export const monthDay = iso => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t - 5 * 3600e3).toISOString().slice(5, 10) : null; };
export function ruleFor(rules, md) {
  for (const r of rules || []) if (!r.when || (md && md >= r.when.from && md < r.when.to)) return r;
  return null;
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
// The side our number likes, against the spread (or, in hockey, the moneyline).
function sideBet(L, X, P) {
  if (L.kind === 'hockey') {
    if (!X.ml || !Number.isFinite(P.pHome) || X.ml.home === X.ml.away) return null;
    const fairHome = noVig(X.ml.home, X.ml.away), d = P.pHome - fairHome;
    if (!Number.isFinite(d) || Math.abs(d) < 0.005) return null;
    const side = d > 0 ? 'home' : 'away', other = side === 'home' ? 'away' : 'home', fair = side === 'home' ? fairHome : 1 - fairHome;
    const ps = Number.isFinite(P.src && P.src.pHome) ? (side === 'home' ? P.src.pHome : 1 - P.src.pHome) : null;
    return { market: 'ml', side, price: X.ml[side], isFav: X.ml[side] < X.ml[other], our: side === 'home' ? P.pHome : 1 - P.pHome, fair, gap: Math.abs(d),
      srcP: ps, agree: ps != null && ps > fair };
  }
  if (!X.spread || !Number.isFinite(P.margin)) return null;
  const gapHome = P.margin + X.spread.home;
  if (Math.abs(gapHome) < 0.05) return null;
  const side = gapHome > 0 ? 'home' : 'away', line = side === 'home' ? X.spread.home : -X.spread.home;
  const sm = P.src ? P.src.margin : null, sg = Number.isFinite(sm) ? sm + X.spread.home : null;
  return { market: 'spread', side, line, gap: Math.abs(gapHome), isDog: line > 0, isFav: line < 0, our: side === 'home' ? P.margin : -P.margin,
    srcOur: Number.isFinite(sm) ? (side === 'home' ? sm : -sm) : null, agree: sg != null && Math.abs(sg) >= 0.05 && Math.sign(sg) === Math.sign(gapHome) };
}
// 5.1.1: a major game where our number sits right on the spread still needs a side: the one the
// outside sources like, else the underdog (taking the points).
function onLine(L, X, P) {
  if (L.kind === 'hockey' || !X.spread || !Number.isFinite(P.margin)) return null;
  const sg = P.src && Number.isFinite(P.src.margin) ? P.src.margin + X.spread.home : 0;
  const home = Math.abs(sg) >= 0.05 ? sg > 0 : X.spread.home > 0;
  const side = home ? 'home' : 'away', line = home ? X.spread.home : -X.spread.home;
  return { market: 'spread', side, line, gap: Math.abs(P.margin + X.spread.home), isDog: line > 0, isFav: line < 0, our: home ? P.margin : -P.margin, srcOur: null, agree: false };
}
// 5.2: the outside sources' side of the spread. College basketball's major-game pick when our number
// and the sources disagree goes with the sources: they won 51% of those against the closing line, our
// number 48% (research/bt_self.js).
function srcSideBet(L, X, P) {
  if (L.kind === 'hockey' || !X.spread || !Number.isFinite(P.margin) || !(P.src && Number.isFinite(P.src.margin))) return null;
  const sg = P.src.margin + X.spread.home;
  if (Math.abs(sg) < 0.05) return null;
  const home = sg > 0, side = home ? 'home' : 'away', line = home ? X.spread.home : -X.spread.home;
  return { market: 'spread', side, line, gap: Math.abs(P.margin + X.spread.home), isDog: line > 0, isFav: line < 0, our: home ? P.margin : -P.margin,
    srcOur: home ? P.src.margin : -P.src.margin, agree: false };
}
// The over or under our total likes.
function totalBet(X, P) {
  if (!X.total || !Number.isFinite(P.total)) return null;
  const d = P.total - X.total.line;
  if (Math.abs(d) < 0.05) return null;
  const st = P.src ? P.src.total : null, sd = Number.isFinite(st) ? st - X.total.line : null;
  return { market: 'total', side: d > 0 ? 'over' : 'under', line: X.total.line, gap: Math.abs(d), our: P.total, srcOur: Number.isFinite(st) ? st : null,
    agree: sd != null && Math.abs(sd) >= 0.05 && Math.sign(sd) === Math.sign(d) };
}
// P: the projection {margin (home), total, pHome, trust (the model's share of a win chance),
// pickable, luckGap, src (sourcesOf, with pHome in hockey)}. Returns {side, total}, each a pick or null.
export function picksFor(S, input, P) {
  const out = { side: null, total: null };
  if (!S || !S.stars || P.pickable === false) return out;
  const labels = input.labels || { home: 'HOME', away: 'AWAY' }, L = LEAGUES[S.league], X = linesOf(input);
  const tr = Number.isFinite(P.trust) ? clamp(P.trust, 0, 1) : 1, x = { input, P, X, post: !!input.postseason, md: monthDay(input.date) };
  const ourSide = side => (side === 'home' ? P.margin : -P.margin);
  // ---- the side
  let c = sideBet(L, X, P);
  let r = S.stars.side ? S.stars.side(c, x) : null;
  if (!(r && r.n >= 1) && input.major) {
    let cm = c || onLine(L, X, P), via = null;
    if (S.fallback === 'sources' && cm && cm.market === 'spread' && !cm.agree) { const s2 = srcSideBet(L, X, P); if (s2) { cm = s2; via = 'sources'; } }
    if (cm && !(cm.market === 'ml' && cm.price > ML_DOG_MAX)) {
      c = cm;
      r = { n: 1, major: true, via, note: via ? 'when our number and the outside sources disagree on a major game, we go with the sources (they won 51% of those in tests, our number 48%)' : 'every major game gets a pick, even when the sources don’t agree' };
    }
  }
  if (r && r.n >= 1) {
    const side = r.side || (c && c.side);
    if (L.kind === 'hockey' && X.ml && side) {
      const other = side === 'home' ? 'away' : 'home', price = X.ml[side], fair = noVig(price, X.ml[other]), pm = side === 'home' ? P.pHome : 1 - P.pHome;
      out.side = makePick(S, labels, { market: 'ml', side, line: null, price, p: tr * pm + (1 - tr) * fair, pModel: pm, pFair: fair, tier: TIER_OF[Math.min(3, r.n)], basis: 'number',
        why: { kind: 'ml', n: r.n, major: !!r.major, our: Math.round(pm * 100), fair: Math.round(fair * 100), line: Math.round(fair * 100), gap: Math.round(100 * (pm - fair)), agree: !!(c && c.agree),
          src: c && c.srcP != null ? Math.round(c.srcP * 100) : null, pattern: r.pattern || null, rec: r.rec || null, roi: r.roi ?? null, note: r.note || '', about: r.about || '',
          goalie: P.goalie ? { adj: r1(side === 'home' ? P.goalie.adj : -P.goalie.adj), home: P.goalie.home.name, away: P.goalie.away.name } : null } });
    } else if (X.spread && side) {
      const line = side === 'home' ? X.spread.home : -X.spread.home;
      const price = side === 'home' ? X.spread.homePrice : X.spread.awayPrice, other = side === 'home' ? X.spread.awayPrice : X.spread.homePrice, fair = noVig(price, other);
      let p, pm;
      if (r.kind === 'luck') { p = pm = shrunk(r.rec); }
      else { const cp = coverProbs(ourSide(side), L.sigM, line); pm = cp.win + cp.lose > 0 ? cp.win / (cp.win + cp.lose) : 0.5; p = tr * pm + (1 - tr) * fair; }
      const gap = r.kind === 'luck' ? r.gap : c ? c.gap : null;
      out.side = makePick(S, labels, { market: 'spread', side, line, price, p, pModel: pm, pFair: fair, tier: TIER_OF[Math.min(3, r.n)], basis: 'number',
        why: { kind: r.kind === 'luck' ? 'luck' : 'spread', n: r.n, major: !!r.major, our: r1(ourSide(side)), line, gap: gap != null ? r1(gap) : null, agree: !!(c && c.agree && c.side === side),
          src: c && c.srcOur != null && c.side === side ? r1(c.srcOur) : null, pattern: r.pattern || null, far: !!r.far, rec: r.rec || null, note: r.note || '', about: r.about || '',
          dog: line > 0 ? true : line < 0 ? false : null, cut: r.kind === 'luck' ? 1.5 : null, via: r.via || null } });
    }
  }
  // ---- the total
  const t = totalBet(X, P), rt = S.stars.total ? S.stars.total(t, x) : null;
  if (rt && rt.n >= 1 && X.total) {
    const side = rt.side || (t && t.side);
    if (side) {
      const price = side === 'over' ? X.total.overPrice : X.total.underPrice, other = side === 'over' ? X.total.underPrice : X.total.overPrice, fair = noVig(price, other);
      let p, pm;
      if (rt.kind === 'wind') { p = pm = shrunk(rt.rec); }
      else {
        const cp = coverProbs(side === 'over' ? P.total : -P.total, L.sigT, side === 'over' ? -X.total.line : X.total.line);
        pm = cp.win + cp.lose > 0 ? cp.win / (cp.win + cp.lose) : 0.5; p = tr * pm + (1 - tr) * fair;
      }
      out.total = makePick(S, labels, { market: 'total', side, line: X.total.line, price, p, pModel: pm, pFair: fair, tier: TIER_OF[Math.min(3, rt.n)], basis: 'number',
        why: { kind: rt.kind === 'wind' ? 'wind' : 'total', n: rt.n, our: Number.isFinite(P.total) ? r1(P.total) : null, line: X.total.line, gap: t ? r1(t.gap) : null,
          agree: !!(t && t.agree && t.side === side), src: t && t.srcOur != null ? r1(t.srcOur) : null, pattern: rt.pattern || null, far: !!rt.far,
          mph: rt.mph ?? null, cut: rt.cut ?? null, move: rt.move ?? null, open: rt.open ?? null, rec: rt.rec || null, note: rt.note || '', about: rt.about || '' } });
    }
  }
  return out;
}
// 5.0's single pick, for code that wants one: the side, else the total, whichever has more stars.
export function pickFor(S, input, P) {
  const { side, total } = picksFor(S, input, P);
  if (!side || !total) return side || total;
  return TIER_OF.indexOf(total.tier.key) > TIER_OF.indexOf(side.tier.key) ? total : side;
}
// The higher-star of two picks (the side on a tie).
export function topPick(a, b) {
  const rank = p => (p && p.tier ? TIER_OF.indexOf(p.tier.key) : -1);
  return rank(b) > rank(a) ? b : a;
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
