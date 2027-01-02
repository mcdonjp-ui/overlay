(() => {
'use strict';

/*__MODEL__*/

// =================================================================== utilities
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
// 6.0: a season of player logs is too big for localStorage; the browser's cache storage holds it.
const Big = {
  async get(k) { try { const r = await (await caches.open('ov-big')).match(`/__ov/${k}`); return r ? await r.json() : null; } catch { return LS.get(k); } },
  async set(k, v) { try { await (await caches.open('ov-big')).put(`/__ov/${k}`, new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } })); } catch { LS.set(k, v); } },
};
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const dayStart = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const footballSeason = d => (d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1);
const endYearSeason = d => (d.getMonth() >= 7 ? d.getFullYear() + 1 : d.getFullYear());
// Nothing is certain: show 99%+ and <1% rather than 100% and 0%.
const pct = p => (p == null || !Number.isFinite(p) ? '–' : p >= 0.995 ? '99%+' : p <= 0.005 ? '<1%' : `${Math.round(p * 100)}%`);
const signed = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d));
const fmtNum = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : Number(x).toFixed(d).replace(/\.0$/, ''));
const gkey = g => `${g.league}:${g.id}`;
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const longDayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

function dayLabel(d) {
  const t0 = dayStart(new Date()), dd = dayStart(d);
  const diff = Math.round((dd - t0) / 86400e3);
  if (diff === 0) return { title: 'Today', sub: dayFmt.format(d) };
  if (diff === 1) return { title: 'Tomorrow', sub: dayFmt.format(d) };
  if (diff === -1) return { title: 'Yesterday', sub: dayFmt.format(d) };
  return { title: longDayFmt.format(d), sub: '' };
}
function whenShort(iso) {
  const d = new Date(iso);
  const diff = Math.round((dayStart(d) - dayStart(new Date())) / 86400e3);
  const t = timeFmt.format(d);
  if (diff === 0) return t;
  if (diff === 1) return `Tmrw ${t}`;
  return `${new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(d)} ${t}`;
}
function agoText(ms) {
  if (!ms) return '';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} hr ago` : `${Math.round(h / 24)} d ago`;
}
function isDark() {
  const t = document.documentElement.getAttribute('data-theme');
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return matchMedia('(prefers-color-scheme: dark)').matches;
}
let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3800);
}

// ---------------- team colors (keep brand hues, guarantee they read on our surface)
const hexRgb = h => { h = String(h || '').replace('#', ''); return /^[0-9a-f]{6}$/i.test(h) ? [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) : null; };
const rgbCss = c => `rgb(${c[0]},${c[1]},${c[2]})`;
const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mixRgb = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb([h, s, l]) {
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map(v => Math.round(v * 255));
}
const grayish = c => Math.max(...c) - Math.min(...c) < 40;
// Keep each team's own hue: walk its lightness until it reads on our surface, only falling back
// to the alternate color when the primary is a neutral (black, white, gray).
function readable(c, surf, dark) {
  if (!c) return null;
  if (contrast(c, surf) >= 2.1) return c;
  const [h, s, l] = rgbToHsl(c);
  for (let i = 1; i <= 16; i++) {
    const nl = dark ? Math.min(0.92, l + i * 0.04) : Math.max(0.12, l - i * 0.04);
    const x = hslToRgb([h, Math.max(s, grayish(c) ? s : 0.45), nl]);
    if (contrast(x, surf) >= 2.1) return x;
  }
  return null;
}
function teamColors(home, away) {
  const dark = isDark();
  const surf = dark ? [23, 25, 29] : [255, 255, 255];
  const pick = t => {
    const p = hexRgb(t.color), a = hexRgb(t.alt);
    const cands = [];
    if (p && !grayish(p)) cands.push(readable(p, surf, dark));
    if (a && !grayish(a)) cands.push(readable(a, surf, dark));
    if (p) cands.push(readable(p, surf, dark));
    if (a) cands.push(readable(a, surf, dark));
    return cands.find(Boolean) || (dark ? [128, 140, 168] : [100, 112, 136]);
  };
  const h = pick(home);
  let a = pick(away);
  if (dist(h, a) < 90) {
    const alts = [hexRgb(away.alt), hexRgb(away.color)].filter(Boolean).map(c => readable(c, surf, dark)).filter(Boolean);
    const alt = alts.find(c => dist(h, c) >= 90);
    if (alt) a = alt;
    else {
      const [hh, ss, ll] = rgbToHsl(a);
      a = hslToRgb([hh, ss, dark ? Math.min(0.85, ll + 0.22) : Math.max(0.15, ll - 0.22)]);
    }
  }
  return { home: rgbCss(h), away: rgbCss(a) };
}

// =================================================================== icons
const IC = {
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  star: '<svg class="star" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6.1L12 16.6 6.6 19.6l1.2-6.1L3.3 9.3l6.1-.7z"/></svg>',
  alert: '<svg class="bi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  pin: '<svg class="fi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  tv: '<svg class="fi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2.5"/><path d="M8 21h8"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  ledger: '<svg class="ticon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5h16"/><path d="M5 15l4.5-4.5 3.5 3.5L19.5 7.5"/><path d="M15 7.5h4.5V12"/></svg>',
};
const WX = {
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2" fill="currentColor" fill-opacity=".25"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>',
  night: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  partly: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3.5v1.3M3.6 8H2.3M4.7 4.7l.9.9M12.4 4.7l-.9.9"/><path d="M5.4 10.6A3.6 3.6 0 1 1 11.6 7"/><path d="M8 20h9.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8.4 12 4 4 0 0 0 8 20z"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 19h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.6-1A4.5 4.5 0 0 0 7 19z"/></svg>',
  rain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 15h10.5a4 4 0 0 0 .5-8A6 6 0 0 0 6.4 6 4.5 4.5 0 0 0 7 15z"/><path d="M8 18.5l-1 2M12.5 18.5l-1 2M17 18.5l-1 2"/></svg>',
  storm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 15h10.5a4 4 0 0 0 .5-8A6 6 0 0 0 6.4 6 4.5 4.5 0 0 0 7 15z"/><path d="M12.5 15l-2 3.5h3L11.5 22"/></svg>',
  snow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 14h10.5a4 4 0 0 0 .5-8A6 6 0 0 0 6.4 5 4.5 4.5 0 0 0 7 14z"/><path d="M8 18h.01M12 20h.01M16 18h.01M10 22h.01M14 22h.01"/></svg>',
  fog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9h14M6 13h14M4 17h12"/></svg>',
  wind: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h8"/></svg>',
  dome: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 19h19M4.5 19v-3a7.5 7.5 0 0 1 15 0v3M12 8.5V5.5"/></svg>',
};
function wxKind(w) {
  const c = Number(w.cond);
  if ([15, 16, 17, 41, 42].includes(c)) return 'storm';
  if ([19, 20, 21, 22, 23, 24, 25, 26, 29, 43, 44].includes(c)) return 'snow';
  if ([12, 13, 14, 18, 39, 40].includes(c)) return 'rain';
  if (c === 11) return 'fog';
  if (Number(w.gust) >= 22 || c === 32) return 'wind';
  if ([6, 7, 8, 38].includes(c)) return 'cloud';
  if ([3, 4, 5, 35, 36, 37].includes(c)) return 'partly';
  if ([33, 34].includes(c)) return 'night';
  if ([1, 2, 30, 31].includes(c)) return 'sun';
  if (Number(w.precip) >= 50) return 'rain';
  return 'partly';
}
const WX_LABEL = { sun: 'Sunny', night: 'Clear', partly: 'Partly cloudy', cloud: 'Cloudy', rain: 'Rain', storm: 'Storms', snow: 'Snow', fog: 'Fog', wind: 'Windy' };

// =================================================================== state
const S = {
  view: LS.get('ov:view', 'top'),
  filter: LS.get('ov:filter', {}),
  leagues: {},
  raw: {},
  summaries: {},
  analyses: {},
  loading: false,
  scoresOnly: false,
  hydrated: false,
  updatedAt: null,
  odds: { remaining: null },
  config: null,
  open: null,
  menu: false,
};
const VIEWS = ['top', ...LEAGUE_ORDER, 'track'];
if (!VIEWS.includes(S.view)) S.view = 'top';

// =================================================================== data loading
async function getJSON(url, { fresh = false, timeout = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { cache: fresh ? 'reload' : 'default', credentials: 'same-origin', signal: ctrl.signal });
    if (r.status === 401) { location.href = '/login'; throw new Error('Signed out'); }
    let body = null;
    try { body = await r.json(); } catch {}
    if (!r.ok) {
      const e = new Error((body && (body.message || body.error)) || `HTTP ${r.status}`);
      e.status = r.status; e.body = body;
      throw e;
    }
    return { data: body, headers: r.headers };
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Timed out');
    throw e;
  } finally { clearTimeout(timer); }
}
const settle = p => p.then(v => ({ ok: true, v }), e => ({ ok: false, e }));
// A slow job doesn't hold up the slate: after `ms` it counts as missing for this load, keeps
// running, and whatever it saves is there for the next one.
const soft = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('still loading')), ms))]);

function parseEvent(ev, lk) {
  const c = ev && ev.competitions && ev.competitions[0];
  if (!c || !Array.isArray(c.competitors)) return null;
  const H = c.competitors.find(x => x.homeAway === 'home'), A = c.competitors.find(x => x.homeAway === 'away');
  if (!H || !A || !H.team || !A.team) return null;
  const team = t => {
    const rec = (t.records || []).find(r => r.type === 'total' || r.name === 'overall') || (t.records || [])[0];
    const rank = t.curatedRank && Number(t.curatedRank.current);
    return {
      id: String(t.team.id), abbr: t.team.abbreviation || (t.team.shortDisplayName || '').slice(0, 4).toUpperCase(),
      name: t.team.displayName || t.team.name || '', short: t.team.shortDisplayName || t.team.name || '',
      color: t.team.color || '', alt: t.team.alternateColor || '', logo: t.team.logo || (t.team.logos && t.team.logos[0] && t.team.logos[0].href) || '',
      record: (rec && rec.summary) || '', rank: rank && rank < 99 ? rank : null,
      score: t.score != null && t.score !== '' && Number.isFinite(Number(t.score)) ? Number(t.score) : null,
      // ESPN's season leaders before the game (5.4: with the category's name, position and numbers, for Claude's preview)
      leaders: (t.leaders || []).map(l => { const x = l.leaders && l.leaders[0], at = x && x.athlete; return { cat: l.name, label: l.displayName || l.shortDisplayName || '', name: (at && at.displayName) || '', pos: (at && at.position && at.position.abbreviation) || '', val: (x && x.displayValue) || '' }; }).filter(l => l.name),
      goalie: lk === 'nhl' ? goalieOf(t) : null, // 5.2: ESPN's expected or confirmed starter
      team: { displayName: t.team.displayName, shortDisplayName: t.team.shortDisplayName, location: t.team.location, name: t.team.name },
    };
  };
  const st = (ev.status && ev.status.type) || {};
  const w = ev.weather;
  const note = ((c.notes || [])[0] || {}).headline || ''; // "College Football Playoff First Round Game", a bowl's name
  return {
    id: String(ev.id), league: lk, date: ev.date, state: st.state || 'pre', completed: !!st.completed,
    post: Number(ev.season && ev.season.type) === 3, // 4.9: bowls and playoffs
    note, cfp: lk === 'ncaaf' && /college football playoff|\bcfp\b|national championship/i.test(note), // 5.1.1
    statusText: st.shortDetail || st.detail || st.description || '',
    neutral: !!c.neutralSite, venue: (c.venue && c.venue.fullName) || '', venueId: String((c.venue && c.venue.id) || ''),
    city: [c.venue && c.venue.address && c.venue.address.city, c.venue && c.venue.address && c.venue.address.state].filter(Boolean).join(', '),
    indoor: c.venue && typeof c.venue.indoor === 'boolean' ? c.venue.indoor : null,
    broadcast: [...new Set((c.broadcasts || []).map((b, i) => [b.market === 'national' ? 0 : 1, i, b]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).flatMap(x => x[2].names || []))].join(' / '),
    sbWeather: w ? { temp: Number.isFinite(Number(w.temperature)) ? Number(w.temperature) : null, gust: null, precip: null, cond: w.conditionId != null ? String(w.conditionId) : null, text: w.displayValue || null } : null,
    espnEv: espnOddsEvent(c.odds && c.odds[0], H.team.displayName, A.team.displayName, ev.date),
    dk: espnDkLines(c.odds && c.odds[0]),
    home: team(H), away: team(A),
  };
}
function parseStandings(json) {
  const out = new Map();
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    const entries = node.standings && node.standings.entries;
    if (Array.isArray(entries)) {
      for (const e of entries) {
        const id = String((e.team && e.team.id) || '');
        if (!id) continue;
        const s = {};
        for (const x of e.stats || []) if (x && x.name && x.value != null && Number.isFinite(Number(x.value))) s[x.name] = Number(x.value);
        let gp = s.gamesPlayed;
        if (!Number.isFinite(gp)) gp = (s.wins || 0) + (s.losses || 0) + (s.ties || 0) + (s.otLosses || 0);
        let pf = s.pointsFor, pa = s.pointsAgainst;
        if (!Number.isFinite(pf) && Number.isFinite(s.avgPointsFor)) pf = s.avgPointsFor * gp;
        if (!Number.isFinite(pa) && Number.isFinite(s.avgPointsAgainst)) pa = s.avgPointsAgainst * gp;
        if (gp > 0 && Number.isFinite(pf) && Number.isFinite(pa) && pf > 0) out.set(id, { gp, pf, pa, abbr: String((e.team && e.team.abbreviation) || '').toUpperCase() });
      }
    }
    if (Array.isArray(node.children)) node.children.forEach(walk);
  };
  walk(json);
  return out;
}
const isFpi = lk => lk === 'ncaaf' || lk === 'nfl';
function parsePowerIndex(json, lk) {
  const out = new Map();
  const want = isFpi(lk) ? 'fpi' : 'bpi';
  // Column positions differ by sport (college BPI has a rank-change column the NBA's lacks), so
  // read them from the feed's own column names when it gives them.
  const names = (((json && json.categories) || []).find(c => c.name === want) || {}).names || [];
  const col = (n, d) => { const i = names.indexOf(n); return i >= 0 ? i : d; };
  const iOff = col('bpioffense', 3), iDef = col('bpidefense', 4);
  for (const t of (json && json.teams) || []) {
    const id = String((t.team && t.team.id) || '');
    const cat = (t.categories || []).find(c => c.name === want);
    const v = (cat && cat.values) || [];
    if (!id || !Number.isFinite(v[0])) continue;
    if (want === 'fpi') out.set(id, { fpi: v[0] });
    else {
      // BPI = offense + defense; only trust the split if it adds up.
      const ok = Number.isFinite(v[iOff]) && Number.isFinite(v[iDef]) && Math.abs(v[iOff] + v[iDef] - v[0]) < 0.6;
      out.set(id, { bpi: v[0], bpiOff: ok ? v[iOff] : null, bpiDef: ok ? v[iDef] : null });
    }
  }
  return out;
}
// ESPN refuses the power-index feed to servers but serves it to browsers, so the page asks for
// it directly and keeps a compact copy for six hours (it only changes about once a day).
async function loadPowerIndex(lk, season, fresh) {
  const key = `ov:pi:${lk}:${season}`;
  const cached = LS.get(key);
  const have = cached && Array.isArray(cached.rows) && cached.rows.length > 0;
  const fromCache = () => new Map(cached.rows.map(r => [r[0], isFpi(lk) ? { fpi: r[1] } : { bpi: r[1], bpiOff: r[2], bpiDef: r[3] }]));
  if (have && !fresh && Date.now() - cached.at < 6 * 3600e3) return fromCache();
  let map = null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(`https://site.web.api.espn.com/apis/fitt/v3/sports/${LEAGUES[lk].espn}/powerindex?season=${season}&limit=1000`, { credentials: 'omit', signal: ctrl.signal });
      if (r.ok) map = parsePowerIndex(await r.json(), lk);
    } finally { clearTimeout(timer); }
  } catch {}
  if (!map || !map.size) {
    try { map = parsePowerIndex((await getJSON(`/api/espn/powerindex?league=${lk}&season=${season}`, { fresh })).data, lk); } catch {}
  }
  if (map && map.size) {
    LS.set(key, { at: Date.now(), rows: [...map].map(([id, v]) => (isFpi(lk) ? [id, v.fpi] : [id, v.bpi, v.bpiOff, v.bpiDef])) });
    return map;
  }
  if (have) return fromCache();
  throw new Error('Power ratings unavailable');
}
// Pace for college basketball. ESPN's team stats give every team's shots, offensive rebounds,
// turnovers and free throws per game, which is enough to count possessions. The page fetches them
// (a few hundred KB, compressed) and keeps a compact copy for 12 hours.
const PACE_K = 3; // games of the national average blended into each team's pace early in the season
async function loadPace(fresh) {
  const key = 'ov:pace:ncaab';
  const cached = LS.get(key);
  const have = cached && Array.isArray(cached.rows) && cached.rows.length > 50 && Number.isFinite(cached.lg);
  const toMap = c => ({ lg: c.lg, at: c.at, teams: new Map(c.rows.map(r => [r[0], { tempo: r[1], gp: r[2] }])),
    names: new Map(c.rows.filter(r => r.length > 3).map(r => [r[0], r.slice(3)])) });
  // v3 caches hold every D-I team and its names; older ones only serve as a fallback.
  if (have && cached.v === 3 && Date.now() - cached.at < (fresh ? 3 : 12) * 3600e3) return toMap(cached);
  // ESPN stops after 400 teams in any one ordering, so take the top 400 and the bottom 200 by
  // scoring; together they cover every team in the feed, all ~365 D-I teams included.
  const page = async ([n, asc]) => {
    const sort = asc ? '&sort=offensive.avgPoints:asc' : '';
    try {
      const r = await fetch(`https://site.web.api.espn.com/apis/common/v3/sports/basketball/mens-college-basketball/statistics/byteam?limit=200&page=${n}${sort}`, { credentials: 'omit' });
      if (r.ok) return await r.json();
    } catch {}
    return (await getJSON(`/api/espn/teamstats?league=ncaab&page=${n}${asc ? '&order=asc' : ''}`, { timeout: 25000 })).data;
  };
  try {
    const pages = await Promise.all([[1, false], [2, false], [1, true]].map(x => page(x).catch(() => null)));
    const seen = new Map();
    for (const j of pages) {
      if (!j || !Array.isArray(j.teams)) continue;
      const off = (j.categories || []).find(c => c.name === 'offensive' && (c.names || []).length);
      const gen = (j.categories || []).find(c => c.name === 'general' && (c.names || []).length);
      if (!off || !gen) continue;
      const ix = n => off.names.indexOf(n), gi = gen.names.indexOf('gamesPlayed');
      const poss = v => (v ? v[ix('avgFieldGoalsAttempted')] - v[ix('avgOffensiveRebounds')] + v[ix('avgTurnovers')] + 0.475 * v[ix('avgFreeThrowsAttempted')] : NaN);
      for (const t of j.teams) {
        const cat = name => (t.categories || []).find(c => c.displayName === name);
        const own = cat('Own Offensive'), opp = cat('Opponent Offensive'), g = cat('Own General');
        const gp = g ? Number(g.values[gi]) : 0;
        const tempo = (poss(own && own.values) + poss(opp && opp.values)) / 2;
        if (gp >= 1 && tempo > 45 && tempo < 100 && t.team && t.team.id) seen.set(String(t.team.id), [String(t.team.id), Math.round(tempo * 10) / 10, gp, locOf(t.team), t.team.nickname || '', t.team.shortDisplayName || '']);
      }
    }
    const rows = [...seen.values()], base = rows.filter(r => r[2] >= 3);
    if (rows.length > 50 && base.length > 20) {
      const rec = { v: 3, at: Date.now(), lg: Math.round((base.reduce((s, r) => s + r[1], 0) / base.length) * 10) / 10, rows };
      LS.set(key, rec);
      return toMap(rec);
    }
  } catch {}
  if (have) return toMap(cached);
  throw new Error('Pace unavailable');
}
// ESPN's "location" (Kansas, UConn, Ole Miss): the display name without the mascot.
const locOf = t => (t && t.displayName && t.name && t.displayName.endsWith(` ${t.name}`) ? t.displayName.slice(0, -t.name.length - 1) : (t && t.displayName) || '');
const normTeam = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[.'’]/g, '')
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/ st$/, ' state');
// Bart Torvik's names that match no ESPN name, keyed to ESPN team ids.
const TORVIK_IDS = {
  connecticut: '41', 'miami fl': '2390', mississippi: '145', 'mcneese state': '2377', 'illinois chicago': '82',
  'sam houston state': '2534', seattle: '2547', 'appalachian state': '2026', 'texas a and m corpus chris': '357',
  'cal st northridge': '2463', 'cal st fullerton': '2239', 'new orleans': '2443', 'southeastern louisiana': '2545',
  umkc: '140', liu: '112358', 'tennessee martin': '2630', 'cal baptist': '2856', 'cal st bakersfield': '2934',
  'nicholls state': '2447', 'nebraska omaha': '2437', 'louisiana monroe': '2433', albany: '399', 'grambling state': '2755',
  'usc upstate': '2908',
};
// Bart Torvik's T-Rank: adjusted offense and defense (points per 100 possessions) and tempo for
// every D-I team, an independent second opinion next to ESPN's BPI. Read through the worker
// (the site sends no CORS headers) and kept for six hours.
async function loadTorvik(season, fresh) {
  const key = `ov:tv:${season}`;
  const cached = LS.get(key);
  const have = cached && Array.isArray(cached.rows) && cached.rows.length > 100;
  if (have && !fresh && Date.now() - cached.at < 6 * 3600e3) return cached.rows;
  try {
    const j = (await getJSON(`/api/src/torvik?season=${season}`, { fresh, timeout: 20000 })).data;
    const rows = (Array.isArray(j) ? j : []).filter(r => Array.isArray(r) && r.length > 44 && [r[4], r[6], r[44]].every(x => Number.isFinite(Number(x))))
      .map(r => [String(r[1]), Number(r[4]), Number(r[6]), Number(r[44]), String(r[3] || '')]);
    if (rows.length > 100) { LS.set(key, { at: Date.now(), rows }); return rows; }
  } catch {}
  if (have) return cached.rows;
  throw new Error('Torvik ratings unavailable');
}
// rows: [name, adjOE, adjDE, adjTempo, record]; names: ESPN id -> [location, nickname, short name].
function mapTorvik(rows, names) {
  if (!rows || !names || !names.size) return null;
  const key = new Map();
  for (const [id, ns] of names) for (const n of ns) { const k = normTeam(n); if (k && !key.has(k)) key.set(k, id); }
  const teams = new Map();
  let oe = 0, t = 0;
  for (const [name, o, d, tempo, rec] of rows) {
    oe += o; t += tempo;
    const k = normTeam(name), id = TORVIK_IDS[k] || key.get(k);
    const gp = String(rec).split('-').reduce((s, x) => s + (Number(x) || 0), 0);
    if (id && !teams.has(id)) teams.set(id, { oe: o, de: d, t: tempo, gp });
  }
  return { teams, lg: { oe: oe / rows.length, t: t / rows.length }, matched: teams.size, total: rows.length };
}
function torvikFor(TV, g) {
  const h = TV && TV.teams.get(g.home.id), a = TV && TV.teams.get(g.away.id);
  return h && a ? { home: h, away: a, lg: TV.lg } : null;
}
// Overlay's own college basketball ratings (ratings.js), rebuilt from every game in Torvik's
// season file at most every six hours. Last season's file sets each team's starting point once;
// that never changes, so it's kept for good.
const r2 = x => Math.round(x * 100) / 100;
async function loadOverlayNcaab(season, fresh) {
  const key = `ov:ovb:${season}`;
  const cached = LS.get(key);
  if (cached && cached.v === 2 && !fresh && Date.now() - cached.at < 6 * 3600e3) return cached;
  try {
    const pk = `ov:ovp:${season - 1}`;
    let prior = LS.get(pk);
    if (!prior || prior.v !== 2 || !Array.isArray(prior.teams)) {
      const rows = (await getJSON(`/api/src/torvik?season=${season - 1}&kind=sked`, { timeout: 30000 })).data;
      const p = efficiencyPrior(torvikGameLogs(rows));
      if (!p || p.size < 100) throw new Error('last season unavailable');
      prior = { v: 2, at: Date.now(), teams: [...p].map(([n, t]) => [n, r2(t.o), r2(t.d), r2(t.t)]) };
      LS.set(pk, prior);
    }
    const pmap = new Map(prior.teams.map(([n, o, d, t]) => [n, { o, d, t }]));
    const rows = (await getJSON(`/api/src/torvik?season=${season}&kind=sked`, { fresh, timeout: 30000 })).data;
    let R = currentEfficiency(torvikGameLogs(rows), pmap);
    if (!R) { // no games yet: last season's starting points
      const avg = k => prior.teams.reduce((s, x) => s + x[k], 0) / prior.teams.length;
      R = { teams: new Map([...pmap].map(([n, t]) => [n, { ...t, n: 0 }])), lgE: (avg(1) + avg(2)) / 2, lgT: avg(3), hca: EFF.hca };
    }
    const out = { v: 2, at: Date.now(), lgE: R.lgE, lgT: R.lgT, hca: R.hca, teams: [...R.teams].map(([n, t]) => [n, r2(t.o), r2(t.d), r2(t.t), t.n]) };
    LS.set(key, out);
    return out;
  } catch (e) {
    if (cached && cached.v === 2) return cached;
    throw new Error(`Overlay ratings unavailable (${e.message})`);
  }
}
// Every name an ESPN team goes by: the stats feed's (id -> names), then the slate's own.
function teamNames(base, games) {
  const m = new Map(base || []);
  for (const g of games) for (const t of [g.home, g.away]) {
    const ns = [t.team && t.team.location, t.team && t.team.shortDisplayName, t.team && t.team.displayName].filter(Boolean);
    if (ns.length) m.set(t.id, [...(m.get(t.id) || []), ...ns]);
  }
  return m;
}
// ESPN team id -> rating, matched the way Torvik's names are.
function mapOverlay(OV, names) {
  if (!OV || !Array.isArray(OV.teams) || !names || !names.size) return null;
  const key = new Map();
  for (const [id, ns] of names) for (const n of ns) { const k = normTeam(n); if (k && !key.has(k)) key.set(k, id); }
  const teams = new Map(), place = new Map(OV.teams.slice().sort((a, b) => (b[1] - b[2]) - (a[1] - a[2])).map((x, i) => [x[0], i + 1])); // 6.4: its rank in our ratings
  for (const [name, o, d, t, n] of OV.teams) {
    const k = normTeam(name), id = TORVIK_IDS[k] || key.get(k);
    if (id && !teams.has(id)) teams.set(id, { o, d, t, n, rk: place.get(name) });
  }
  return { teams, R: { lgE: OV.lgE, lgT: OV.lgT, hca: OV.hca }, at: OV.at };
}
// Overlay's own NFL ratings (ratings.js): every final this season, week by week from ESPN, from
// last season's starting point. Finished weeks never change, so they're kept.
async function loadOverlayNfl(season, fresh) {
  const key = `ov:ovn:${season}`;
  const c = LS.get(key);
  const store = c && c.v === 1 && c.weeks ? c : { v: 1, weeks: {} };
  const cur = (await getJSON('/api/espn/scoreboard?league=nfl&date=current', { fresh })).data || {};
  const type = Number(cur.season && cur.season.type) || 2, wk = Number(cur.week && cur.week.number) || 1;
  const want = [];
  const lastReg = type === 3 ? 18 : type === 2 ? wk : 0;
  for (let w = 1; w <= lastReg; w++) want.push([2, w]);
  if (type === 3) for (let w = 1; w <= wk; w++) want.push([3, w]);
  const isCur = (t, w) => t === type && w === wk;
  const finals = ev => {
    const out = [];
    for (const e of ev || []) {
      const g = parseEvent(e, 'nfl');
      if (!g || g.state !== 'post' || !g.completed || !Number.isFinite(g.home.score) || !Number.isFinite(g.away.score)) continue;
      out.push([g.home.id, g.away.id, g.home.score, g.away.score, g.neutral ? 1 : 0]);
    }
    return out;
  };
  await pool(want.filter(([t, w]) => isCur(t, w) || !store.weeks[`${t}:${w}`]), 4, async ([t, w]) => {
    const evs = isCur(t, w) ? cur.events : null;
    try {
      const list = evs || ((await getJSON(`/api/espn/scoreboard?league=nfl&season=${season}&week=${w}${t === 3 ? '&seasontype=3' : ''}&done=1`)).data || {}).events || [];
      const done = list.length > 0 && list.every(e => ((e.status || {}).type || {}).completed || /post/.test(((e.status || {}).type || {}).state || ''));
      const res = finals(list);
      if (!isCur(t, w) && done) store.weeks[`${t}:${w}`] = res;
      else store.cur = { k: `${t}:${w}`, res };
    } catch {}
  });
  LS.set(key, store);
  const games = [];
  for (const [k, list] of Object.entries(store.weeks)) for (const [h, a, hs, as, n] of list) games.push({ h, a, hs, as, neutral: !!n, k });
  if (store.cur && !store.weeks[store.cur.k]) for (const [h, a, hs, as, n] of store.cur.res) games.push({ h, a, hs, as, neutral: !!n });
  const prior = NFL_PRIOR.season === season - 1 ? new Map(Object.entries(NFL_PRIOR.teams)) : null;
  if (!games.length && !prior) throw new Error('no NFL results yet');
  // 5.1: Overlay's totals rating (points scored and allowed, opponent-adjusted) from the same games.
  const tp = NFL_TOT_PRIOR.season === season - 1 ? new Map(Object.entries(NFL_TOT_PRIOR.teams)) : null;
  const out = { ratings: solveMargins(games, { prior }), tot: solveOffDef(games, { ...TOTALS_NFL, prior: tp }), games: games.length, at: Date.now() };
  // 6.0: the quarterbacks: every start this season from Sleeper, on top of what each did before it.
  if (NFL_TEAM_PRIOR.season === season - 1) try {
    const logs = await loadQbLogs(season, type === 3 ? 18 : type === 2 ? wk : 0, fresh);
    const G = [...Object.entries(store.weeks), ...(store.cur && !store.weeks[store.cur.k] ? [[store.cur.k, store.cur.res]] : [])].flatMap(([k, list]) => { const [ty, w] = k.split(':').map(Number); return list.map(([h, a, hs, as, n]) => ({ wk: ty === 3 ? 18 + w : w, h: NFL_SLP[h], a: NFL_SLP[a], hs, as, neutral: !!n })); }).filter(g => g.h && g.a);
    out.nq = solveNflQb(G, logs, { prior: NFL_QB_PRIOR.q, teamPrior: NFL_TEAM_PRIOR.teams, lg0: NFL_QB_PRIOR.lg, key: playerKey });
  } catch {}
  return out;
}
// ESPN's team ids to Sleeper's team codes.
const NFL_SLP = { 1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN', 11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WAS', 29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU' };
// Every quarterback's line in every game, a week at a time (finished weeks are kept for good).
async function loadQbLogs(season, upto, fresh) {
  const key = `ov:qlg:nfl:${season}`, c = await Big.get(key), store = c && c.v === 2 ? c : { v: 2, w: {} }, now = Date.now(), want = []; // (v2: 6.1, with his runs)
  for (let w = 1; w <= upto; w++) { const x = store.w[w]; if (!x || (!x.done && (fresh || now - x.at > 30 * 60e3))) want.push(w); }
  let hit = 0;
  await pool(want, 4, async w => {
    const list = (await getJSON(`/api/src/sleeper?sport=nfl&kind=week&season=${season}&week=${w}`, { fresh, timeout: 15000 })).data;
    if (!Array.isArray(list)) return;
    const rows = [];
    for (const x of list) {
      const st = (x && x.stats) || {}, p = x && x.player, n = k => Number(st[k]) || 0;
      if (!p || !x.team || !(n('pass_att') + n('pass_sack') >= 1)) continue;
      rows.push([x.team, `${p.first_name || ''} ${p.last_name || ''}`.trim(), n('pass_att'), n('pass_yd'), n('pass_td'), n('pass_int'), n('pass_sack'), n('pass_sack_yds'), n('rush_att'), n('rush_yd'), n('rush_td'), n('fum_lost')]);
    }
    if (rows.length || w < upto) { store.w[w] = { at: now, done: w < upto - 1, rows }; hit++; }
  });
  if (hit) await Big.set(key, store);
  const out = Object.entries(store.w).flatMap(([w, x]) => x.rows.map(([team, name, att, yds, td, int, sk, skYds, car, ryd, rtd, fl]) => ({ wk: Number(w), team, name, att, yds, td, int, sk, skYds, car, ryd, rtd, fl })));
  if (!out.length && upto > 2) throw new Error('no quarterback logs');
  return out;
}
// Who starts at quarterback, and what he's worth: the team's latest starter, or its main one when he's
// back from missing a game or two; if he's listed as out (or might be), his backup by that chance.
function nflStarter(raw, g, side) {
  const Q = raw.ovr && raw.ovr.nq, code = NFL_SLP[g[side].id];
  if (!Q || !code || !Q.r.has(code)) return null;
  const S = Q.starts.get(code) || [], hurt = new Map((raw.inj && raw.inj.get(String(g[side].id)) || []).map(i => [playerKey(i.full || i.name), i]));
  const miss = nm => missChance((hurt.get(playerKey(nm)) || {}).status), latest = S.length ? S[S.length - 1].name : null;
  const db = new Map(); for (const x of S.slice(-8)) db.set(x.name, (db.get(x.name) || 0) + 1);
  const main = [...db].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || null;
  const run = S.length > 1 && S[S.length - 2].name === latest;
  const who = main && latest && main !== latest && !hurt.has(playerKey(main)) && !run ? main : latest; // back after one missed game
  if (!who) return { r: Q.r.get(code), q: Q.backup, name: '' };
  const m = miss(who), next = [...new Set(S.slice().reverse().map(x => x.name))].find(n => n !== who && miss(n) < 0.5), alt = next ? Q.q(next) : Q.backup;
  return { r: Q.r.get(code), q: (1 - m) * Q.q(who) + m * alt, name: m >= 0.5 ? next || 'the backup' : who, usual: main, status: (hurt.get(playerKey(who)) || {}).status || '', out: m >= 0.5 ? who : '' };
}
// 4.9: Overlay's own college football ratings (ratings.js, solveMargins with CFB_RATE): every FBS
// game this season against another FBS team, week by week from ESPN's FBS boards, bowls included,
// from last season's final ratings (NCAAF_PRIOR). FBS teams are last season's plus any team with six
// games on those boards. Finished weeks never change, so they're kept; open weeks are read again.
async function loadOverlayNcaaf(season, fresh) {
  const key = `ov:ovcf:${season}`;
  const c = LS.get(key);
  const store = c && c.v === 1 && c.weeks ? c : { v: 1, weeks: {} };
  store.open = {};
  const cur = (await getJSON('/api/espn/scoreboard?league=ncaaf&date=current', { fresh })).data || {};
  const type = Number(cur.season && cur.season.type) || 2, wk = Number(cur.week && cur.week.number) || 1;
  const yr = Number(cur.season && cur.season.year) || season;
  const over = yr !== season || type >= 3; // the regular season is done: every week up to 16 is final
  const want = [];
  for (let w = 1; w <= (over ? 16 : type === 2 ? wk : 0); w++) want.push([2, w]);
  if (over) want.push([3, 1]); // ESPN keeps every bowl in one postseason "week"
  const isCur = (t, w) => yr === season && t === type && w === wk;
  const finals = ev => {
    const out = [];
    for (const e of ev || []) {
      const g = parseEvent(e, 'ncaaf');
      if (!g || g.state !== 'post' || !g.completed || !Number.isFinite(g.home.score) || !Number.isFinite(g.away.score)) continue;
      out.push([g.id, g.home.id, g.away.id, g.home.score, g.away.score, g.neutral ? 1 : 0]);
    }
    return out;
  };
  await pool(want.filter(([t, w]) => isCur(t, w) || !store.weeks[`${t}:${w}`]), 4, async ([t, w]) => {
    const k = `${t}:${w}`;
    try {
      const list = isCur(t, w) ? cur.events || [] : ((await getJSON(`/api/espn/scoreboard?league=ncaaf&season=${season}&week=${w}${t === 3 ? '&seasontype=3' : ''}&done=1`)).data || {}).events || [];
      const done = list.every(e => ((e.status || {}).type || {}).completed);
      // an empty week past the regular season simply didn't happen
      if (!isCur(t, w) && done && (list.length || (over && t === 2))) store.weeks[k] = finals(list);
      else store.open[k] = finals(list);
    } catch {}
  });
  const { open, ...keepStore } = store;
  LS.set(key, keepStore);
  const seen = new Set(), all = [];
  for (const list of [...Object.values(store.weeks), ...Object.values(open)]) for (const [id, h, a, hs, as, n] of list) if (!seen.has(id)) { seen.add(id); all.push({ h, a, hs, as, neutral: !!n }); }
  const prior = NCAAF_PRIOR.season === season - 1 ? new Map(Object.entries(NCAAF_PRIOR.teams)) : null;
  const cnt = new Map();
  for (const g of all) for (const t of [g.h, g.a]) cnt.set(t, (cnt.get(t) || 0) + 1);
  const fbs = t => (prior && prior.has(t)) || (cnt.get(t) || 0) >= 6;
  const games = all.filter(g => fbs(g.h) && fbs(g.a));
  if (!games.length && !prior) throw new Error('no college football results yet');
  return { ratings: solveMargins(games, { ...CFB_RATE, prior }), games: games.length, at: Date.now() };
}
// 4.4: Overlay's own NBA ratings (ratings.js, solveNba): every final this season, day by day from
// ESPN with each team's threes and free throws, from half of last season's rating (NBA_PRIOR). Two
// versions, plain and with shooting luck taken out; the gap between them is the shooting-luck fade.
// Finished days never change, so they're kept; today is read fresh.
async function loadOverlayNba(season, fresh) {
  const key = `ov:ovnba:${season}`;
  const c = LS.get(key);
  const store = c && c.v === 1 && c.days ? c : { v: 1, days: {} };
  const etDay = ms => new Date(ms - 5 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
  const today = etDay(Date.now()), want = [];
  for (let t = Date.parse(`${season - 1}-10-01T12:00:00Z`); etDay(t) <= today; t += 864e5) want.push(etDay(t));
  const STAT = ['threePointFieldGoalsMade', 'threePointFieldGoalsAttempted', 'freeThrowsMade', 'freeThrowsAttempted'];
  const finals = evs => {
    const out = [];
    for (const e of evs || []) {
      if (((e.season || {}).type) === 1) continue; // preseason
      const comp = (e.competitions || [])[0] || {}, st = ((e.status || comp.status || {}).type || {});
      if (!st.completed) continue;
      const cs = comp.competitors || [], h = cs.find(x => x.homeAway === 'home'), a = cs.find(x => x.homeAway === 'away');
      if (!h || !a || !h.team || !a.team) continue;
      const hs = Number(h.score), as = Number(a.score);
      if (!Number.isFinite(hs) || !Number.isFinite(as)) continue;
      const box = x => { const m = new Map((x.statistics || []).map(t => [t.name, Number(t.displayValue)])); return STAT.map(k => m.get(k)); };
      out.push([String(h.team.id), String(a.team.id), hs, as, comp.neutralSite ? 1 : 0, ...box(h), ...box(a)]);
    }
    return out;
  };
  await pool(want.filter(d => d === today || !store.days[d]), 6, async d => {
    try {
      const evs = ((await getJSON(`/api/espn/scoreboard?league=nba&date=${d}`, d === today ? { fresh } : {})).data || {}).events || [];
      const res = finals(evs);
      if (d === today) store.today = { d, res };
      else if (evs.every(e => ((e.status || {}).type || {}).completed)) store.days[d] = res;
    } catch {}
  });
  LS.set(key, store);
  const games = [];
  const add = (d, r) => {
    const [h, a, hs, as, n, ...b] = r, ok = b.length === 8 && b.every(Number.isFinite);
    games.push({ date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, h, a, hs, as, neutral: !!n,
      bh: ok ? { tpm: b[0], tpa: b[1], ftm: b[2], fta: b[3] } : null, ba: ok ? { tpm: b[4], tpa: b[5], ftm: b[6], fta: b[7] } : null });
  };
  for (const [d, list] of Object.entries(store.days)) for (const r of list) add(d, r);
  if (store.today && store.today.d === today) for (const r of store.today.res) add(today, r);
  const prior = NBA_PRIOR.season === season - 1 ? new Map(Object.entries(NBA_PRIOR.teams)) : null;
  if (!games.length && !prior) throw new Error('no NBA results yet');
  // 5.1: only games between NBA teams (the All-Star game's teams play nobody else, and its scores
  // would skew the league's scoring level): last season's teams, else teams with 10+ games.
  const cnt = new Map();
  for (const g of games) for (const t of [g.h, g.a]) cnt.set(t, (cnt.get(t) || 0) + 1);
  const nbaTeam = t => (prior ? prior.has(String(t)) : (cnt.get(t) || 0) >= 10);
  const G = games.filter(g => nbaTeam(g.h) && nbaTeam(g.a));
  const n = new Map();
  for (const g of G) for (const t of [g.h, g.a]) n.set(t, (n.get(t) || 0) + 1);
  const luck = nbaLuckPoints(G);
  const tp = NBA_TOT_PRIOR.season === season - 1 ? new Map(Object.entries(NBA_TOT_PRIOR.teams)) : null;
  const out = { plain: solveNba(G, { prior }), luck: solveNba(G, { prior }, luck), tot: solveOffDef(G, { ...TOTALS_NBA, prior: tp }, luck), n, games: G.length, at: Date.now() };
  // 6.0: the players: every game's box from Sleeper, and last season's totals to start from.
  if (G.length >= 30) try {
    const [logs, last] = await Promise.all([loadNbaLogs(G.reduce((m, g) => (g.date < m ? g.date : m), G[0].date), fresh), loadNbaLast().catch(() => null)]);
    const tprior = NBA_TEAM_PRIOR.season === season - 1 ? new Map(Object.entries(NBA_TEAM_PRIOR.teams)) : null;
    const pl = solveNbaPlayers(G, logs, { prior: tprior, last });
    if (pl.games >= 0.6 * G.length) out.players = pl; // most of the season's games need their boxes
  } catch {}
  return out;
}
// Sleeper's box scores, a week at a time (its weeks start on Monday, the first with the season's first
// game), trimmed to each player's minutes and game score. A finished week is kept for good.
const mondayOf = day => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.getTime(); };
async function loadNbaLogs(first, fresh) {
  const season = sleeperSeason(), key = `ov:plg:nba:${season}`, c = await Big.get(key), store = c && c.v === 1 ? c : { v: 1, w: {} };
  const t0 = mondayOf(first), now = Date.now(), cur = Math.min(26, Math.floor((now - 5 * 3600e3 - t0 + 12 * 3600e3) / (7 * 864e5)) + 1), want = [];
  for (let w = 1; w <= cur; w++) { const x = store.w[w]; if (!x || (!x.done && (fresh || now - x.at > 30 * 60e3))) want.push(w); }
  let hit = 0;
  await pool(want, 4, async w => {
    const list = (await getJSON(`/api/src/sleeper?sport=nba&kind=week&season=${season}&week=${w}`, { fresh, timeout: 25000 })).data;
    if (!Array.isArray(list)) return;
    const by = new Map();
    for (const x of list) {
      const st = x && x.stats, sec = Number(st && st.sp);
      if (!st || !(sec > 0) || !x.team || !x.date || (x.player && x.player.position === 'TEAM')) continue;
      const k = `${x.date}|${x.team}`; if (!by.has(k)) by.set(k, []);
      by.get(k).push(`${x.player_id}:${Math.round(sec / 60)}:${Math.round(statGameScore(st) * 10) / 10}`);
    }
    store.w[w] = { at: now, done: now > t0 + (w * 7 + 2) * 864e5, g: [...by].map(([k, v]) => `${k}|${v.join(',')}`) };
    hit++;
  });
  if (hit) await Big.set(key, store);
  const out = [];
  for (const x of Object.values(store.w)) for (const g of x.g) { const [date, team, P] = g.split('|'); out.push({ date, team, P: P.split(',').map(q => { const [id, m, gs] = q.split(':'); return [id, +m, +gs]; }) }); }
  if (!out.length) throw new Error('no player logs');
  return out;
}
// Last season's game score and minutes, by player (kept a month).
async function loadNbaLast() {
  const season = String(Number(sleeperSeason()) - 1), key = `ov:pll:nba:${season}`, c = await Big.get(key);
  if (c && c.v === 1 && Date.now() - c.at < 30 * 864e5) return new Map(c.rows);
  const list = (await getJSON(`/api/src/sleeper?sport=nba&kind=stats&season=${season}`, { timeout: 25000 })).data, rows = [];
  for (const x of Array.isArray(list) ? list : []) { const st = x && x.stats, m = (Number(st && st.sp) || 0) / 60 || Number(st && st.min) || 0; // (sp: seconds played)
    if (m < 50 || (x.player && x.player.position === 'TEAM')) continue; rows.push([String(x.player_id), [Math.round(statGameScore(st)), Math.round(m)]]); }
  if (!rows.length) throw new Error('no season totals');
  await Big.set(key, { v: 1, at: Date.now(), rows });
  return new Map(rows);
}
// Tonight's lineup for one team: everyone on the roster by the minutes he usually plays, less the chance
// his injury keeps him out. Returns {t: what they're worth, r: the team without its players, typ, men}.
function nbaTonight(raw, g, side) {
  const N = raw.ovr && raw.ovr.players, id = String(g[side].id), code = NBA_SLP[id];
  if (!N || !code || !N.r.has(id)) return null;
  const slp = raw.injv && raw.injv.slp, days = N.form.days.get(code) || [], since = days.length ? days[Math.max(0, days.length - 5)] : '';
  const hurt = new Map((raw.inj && raw.inj.get(id) || []).map(i => [playerKey(i.full || i.name), i])), men = [];
  for (const [pid, p] of N.form.st) {
    const e = slp && slp.byId.get(pid), team = e ? e.team : p.team;
    if (team !== code || !p.L.length) continue;
    const min = N.form.usual(pid); if (min < N.form.o.floor) continue;
    const nm = e ? e.name : '', rep = nm ? hurt.get(playerKey(nm)) : null, status = rep ? rep.status : e && /^(out|ir|sus|doubtful)$/i.test(e.inj || '') ? e.inj : '';
    // someone who hasn't played in the team's last five games and isn't hurt isn't in the rotation (unless he just arrived)
    if (!status && p.team === code && p.at < since) continue;
    const miss = missChance(status);
    men.push({ id: pid, min, play: 1 - miss, name: nm, status, miss, pos: (rep && rep.pos) || (e && e.pos) || '', st: miss > 0 && e ? sleeperBasketballLine(e.st) : null });
  }
  if (men.length < 7) return null;
  const t = nbaLineup(N.form, men);
  // what each absence costs, in the projection's own points
  const out = men.filter(x => x.miss > 0).map(x => ({ ...x, cost: Math.max(0, 7.416 * 0.1903 * (nbaLineup(N.form, men.map(y => (y === x ? { ...y, play: 1 } : y))) - t)) }));
  return { t, r: N.r.get(id), typ: N.typ.get(id), out };
}
// 4.6: Overlay's own NHL rating (ratings.js, solveNhl): every final this season from ESPN, with each
// goalie's saves and save percentage (so the shots on goal both ways), from half of last season's
// rating (NHL_PRIOR), with hot and cold shooting and goaltending taken out. Finished days are kept.
async function loadOverlayNhl(season, fresh) {
  const key = `ov:ovnhl:${season}`;
  const c = LS.get(key);
  // 5.2: v2 keeps each game's starting goalies (ESPN's probable/confirmed starter), so the days refetch once.
  const store = c && c.v === 2 && c.days ? c : { v: 2, days: {} };
  const etDay = ms => new Date(ms - 5 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
  const today = etDay(Date.now()), want = [];
  for (let t = Date.parse(`${season - 1}-10-01T12:00:00Z`); etDay(t) <= today; t += 864e5) want.push(etDay(t));
  const finals = evs => {
    const out = [];
    for (const e of evs || []) {
      if (((e.season || {}).type) === 1) continue; // preseason
      const comp = (e.competitions || [])[0] || {}, st = ((e.status || comp.status || {}).type || {});
      if (!st.completed) continue;
      const cs = comp.competitors || [], h = cs.find(x => x.homeAway === 'home'), a = cs.find(x => x.homeAway === 'away');
      if (!h || !a || !h.team || !a.team) continue;
      const hs = Number(h.score), as = Number(a.score);
      if (!Number.isFinite(hs) || !Number.isFinite(as)) continue;
      // a goalie's shots faced and goals allowed, from his saves and save percentage
      const gk = x => { const m = new Map((x.statistics || []).map(t => [t.name, Number(t.displayValue)])); const sv = m.get('saves'), p = m.get('savePct'); if (!Number.isFinite(sv) || !(p > 0)) return [null, null]; const sa = Math.round(sv / p); return [sa, Math.max(0, sa - sv)]; };
      const so = /SO/.test(`${st.detail || ''} ${st.altDetail || ''}`) ? 1 : 0;
      out.push([String(h.team.id), String(a.team.id), hs, as, comp.neutralSite ? 1 : 0, so, ...gk(a), ...gk(h), starterId(h), starterId(a)]);
    }
    return out;
  };
  await pool(want.filter(d => d === today || !store.days[d]), 6, async d => {
    try {
      const evs = ((await getJSON(`/api/espn/scoreboard?league=nhl&date=${d}`, d === today ? { fresh } : {})).data || {}).events || [];
      const res = finals(evs);
      if (d === today) store.today = { d, res };
      else if (evs.every(e => ((e.status || {}).type || {}).completed)) store.days[d] = res;
    } catch {}
  });
  LS.set(key, store);
  const games = [];
  const add = (d, r) => {
    const [h, a, hs, as, n, so, sh, gh, sa, ga, hg, ag] = r;
    games.push({ date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, h, a, hs, as, neutral: !!n, so: !!so, sh, gh, sa, ga, hg: hg || '', ag: ag || '' });
  };
  for (const [d, list] of Object.entries(store.days)) for (const r of list) add(d, r);
  if (store.today && store.today.d === today) for (const r of store.today.res) add(today, r);
  const prior = NHL_PRIOR.season === season - 1 ? new Map(Object.entries(NHL_PRIOR.teams)) : null;
  if (!games.length && !prior) throw new Error('no NHL results yet');
  const n = new Map();
  for (const g of games) for (const t of [g.h, g.a]) n.set(t, (n.get(t) || 0) + 1);
  const last = new Map(); // 6.0: each team's latest game, for a second game in two nights
  for (const g of games) for (const t of [String(g.h), String(g.a)]) if (!last.has(t) || last.get(t) < g.date) last.set(t, g.date);
  return { r: solveNhl(games, { prior }, nhlLuckGoals(games)), n, games: games.length, gk: nhlGoalieStats(games), last, at: Date.now() };
}
// The goalie ESPN lists as a team's starter (expected before the day's announcements, then confirmed).
function goalieOf(c) {
  const p = (c && c.probables || []).find(q => q && q.name === 'probableStartingGoalie'), at = p && p.athlete;
  return at && at.id ? { id: String(at.id), name: at.shortName || at.displayName || '', status: String((p.status && p.status.name) || '') } : null;
}
function starterId(c) {
  const p = (c && c.probables || []).find(q => q && q.name === 'probableStartingGoalie');
  return p && p.athlete && p.athlete.id ? String(p.athlete.id) : '';
}
function overlayFor(raw, g) {
  const O = raw.ovr;
  if (!O) return null;
  if (g.league === 'nhl') {
    const h = O.r && O.r.get(String(g.home.id)), a = O.r && O.r.get(String(g.away.id));
    if (!Number.isFinite(h) || !Number.isFinite(a)) return null;
    // 5.2: tonight's starting goalies, against each team's own goaltending this season
    const hg = g.home.goalie, ag = g.away.goalie, season = Number(String(g.date || '').slice(0, 4)) + (Number(String(g.date || '').slice(5, 7)) >= 8 ? 1 : 0);
    const prior = NHL_GOALIE_PRIOR.season === season - 1 ? NHL_GOALIE_PRIOR.g : null;
    const adj = hg && ag ? nhlGoalieAdj(O.gk, prior, g.home.id, g.away.id, hg.id, ag.id) : null;
    const goalie = adj ? { adj: adj.adj, home: { name: hg.name, status: hg.status, goals: adj.home }, away: { name: ag.name, status: ag.status, goals: adj.away } } : null;
    // 6.0: a team playing its second game in two nights
    const day = new Date(Date.parse(g.date) - 5 * 3600e3 - 864e5).toISOString().slice(0, 10);
    const b2b = t => (O.last && O.last.get(String(t.id)) === day) || (raw.slate || []).some(x => x.id !== g.id && (x.home.id === t.id || x.away.id === t.id) && new Date(Date.parse(x.date) - 5 * 3600e3).toISOString().slice(0, 10) === day);
    return { home: h, away: a, goalie, b2b: { home: b2b(g.home), away: b2b(g.away) } };
  }
  if (g.league === 'nba') {
    const side = t => { const id = String(t.id); return O.luck && O.luck.has(id) ? { luck: O.luck.get(id), plain: O.plain.get(id), n: O.n.get(id) || 0 } : null; };
    const h = side(g.home), a = side(g.away);
    if (!h || !a) return null;
    const lh = nbaTonight(raw, g, 'home'), la = nbaTonight(raw, g, 'away');
    return { home: h, away: a, total: offDefTotal(O.tot, g.home.id, g.away.id), lineup: lh && la ? { home: lh, away: la } : null };
  }
  if (g.league === 'ncaab') {
    const h = O.teams.get(g.home.id), a = O.teams.get(g.away.id);
    return h && a ? { home: h, away: a, R: O.R } : null;
  }
  if (g.league === 'nfl' || g.league === 'ncaaf') {
    const h = O.ratings.get(String(g.home.id)), a = O.ratings.get(String(g.away.id));
    if (!Number.isFinite(h) || !Number.isFinite(a)) return null;
    const qh = g.league === 'nfl' ? nflStarter(raw, g, 'home') : null, qa = g.league === 'nfl' ? nflStarter(raw, g, 'away') : null;
    return { home: h, away: a, total: O.tot ? offDefTotal(O.tot, g.home.id, g.away.id) : null, qb: qh && qa ? { home: qh, away: qa } : null };
  }
  return null;
}
// MoneyPuck's team expected goals (shot quality, adjusted for score and venue): steadier than
// goals in a short sample, so they are blended into the hockey ratings.
async function getText(url, { fresh = false, timeout = 20000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { cache: fresh ? 'reload' : 'default', credentials: 'same-origin', signal: ctrl.signal });
    if (r.status === 401) { location.href = '/login'; throw new Error('Signed out'); }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Timed out');
    throw e;
  } finally { clearTimeout(timer); }
}
async function loadMoneyPuck(season, fresh) {
  const key = `ov:mp:${season}`;
  const cached = LS.get(key);
  const have = cached && Array.isArray(cached.rows) && cached.rows.length >= 20;
  if (have && !fresh && Date.now() - cached.at < 6 * 3600e3) return cached.rows;
  try {
    const lines = (await getText(`/api/src/moneypuck?season=${season}`, { fresh })).trim().split(/\r?\n/);
    const head = lines[0].split(','), ix = n => head.indexOf(n);
    const c = { team: ix('team'), sit: ix('situation'), gp: ix('games_played'), xgf: ix('flurryScoreVenueAdjustedxGoalsFor'), xga: ix('flurryScoreVenueAdjustedxGoalsAgainst'), gf: ix('goalsFor'), ga: ix('goalsAgainst') };
    if (Object.values(c).every(i => i >= 0)) {
      const rows = lines.slice(1).map(l => l.split(',')).filter(r => r[c.sit] === 'all')
        .map(r => [r[c.team], Number(r[c.gp]), Number(r[c.xgf]), Number(r[c.xga]), Number(r[c.gf]), Number(r[c.ga])])
        .filter(r => r[0] && r.slice(1).every(Number.isFinite) && r[1] > 0);
      if (rows.length >= 20) { LS.set(key, { at: Date.now(), rows }); return rows; }
    }
  } catch {}
  if (have) return cached.rows;
  throw new Error('MoneyPuck data unavailable');
}
const MP_ABBR = { SJS: 'SJ', LAK: 'LA', NJD: 'NJ', TBL: 'TB', UTA: 'UTAH' };
// cur: ESPN standings (id -> {gp, pf, pa, abbr}). MoneyPuck's season expected goals for and
// against, keyed to the same ESPN ids, so they can be rated exactly like goals.
function xgStandings(cur, rows) {
  const by = new Map();
  for (const r of rows || []) { by.set(r[0], r); by.set(MP_ABBR[r[0]] || r[0], r); }
  const out = new Map();
  for (const [id, t] of cur) {
    const r = t.abbr && by.get(t.abbr);
    if (r && r[1] > 0) out.set(id, { gp: r[1], pf: r[2], pa: r[3], abbr: t.abbr });
  }
  return out;
}

// ------------------------------------------------------------------ other sites' models
// DRatings projects every game (win chances and the score). Each page is one calendar day:
// page 1 is DRatings' today, page N is N-1 days later (football needs the whole week). The worker
// passes the page through as text and the page reads the upcoming-games table.
const DR_PAGES = { ncaab: 2, nba: 2, nhl: 2, nfl: 7, ncaaf: 7 };
function parseDRatings(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // The upcoming table is the one with projected points (or goals); games in progress and
  // finished games have their own tables with other columns.
  let t = null, head = [];
  for (const x of doc.querySelectorAll('table')) {
    const h = [...x.querySelectorAll('thead th')].map(th => ((th.childNodes[0] && th.childNodes[0].textContent) || th.textContent || '').trim().toLowerCase());
    if (h.some(v => /^teams/.test(v)) && h.some(v => /^(points|goals)$/.test(v))) { t = x; head = h; break; }
  }
  if (!t) return [];
  const col = re => head.findIndex(h => re.test(h));
  const iTeams = col(/^teams/), iWin = col(/^win/), iPts = col(/^(points|goals)$/);
  const two = td => (td ? td.innerHTML.split(/<br\s*\/?>/i).map(x => Number(String(x).replace(/<[^>]*>/g, '').replace(/[^0-9.]/g, ''))) : []);
  const out = [];
  for (const tr of t.querySelectorAll('tbody tr')) {
    const td = tr.querySelectorAll('td'), time = tr.querySelector('time[datetime]');
    const names = [...(td[iTeams] ? td[iTeams].querySelectorAll('a') : [])].map(a => a.textContent.trim()).filter(Boolean);
    const pts = two(td[iPts]), win = iWin >= 0 ? two(td[iWin]) : [];
    if (!time || names.length !== 2 || !(pts[0] >= 0 && pts[1] >= 0)) continue;
    // [start, road team, home team, road points, home points, road win chance]. DRatings lists the
    // road team first; matching against ESPN checks the orientation anyway.
    out.push([time.getAttribute('datetime'), names[0], names[1], pts[0], pts[1], win[0] >= 0 ? win[0] / 100 : null]);
  }
  return out;
}
async function loadDRatings(lk, fresh) {
  const key = `ov:dr:${lk}`;
  const cached = LS.get(key);
  const have = cached && Array.isArray(cached.rows);
  if (have && !fresh && Date.now() - cached.at < 30 * 60e3) return cached.rows;
  const pages = await Promise.all(Array.from({ length: DR_PAGES[lk] || 2 }, (_, i) =>
    getText(`/api/src/dratings?league=${lk}&page=${i + 1}`, { fresh, timeout: 9000 }).then(parseDRatings).catch(() => null)));
  if (pages.some(Boolean)) {
    // Late in the evening DRatings moves on to tomorrow while tonight's last games are still to
    // start, so rows saved earlier stay until their games have begun.
    const seen = new Set(), now = Date.now();
    const keep = have ? cached.rows.filter(r => Date.parse(r[0]) > now - 15 * 60e3) : [];
    const rows = [...pages.filter(Boolean).flat(), ...keep].filter(r => { const k = `${String(r[0]).slice(0, 10)}|${r[1]}|${r[2]}`; if (seen.has(k)) return false; seen.add(k); return true; });
    LS.set(key, { at: Date.now(), rows });
    return rows;
  }
  if (have) return cached.rows;
  throw new Error('DRatings unavailable');
}
const drEvents = rows => (rows || []).map((r, i) => ({ id: `dr${i}`, commence_time: r[0], away_team: r[1], home_team: r[2], row: r }));
function drFor(m) {
  if (!m) return null;
  const r = m.event.row;
  return m.swapped ? { homePts: r[3], awayPts: r[4] } : { homePts: r[4], awayPts: r[3] };
}

// TeamRankings' predictive rating: points better than an average team on a neutral field.
function parseTeamRankings(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = [];
  for (const tr of doc.querySelectorAll('table tbody tr')) {
    const td = tr.querySelectorAll('td'), a = td[1] && td[1].querySelector('a');
    const rating = td[2] ? Number(td[2].textContent.trim()) : NaN;
    if (!a || !Number.isFinite(rating)) continue;
    // The link names the full team ("michigan-st-spartans"); the cell text is the short name.
    const slug = (a.getAttribute('href') || '').split('/').filter(Boolean).pop() || '';
    out.push([slug.replace(/-/g, ' '), rating]);
  }
  return out;
}
async function loadTeamRankings(lk, fresh) {
  const key = `ov:tr:${lk}`;
  const cached = LS.get(key);
  const have = cached && Array.isArray(cached.rows) && cached.rows.length >= 20;
  if (have && !fresh && Date.now() - cached.at < 6 * 3600e3) return cached.rows;
  try {
    const rows = parseTeamRankings(await getText(`/api/src/teamrankings?league=${lk}`, { fresh, timeout: 9000 }));
    if (rows.length >= 20) { LS.set(key, { at: Date.now(), rows }); return rows; }
  } catch {}
  if (have) return cached.rows;
  throw new Error('TeamRankings unavailable');
}
// TeamRankings spells some schools out (Southern California, Louisiana State) and shortens others
// (Michigan St, CSU Fullerton). Both sides are reduced to the same form before matching.
const TR_ALIAS = {
  uconn: 'connecticut', usc: 'southern california', byu: 'brigham young', tcu: 'texas christian', ucf: 'central florida',
  lsu: 'louisiana state', smu: 'southern methodist', utep: 'texas el paso', utsa: 'texas san antonio', 'ole miss': 'mississippi',
  'app state': 'appalachian state', uic: 'illinois chicago', 'seattle u': 'seattle', 'ut martin': 'tennessee martin', louisiana: 'ul lafayette',
  'iu indianapolis': 'iu indy', 'boston university': 'boston u', 'se louisiana': 'southeastern louisiana', 'umass lowell': 'massachusetts lowell',
  umass: 'massachusetts', 'texas a and m corpus christi': 'texas am cc', ualbany: 'albany', 'long island university': 'liu', 'la clippers': 'los angeles clippers',
};
const trCanon = s => {
  let n = normName(s).replace(/\ba and m\b/g, 'am').replace(/\ba and t\b/g, 'at');
  if (TR_ALIAS[n]) n = TR_ALIAS[n];
  n = n.replace(/^cal state /, 'csu ').replace(/^tenn /, 'tennessee ');
  return n.split(' ').map((w, i) => (w === 'st' && i > 0 ? 'state' : w)).join(' ');
};
const tokenOverlap = (a, b) => {
  const A = a.split(' '), B = b.split(' ');
  let hit = 0;
  for (const x of A) if (B.some(y => y === x || (x.length >= 3 && y.startsWith(x)) || (y.length >= 3 && x.startsWith(y)))) hit++;
  return hit / Math.max(A.length, B.length);
};
// rows: [full name, rating]; teams: ESPN team objects. Returns Map displayName -> rating.
// Exact or normalized names first; then the same mascot with the closest school name.
function matchTR(rows, teams) {
  const byFull = new Map(rows.map(r => [normName(r[0]), r])), byCanon = new Map(rows.map(r => [trCanon(r[0]), r]));
  const used = new Set(), out = new Map(), later = [];
  for (const t of teams) {
    const r = byFull.get(normName(t.displayName)) || byCanon.get(trCanon(t.displayName));
    if (r && !used.has(r[0])) { used.add(r[0]); out.set(t.displayName, r[1]); } else if (!r) later.push(t);
  }
  for (const t of later) {
    const mascot = normName(t.name);
    if (!mascot || !t.displayName.endsWith(t.name)) continue;
    const loc = trCanon(t.displayName.slice(0, -t.name.length).trim());
    const c = rows.filter(r => !used.has(r[0]) && normName(r[0]).endsWith(` ${mascot}`))
      .map(r => ({ r, s: tokenOverlap(trCanon(normName(r[0]).slice(0, -mascot.length).trim()), loc) })).sort((x, y) => y.s - x.s);
    if (c[0] && c[0].s >= 0.3 && (!c[1] || c[0].s - c[1].s >= 0.15)) { used.add(c[0].r[0]); out.set(t.displayName, c[0].r[1]); }
  }
  return out;
}
function trFor(map, g) {
  const h = map && map.get(g.home.team.displayName), a = map && map.get(g.away.team.displayName);
  return Number.isFinite(h) && Number.isFinite(a) ? { home: h, away: a } : null;
}

// nflverse's team stats, game by game: expected points added (EPA) per play on offense and
// allowed on defense, and plays per game. Shrunk toward the league average for 4 games.
const NFLV_ABBR = { LA: 'LAR', WAS: 'WSH' };
async function loadNflverse(season, fresh) {
  const key = `ov:epa:${season}`;
  const cached = LS.get(key);
  const have = cached && Array.isArray(cached.rows) && cached.rows.length >= 20;
  const toMap = c => ({ lg: c.lg, teams: new Map(c.rows.map(r => [r[0], { off: r[1], def: r[2], plays: r[3], gp: r[4] }])) });
  if (have && !fresh && Date.now() - cached.at < 12 * 3600e3) return toMap(cached);
  try {
    const lines = (await getText(`/api/src/nflverse?season=${season}&kind=week`, { fresh, timeout: 12000 })).trim().split(/\r?\n/);
    const head = lines[0].split(','), ix = n => head.indexOf(n);
    const c = { team: ix('team'), opp: ix('opponent_team'), type: ix('season_type'), att: ix('attempts'), car: ix('carries'), sk: ix('sacks_suffered'), pe: ix('passing_epa'), re: ix('rushing_epa') };
    if (Object.values(c).every(i => i >= 0)) {
      const off = new Map(), def = new Map(), add = (m, k, epa, plays, g) => { const x = m.get(k) || { epa: 0, plays: 0, g: 0 }; x.epa += epa; x.plays += plays; x.g += g; m.set(k, x); };
      let E = 0, P = 0;
      for (const line of lines.slice(1)) {
        const r = line.split(',');
        if (!/^(REG|POST)$/.test(r[c.type])) continue;
        const plays = (+r[c.att] || 0) + (+r[c.car] || 0) + (+r[c.sk] || 0), epa = (+r[c.pe] || 0) + (+r[c.re] || 0);
        if (!(plays > 20)) continue;
        add(off, r[c.team], epa, plays, 1); add(def, r[c.opp], epa, plays, 1);
        E += epa; P += plays;
      }
      const e = E / P, K = 4, rows = [];
      const games = [...off.values()].reduce((s, x) => s + x.g, 0);
      for (const [team, o] of off) {
        const d = def.get(team);
        if (!d) continue;
        const shrink = (sum, plays, g) => (sum / plays * g + e * K) / (g + K);
        rows.push([NFLV_ABBR[team] || team, shrink(o.epa, o.plays, o.g), shrink(d.epa, d.plays, d.g), o.plays / o.g, o.g]);
      }
      if (rows.length >= 20) {
        const rec = { at: Date.now(), lg: { e, plays: P / games }, rows };
        LS.set(key, rec);
        return toMap(rec);
      }
    }
  } catch {}
  if (have) return toMap(cached);
  throw new Error('nflverse data unavailable');
}
// ---------------- injuries, player by player (4.1, see injuries.js)
const ESPN_WEB = 'https://site.web.api.espn.com/apis';
// One player's numbers this season from ESPN, kept for 12 hours (null: he hasn't played).
async function athleteLine(lk, id, season) {
  const key = `ov:ath:${lk}:${id}`, c = LS.get(key);
  if (c && Date.now() - c.at < 12 * 3600e3) return c.v;
  const r = await fetch(`${ESPN_WEB}/common/v3/sports/${LEAGUES[lk].espn}/athletes/${id}/stats`, { credentials: 'omit' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const st = espnSeasonStats(await r.json(), season);
  const v = lk === 'nhl' ? hockeyLine(st) : basketballLine(st);
  LS.set(key, { at: Date.now(), v: v || null });
  return v;
}
// ---------------- Sleeper (5.3): free player stats through the worker (/api/src/sleeper)
// Every player's season numbers and injury status, one file a sport, kept trimmed for 6 hours.
// Sleeper's season is the year it starts (2026 for 2026-27); its team codes differ from ESPN's in places.
const SLEEPER_TEAM = { nba: { GS: 'GSW', NO: 'NOP', NY: 'NYK', SA: 'SAS', UTAH: 'UTA', WSH: 'WAS' }, nhl: { UTAH: 'UTA' }, nfl: { WSH: 'WAS' } };
const slpTeam = (lk, abbr) => (SLEEPER_TEAM[lk] || {})[abbr] || abbr;
const sleeperSeason = (d = new Date()) => String(d.getUTCFullYear() - (d.getUTCMonth() < 6 ? 1 : 0));
const SLP_KEEP = { nba: ['gp', 'gs', 'min', 'pts', 'fgm', 'fga', 'ftm', 'fta', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'pf', 'to'],
  nhl: ['gp', 'gs', 'goals', 'assists', 'points', 'minutes_on_ice', 'goalie_saves', 'goalie_shots_against'], nfl: ['gp'] };
function sleeperMap(lk, rows) {
  const byKey = new Map(), byId = new Map(), keep = SLP_KEEP[lk];
  for (const [id, name, team, pos, inj, vals] of rows) {
    const st = Object.fromEntries(keep.map((k, i) => [k, vals[i]])), e = { id, name, team, pos, inj, st }, k = playerKey(name);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(e); if (id) byId.set(id, e);
  }
  return { byKey, byId };
}
async function loadSleeperStats(lk, fresh) {
  const season = sleeperSeason(), key = `ov:slp:${lk}:${season}`, c = LS.get(key);
  if (!fresh && c && c.v === 1 && Date.now() - c.at < 6 * 3600e3) return sleeperMap(lk, c.rows);
  try {
    const list = (await getJSON(`/api/src/sleeper?sport=${lk}&kind=stats&season=${season}`, { fresh, timeout: 20000 })).data;
    const rows = [];
    for (const x of Array.isArray(list) ? list : []) {
      const p = x && x.player, team = x && (x.team || (p && p.team));
      if (!p || !x.stats || !team || p.position === 'TEAM' || !(Number(x.stats.gp) > 0)) continue; // team rows aren't players
      rows.push([String(x.player_id || ''), `${p.first_name || ''} ${p.last_name || ''}`.trim(), team, p.position || '', p.injury_status || '', SLP_KEEP[lk].map(k => Number(x.stats[k]) || (k === 'min' ? (Number(x.stats.sp) || 0) / 60 : 0))]); // (sp: seconds played, in files without minutes)
    }
    if (rows.length) { LS.set(key, { v: 1, at: Date.now(), rows }); return sleeperMap(lk, rows); }
  } catch {}
  if (c && c.v === 1) return sleeperMap(lk, c.rows);
  throw new Error('Sleeper stats unavailable');
}
// One injured player's season line from Sleeper (same name, his team first), or null.
function sleeperLine(slp, lk, i, abbr) {
  const cands = slp && slp.byKey.get(playerKey(i.full || i.name));
  if (!cands || !cands.length) return null;
  const e = cands.find(x => x.team === slpTeam(lk, abbr)) || (cands.length === 1 ? cands[0] : null);
  if (!e) return null;
  return lk === 'nhl' ? sleeperHockeyLine(e.st, e.pos) : sleeperBasketballLine(e.st);
}
// 5.4: who a viewer should know, for Claude's preview, and what the list is. The NBA and NHL list each
// team's top three scorers who aren't ruled out, from Sleeper's season numbers; everyone else (or when
// Sleeper's file isn't in) gets ESPN's season leaders. Anyone out or doubtful is left off: the injuries
// say he's missing.
function keyPlayers(g, side) {
  const lk = g.league, t = g[side], V = (S.raw[lk] || {}).injv || null, out = [];
  let who = "ESPN's season leaders, minus anyone ruled out";
  const hurt = new Map(injuriesFor(g, side).map(i => [playerKey(i.full || i.name), i.status]));
  const sits = nm => missChance(hurt.get(playerKey(nm))) >= 0.75;
  const tag = nm => { const s = hurt.get(playerKey(nm)); return s && missChance(s) > 0 ? ` (${String(s).toLowerCase()})` : ''; };
  if ((lk === 'nba' || lk === 'nhl') && V && V.slp) {
    const team = slpTeam(lk, t.abbr), least = Math.max(3, 0.25 * teamGames(t.record)), rows = [];
    for (const list of V.slp.byKey.values()) for (const e of list) {
      if (e.team !== team || missChance(e.inj) >= 0.75 || sits(e.name)) continue;
      if (lk === 'nba') {
        const s = sleeperBasketballLine(e.st);
        if (s && s.gp >= least) rows.push([s.pts, `${e.name} (${e.pos}): ${fmtNum(s.pts)} points, ${fmtNum(s.oreb + s.dreb)} rebounds and ${fmtNum(s.ast)} assists a game${tag(e.name)}`]);
      } else {
        const s = sleeperHockeyLine(e.st, e.pos);
        if (s && !s.goalie && s.gp >= least) rows.push([s.pts / s.gp, `${e.name} (${e.pos}): ${s.pts} points in ${s.gp} games${tag(e.name)}`]);
      }
    }
    out.push(...rows.sort((a, b) => b[0] - a[0]).slice(0, 3).map(r => r[1]));
    if (out.length) who = "the top scorers who aren't ruled out tonight (a missing star is in the injuries)";
  }
  if (!out.length) {
    const by = new Map();
    for (const l of t.leaders || []) {
      if (l.cat === 'rating' || sits(l.name)) continue; // ESPN's "rating" repeats the other categories
      if (!by.has(l.name)) by.set(l.name, { pos: l.pos, bits: [] });
      by.get(l.name).bits.push(`${String(l.label || l.cat).toLowerCase().replace(/ leader$/, '')}${l.val ? ` (${l.val})` : ''}`);
    }
    for (const [nm, x] of by) out.push(`${nm}${x.pos ? ` (${x.pos})` : ''}: team leader in ${x.bits.join(', ')} this season${tag(nm)}`);
  }
  if (lk === 'nhl' && t.goalie && t.goalie.name) out.push(`In goal: ${t.goalie.name} (${t.goalie.status ? String(t.goalie.status).toLowerCase() : 'expected'} starter)`);
  return { who, players: out };
}
// A college basketball roster from ESPN: [id, name, position], kept for a day.
async function teamRoster(lk, teamId) {
  const key = `ov:ros:${lk}:${teamId}`, c = LS.get(key);
  if (c && Date.now() - c.at < 24 * 3600e3) return c.v;
  const r = await fetch(`${ESPN_WEB}/site/v2/sports/${LEAGUES[lk].espn}/teams/${teamId}/roster`, { credentials: 'omit' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const v = (j.athletes || []).flatMap(a => (a.items ? a.items : [a])).map(a => [String(a.id || ''), a.displayName || a.fullName || '', (a.position && a.position.abbreviation) || '']).filter(a => a[0] && a[1]);
  LS.set(key, { at: Date.now(), v });
  return v;
}
// A reported name on a roster: the full name (Covers' player link has it), else last name and first initial.
function rosterId(list, i) {
  if (!list || !list.length) return '';
  const full = normName(i.full || i.name);
  let hit = list.find(a => normName(a[1]) === full);
  if (!hit) {
    const last = full.split(' ').pop(), ini = normName(i.name).charAt(0);
    const c = list.filter(a => { const n = normName(a[1]).split(' '); return n[n.length - 1] === last && n[0].charAt(0) === ini; });
    if (c.length === 1) hit = c[0];
  }
  return hit ? hit[0] : '';
}
// Covers' college injury report: [{team, players: [{name, full, pos, status, detail}]}], kept an hour.
// Text with a space between elements (the school and the mascot sit in separate tags).
const wordsOf = el => { const out = []; const walk = n => { if (n.nodeType === 3) { const t = n.textContent.trim(); if (t) out.push(t); } else n.childNodes.forEach(walk); }; if (el) walk(el); return out.join(' ').replace(/\s+/g, ' '); };
function parseCovers(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), out = [];
  for (const blk of doc.querySelectorAll('.covers-CoversSeasonInjuries-blockContainer')) {
    const team = wordsOf(blk.querySelector('.covers-CoversSeasonInjuries-teamNameColumn'));
    if (!team) continue;
    const players = [];
    for (const tr of blk.querySelectorAll('table tbody tr')) {
      const td = tr.querySelectorAll('td');
      if (td.length < 3) continue;
      const a = td[0].querySelector('a'), slug = a ? (a.getAttribute('href') || '').split('/').filter(Boolean).pop() || '' : '';
      const b = td[2].querySelector('b'), st = ((b || td[2]).textContent || '').replace(/\s+/g, ' ').trim();
      const [status, ...rest] = st.split(/\s+-\s+/);
      const name = ((a || td[0]).textContent || '').replace(/\s+/g, ' ').trim();
      if (name && status) players.push({ name, full: slug.replace(/-/g, ' '), pos: (td[1].textContent || '').trim(), status, detail: rest.join(' - ') });
    }
    out.push({ team, players });
  }
  return out;
}
// 6.3: who each bowl and playoff team won't have: injuries, opt-outs and transfers, with the snaps each one played
// this season (Covers' bowl tracker, updated daily; its weekly injury page goes stale once the bowls start).
function bowlStatus(st, note) {
  const s = st.toLowerCase(), w = /since week (\d+)/i.exec(note);
  if (/questionable/.test(s)) return 'Questionable';
  if (/doubtful/.test(s)) return 'Doubtful';
  if (/suspend/.test(s)) return /first half/i.test(note) ? 'Out first half' : 'Suspended';
  if (/opt-out|declared/.test(s)) return 'Opted out';
  if (/portal/.test(s)) return 'Transferring';
  if (/injured/.test(s)) return /\(out\)/.test(s) || /^out\b/i.test(note) || (w && Number(w[1]) <= 10) ? 'Out' : 'Likely out'; // hurt late in the season: he could be back
  return /not with/.test(s) ? 'Out' : '';
}
function parseBowls(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), out = [], tx = x => (x.textContent || '').replace(/\s+/g, ' ').trim();
  for (const h of doc.querySelectorAll('h3')) {
    const team = /^(.+?) opt-outs, injuries/i.exec(tx(h));
    if (!team) continue;
    let e = h.nextElementSibling, t = null;
    for (let i = 0; i < 4 && e && !t && !/^H[1-4]$/.test(e.tagName); i++, e = e.nextElementSibling) t = e.matches('table') ? e : e.querySelector('table');
    const players = [];
    for (const tr of t ? t.querySelectorAll('tr') : []) {
      const c = [...tr.children].map(tx), at = (c[0] || '').lastIndexOf(',');
      if (c.length < 4 || at < 2 || tr.querySelector('th')) continue;
      const name = c[0].slice(0, at).trim(), pos = c[0].slice(at + 1).trim().replace(/\/.*/, ''), note = /^n\/a$/i.test(c[3]) ? '' : c[3], status = bowlStatus(c[1], note), n = Number(c[2].replace(/,/g, ''));
      if (!status || /^(HC|OC|DC)$|coach/i.test(pos) || /hasn.t played this season/i.test(note)) continue; // (coaches who left are in the table too)
      const gone = /since week (\d+)/i.exec(note);
      players.push({ name, full: name, pos, status, detail: note, snaps: Number.isFinite(n) ? n : 0, wk: gone ? Number(gone[1]) : 13 });
    }
    if (t) out.push({ team: team[1], players });
  }
  return out;
}
async function loadBowls(fresh) {
  const key = 'ov:bowls1', c = LS.get(key);
  if (c && !fresh && Date.now() - c.at < 1200e3) return c.v;
  try {
    const v = parseBowls(await getText('/api/src/covers?league=ncaaf&kind=bowls', { fresh, timeout: 20000 }));
    if (v.length) { LS.set(key, { at: Date.now(), v }); return v; }
  } catch {}
  if (c && Date.now() - c.at < 36 * 3600e3) return c.v;
  throw new Error('Bowl injury and opt-out list unavailable');
}
// The bowl list onto the slate, by school name: it replaces the weekly page's list for a team it has.
function withBowls(inj, bowls, games) {
  const by = new Map((bowls || []).map(b => [normTeam(b.team), b]));
  for (const g of games) if (g.post) for (const t of [g.home, g.away]) {
    const b = by.get(normTeam((t.team && t.team.location) || ''));
    if (b) inj.set(t.id, b.players.map(p => ({ ...p, id: '' })));
  }
  return inj;
}
async function loadCovers(lk, fresh) {
  const key = `ov:cov2:${lk}`, c = LS.get(key);
  if (c && !fresh && Date.now() - c.at < 3600e3) return c.v;
  try {
    const v = parseCovers(await getText(`/api/src/covers?league=${lk}`, { fresh, timeout: 20000 }));
    if (v.length) { LS.set(key, { at: Date.now(), v }); return v; }
  } catch {}
  if (c) return c.v;
  throw new Error('College injury report unavailable');
}
// Covers' teams onto the slate's: ESPN team id -> injured players. Same name, a known alias, or the
// same mascot with a school word in common ("Penn Quakers" / "Pennsylvania Quakers").
const COVERS_ALIAS = { 'fairleigh dickinson knights': 'fdu knights', 'iu indianapolis jaguars': 'iu indy jaguars',
  'long island university sharks': 'liu sharks', 'ualbany great danes': 'university at albany great danes' };
// (inD1: only Division I teams try the mascot match, so a small-college opponent never borrows a
// D-I team's report.)
function mapCovers(rows, games, inD1 = () => true) {
  const out = new Map();
  if (!rows) return out;
  const cov = new Map(rows.map(r => [normTeam(r.team), r]));
  const words = x => normTeam(x).split(' ').filter(w => w.length >= 4);
  for (const g of games) for (const t of [g.home, g.away]) {
    if (out.has(t.id)) continue;
    const dn = normTeam(t.name);
    let r = cov.get(dn) || cov.get(COVERS_ALIAS[dn]);
    const masc = t.team && normTeam(t.team.name);
    if (!r && masc && inD1(t.id)) {
      const loc = words(t.team.location);
      const hit = rows.filter(x => { const n = normTeam(x.team); return n.endsWith(' ' + masc) && words(n.slice(0, -masc.length)).some(w => loc.some(l => l.startsWith(w) || w.startsWith(l))); });
      if (hit.length === 1) r = hit[0];
    }
    if (r) out.set(t.id, r.players.map(p => ({ ...p, id: '' })));
  }
  return out;
}
// nflverse snap counts: each player's share of his team's snaps this season (games he missed count
// as zero) and in the team's latest game, keyed "<ESPN team>|<name>". Kept 12 hours.
const csvRow = line => { const out = []; let cur = '', q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
async function loadSnaps(season, fresh) {
  const key = `ov:snaps3:${season}`, c = LS.get(key);
  const toMap = rows => new Map(rows.map(r => [r[0], { pos: r[1], share: r[2], last: r[3], gone: r[4] || 0 }]));
  if (c && !fresh && Date.now() - c.at < 12 * 3600e3) return toMap(c.rows);
  try {
    const lines = (await getText(`/api/src/nflverse?season=${season}&kind=snaps`, { fresh, timeout: 25000 })).trim().split(/\r?\n/);
    const head = csvRow(lines[0]), ix = n => head.indexOf(n);
    const k = { game: ix('game_id'), type: ix('game_type'), player: ix('player'), pos: ix('position'), team: ix('team'), op: ix('offense_pct'), dp: ix('defense_pct'), sp: ix('st_pct') };
    if (Object.values(k).every(i => i >= 0)) {
      const games = new Map(), latest = new Map(), players = new Map();
      for (const line of lines.slice(1)) {
        const r = csvRow(line);
        if (!/^(REG|POST)$/.test(r[k.type])) continue;
        const team = NFLV_ABBR[r[k.team]] || r[k.team], gid = r[k.game];
        if (!games.has(team)) games.set(team, new Set());
        games.get(team).add(gid);
        if (!latest.has(team) || gid > latest.get(team)) latest.set(team, gid); // game ids sort by season and week
        const pct = x => { const v = parseFloat(x) || 0; return v > 1.5 ? v / 100 : v; };
        const pos = r[k.pos], st = /^(K|P|LS)$/.test(pos);
        const sh = st ? (pct(r[k.sp]) > 0 ? 1 : 0) : Math.max(pct(r[k.op]), pct(r[k.dp]));
        const id = `${team}|${normName(r[k.player])}`, p = players.get(id) || { pos, sum: 0, by: new Map() };
        p.sum += sh; p.pos = pos; p.by.set(gid, sh); players.set(id, p);
      }
      const rows = [], order = new Map([...games].map(([t, ids]) => [t, [...ids].sort().reverse()]));
      for (const [id, p] of players) {
        const team = id.split('|')[0], n = (games.get(team) || new Set()).size, share = n ? Math.min(1, p.sum / n) : 0;
        if (share < 0.05) continue;
        // how many of the team's latest games he has missed in a row
        let gone = 0;
        for (const gid of order.get(team) || []) { if ((p.by.get(gid) || 0) >= 0.1) break; gone++; }
        rows.push([id, p.pos, Math.round(share * 1000) / 1000, Math.round((p.by.get(latest.get(team)) || 0) * 100) / 100, gone]);
      }
      if (rows.length > 300) { LS.set(key, { at: Date.now(), rows }); return toMap(rows); }
    }
  } catch {}
  if (c) return toMap(c.rows);
  throw new Error('NFL snap counts unavailable');
}
// The numbers behind each injured player on teams with a game coming up.
async function loadInjuryValues(lk, games, inj, fresh) {
  const out = { ath: new Map(), snaps: null, slp: null };
  if (lk === 'nfl') { out.snaps = await loadSnaps(footballSeason(new Date()), fresh); return out; }
  if (lk === 'ncaaf' || !inj) return out;
  const teams = new Set();
  for (const g of games) if (g.state === 'pre') { teams.add(g.home.id); teams.add(g.away.id); }
  const want = [];
  for (const tid of teams) for (const i of inj.get(tid) || []) if (missChance(i.status) > 0) want.push([tid, i]);
  if (lk === 'ncaab') { // the college report has names only: find each player on his team's ESPN roster
    const rosters = new Map();
    await pool([...new Set(want.filter(w => !w[1].id).map(w => w[0]))], 4, async tid => { rosters.set(tid, await teamRoster(lk, tid)); });
    for (const [tid, i] of want) if (!i.id) i.id = rosterId(rosters.get(tid), i);
  }
  // 5.3: Sleeper's season numbers first (one file for the league); ESPN's player by player for the rest
  if (lk === 'nba' || lk === 'nhl') {
    try { out.slp = await loadSleeperStats(lk, fresh); } catch {}
  }
  const abbr = new Map(); for (const g of games) { abbr.set(g.home.id, g.home.abbr); abbr.set(g.away.id, g.away.abbr); }
  const season = endYearSeason(new Date());
  const need = want.filter(([tid, i]) => i.id && !(out.slp && sleeperLine(out.slp, lk, i, abbr.get(tid))));
  await pool(need, 6, async ([, i]) => { const v = await athleteLine(lk, i.id, season); if (v) out.ath.set(i.id, v); });
  return out;
}
const LEAD_NOTE = { passingLeader: 'passing leader', rushingLeader: 'rushing leader', receivingLeader: 'receiving leader' };
// One team's injuries, player by player. A player with no numbers falls back to the old way: a team
// leader in ESPN's box counts by his category, anyone else doesn't count.
function injuryFor(g, side, list) {
  const lk = g.league, t = g[side], tg = teamGames(t.record), V = (S.raw[lk] || {}).injv || null;
  const entries = [];
  for (const i of list || []) {
    if (!(missChance(i.status) > 0)) continue;
    let value = null, share = 1, note = '';
    const s = (V && V.slp ? sleeperLine(V.slp, lk, i, t.abbr) : null) || (V && V.ath && i.id ? V.ath.get(i.id) : null);
    if ((lk === 'nba' || lk === 'ncaab') && s) {
      value = basketballValue(s, lk === 'ncaab'); share = tg ? s.gp / tg : 1;
      note = `${fmtNum(s.pts)} pts in ${fmtNum(s.min)} min, ${s.gp} of ${tg || '?'} games`;
    } else if (lk === 'nhl' && s) {
      value = hockeyValue(s); share = tg ? (s.goalie ? (s.gs || s.gp) : s.gp) / tg : 1;
      note = s.goalie ? `${s.gs || s.gp} starts, ${s.svp.toFixed(3).replace(/^0/, '')} saves` : `${s.pts} pts in ${s.gp} games, ${fmtNum(s.toi)} min a night`;
    } else if (lk === 'nfl' && V && V.snaps) {
      const sn = V.snaps.get(`${t.abbr}|${normName(i.name)}`);
      // A quarterback counts if he's the team's main one this season or played in its latest game: a
      // backup who filled in earlier isn't missed when the starter plays.
      let qbOff = false;
      if (sn && (sn.pos || i.pos) === 'QB' && !(sn.last >= 0.1)) {
        let top = 0;
        for (const [k2, x] of V.snaps) if (x.pos === 'QB' && k2.startsWith(`${t.abbr}|`)) top = Math.max(top, x.share);
        qbOff = sn.share < top - 0.001;
      }
      // His share of the team's snaps is also the share of its season-long ratings he is part of, so a
      // player out for weeks already counts for less (no extra fade: most rating sources weigh the
      // whole season, and fading him again would leave those teams rated too high).
      share = sn ? sn.share : 0; value = sn && !qbOff && share > 0 ? nflValue(sn.pos || i.pos, share) / share : 0; // (under 15% of the snaps: nothing)
      note = sn ? (qbOff ? 'not the starter lately' : `${Math.round(sn.share * 100)}% of snaps${sn.gone ? `, out ${sn.gone} game${sn.gone === 1 ? '' : 's'}` : ''}`) : '';
    } else if (lk === 'ncaaf') {
      const lead = (t.leaders || []).filter(l => CFB_LEAD[l.cat] && normName(l.name) === normName(i.full || i.name)).sort((a, b) => CFB_LEAD[b.cat] - CFB_LEAD[a.cat])[0];
      value = cfbValue(lead && lead.cat, i.pos); note = lead ? LEAD_NOTE[lead.cat] : '';
      if (i.snaps != null) { // 6.3: the bowl list says how much he played
        const v = cfbBowlValue(i, lead && lead.cat); value = v.value; share = v.share;
        note = [lead ? LEAD_NOTE[lead.cat] : '', i.snaps ? `${i.snaps} snaps` : '', i.wk > 0 && i.wk < 13 ? `out since week ${i.wk}` : ''].filter(Boolean).join(', ');
      }
    }
    if (value == null) { const w = leaderWeight(lk, t.leaders, i.name); value = w; note = w ? 'team leader' : ''; }
    entries.push({ name: i.name, pos: i.pos, status: i.status, value, share, note });
  }
  return teamImpact(lk, entries);
}
function epaFor(E, g, lgPts) {
  const h = E && E.teams.get(g.home.abbr), a = E && E.teams.get(g.away.abbr);
  return h && a ? { home: h, away: a, lg: { e: E.lg.e, pts: Number.isFinite(lgPts) ? lgPts : 22 } } : null;
}

// NBA team efficiency from ESPN's season box scores: points per 100 possessions on offense and
// defense, and possessions per game. Shrunk toward the league average for 10 games.
async function loadNbaEfficiency(fresh) {
  const key = 'ov:eff:nba';
  const cached = LS.get(key);
  const have = cached && Array.isArray(cached.rows) && cached.rows.length >= 20;
  const toMap = c => ({ lg: c.lg, teams: new Map(c.rows.map(r => [r[0], { ortg: r[1], drtg: r[2], pace: r[3], gp: r[4] }])) });
  if (have && !fresh && Date.now() - cached.at < 6 * 3600e3) return toMap(cached);
  let j = null;
  try {
    const r = await fetch('https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/statistics/byteam?limit=40', { credentials: 'omit' });
    if (r.ok) j = await r.json();
  } catch {}
  if (!j) { try { j = (await getJSON('/api/espn/teamstats?league=nba&page=1', { fresh, timeout: 20000 })).data; } catch {} }
  try {
    const off = (j.categories || []).find(c => c.name === 'offensive' && (c.names || []).length);
    const gen = (j.categories || []).find(c => c.name === 'general' && (c.names || []).length);
    const ix = n => off.names.indexOf(n), gi = gen.names.indexOf('gamesPlayed');
    const poss = v => v[ix('avgFieldGoalsAttempted')] - v[ix('avgOffensiveRebounds')] + v[ix('avgTurnovers')] + 0.44 * v[ix('avgFreeThrowsAttempted')];
    const raw = [];
    for (const t of j.teams || []) {
      const cat = name => (t.categories || []).find(c => c.displayName === name);
      const own = cat('Own Offensive'), opp = cat('Opponent Offensive'), g = cat('Own General');
      if (!own || !opp || !g) continue;
      const p = (poss(own.values) + poss(opp.values)) / 2, gp = Number(g.values[gi]) || 0;
      const o = own.values[ix('avgPoints')] / p * 100, d = opp.values[ix('avgPoints')] / p * 100;
      if (gp >= 1 && p > 80 && p < 120 && o > 80 && d > 80) raw.push([String(t.team.id), o, d, p, gp]);
    }
    if (raw.length >= 20) {
      const avg = i => raw.reduce((s, r) => s + r[i], 0) / raw.length;
      const lg = { rtg: (avg(1) + avg(2)) / 2, pace: avg(3) }, K = 10;
      const rows = raw.map(([id, o, d, p, gp]) => [id, (o * gp + lg.rtg * K) / (gp + K), (d * gp + lg.rtg * K) / (gp + K), (p * gp + lg.pace * K) / (gp + K), gp]);
      const rec = { at: Date.now(), lg, rows };
      LS.set(key, rec);
      return toMap(rec);
    }
  } catch {}
  if (have) return toMap(cached);
  throw new Error('NBA team stats unavailable');
}
function effFor(E, g) {
  const h = E && E.teams.get(g.home.id), a = E && E.teams.get(g.away.id);
  return h && a ? { home: h, away: a, lg: E.lg } : null;
}
// College basketball's scoring level, fitted to the slate's betting totals: the points per team
// that make the BPI totals match the market on average (the median game). Game-to-game
// differences still come from the ratings and pace; only the overall level comes from the lines.
function calibrateLg(games, raw) {
  const fits = [];
  for (const g of games) {
    if (g.state !== 'pre' || !raw.pi) continue;
    const h = raw.pi.get(g.home.id), a = raw.pi.get(g.away.id);
    if (!h || !a || ![h.bpiOff, h.bpiDef, a.bpiOff, a.bpiDef].every(Number.isFinite)) continue;
    const mk = marketFor(g, raw), line = mk && mk.total && mk.total.line;
    if (!Number.isFinite(line)) continue;
    const P = paceFor(raw.pace, g);
    const scale = P && [P.home, P.away, P.lg].every(x => Number.isFinite(x) && x > 40 && x < 110) ? (P.home * P.away / P.lg) / P.lg : 1;
    fits.push((line / scale - (h.bpiOff - a.bpiDef + a.bpiOff - h.bpiDef)) / 2);
  }
  if (fits.length < 8) return raw.lgCal ?? null;
  return Math.round(Math.max(66, Math.min(84, median(fits))) * 100) / 100;
}
function paceFor(P, g) {
  if (!P || !P.lg) return null;
  const one = t => { const x = P.teams.get(t.id); return x ? (x.gp * x.tempo + PACE_K * P.lg) / (x.gp + PACE_K) : null; };
  const h = one(g.home), a = one(g.away);
  return h == null && a == null ? null : { home: h ?? P.lg, away: a ?? P.lg, lg: P.lg };
}
function parseInjuries(json) {
  const out = new Map();
  for (const t of (json && json.injuries) || []) {
    const id = String(t.id || (t.team && t.team.id) || '');
    if (!id) continue;
    out.set(id, (t.injuries || []).map(i => {
      const link = ((i.athlete && i.athlete.links) || [])[0], m = link && /\/id\/(\d+)/.exec(link.href || '');
      return {
        name: (i.athlete && i.athlete.displayName) || '', id: m ? m[1] : '',
        pos: (i.athlete && i.athlete.position && i.athlete.position.abbreviation) || '',
        status: i.status || '',
        detail: (i.details && i.details.type) || i.shortComment || '',
      };
    }).filter(i => i.name));
  }
  return out;
}
// 4.5: open-air NFL stadiums by home team (lat, lon), for the wind rule (models/nfl.js). Domes,
// retractable roofs and neutral sites are left out, as in the tests.
const NFL_OPEN_AIR = { BAL: [39.278, -76.623], BUF: [42.774, -78.787], CAR: [35.226, -80.853], CHI: [41.862, -87.617], CIN: [39.095, -84.516],
  CLE: [41.506, -81.7], DEN: [39.744, -105.02], GB: [44.501, -88.062], JAX: [30.324, -81.637], KC: [39.049, -94.484], MIA: [25.958, -80.239],
  NE: [42.091, -71.264], NYG: [40.814, -74.074], NYJ: [40.814, -74.074], PHI: [39.901, -75.168], PIT: [40.447, -80.016], SEA: [47.595, -122.332],
  SF: [37.403, -121.97], TB: [27.976, -82.503], TEN: [36.166, -86.771], WSH: [38.908, -76.864] };
// 6.1: open-air college stadiums and bowl sites by ESPN's venue id (College Football Data's locations).
const CFB_OPEN_AIR = new Map(('218:25.75,-80.38 347:43.07,-89.41 477:34.01,-118.29 499:32.78,-96.76 587:40.76,-111.85 721:33.77,-84.39 1056:34.16,-118.17 1400:33.15,-96.84 '
  + '2031:25.75,-80.38 3504:53.34,-6.23 3558:42.27,-83.75 3601:32.28,-106.74 3608:32.41,-81.78 3615:42.34,-71.17 3616:32.71,-97.37 3619:32.23,-110.95 '
  + '3622:39.05,-94.48 3625:35.85,-90.67 3626:44.06,-123.07 3628:35.23,-80.85 3630:36.13,-80.25 3632:40.81,-77.86 3634:29.65,-82.35 3636:39.2,-96.59 '
  + '3644:29.89,-97.93 3646:36.13,-97.07 3647:30.71,-95.54 3651:38.44,-78.87 3652:28.61,-81.19 3653:43.6,-116.2 3654:33.79,-79.02 3657:33.21,-87.55 '
  + '3660:36.81,-119.76 3662:33.82,-85.77 3665:38.99,-76.95 3666:30.22,-92.04 3670:35.8,-78.72 3674:36.15,-95.94 3683:38.02,-84.51 3689:32.38,-86.3 '
  + '3693:33.46,-88.79 3695:39.66,-75.75 3696:41.14,-81.31 3697:30.44,-84.3 3699:35.6,-77.36 3700:41.38,-83.62 3712:30.32,-81.64 3713:39,-104.84 '
  + '3715:26.38,-80.1 3725:35.85,-86.37 3726:40.01,-105.27 3735:32.84,-96.78 3738:42.09,-71.26 3739:41.66,-83.61 3752:40.45,-80.02 3757:38.56,-121.42 '
  + '3764:41.93,-88.78 3765:47.65,-122.3 3766:32.48,-93.79 3768:41.07,-81.51 3772:42.01,-93.64 3775:38.42,-82.42 3776:32.53,-92.66 3784:33.59,-101.87 '
  + '3785:32.6,-85.49 3786:43.58,-84.77 3787:35.91,-79.05 3792:36.21,-81.69 3793:41.66,-91.55 3795:30.61,-96.34 3796:36.98,-86.46 3799:37.22,-80.42 '
  + '3801:40.26,-111.65 3805:35.12,-89.98 3806:39.9,-75.17 3810:36.17,-86.77 3814:39.28,-76.62 3815:31.33,-89.33 3816:39.55,-119.82 3817:32.53,-92.07 '
  + '3820:46.73,-117.16 3825:33.2,-97.16 3830:39.18,-86.53 3831:37.87,-122.25 3832:40.1,-88.24 3833:38.96,-95.25 3834:40.82,-96.71 3835:35.21,-97.44 '
  + '3836:34.68,-82.84 3838:38.94,-92.33 3841:41.39,-73.96 3842:39.65,-79.96 3852:38.98,-76.51 3853:35.96,-83.93 3854:39.13,-84.52 3855:41.7,-86.23 '
  + '3861:40,-83.02 3873:38.21,-85.76 3876:39.32,-82.1 3878:37.2,-93.28 3886:27.98,-82.5 3887:36.07,-94.18 3892:41.76,-72.62 3893:44.56,-123.28 '
  + '3895:29.72,-95.41 3905:41.75,-111.81 3907:40.44,-86.92 3910:30.28,-97.73 3912:42.26,-83.65 3917:33.95,-83.37 3918:36.89,-76.3 3919:40.22,-85.42 '
  + '3923:38.03,-78.51 3935:37.32,-121.87 3936:42.73,-84.48 3940:37.43,-122.16 3946:31.77,-106.51 3947:33.43,-111.93 3948:25.96,-80.24 3953:44.98,-93.22 '
  + '3958:30.41,-91.18 3965:43,-78.78 3971:35.07,-106.63 3973:36.14,-86.81 3974:34.36,-89.53 3975:31.8,-85.95 3980:42.29,-85.6 3982:36,-78.94 '
  + '3984:41.31,-105.57 3985:42.38,-72.54 3992:37.35,-79.18 3994:33.97,-81.02 3996:39.52,-84.73 4013:28.54,-81.4 4102:40.83,-73.93 4205:32.71,-117.16 '
  + '4245:42.35,-71.1 4246:33.74,-84.39 4250:41.95,-87.66 4418:35.31,-80.74 4727:31.56,-97.12 4728:29.72,-95.35 4729:29.94,-90.12 4779:25.06,-77.36 '
  + '4899:34.03,-84.57 5388:40.57,-105.09 5960:42.06,-87.67 6526:30.7,-88.19 6577:40.51,-74.47 7220:21.29,-157.82 7221:33.52,-86.8 7311:32.78,-117.12 '
  + '11823:42.07,-87.69').split(' ').map(x => { const [id, at] = x.split(':'); return [id, at.split(',').map(Number)]; }));
const windSpot = (lk, g) => (lk === 'nfl' ? (g.neutral ? null : NFL_OPEN_AIR[g.home.abbr]) : CFB_OPEN_AIR.get(g.venueId)) || null;
// The forecast wind (mph) for each open-air football game starting in the next 36 hours: the average of
// the four hours from kickoff, as tested. gameId -> mph.
async function loadWind(lk, sb, fresh) {
  const out = new Map(), now = Date.now(), seen = new Set(), todo = [];
  for (const x of sb || []) if (x.ok) for (const ev of (x.v.data && x.v.data.events) || []) {
    const g = parseEvent(ev, lk);
    if (!g || seen.has(g.id)) continue;
    seen.add(g.id);
    const t = Date.parse(g.date), c = windSpot(lk, g);
    if (g.state === 'pre' && g.indoor !== true && c && t > now - 3600e3 && t < now + 36 * 3600e3) todo.push({ g, t, c });
  }
  await pool(todo, 4, async ({ g, t, c }) => {
    const k = new Date(t).toISOString();
    const r = await getJSON(`/api/src/wind?lat=${c[0]}&lon=${c[1]}&date=${k.slice(0, 10)}`, { fresh, timeout: 8000 });
    const H = r.data && r.data.hourly;
    if (!H || !Array.isArray(H.time) || !Array.isArray(H.wind_speed_10m)) return;
    const i0 = H.time.indexOf(`${k.slice(0, 13)}:00`);
    const v = i0 < 0 ? [] : H.wind_speed_10m.slice(i0, i0 + 4).filter(Number.isFinite);
    if (v.length) out.set(g.id, Math.round((10 * v.reduce((a, b) => a + b, 0)) / v.length) / 10);
  });
  return out;
}
function normWeather(w) {
  if (!w) return null;
  const n = v => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const o = { temp: n(w.temp), gust: n(w.gust), precip: n(w.precip), cond: w.cond != null ? String(w.cond) : null, text: w.text || null };
  return o.temp == null && o.cond == null ? null : o;
}

async function loadLeague(lk, today, fresh, scoresOnly) {
  const L = LEAGUES[lk];
  const dates = Array.from({ length: L.days }, (_, i) => ymd(addDays(today, i)));
  const sbUrls = dates.map(d => `/api/espn/scoreboard?league=${lk}&date=${d}`);
  if (lk === 'ncaab') dates.forEach(d => sbUrls.push(`/api/espn/scoreboard?league=${lk}&date=${d}&alt=1`));
  if (L.kind === 'football') sbUrls.push(`/api/espn/scoreboard?league=${lk}&date=current`); // ESPN files football by week; a date query can come back empty
  const raw = S.raw[lk] || {};
  const jobs = { sb: Promise.all(sbUrls.map(u => settle(getJSON(u, { fresh })))) };
  const needAll = !scoresOnly || !raw.loaded;
  if (needAll) {
    jobs.odds = settle(getJSON(`/api/odds?league=${lk}${fresh ? '&fresh=1' : ''}`, { fresh, timeout: 20000 }));
    if (L.rating === 'standings') {
      const prev = lk === 'nfl' ? footballSeason(today) - 1 : endYearSeason(today) - 1;
      jobs.cur = settle(getJSON(`/api/espn/standings?league=${lk}`, { fresh }));
      jobs.prev = settle(getJSON(`/api/espn/standings?league=${lk}&season=${prev}`));
      if (L.pi) jobs.pi = settle(loadPowerIndex(lk, lk === 'nfl' ? footballSeason(today) : endYearSeason(today), fresh));
      if (lk === 'nhl') jobs.mp = settle(loadMoneyPuck(endYearSeason(today) - 1, fresh));
      if (lk === 'nhl') jobs.ovr = settle(soft(loadOverlayNhl(endYearSeason(today), fresh), 15000));
      if (lk === 'nfl') jobs.epa = settle(loadNflverse(footballSeason(today), fresh));
      if (lk === 'nfl') jobs.ovr = settle(soft(loadOverlayNfl(footballSeason(today), fresh), 12000));
      if (lk === 'nba') { jobs.eff = settle(loadNbaEfficiency(fresh)); jobs.ovr = settle(soft(loadOverlayNba(endYearSeason(today), fresh), 15000)); }
    } else {
      const season = lk === 'ncaaf' ? footballSeason(today) : endYearSeason(today);
      jobs.pi = settle(loadPowerIndex(lk, season, fresh));
      if (lk === 'ncaab') { jobs.pace = settle(loadPace(fresh)); jobs.tv = settle(loadTorvik(season, fresh)); jobs.ovr = settle(soft(loadOverlayNcaab(season, fresh), 15000)); }
      if (lk === 'ncaaf') jobs.ovr = settle(soft(loadOverlayNcaaf(season, fresh), 25000));
    }
    if (L.kind === 'football') jobs.wind = settle(soft(jobs.sb.then(sb => loadWind(lk, sb, fresh)), 9000));
    // Other sites' models: DRatings for every sport, TeamRankings for all but hockey.
    jobs.dr = settle(loadDRatings(lk, fresh));
    if (lk !== 'nhl') jobs.tr = settle(loadTeamRankings(lk, fresh));
    if (['nfl', 'nba', 'nhl'].includes(lk)) jobs.inj = settle(getJSON(`/api/espn/injuries?league=${lk}`, { fresh }));
    if (lk === 'ncaab' || lk === 'ncaaf') jobs.cov = settle(loadCovers(lk, fresh));
    if (lk === 'ncaaf' && [11, 0].includes(today.getMonth())) jobs.bowls = settle(loadBowls(fresh));
  }
  const keys = Object.keys(jobs);
  const vals = await Promise.all(keys.map(k => jobs[k]));
  const R = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
  const errors = [];

  const sbOk = R.sb.filter(x => x.ok);
  if (!sbOk.length) throw new Error(R.sb[0] && R.sb[0].e ? R.sb[0].e.message : 'Scoreboard unavailable');
  const seen = new Map();
  for (const x of sbOk) for (const ev of (x.v.data && x.v.data.events) || []) {
    const g = parseEvent(ev, lk);
    if (g && !seen.has(g.id)) seen.set(g.id, g);
  }
  const lo = Date.now() - 10 * 3600e3, hi = addDays(today, L.days).getTime();
  const games = [...seen.values()].filter(g => {
    const t = Date.parse(g.date);
    return g.state === 'in' || (t >= lo && t < hi);
  }).sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.id.localeCompare(b.id));

  if (needAll) {
    const next = { loaded: true, at: Date.now() };
    if (R.odds) {
      if (R.odds.ok) {
        next.events = Array.isArray(R.odds.v.data) ? R.odds.v.data : [];
        const h = R.odds.v.headers;
        next.oddsInfo = { remaining: h.get('x-odds-remaining'), used: h.get('x-odds-used'), age: Number(h.get('x-odds-age')), cache: h.get('x-odds-cache'), note: h.get('x-odds-note') };
        next.oddsAt = Date.now() - (Number(h.get('x-odds-age')) || 0) * 1000;
      } else {
        next.events = raw.events || [];
        next.oddsAt = raw.oddsAt || null;
        errors.push(`Odds unavailable — ${R.odds.e.message}`);
      }
    }
    if (L.rating === 'standings') {
      let cur = R.cur && R.cur.ok ? parseStandings(R.cur.v.data) : new Map();
      const prev = R.prev && R.prev.ok ? parseStandings(R.prev.v.data) : new Map();
      if (!cur.size && !prev.size) errors.push('Team stats unavailable right now');
      next.ratings = standingsRatings(cur, prev, L);
      if (R.mp && R.mp.ok) { const xc = xgStandings(cur, R.mp.v); if (xc.size) next.xgRatings = standingsRatings(xc, prev, L); }
      if (!next.xgRatings && raw.xgRatings) next.xgRatings = raw.xgRatings;
      if (R.pi) next.pi = R.pi.ok ? R.pi.v : (raw.pi || null);
      if (R.epa) next.epa = R.epa.ok ? R.epa.v : (raw.epa || null);
      if (R.eff) next.eff = R.eff.ok ? R.eff.v : (raw.eff || null);
      if (R.ovr) next.ovr = R.ovr.ok ? R.ovr.v : (raw.ovr || null);
    } else if (R.pi) {
      next.pi = R.pi.ok ? R.pi.v : (raw.pi || new Map());
      if (R.pace) next.pace = R.pace.ok ? R.pace.v : (raw.pace || null);
      // Torvik's names are matched to ESPN's teams by the stats feed's names plus the slate's own
      // (the feed can miss teams in the middle of the scoring table).
      const names = teamNames(next.pace && next.pace.names, games);
      if (R.tv) next.tv = (R.tv.ok && mapTorvik(R.tv.v, names)) || raw.tv || null;
      if (R.ovr) next.ovr = lk === 'ncaaf' ? (R.ovr.ok ? R.ovr.v : raw.ovr || null) : (R.ovr.ok && mapOverlay(R.ovr.v, names)) || raw.ovr || null;
      if (!next.pi.size) errors.push('Power ratings unavailable right now');
    }
    if (R.wind) next.wind = R.wind.ok ? R.wind.v : (raw.wind || null); // both football leagues
    if (R.inj) next.inj = R.inj.ok ? parseInjuries(R.inj.v.data) : (raw.inj || new Map());
    if (R.cov) next.inj = R.cov.ok ? mapCovers(R.cov.v, games, id => lk !== 'ncaab' || !next.tv || next.tv.teams.has(id)) : (raw.inj || new Map());
    // Each injured player's numbers (a slow load counts as missing this time and is kept for the next).
    // injReady: the injury report and the players' numbers are in, now or from an earlier load.
    if (R.bowls) { next.bowls = R.bowls.ok ? R.bowls.v : (raw.bowls || null); next.inj = withBowls(next.inj, next.bowls, games); }
    const rep = R.cov || R.inj;
    let injReady = (!rep || rep.ok || !!raw.injReady) && (!R.bowls || !!next.bowls || !games.some(g => g.post));
    try { next.injv = await soft(loadInjuryValues(lk, games, next.inj, fresh), 9000); } catch { next.injv = raw.injv || null; if (!raw.injv) injReady = false; }
    next.injReady = injReady;
    if (R.dr) next.dr = R.dr.ok ? R.dr.v : (raw.dr || null);
    if (R.tr) next.tr = R.tr.ok ? R.tr.v : (raw.tr || null);
    S.raw[lk] = next;
  }
  const rr = S.raw[lk];
  rr.slate = games;
  rr.match = matchOdds(games, rr.events || []);
  rr.drMatch = rr.dr ? matchOdds(games, drEvents(rr.dr)) : new Map();
  if (rr.tr) { const teams = new Map(); for (const g of games) for (const t of [g.home.team, g.away.team]) teams.set(t.displayName, t); rr.trMap = matchTR(rr.tr, [...teams.values()]); }
  if (lk === 'ncaab') rr.lgCal = calibrateLg(games, rr);
  for (const g of games) computeGame(g);
  return { games, errors, oddsInfo: rr.oddsInfo || null, at: Date.now() };
}

// =================================================================== the model, per game
const snapKey = g => `ov:snap:${g.league}:${g.id}`; // who wins
const snapKeyT = g => `ov:snap:${g.league}:${g.id}:t`; // the total's, beside the winner's
const snapKeyS = g => `ov:snap:${g.league}:${g.id}:s`; // 6.0: the spread's
// Multi-book consensus where it still matches the live line; the live line where the market moved.
function marketFor(g, raw) {
  const m = raw.match && raw.match.get(g.id);
  const ageMin = raw.oddsAt ? (Date.now() - raw.oddsAt) / 60e3 : Infinity;
  const mk = blendMarkets(m ? buildMarket(m.event, m.swapped) : null, g.espnEv ? buildMarket(g.espnEv, false) : null, ageMin);
  if (mk) { mk.asOf = raw.oddsAt || null; mk.ageMin = ageMin; mk.book = g.espnEv ? g.espnEv.bookmakers[0].title : null; }
  return mk;
}
function computeGame(g) {
  const L = LEAGUES[g.league];
  const raw = S.raw[g.league] || {};
  g.snap = LS.get(snapKey(g)); g.snapT = LS.get(snapKeyT(g)); g.snapS = LS.get(snapKeyS(g));
  g.market = null; g.model = null; g.inj = null;
  const sum = (S.summaries[gkey(g)] || {}).data || null;
  g.wx = normWeather(sum && sum.weather) || normWeather(g.sbWeather);
  g.outdoor = g.indoor === false || (g.indoor == null && !!g.wx);
  if (g.state !== 'pre') return;

  let rh = null, ra = null;
  if (L.rating === 'standings' && raw.ratings) { rh = raw.ratings.teams.get(g.home.id) || null; ra = raw.ratings.teams.get(g.away.id) || null; }
  else if (raw.pi) { rh = raw.pi.get(g.home.id) || null; ra = raw.pi.get(g.away.id) || null; }

  const sumInj = sum && sum.injuries;
  const injFor = id => (raw.inj && raw.inj.get(id)) || (sumInj && sumInj[id]) || [];
  // 4.1: every sport, every injured player by what he adds (see injuryFor).
  const injH = injuryFor(g, 'home', injFor(g.home.id)), injA = injuryFor(g, 'away', injFor(g.away.id));
  let recent = null;
  if (g.league === 'ncaaf' && sum && sum.last5) {
    const rh5 = recentRating(sum.last5[g.home.id], L.lgFallback, L.k), ra5 = recentRating(sum.last5[g.away.id], L.lgFallback, L.k);
    if (rh5 && ra5) recent = { home: rh5, away: ra5 };
  }
  g.market = marketFor(g, raw);
  const overlay = overlayFor(raw, g);
  // 6.0: what the winner models need beside each team's injuries: the NFL's without the quarterback (he's
  // rated on his own), hockey's without the goalie (tonight's starter is).
  const less = (inj, skip) => -Math.min(INJ_CAP[g.league] ?? 10, inj.flagged.filter(f => !skip.test(f.pos)).reduce((t, f) => t + f.pts, 0));
  if (g.league === 'nfl') for (const x of [injH, injA]) { x.adjNoQb = less(x, /^QB$/i); x.adjQb = less(x, /^(?!QB$)/i); } // (the quarterback alone moves a total)
  if (g.league === 'nhl') for (const x of [injH, injA]) x.adjNoG = less(x, /^G$/i);
  const res = projectGame({
    league: g.league, neutral: g.neutral, ratings: { home: rh, away: ra },
    lg: g.league === 'ncaab' ? raw.lgCal : raw.ratings && raw.ratings.lg,
    pi: L.pi && raw.pi ? { home: raw.pi.get(g.home.id) || null, away: raw.pi.get(g.away.id) || null } : null,
    torvik: g.league === 'ncaab' ? torvikFor(raw.tv, g) : null,
    tr: trFor(raw.trMap, g), dr: drFor(raw.drMatch && raw.drMatch.get(g.id)),
    epa: g.league === 'nfl' ? epaFor(raw.epa, g, raw.ratings && raw.ratings.lg) : null,
    eff: g.league === 'nba' ? effFor(raw.eff, g) : null,
    xgr: g.league === 'nhl' && raw.xgRatings ? { home: raw.xgRatings.teams.get(g.home.id) || null, away: raw.xgRatings.teams.get(g.away.id) || null, lg: raw.xgRatings.lg } : null,
    recent, injuries: { home: injH, away: injA }, weather: g.wx, outdoor: g.outdoor,
    wind: L.kind === 'football' && raw.wind ? (raw.wind.get(g.id) ?? null) : null,
    market: g.market, dk: g.dk, labels: { home: g.home.abbr, away: g.away.abbr },
    pace: g.league === 'ncaab' ? paceFor(raw.pace, g) : null,
    overlay, date: g.date, hoursToStart: (Date.parse(g.date) - Date.now()) / 3600e3,
    postseason: !!g.post, cfp: !!g.cfp, major: isMajor(g),
  });
  g.inj = { home: injuryCost(g, 'home', injH, overlay), away: injuryCost(g, 'away', injA, overlay) };
  g.model = res.ok ? res : null;
  g.noModel = res.ok ? null : res.reason;
  if (!res.ok) return;
  res.proj.adj.injHome = r1(g.inj.home.adj); res.proj.adj.injAway = r1(g.inj.away.adj);
  // 6.0: who wins is a forecast: it moves with the news until the game starts, and the last one before
  // the start is the one that counts. A spread or total we'd play is saved at the line it first showed
  // up with (that's when it's worth something). res.scores keeps the three scores at today's lines.
  res.scores = { win: res.best, spread: res.sp, total: res.tot };
  const open = Date.parse(g.date) > Date.now() - 5 * 60e3;
  // Not before this sport's injuries are in, unless the game is less than two hours away.
  const injIn = (S.raw[g.league] || {}).injReady !== false || Date.parse(g.date) - Date.now() < 2 * 3600e3;
  if (res.best && injIn && open) {
    const b = res.best, was = g.snap && g.snap.best;
    if (!was || was.label !== b.label || was.conf !== b.conf || was.price !== b.price || was.mv !== b.mv || was.play !== b.play) { g.snap = { best: b, pHome: res.proj.pHome, at: Date.now(), lock: true }; LS.set(snapKey(g), g.snap); }
  }
  const mine = (sn, b) => !!(sn && sn.lock && sn.best && b && sn.best.mv === b.mv);
  if (res.sp && res.sp.play && injIn && open && !mine(g.snapS, res.sp)) { g.snapS = { best: res.sp, at: Date.now(), lock: true }; LS.set(snapKeyS(g), g.snapS); }
  if (res.tot && res.tot.play && injIn && open && !mine(g.snapT, res.tot)) { g.snapT = { best: res.tot, at: Date.now(), lock: true }; LS.set(snapKeyT(g), g.snapT); }
  applyLock(g);
}
// 6.0: what each injury costs his team in our number, as that sport's model weighs it. The NBA's come
// from its lineups, an NFL quarterback's from his backup.
const INJ_SCALE = { nfl: 1, ncaab: 6.611 * 0.1656, ncaaf: 8.93 * 0.1058, nhl: 1.444 * 1.1409, nba: 7.416 * 0.1544 };
function injuryCost(g, side, inj, O) {
  const k = INJ_SCALE[g.league] || 1, r2 = x => Math.round(x * 100) / 100;
  let flagged = inj.flagged.map(f => ({ ...f, pts: f.pts * k }));
  if (g.league === 'nhl') flagged = flagged.map(f => (/^G$/i.test(f.pos) ? { ...f, pts: 0 } : f)); // tonight's goalie is counted by name
  const N = g.league === 'nba' && O && O.lineup && O.lineup[side];
  if (N) {
    const note = new Map(flagged.map(f => [playerKey(f.name), f.note])), inLineup = new Set(N.out.map(x => playerKey(x.name)));
    const line = x => note.get(playerKey(x.name)) || (x.st ? `${fmtNum(x.st.pts)} pts in ${fmtNum(x.st.min)} min, ${x.st.gp} game${x.st.gp === 1 ? '' : 's'}` : `${Math.round(x.min)} min a night`);
    // then anyone hurt who isn't in the rotation lately: listed with his numbers, at no cost
    flagged = [...N.out.filter(x => x.name).map(x => ({ name: x.name, pos: x.pos, status: x.status, pts: x.cost, note: line(x) })), ...flagged.filter(f => !inLineup.has(playerKey(f.name))).map(f => ({ ...f, pts: 0 }))];
  }
  const Q = g.league === 'nfl' && O && O.qb && O.qb[side], nq = (S.raw.nfl || {}).ovr && S.raw.nfl.ovr.nq;
  if (Q && nq) flagged = flagged.map(f => (/^QB$/i.test(f.pos) ? { ...f, pts: Q.out && playerKey(Q.out) === playerKey(f.name) ? Math.max(0, 7.202 * 0.25732 * (nq.q(Q.out) - Q.q)) : 0 } : f));
  flagged = flagged.map(f => ({ ...f, pts: r2(f.pts) })).sort((a, b) => b.pts - a.pts);
  return { adj: -r2(flagged.reduce((t, f) => t + f.pts, 0)), flagged };
}
const curModel = lk => `${lk} ${(sportModel(lk) || {}).version}`;
// The spread and total picks a game shows: the ones saved on the server (any device), else the ones this
// device saw first, else today's. Who wins is always today's forecast.
function applyLock(g) {
  const m = g.model;
  if (!m || !m.scores) return;
  const cur = curModel(g.league);
  const pick = (row, sn, fresh) => {
    const snap = sn && sn.lock && sn.best && sn.best.mv === cur ? sn.best : null;
    if (row && row.mv === cur) {
      // The same bet as this device's own: keep its details (the reasons).
      const same = snap && snap.market === row.market && snap.side === row.side && snap.price === row.price && (snap.line ?? null) === (row.line ?? null);
      return { ...(same ? snap : lockedBest(row)), locked: { at: row.at, cl: row.cl, cp: row.cp } };
    }
    return snap ? { ...snap, locked: { at: sn.at } } : fresh;
  };
  m.best = m.scores.win;
  m.sp = pick(T.locked.get(`${gkey(g)}:s`), g.snapS, m.scores.spread);
  m.tot = pick(T.locked.get(`${gkey(g)}:t`), g.snapT, m.scores.total);
}
function lockedBest(r) {
  const tier = PICK_TIER[r.market === 'ml' ? 'win' : 'line'];
  const p = Number.isFinite(r.p) ? r.p : (Number(r.conf) || 50) / 100;
  const d = amToDecimal(r.price), be = 1 / d;
  return { market: r.market, side: r.side, label: r.label, price: r.price, line: r.line ?? null, p, pModel: p, pFair: null, be, edge: p - be, ev: p * d - 1,
    conf: r.conf ?? Math.round(p * 100), tier, mv: r.mv, basis: 'locked', play: true, why: null, whyText: plainWhy(r.why) };
}
function setLocked(rows) {
  const sig = rows.map(r => `${r.id}|${r.label}|${r.price}|${r.cl}|${r.cp}`).sort().join();
  if (sig === T.lockedSig) return;
  // A game's winner, spread and total each have a row; the current model's row wins over an older one.
  T.locked = new Map();
  for (const r of rows) {
    const k = `${r.league}:${r.event}${r.market === 'total' ? ':t' : /:spread$/.test(r.id) ? ':s' : ''}`, had = T.locked.get(k);
    if (!had || had.mv !== curModel(r.league)) T.locked.set(k, r);
  }
  T.lockedSig = sig;
  for (const g of allGames()) applyLock(g);
  renderMain(); renderSheet();
}
function pruneSnaps() {
  try {
    const cut = Date.now() - 5 * 86400e3;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('ov:')) continue;
      // Breakdowns saved before 2.2.1 could hold a half-written answer; drop them.
      // Breakdowns from before 3.0.0 were written with betting language; drop them too, and (5.4) the
      // number-heavy ones from before the plain-language previews.
      if (/^ov:anag?[23]?:/.test(k) || /^ov:(snaps2?|cov):/.test(k)) { localStorage.removeItem(k); continue; } // (and 4.1's earlier snap-count and injury-report caches)
      if (!(k.startsWith('ov:snap:') || k.startsWith('ov:sum:') || k.startsWith('ov:ana4:') || k.startsWith('ov:anag4:') || k.startsWith('ov:ath:') || k.startsWith('ov:ros:'))) continue;
      const v = LS.get(k);
      if (!v || !v.at || v.at < (k.startsWith('ov:snap:') ? Date.now() - 12 * 86400e3 : cut)) localStorage.removeItem(k);
    }
  } catch {}
}

// ---------------- per-game ESPN summary (weather, ESPN predictor, form, injuries)
async function loadSummary(g, { force = false } = {}) {
  const key = gkey(g);
  const cur = S.summaries[key];
  if (cur && (cur.status === 'loading' || (!force && cur.status === 'ok' && Date.now() - cur.at < 20 * 60e3))) return cur.promise || cur;
  const lsKey = `ov:sum:${key}`;
  if (!force) {
    const cached = LS.get(lsKey);
    if (cached && Date.now() - cached.at < 20 * 60e3) { S.summaries[key] = { status: 'ok', data: cached.data, at: cached.at }; return S.summaries[key]; }
  }
  const entry = { status: 'loading', at: Date.now() };
  entry.promise = getJSON(`/api/espn/summary?league=${g.league}&event=${g.id}`, { timeout: 12000 })
    .then(r => { entry.status = 'ok'; entry.data = r.data; entry.at = Date.now(); LS.set(lsKey, { data: r.data, at: entry.at }); return entry; })
    .catch(e => { entry.status = 'error'; entry.error = e.message; return entry; });
  S.summaries[key] = entry;
  return entry.promise;
}
async function pool(items, n, fn) {
  let i = 0;
  const run = async () => { while (i < items.length) { const it = items[i++]; try { await fn(it); } catch {} } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}
async function prefetchSummaries() {
  const targets = [];
  for (const lk of ['nfl', 'ncaaf']) for (const g of (S.leagues[lk] && S.leagues[lk].games) || []) {
    if (g.state === 'pre' && !(S.summaries[gkey(g)] && S.summaries[gkey(g)].status === 'ok')) targets.push(g);
  }
  if (!targets.length) return;
  targets.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  await pool(targets, 6, async g => { await loadSummary(g); computeGame(g); });
}

// ---------------- full refresh
let liveTimer = null;
// 6.5.2: a page left open across an update kept running the old version, and logging its picks. Each refresh
// checks first and loads the new version instead (a game that's open opens again; a bet being typed waits).
async function outdated() {
  if (!S.config || !S.config.version) return false; // (the first load is always current)
  const v = await getJSON('/api/config').then(r => r.data && r.data.version).catch(() => null);
  if (v && v !== S.config.version) S.old = true;
  return !!S.old;
}
async function loadAll({ fresh = false, scoresOnly = false } = {}) {
  if (S.loading) return;
  S.loading = true; S.scoresOnly = scoresOnly;
  renderHeader();
  if (await outdated() && !T.form) { location.reload(); return; }
  if (S.hydrated) $('#main').classList.add('refreshing');
  const today = dayStart(new Date());
  await Promise.all(LEAGUE_ORDER.map(lk => loadLeague(lk, today, fresh, scoresOnly)
    .then(res => { S.leagues[lk] = res; })
    .catch(err => { S.leagues[lk] = { ...(S.leagues[lk] || { games: [] }), errors: [err.message || String(err)], failed: true }; })));
  let pre = null;
  if (!scoresOnly) {
    const firstPaint = !S.hydrated;
    pre = prefetchSummaries();
    if (firstPaint) await Promise.race([pre, new Promise(r => setTimeout(r, 7000))]);
    pre.then(() => { if (!S.loading) { persist(); render(); } });
  }
  for (const lk of LEAGUE_ORDER) {
    const oi = S.leagues[lk] && S.leagues[lk].oddsInfo;
    if (oi && oi.remaining !== '' && oi.remaining != null && Number.isFinite(Number(oi.remaining))) S.odds.remaining = Number(oi.remaining);
  }
  S.updatedAt = Date.now(); S.loading = false; S.hydrated = true;
  $('#main').classList.remove('refreshing');
  persist();
  render();
  scheduleLive();
  trackSoon();
  if (pre) pre.then(() => { heroAnalysis(); trackSoon(); });
}
function scheduleLive() {
  clearTimeout(liveTimer);
  const anyLive = LEAGUE_ORDER.some(lk => ((S.leagues[lk] && S.leagues[lk].games) || []).some(g => g.state === 'in'));
  if (anyLive && document.visibilityState === 'visible') liveTimer = setTimeout(() => loadAll({ scoresOnly: true }), 90e3);
}
function persist() {
  const leagues = {};
  for (const lk of LEAGUE_ORDER) if (S.leagues[lk]) leagues[lk] = { games: S.leagues[lk].games, errors: S.leagues[lk].errors || [], oddsInfo: S.leagues[lk].oddsInfo || null, at: S.leagues[lk].at };
  LS.set('ov:slate:v2', { at: S.updatedAt, leagues, odds: S.odds });
}
function hydrate() {
  const c = LS.get('ov:slate:v2');
  if (!c || !c.leagues || Date.now() - (c.at || 0) > 36 * 3600e3) return false;
  S.leagues = c.leagues; S.updatedAt = c.at; S.odds = c.odds || S.odds;
  return true;
}

// =================================================================== analysis (Claude)
// The pick said as what has to happen in the game, with no betting terms.
function pickMeaning(g, b) {
  const unit = LEAGUES[g.league].kind === 'hockey' ? 'goals' : 'points';
  const T = b.side === 'home' ? g.home : g.away, name = T.name || T.abbr;
  const v = /s$/i.test(name) ? '' : 's'; // "the Chiefs win", "the Thunder wins"
  if (b.market === 'ml') return `${name} win${v} the game`;
  if (b.market === 'total') return `the teams combine for ${b.side === 'over' ? 'more' : 'fewer'} than ${b.line} ${unit}`;
  const n = Math.abs(b.line);
  return b.line < 0 ? `${name} win${v} by more than ${n} ${unit}` : `${name} win${v}, or lose${v} by fewer than ${n} ${unit}`;
}
// Which of the sport's sources had nothing for this game (a team they don't list, or a site that's down).
function missingSources(g) {
  const S = sportModel(g.league), m = g.model;
  if (!S || !m) return [];
  return S.sources.filter(s => !m.proj.parts.some(p => p.label === s));
}
const recP = rec => Math.round((100 * rec[0]) / (rec[0] + rec[1]));
// 6.0: what goes into who wins, for one side, in points (goals) of our number: its players, the team's
// results, home court... biggest first. Pieces under a small floor aren't worth a mention.
function piecesFor(g, side) {
  const m = g.model, sg = side === 'home' ? 1 : -1, min = LEAGUES[g.league].kind === 'hockey' ? 0.04 : 0.4;
  return ((m && m.proj.pieces) || []).map(p => ({ ...p, pts: sg * p.pts })).filter(p => Math.abs(p.pts) >= min).sort((a, b) => b.pts - a.pts);
}
const PIECE_SHORT = { players: 'stronger lineup', team: 'better results', tr: 'higher in TeamRankings', qb: 'better quarterback', goalie: 'better goalie', missing: 'healthier', rest: 'more rest', home: 'home' };
// Why Overlay made a pick, in plain words. Saved with the pick, so every device can show it.
function whyText(g, b) {
  if (!b) return '';
  if (b.basis === 'locked') return b.whyText || '';
  const hockey = LEAGUES[g.league].kind === 'hockey', unit = hockey ? 'goals' : 'points', w = b.why || {}, m = g.model;
  const A = b.side === 'home' ? g.home.abbr : b.side === 'away' ? g.away.abbr : '', out = [];
  const by = x => (x >= 0 ? `winning by ${fmtNum(x)}` : `losing by ${fmtNum(-x)}`);
  if (w.kind === 'win') {
    const up = piecesFor(g, b.side).filter(p => p.pts > 0).slice(0, 3).map(p => `${p.label.toLowerCase()} +${fmtNum(p.pts, hockey ? 2 : 1)}`);
    out.push(`Our number gives ${A} a ${w.ours}% chance${w.price != null ? `; DraftKings' price says ${w.price}%` : ''}.`);
    if (up.length) out.push(`For ${A}: ${up.join(', ')} ${unit}.`);
    if (m && m.proj.homePts != null) out.push(`Projected ${g.home.abbr} ${fmtNum(m.proj.homePts)}, ${g.away.abbr} ${fmtNum(m.proj.awayPts)}.`);
  } else if (w.kind === 'spread') {
    out.push(`We have ${A} ${by(w.our)}; DraftKings has ${A} ${fmtLine(w.line)}. That's ${fmtNum(w.gap)} ${unit} apart.`);
    if (w.early) out.push('Early lines are when a gap like this has been worth the most.');
  } else if (w.kind === 'total') {
    out.push(`Our total is ${fmtNum(w.our)}; DraftKings' is ${w.line}. That's ${fmtNum(w.gap)} ${unit} ${b.side === 'over' ? 'over' : 'under'}.`);
    if (w.moved) out.push(`DraftKings has moved ${fmtNum(w.moved)} toward us since it opened.`);
    else if (w.early) out.push('Early lines are when a gap like this has been worth the most.');
  } else if (w.kind === 'wind') {
    out.push(`About ${w.mph} mph of wind is forecast at kickoff. Games that windy stayed under ${w.rec[0].toLocaleString()} of ${(w.rec[0] + w.rec[1]).toLocaleString()} times (${recP(w.rec)}%).`);
  } else if (w.kind === 'puck' || w.kind === 'goals') {
    out.push("Mostly DraftKings' own price: nothing we tested beat it here.");
  }
  return out.join(' ');
}
// The same reason in game terms, for Claude's preview (no betting words).
function reasonForPreview(g, b) {
  const w = b.why || {}, m = g.model, hockey = LEAGUES[g.league].kind === 'hockey', unit = hockey ? 'goals' : 'points';
  const A = b.side === 'home' ? g.home : g.away, O = b.side === 'home' ? g.away : g.home;
  if (w.kind === 'win') {
    const all = piecesFor(g, b.side), says = p => `${p.label.toLowerCase()} (${fmtNum(Math.abs(p.pts), hockey ? 2 : 1)} ${unit})`;
    const up = all.filter(p => p.pts > 0), down = all.filter(p => p.pts < 0);
    return `Overlay gives ${A.name} a ${b.conf} in 100 chance to win.${up.length ? ` In their favor: ${up.map(says).join(', ')}.` : ''}${down.length ? ` In favor of ${O.name}: ${down.map(says).join(', ')}.` : ''}`;
  }
  if (w.kind === 'wind') return `About ${w.mph} mph of wind is forecast at kickoff, and wind cuts scoring more than most people expect.`;
  if (w.kind === 'total') return `Overlay's projection: ${fmtNum(w.our)} total ${unit}. Most people expect about ${w.line}.`;
  if (w.kind === 'spread') {
    const ours = w.our >= 0 ? `${A.name} by ${fmtNum(w.our)}` : `${O.name} by ${fmtNum(-w.our)}`, exp = w.line === 0 ? 'an even game' : w.line < 0 ? `${A.name} by ${fmtNum(-w.line)}` : `${O.name} by ${fmtNum(w.line)}`;
    return `Overlay's projection: ${ours}. Most people expect ${exp}.`;
  }
  return "Overlay's pick, made earlier from its projection.";
}
// Whether the projection points the same way as a pick.
function projectionAgrees(m, b) {
  const p = m.proj;
  if (b.market === 'ml') return m.winner.side === b.side;
  if (b.market === 'total') return p.total == null ? null : b.side === 'over' ? p.total > b.line : p.total < b.line;
  return (b.side === 'home' ? p.margin : -p.margin) + b.line > 0;
}
// 6.0: the game's leading pick is who wins; Claude's breakdown is about it. A spread or total play rides along.
const leadPick = m => (m ? m.best || (isPick(m.sp) ? m.sp : null) || m.tot || null : null);
const linePlays = m => (m ? [m.sp, m.tot].filter(isPick) : []);
// 6.2: a game shows one pick on the lists, its most confident; any other stays marked on the game's own page
// (James). The winner is in the running when it's a play, or a favorite that pays too little to be one; a lean
// (under 60 in a small game) shows only when the game has no pick at all. A tie goes to who wins.
const surest = list => list.filter(Boolean).reduce((a, b) => (a && a.conf >= b.conf ? a : b), null);
const shownOf = (win, lines) => surest([isPick(win) || (win && win.why && win.why.heavy) ? win : null, ...lines]) || win || null;
const shownPick = m => (m ? shownOf(m.best, linePlays(m)) : null);
function analysisPacket(g) {
  const m = g.model, L = LEAGUES[g.league], lead = leadPick(m), second = linePlays(m).sort((a, b) => b.conf - a.conf).find(x => x !== lead);
  const H = g.home, A = g.away;
  const sum = (S.summaries[gkey(g)] || {}).data || null;
  const pr = predictorFor(g);
  const injList = side => {
    const u = LEAGUES[g.league].kind === 'hockey' ? 'goals' : 'points';
    const flagged = ((g.inj && g.inj[side] && g.inj[side].flagged) || []).map(f => `${f.name} (${f.pos}) ${f.status}${f.pts >= (u === 'goals' ? 0.02 : 0.1) ? `, takes about ${f.pts} ${u} off his team's projection` : ''}${f.note ? ` (${f.note})` : ''}`);
    const others = injuriesFor(g, side).filter(i => statusWeight(i.status) >= 0.75 && !flagged.some(f => f.startsWith(i.name))).slice(0, 4).map(i => `${i.name} (${i.pos}) ${i.status}`);
    return [...flagged, ...others];
  };
  const form = side => ((sum && sum.last5 && sum.last5[g[side].id]) || []).map(x => `${x.res || ''} ${x.for}-${x.against} ${x.atVs || ''} ${x.opp}`.trim());
  return {
    league: L.label, start: g.date, venue: g.venue + (g.neutral ? ' (neutral site)' : ''), indoor: g.indoor,
    away: { team: A.name, abbr: A.abbr, record: A.record, rank: A.rank },
    home: { team: H.name, abbr: H.abbr, record: H.record, rank: H.rank },
    occasion: g.note || undefined, // a bowl's or playoff round's name
    keyPlayers: { [A.abbr]: keyPlayers(g, 'away'), [H.abbr]: keyPlayers(g, 'home') }, // 5.4: who to watch
    model: m ? {
      projectedScore: m.proj.homePts != null ? `${H.abbr} ${m.proj.homePts} - ${A.abbr} ${m.proj.awayPts}` : null,
      projectedMarginHome: m.proj.margin, projectedTotal: m.proj.total,
      winPct: { [H.abbr]: Math.round(m.proj.pHome * 100), [A.abbr]: Math.round(m.proj.pAway * 100) },
      adjustments: { homeEdge: m.proj.adj.hfa, injuriesHome: m.proj.adj.injHome, injuriesAway: m.proj.adj.injAway, weatherTotal: m.proj.adj.weather },
      name: `${m.model.label} ${m.model.version}`,
      sources: m.proj.parts.map(p => ({ source: p.label, margin: p.margin == null ? null : p.margin === 0 ? 'even' : `${p.margin > 0 ? H.abbr : A.abbr} by ${Math.abs(p.margin)}`, total: p.total })),
      missingSources: missingSources(g),
      pace: m.proj.pace ? `${m.proj.pace.poss} expected possessions (${A.abbr} averages ${m.proj.pace.away}, ${H.abbr} ${m.proj.pace.home}, D-I average ${m.proj.pace.lg})` : null,
    } : null,
    pick: lead ? {
      pick: lead.label, means: pickMeaning(g, lead), score: lead.conf, sure: sureOf(lead.conf),
      reason: reasonForPreview(g, lead), projectionAgrees: projectionAgrees(m, lead),
    } : null,
    secondPick: second ? { pick: second.label, means: pickMeaning(g, second), score: second.conf } : null,
    espnPredictor: pr ? { [H.abbr]: Math.round(pr.home * 100), [A.abbr]: Math.round(pr.away * 100) } : null,
    quarterbacks: m && m.proj.qbs && m.proj.qbs.home.name && m.proj.qbs.away.name ? { [A.abbr]: m.proj.qbs.away.name, [H.abbr]: m.proj.qbs.home.name } : undefined, // 6.0: who we expect to start (NFL)
    injuries: { [A.abbr]: injList('away'), [H.abbr]: injList('home') },
    recentForm: { [A.abbr]: form('away'), [H.abbr]: form('home') },
    weather: g.outdoor && g.wx ? { tempF: g.wx.temp, windGustMph: g.wx.gust, precipChancePct: g.wx.precip, conditions: WX_LABEL[wxKind(g.wx)] } : (g.indoor ? 'indoors' : null),
  };
}
const sureOf = c => (c >= 75 ? 'very' : c >= 65 ? 'fairly' : c >= 56 ? 'a little' : 'close to a coin flip');
// What a write-up depends on: the bet, how sure we are of it, who's hurt, weather that changes the game, and the
// prompt it was written with (5.4.1). 6.5.4: not the exact chance, ESPN's number or the model's version, which
// move all day and had the same preview written (and paid for) again.
function analysisKey(g) {
  const b = leadPick(g.model), w = g.outdoor && g.wx, kind = w ? wxKind(w) : '';
  const wx = w ? [w.gust >= 15 ? Math.round(w.gust / 10) : 0, w.precip >= 40 ? 1 : 0, w.temp <= 32 ? 'cold' : w.temp >= 90 ? 'hot' : '', /rain|storm|snow|fog|wind/i.test(kind) ? kind : ''].join(',') : '-';
  const inj = ['home', 'away'].map(x => ((g.inj && g.inj[x] && g.inj[x].flagged) || []).map(f => f.name + f.status).join(',')).join('/');
  return [g.league, g.id, b ? b.label : '-', b ? sureOf(b.conf) : '-', wx, inj, (S.config && S.config.prompt) || '-'].join('|');
}
const asking = new Set(); // 6.5.4: games whose write-up is on its way: one at a time each
async function loadAnalysis(g, opts) {
  if (!g || !g.model || g.state !== 'pre' || asking.has(gkey(g))) return;
  asking.add(gkey(g));
  try { await writeUp(g, opts); } finally { asking.delete(gkey(g)); }
}
async function writeUp(g, { force = false } = {}) {
  // 5.4.1: the saved write-up's key names the prompt, so wait (briefly) for the config that says which.
  if (!S.config && S.configReady) await Promise.race([S.configReady, new Promise(r => setTimeout(r, 3000))]);
  if (S.config && !S.config.claude) { S.analyses[gkey(g)] = { status: 'nokey' }; afterAnalysis(g); return; }
  if (S.badKey && !force) { S.analyses[gkey(g)] = { status: 'badkey' }; afterAnalysis(g); return; }
  // ESPN's page for the game first: its injuries, leaders and predictor go into the write-up. (Opening a game with
  // this section left open asked twice, before and after that came in.) Closed again by then: don't ask.
  if (!S.analyses[gkey(g)]) { S.analyses[gkey(g)] = { status: 'loading', key: null }; afterAnalysis(g); }
  const sum = await loadSummary(g);
  if (sum && sum.status === 'ok') computeGame(g);
  if (!force && S.open !== gkey(g) && !(S.view === 'top' && heroGame() === g)) { if (S.analyses[gkey(g)].key === null) delete S.analyses[gkey(g)]; return; }
  const key = analysisKey(g);
  const lsKey = `ov:ana4:${key}`; // 5.4: the plain-language previews (prompt p9)
  const cur = S.analyses[gkey(g)];
  if (!force && cur && cur.key === key && (cur.status === 'ok' || cur.status === 'loading')) return;
  if (!force) {
    const cached = LS.get(lsKey);
    if (cached && cached.data) { S.analyses[gkey(g)] = { status: 'ok', key, data: cached.data }; LS.set(`ov:anag4:${gkey(g)}`, { key, data: cached.data, at: Date.now() }); afterAnalysis(g); return; }
  }
  S.analyses[gkey(g)] = { status: 'loading', key };
  afterAnalysis(g);
  try {
    const r = await fetch('/api/analyze', {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key, force, packet: analysisPacket(g) }),
    });
    const body = await r.json().catch(() => null);
    if (r.status === 401 && body && body.error === 'auth') { location.href = '/login'; return; }
    if (r.status === 402 && body && body.error === 'claude_credits') { S.analyses[gkey(g)] = { status: 'nocredits', key }; }
    else if (r.status === 503 && body && body.error === 'no_claude_key') { S.analyses[gkey(g)] = { status: 'nokey', key }; }
    else if (r.status === 401 && body && body.error === 'claude') { S.badKey = true; S.analyses[gkey(g)] = { status: 'badkey', key }; }
    else if (!r.ok || !body) throw new Error((body && (body.message || body.error)) || `HTTP ${r.status}`);
    else { S.analyses[gkey(g)] = { status: 'ok', key, data: body }; LS.set(lsKey, { data: body, at: Date.now() }); LS.set(`ov:anag4:${gkey(g)}`, { key, data: body, at: Date.now() }); }
  } catch (e) {
    S.analyses[gkey(g)] = { status: 'error', key, error: e.message };
  }
  afterAnalysis(g);
}
function afterAnalysis(g) {
  if (S.open === gkey(g)) renderSheet();
  if (S.view === 'top' && !S.loading && heroGame() === g) renderMain();
}
// A saved breakdown still describes the game if it was written for the same bet.
function sameBet(key, g) {
  const b = leadPick(g.model);
  return !!b && String(key || '').split('|')[2] === b.label;
}
function heroBreakdown(g) {
  const a = S.analyses[gkey(g)];
  if (a && a.status === 'ok' && a.data && sameBet(a.key, g)) return a.data;
  const c = LS.get(`ov:anag4:${gkey(g)}`);
  return c && c.data && sameBet(c.key, g) ? c.data : null;
}
// The best bet gets its breakdown fetched up front, so the top of the page already says why.
let heroBusy = false;
async function heroAnalysis() {
  if (heroBusy || S.badKey || S.view !== 'top' || (S.config && !S.config.claude)) return;
  heroBusy = true;
  try {
    let g = heroGame();
    for (let i = 0; g && i < 2; i++) { // a fresh summary can reshuffle the board once
      const before = g.model && g.model.best ? `${g.model.best.label}|${g.model.best.conf}` : '';
      const s = await loadSummary(g);
      if (s && s.status === 'ok') computeGame(g);
      const after = g.model && g.model.best ? `${g.model.best.label}|${g.model.best.conf}` : '';
      const h = heroGame();
      if (after !== before && S.view === 'top' && !S.loading) renderMain();
      if (h === g) break;
      g = h;
    }
    const e = heroEntry(); // (Claude writes about who wins, so a spread or total on top doesn't ask for it)
    if (g && e && e.g === g && e.b === leadPick(g.model)) await loadAnalysis(g);
  } finally { heroBusy = false; }
}

// =================================================================== view helpers
function allGames() { return LEAGUE_ORDER.flatMap(lk => (S.leagues[lk] && S.leagues[lk].games) || []); }
function findGame(key) { return allGames().find(g => gkey(g) === key) || null; }
function injuriesFor(g, side) {
  const raw = S.raw[g.league] || {};
  const sum = (S.summaries[gkey(g)] || {}).data;
  const id = g[side].id;
  return (raw.inj && raw.inj.get(id)) || (sum && sum.injuries && sum.injuries[id]) || [];
}
function predictorFor(g) {
  const sum = (S.summaries[gkey(g)] || {}).data;
  const p = sum && sum.predictor;
  if (!p || p.home == null || p.away == null) return null;
  let h = p.home, a = p.away;
  if (p.homeId && p.homeId === g.away.id) { h = p.away; a = p.home; }
  const t = h + a;
  return t > 0 ? { home: h / t, away: a / t } : null;
}
// 6.0: one score. The dial's brightness steps with it (70+, 60s, 55 to 59, near a coin flip).
const scoreKey = c => (c == null ? 'none' : c >= 70 ? 'strong' : c >= 60 ? 'solid' : c >= 55 ? 'lean' : 'pass');
const tierKey = b => scoreKey(b ? b.conf : null);
const fromLive = (mk, market) => !!(mk && mk.from && mk.from[market] === 'live');
// 5.1.1: the games a weekend bettor watches always get a pick (models' picksFor, input.major): every
// NFL game, every bowl, playoff and tournament game, every game on a national network (5.1.3, James:
// "the games everyone is watching on national networks"), and college games between two ranked teams
// or with a ranked team within 10 points.
const COLLEGE_TV = ['ESPN', 'ESPN2', 'ABC', 'CBS', 'FOX', 'NBC', 'FS1', 'TNT', 'TBS', 'truTV'];
const NATIONAL_TV = { nba: ['ESPN', 'ABC', 'NBC', 'Peacock', 'Prime Video', 'NBA TV', 'TNT'], nhl: ['ESPN', 'ABC', 'TNT', 'TBS', 'truTV'], ncaab: COLLEGE_TV, ncaaf: COLLEGE_TV };
function isMajor(g) {
  if (g.league === 'nfl' || g.post) return true;
  const tv = NATIONAL_TV[g.league];
  if (tv && String(g.broadcast || '').split('/').some(x => tv.includes(x.trim()))) return true;
  if (g.league === 'ncaab' || g.league === 'ncaaf') {
    const sp = g.dk && g.dk.spread && Number.isFinite(g.dk.spread.home) ? Math.abs(g.dk.spread.home) : null;
    return !!(g.home.rank && g.away.rank) || (!!(g.home.rank || g.away.rank) && sp != null && sp <= 10);
  }
  return false;
}
function logo(t, size = 24) {
  const style = `--lg:${size}px`;
  const c = hexRgb(t.color) || [110, 120, 140];
  if (!t.logo) return `<span class="logo-fb" style="${style};background:${rgbCss(c)}">${esc((t.abbr || '?').slice(0, 4))}</span>`;
  return `<img class="logo" style="${style}" src="${esc(t.logo)}" alt="" loading="lazy" decoding="async" data-fb="${esc((t.abbr || '?').slice(0, 4))}" data-fbc="${esc(rgbCss(c))}">`;
}
// Confidence dial: a radial meter on a dark chip. The arc length is the 0-100 value and its
// brightness steps with the tier; the number itself always stays white.
function dial(conf, tk, size = 46) {
  const stroke = size >= 84 ? 7.5 : size >= 60 ? 5.5 : 4;
  const pad = Math.max(3, size * 0.07);
  const r = size / 2 - pad - stroke / 2, C = 2 * Math.PI * r, c = size / 2;
  const v = conf == null ? 0 : Math.max(0, Math.min(100, conf));
  const label = conf == null ? 'No score yet' : `Score ${conf} out of 100`;
  return `<div class="dial dial-${tk}" style="--sz:${size}px" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle class="dial-track" cx="${c}" cy="${c}" r="${r.toFixed(2)}" stroke-width="${stroke}"/>${v > 0 ? `<circle class="dial-arc" cx="${c}" cy="${c}" r="${r.toFixed(2)}" stroke-width="${stroke}" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - v / 100)).toFixed(2)}" transform="rotate(-90 ${c} ${c})"/>` : ''}</svg><span class="dial-num">${conf == null ? '–' : conf}</span></div>`;
}
// The star levels picks had before 6.0 (★ bet half a unit, ★★ one, ★★★ two); the tracker still lists them.
const STARS = { strong: 3, solid: 2, lean: 1 };
const starsWord = k => { const n = STARS[k]; return n ? `${n} star${n === 1 ? '' : 's'}` : ''; }; // "2 stars"
const tierBadge = (tk, label) => (STARS[tk]
  ? `<span class="tier tier-${tk} stars" role="img" aria-label="${starsWord(tk)}" title="${starsWord(tk)}">${'★'.repeat(STARS[tk])}</span>`
  : `<span class="tier tier-${tk}">${esc(label)}</span>`);
// Reasons saved with older picks name the levels in words; show them in stars.
const plainWhy = t => String(t || '')
  .replace(/so it rates a grade below the pattern/g, 'so it gets one star less than the pattern')
  .replace(/so it (rates a grade lower|drops one level)/g, 'so it loses a star')
  .replace(/so it moves up a (grade|level)/g, 'so it gets an extra star')
  .replace(/\b(a )?Lean at most/g, '1 star at most')
  .replace(/\bStrong\b/g, '3-star').replace(/\bSolid\b/g, '2-star').replace(/\bLean\b/g, '1-star');
function winbar(g, pHome, col, label) {
  if (pHome == null) return '';
  const pA = 1 - pHome;
  return `<div class="winbar" role="img" aria-label="${esc(`${label}: ${g.away.abbr} ${pct(pA)}, ${g.home.abbr} ${pct(pHome)}`)}"><span class="s" style="flex:${pA.toFixed(4)};background:${col.away}"></span><span class="s" style="flex:${pHome.toFixed(4)};background:${col.home}"></span></div>`;
}
function wxChip(g) {
  const football = LEAGUES[g.league].kind === 'football';
  if (g.state === 'post') return '';
  if (g.indoor === true) return football ? `<span class="wx" title="Indoors — weather doesn’t factor in"><span class="dome">${WX.dome}</span>Dome</span>` : '';
  const w = g.wx;
  if (!w) {
    const s = S.summaries[gkey(g)];
    if (g.state === 'pre' && football && s && s.status === 'loading') return '<span class="wx-wait sk" aria-hidden="true"></span>';
    return '';
  }
  const k = wxKind(w);
  const bits = [w.temp != null ? `${Math.round(w.temp)}°` : '', w.gust != null && w.gust >= 10 ? `${Math.round(w.gust)} mph` : ''].filter(Boolean).join(' · ');
  return `<span class="wx" title="${esc(`${WX_LABEL[k]}${w.gust != null ? `, gusts to ${Math.round(w.gust)} mph` : ''}`)}"><span class="${k}">${WX[k]}</span>${esc(bits || WX_LABEL[k])}</span>`;
}
function wxFact(g) {
  if (LEAGUES[g.league].kind !== 'football' || g.state === 'post') return '';
  if (g.indoor === true) return `<span class="wx"><span class="dome">${WX.dome}</span>Indoors</span>`;
  const w = g.wx;
  if (!w) return '';
  const k = wxKind(w);
  const bits = [w.temp != null ? `${Math.round(w.temp)}°F` : WX_LABEL[k], w.gust != null ? `gusts ${Math.round(w.gust)} mph` : '', w.precip != null ? `${Math.round(w.precip)}% precip` : ''].filter(Boolean).join(' · ');
  return `<span class="wx"><span class="${k}">${WX[k]}</span>${esc(bits)}</span>`;
}
function statusBit(g, grouped) {
  if (g.state === 'in') return `<span class="live">LIVE</span>${g.statusText ? `<span class="st-sub">${esc(g.statusText)}</span>` : ''}`;
  if (g.state === 'post') return `<span class="final">${esc(/final/i.test(g.statusText) ? g.statusText.toUpperCase() : 'FINAL')}</span>`;
  return `<span class="time">${esc(grouped ? timeFmt.format(new Date(g.date)) : whenShort(g.date))}</span>`;
}
const pieceWord = (g, k) => (k === 'home' ? `home ${LEAGUES[g.league].kind === 'football' ? 'field' : LEAGUES[g.league].kind === 'hockey' ? 'ice' : 'court'}` : PIECE_SHORT[k] || k);
function reasonText(g, pick) {
  const m = g.model, b = pick || (m && m.best);
  if (!b) return '';
  const w = b.why, u = LEAGUES[g.league].kind === 'hockey' ? 'goals' : 'pts';
  if (b.basis === 'locked' || !w) return lockedReason(b.whyText) || 'Saved earlier. Open it for why.';
  if (w.kind === 'win') {
    if (w.price != null && w.ours < 50) return `Close call: our number leans ${esc((b.side === 'home' ? g.away : g.home).abbr)}, DraftKings’ price says ${esc((b.side === 'home' ? g.home : g.away).abbr)} at ${w.price}`;
    const up = piecesFor(g, b.side).filter(p => p.pts > 0).slice(0, 2).map(p => pieceWord(g, p.key));
    const dk = w.price == null ? '' : w.price === b.conf ? 'DraftKings sees it the same way' : `DraftKings has them at ${w.price}`;
    return [up.length ? esc(cap1(andList(up))) : b.conf < 55 ? 'Little between them' : '', w.heavy ? 'pays too little to bet' : dk].filter(Boolean).join(' · ');
  }
  if (w.kind === 'spread') return `Our number is ${fmtNum(w.gap)} ${u} off the line`;
  if (w.kind === 'total') return `Our total is ${fmtNum(w.gap)} ${u} ${b.side === 'over' ? 'over' : 'under'} the line`;
  if (w.kind === 'wind') return `Wind: ${w.mph} mph at kickoff${g.wx && g.wx.gust > w.mph + 1 ? `, gusts to ${Math.round(g.wx.gust)}` : ''}`; // (the gusts are the number by the weather icon)
  return 'Mostly DraftKings’ own price';
}
// A short reason from a pick's saved explanation (a pick saved on another device, or a while ago).
function lockedReason(t) {
  t = String(t || '');
  const win = t.match(/^Our number gives \S+ a (\d+)% chance(?:; DraftKings' price says (\d+)%)?/);
  if (win) return `Our number said ${win[1]}${win[2] ? `, DraftKings ${win[2]}` : ''}`;
  const wd = t.match(/^(?:Wind: about|About) (\d+) mph/);
  if (wd) return `Wind: ${wd[1]} mph at kickoff`;
  const tot = t.match(/^Our total is [\d.]+; DraftKings' is [\d.]+\. That's ([\d.]+) (points|goals) (over|under)/);
  if (tot) return `Our total was ${tot[1]} ${tot[2] === 'goals' ? 'goals' : 'pts'} ${tot[3]} the line`;
  const gap = t.match(/([\d.]+) (points|goals) apart/);
  if (gap) return `Our number was ${gap[1]} ${gap[2] === 'goals' ? 'goals' : 'pts'} off the line`;
  return '';
}
function projSentence(g) {
  const m = g.model;
  if (!m) return '';
  const W = m.winner.side === 'home' ? g.home : g.away;
  return `Overlay has <b>${esc(W.name)}</b> winning <b>${pct(m.winner.p)}</b> of the time${m.proj.homePts != null ? `, projected <b class="num">${esc(g.home.abbr)} ${fmtNum(m.proj.homePts)} – ${esc(g.away.abbr)} ${fmtNum(m.proj.awayPts)}</b>` : ''}.`;
}
const gradeBadge = gr => `<span class="grade ${gr}"><i></i>${gr === 'won' ? 'Won' : gr === 'lost' ? 'Lost' : 'Push'}</span>`;

// =================================================================== pick tracker
// Overlay's picks are logged as the page shows them (Lean and up), locked at the line and price
// they first appear with, and graded from ESPN finals whenever the site is opened. DraftKings'
// lines keep being sent until the game starts (and the final ones come with the grade), so each
// pick also has the closing line: how often the line moved toward the pick is the tracker's best
// early sign of a real edge. Bets you track sit beside them at your own line, price and stake.
// Everything lives in the worker's D1 database, so the phone and the computer show the same record.
// 6.0: every play counts one unit. (The star levels are only for picks from before it.)
const TIER_UNITS = { win: 1, line: 1, strong: 2, solid: 1, lean: 0.5, pass: 0 };
const logsPick = b => !!(b && b.play && b.price != null);
const T = {
  on: null,
  src: LS.get('ov:trk:src', 'model') === 'mine' ? 'mine' : 'model', // 5.1: the big-game calls tab is gone
  days: [7, 30, 0].includes(LS.get('ov:trk:days', 30)) ? LS.get('ov:trk:days', 30) : 30,
  set: LS.get('ov:trk:set', 'cur') === 'old' ? 'old' : 'cur', // Overlay picks: the current models' or earlier ones'
  stats: {}, mine: new Map(), legs: new Map(), mineSig: '', form: null, busy: new Set(), daysOpen: false, passOpen: new Set(),
  sig: LS.get('ov:trk:sig', null), syncing: false, grading: false, gradedAt: 0, timer: null,
  locked: new Map(), lockedSig: '',
};
const etParts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
function slateOf(iso) { // ESPN files games under the Eastern-time date
  const p = Object.fromEntries(etParts.formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return `${p.year}${p.month}${p.day}`;
}
const unitStr = u => `${Number((Math.round(Number(u) * 100) / 100).toFixed(2))}u`;
const signedUsd = x => `${x > 0.004 ? '+' : x < -0.004 ? '−' : ''}${fmtUsd(Math.abs(x))}`;
const netStr = x => (x == null || !Number.isFinite(x) ? '–' : `${x > 0.004 ? '+' : x < -0.004 ? '−' : ''}${Number(Math.abs(x).toFixed(Math.abs(x) >= 10 ? 1 : 2))}u`);
const netCls = x => (x > 0.004 ? 'pos' : x < -0.004 ? 'neg' : '');
const pctStr = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : `${(x * 100).toFixed(d)}%`);
const signedPct = x => (x == null || !Number.isFinite(x) ? '–' : `${x > 0.0005 ? '+' : x < -0.0005 ? '−' : ''}${Math.abs(x * 100).toFixed(1)}%`);
const toWin = (u, price) => (price > 0 ? u * price / 100 : u * 100 / -price);
const r4 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1e4) / 1e4);
const parseLegs = s => { try { const v = typeof s === 'string' ? JSON.parse(s) : s; return Array.isArray(v) ? v : []; } catch { return []; } };
// A combo pick the page can grade itself: a spread, total or winner on a game in one of the five leagues.
const autoLeg = l => !l.r && !!LEAGUES[l.lg] && !!l.ev && ['ml', 'spread', 'total'].includes(l.market) && !!l.start;
function hashStr(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return `${(h >>> 0).toString(36)}.${s.length}`; }
async function postJSON(url, body, timeout = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    if (r.status === 401) { location.href = '/login'; throw new Error('Signed out'); }
    let data = null;
    try { data = await r.json(); } catch {}
    if (!r.ok) { const e = new Error((data && (data.message || data.error)) || `HTTP ${r.status}`); e.status = r.status; throw e; }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Timed out');
    throw e;
  } finally { clearTimeout(timer); }
}

// ---------------- logging and grading (in the background)
function trackPick(g, b, asof) {
  return { league: g.league, event: g.id, start: Date.parse(g.date), slate: slateOf(g.date),
    home: g.home.abbr, away: g.away.abbr, homeName: g.home.name, awayName: g.away.name,
    market: b.market, side: b.side, line: b.line ?? null, price: Math.round(b.price), label: b.label,
    conf: b.conf, tier: b.tier && b.tier.key, p: r4(b.p), edge: r4(b.edge), mv: b.mv || null, asof: Math.round(asof), why: whyText(g, b).slice(0, 320) };
}
// A game's DraftKings lines in the tracker's shorthand.
function dkLines(dk) {
  if (!dk) return null;
  const x = { sh: dk.spread ? dk.spread.home : null, shp: dk.spread ? dk.spread.homePrice : null, sap: dk.spread ? dk.spread.awayPrice : null,
    tl: dk.total ? dk.total.line : null, top: dk.total ? dk.total.overPrice : null, tup: dk.total ? dk.total.underPrice : null,
    mh: dk.ml ? dk.ml.home : null, ma: dk.ml ? dk.ml.away : null };
  return Object.values(x).some(v => v != null) ? x : null;
}
function trackSoon(ms = 1500) {
  if (!T.on) return;
  clearTimeout(T.timer);
  T.timer = setTimeout(async () => { await trackSync(); await trackGrade(); }, ms);
}
// Send this device's locked picks and the current DraftKings lines; skipped when nothing changed
// since the last send. The server keeps the first pick it gets for a game.
async function trackSync() {
  if (!T.on || T.syncing || S.old) return;
  const now = Date.now(), picks = [], lines = [], retire = [];
  for (const g of allGames()) {
    const start = Date.parse(g.date);
    if (!Number.isFinite(start)) continue;
    const at = (S.raw[g.league] || {}).at, cur = curModel(g.league), id = `m:${g.league}:${g.id}`;
    // 6.0: the winner (id), the spread (id:spread) and the total (id:total), when they're plays.
    const mineOf = sn => (sn && sn.lock && sn.best && sn.best.mv === cur && sn.best.play ? sn.best : null);
    const sb = mineOf(g.snap), st = mineOf(g.snapT), ss = mineOf(g.snapS);
    if (g.state === 'pre' && start > now) {
      if (!g.model || !at) continue;
      // No play here from this model version: an older version's pick for it is retired, and a winner
      // that stopped being one of our plays before the game is taken back.
      if (logsPick(sb)) picks.push(trackPick(g, sb, g.snap.at)); else retire.push({ id, mv: cur, drop: g.model.best && T.locked.has(gkey(g)) ? 1 : 0 }); // (never because our ratings didn't load)
      // 6.5.1: the spread and total picks an older version saved stand when this one scores them the same way
      // (the model's `keeps`): they were saved at their first line and couldn't be made again on game day.
      const M = sportModel(g.league), keep = M.keeps ? M.keeps({ spread: (linesOf(g).spread || {}).home }) : null;
      if (logsPick(ss)) picks.push(trackPick(g, ss, g.snapS.at));
      if (logsPick(st)) picks.push(trackPick(g, st, g.snapT.at));
      if (keep || !logsPick(ss)) retire.push({ id: `${id}:spread`, mv: cur, ...(keep ? { keep } : {}) });
      if (keep || !logsPick(st)) retire.push({ id: `${id}:total`, mv: cur, ...(keep ? { keep } : {}) });
      const x = (sb || ss || st || ['', ':s', ':t'].some(k => T.locked.has(gkey(g) + k))) && dkLines(g.dk);
      if (x) lines.push({ id, asof: Math.round(at), l: x });
    } else if (now - start < 36 * 3600e3) {
      // Started or over: this device's pregame picks still count if they were made before kickoff.
      if (logsPick(sb) && g.snap.at <= start + 5 * 60e3) picks.push(trackPick(g, sb, g.snap.at));
      if (logsPick(ss) && g.snapS.at <= start + 5 * 60e3) picks.push(trackPick(g, ss, g.snapS.at));
      if (logsPick(st) && g.snapT.at <= start + 5 * 60e3) picks.push(trackPick(g, st, g.snapT.at));
    }
  }
  if (!picks.length && !lines.length && !retire.length) return;
  const body = { picks, lines, retire };
  const h = hashStr(JSON.stringify(body));
  if (T.sig && T.sig.h === h && now - T.sig.at < 3 * 3600e3) return;
  T.syncing = true;
  try {
    await postJSON('/api/track/sync', body);
    T.sig = { h, at: now }; LS.set('ov:trk:sig', T.sig);
    staleStats();
  } catch (e) { if (e.status === 503) T.on = false; }
  finally { T.syncing = false; }
}
// Grade every started, ungraded pick: from the games already loaded, then from each missing
// day's ESPN scoreboard. Postponed or cancelled games are voided.
async function trackGrade(force) {
  if (!T.on || T.grading || (!force && Date.now() - T.gradedAt < 90e3)) return;
  T.grading = true;
  let grades = [], comboDone = [];
  try {
    const { data } = await getJSON('/api/track/open', { fresh: true });
    const all = (data && data.open) || [];
    const open = all.filter(p => p.market !== 'combo');
    const combos = all.filter(p => p.market === 'combo').map(p => ({ id: p.id, legs: parseLegs(p.legs) }));
    if (all.length) {
      const finals = new Map(), checked = new Set(), now = Date.now();
      const note = g => {
        if (!g || g.state !== 'post') return;
        if (g.completed && Number.isFinite(g.home.score) && Number.isFinite(g.away.score)) finals.set(gkey(g), { hs: g.home.score, as: g.away.score, cl: dkLines(g.dk) });
        else if (!g.completed) finals.set(gkey(g), { void: true });
      };
      allGames().forEach(note);
      const want = [
        ...open.map(p => ({ k: `${p.league}:${p.event}`, d: `${p.league}|${p.slate}`, start: p.start })),
        ...combos.flatMap(c => c.legs.filter(autoLeg).map(l => ({ k: `${l.lg}:${l.ev}`, d: `${l.lg}|${l.slate}`, start: l.start }))),
      ];
      const missing = want.filter(w => !finals.has(w.k) && now - w.start > 100 * 60e3);
      const days = [...new Set([...missing.map(w => w.d), ...missing.map(w => w.d.split('|')[0]).filter(lk => LEAGUES[lk] && LEAGUES[lk].kind === 'football').map(lk => `${lk}|current`)])];
      await pool(days.slice(0, 14), 4, async k => {
        const [lk, d] = k.split('|');
        const urls = [`/api/espn/scoreboard?league=${lk}&date=${d}`];
        if (lk === 'ncaab') urls.push(`${urls[0]}&alt=1`);
        for (const u of urls) {
          try {
            const r = await getJSON(u);
            for (const ev of (r.data && r.data.events) || []) note(parseEvent(ev, lk));
            checked.add(k);
          } catch {}
        }
      });
      for (const p of open) {
        const f = finals.get(`${p.league}:${p.event}`);
        if (f && f.void) grades.push({ id: p.id, r: 'void' });
        else if (f) { const r = gradePick(p, f.hs, f.as); if (r) grades.push({ id: p.id, r, hs: f.hs, as: f.as, ...(f.cl && p.id.startsWith('m:') ? { cl: f.cl } : {}) }); }
        else if (checked.has(`${p.league}|${p.slate}`) && now - p.start > 4 * 86400e3) grades.push({ id: p.id, r: 'void' });
      }
      const comboUpd = [];
      for (const c of combos) {
        const legs = [];
        c.legs.forEach((l, i) => {
          if (!autoLeg(l)) return;
          const f = finals.get(`${l.lg}:${l.ev}`);
          if (f && f.void) legs.push({ i, r: 'void' });
          else if (f) { const r = gradePick(l, f.hs, f.as); if (r) legs.push({ i, r, hs: f.hs, as: f.as }); }
        });
        if (legs.length) comboUpd.push({ id: c.id, legs });
      }
      if (grades.length || comboUpd.length) await postJSON('/api/track/grade', { grades, combos: comboUpd });
      comboDone = comboUpd;
    }
    setLocked((data && data.locked) || []);
    // My recent bets (for the "Tracked" marks and the game sheet), with any grades just made.
    const byId = new Map(grades.map(x => [x.id, x])), legUpd = new Map(comboDone.map(c => [c.id, c.legs]));
    setMine(((data && data.mine) || []).map(b => {
      if (b.market === 'combo') {
        const u = legUpd.get(b.id);
        if (!u) return b;
        const legs = parseLegs(b.legs);
        for (const x of u) if (legs[x.i] && !legs[x.i].r) legs[x.i].r = x.r;
        return { ...b, legs: JSON.stringify(legs) };
      }
      const x = byId.get(b.id);
      if (!x || b.result) return b;
      return { ...b, result: x.r, net: x.r === 'won' ? toWin(b.units, b.price) : x.r === 'lost' ? -b.units : 0 };
    }));
  } catch { grades = []; comboDone = []; }
  finally { T.grading = false; T.gradedAt = Date.now(); }
  if (grades.length || comboDone.length) staleStats();
}
function setMine(rows) {
  const sig = rows.map(b => `${b.id}|${b.result || ''}|${b.price}|${b.units}|${b.line}|${b.legs || ''}`).sort().join();
  const m = new Map(), legs = new Map();
  for (const b of rows) {
    if (b.market === 'combo') {
      for (const l of parseLegs(b.legs)) if (l.lg && l.ev) { const k = `${l.lg}:${l.ev}`; if (!legs.has(k)) legs.set(k, []); legs.get(k).push({ combo: b.label, leg: l.label, r: l.r }); }
      continue;
    }
    const k = `${b.league}:${b.event}`; if (!m.has(k)) m.set(k, []); m.get(k).push(b);
  }
  const changed = sig !== T.mineSig;
  T.mine = m; T.legs = legs; T.mineSig = sig;
  if (changed) { renderMain(); renderSheet(); }
}
async function settleLeg(id, i, r) {
  const key = `${id}#${i}`;
  if (!id || !Number.isInteger(i) || T.busy.has(key)) return;
  T.busy.add(key);
  try { await postJSON('/api/track/bet', { op: 'leg', id, i, r }); staleStats(); T.gradedAt = 0; }
  catch (e) { toast(`Couldn’t update that pick (${e.message})`); }
  finally { T.busy.delete(key); }
}

// ---------------- stats for the Tracker view
const statKey = () => `${T.src}:${T.days}:${T.src === 'model' ? T.set : ''}`;
// The sport models running now, as the tracker stores them: "nfl 3.2|ncaaf 3.1|...".
const curModels = () => LEAGUE_ORDER.map(curModel).join('|');
function staleStats() {
  for (const k of Object.keys(T.stats)) T.stats[k].stale = true;
  if (S.view === 'track') renderMain();
}
function needStats() {
  if (!T.on) return false;
  const st = T.stats[statKey()];
  if (!st) return true;
  if (st.status === 'loading' || st.status === 'error') return false;
  return !!st.stale || Date.now() - st.at > 120e3;
}
async function fetchTrackStats(key) {
  const [src, days, set] = key.split(':');
  const prev = T.stats[key];
  try {
    const { data } = await getJSON(`/api/track/stats?src=${src}&days=${days}${set ? `&set=${set}&mv=${encodeURIComponent(curModels())}` : ''}`, { fresh: true });
    T.stats[key] = { status: 'ok', data, at: Date.now(), stale: false };
  } catch (e) {
    if (e.status === 503) T.on = false;
    T.stats[key] = { ...(prev || {}), status: prev && prev.data ? 'ok' : 'error', error: e.message, at: Date.now(), stale: false };
  }
  if (S.view === 'track' && statKey() === key) renderMain();
}

// ---------------- the Tracker view
function trackView() {
  const isModel = T.src === 'model';
  const seg = (act, items, cur, label) => `<div class="seg" role="group" aria-label="${label}">${items.map(([v, l]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${l}</button>`).join('')}</div>`;
  const cur = isModel && T.set === 'cur';
  const uu = uUsd(), stakes = `The star picks bet ${fmtUsd(2 * uu)} at ★★★, ${fmtUsd(uu)} at ★★ and ${fmtUsd(uu / 2)} at ★.`;
  const ctrls = `<div class="trk-ctrls">${seg('trk-src', [['model', 'Overlay picks'], ['mine', 'My bets']], T.src, 'Whose picks')}${isModel ? seg('trk-set', [['cur', 'Current models'], ['old', 'Earlier models']], T.set, 'Which models') : ''}${seg('trk-days', [[7, '7 days'], [30, '30 days'], [0, 'All']], T.days, 'Time range')}</div>`;
  const models = LEAGUE_ORDER.map(lk => `${esc(LEAGUES[lk].label)} ${esc((sportModel(lk) || {}).version || '')}`).join(' · ');
  const sub = !isModel ? 'Your own bets and combos, won or lost at your line, price and stake.'
    : cur ? `Every pick from the models running now (${models}), at ${fmtUsd(uu)} each. Who wins goes by our last word before the game; spreads and totals keep the line we first took. Favorites priced past −400 aren’t counted: they’d pad the record.`
    : `Picks from earlier versions of each sport’s model, kept for the record. ${stakes} Older passes are logged at no stake.`;
  const head = `<div class="sec-head"><div><h1 class="sec-title">Tracker</h1><div class="sec-sub">${sub}</div></div></div>${ctrls}`;
  if (T.on === false) return `<section class="sec">${head}<div class="empty"><b>The tracker needs its database</b>In Cloudflare, create a D1 database, add it to this worker as a binding named <code>DB</code>, and deploy.</div></section>`;
  const st = T.stats[statKey()];
  if (!st || !st.data) {
    if (st && st.status === 'error') return `<section class="sec">${head}<div class="empty"><b>Couldn’t load the tracker</b>${esc(st.error || 'Try again in a moment.')}<div class="empty-act"><button class="btn" data-act="trk-retry">Try again</button></div></div></section>`;
    return `<section class="sec">${head}<div class="sk sk-card"></div><div class="board trk-sk">${'<div class="sk sk-row"></div>'.repeat(4)}</div></section>`;
  }
  const d = st.data, s = d.summary || {};
  if (!d.total) {
    return `<section class="sec">${head}<div class="empty">${isModel && !cur
      ? `<b>No picks from earlier models${T.days ? ` in the last ${T.days} days` : ''}</b>Switch to <b>Current models</b> for the picks being made now.`
      : isModel
      ? '<b>Tracking starts now</b>Overlay logs each pick while you browse and marks it won or lost when the game ends. The first results land here after today’s games.'
      : '<b>No bets tracked yet</b>Open any game and tap <b>Track this bet</b>. Your line, price and stake are saved here and marked won or lost automatically.'}</div></section>`;
  }
  // Record, chart and breakdowns count every graded pick (passes too); units and ROI only count
  // picks that risk units.
  const w = s.w || 0, l = s.l || 0, p = s.p || 0, pend = s.pend || 0, risked = s.risked || 0, net = s.net || 0;
  const gu = s.gu || 0, pu = s.pu || 0, pendPass = Math.max(0, pend - pu);
  const range = T.days ? `last ${T.days} days` : 'since tracking began';
  const unitWhat = isModel ? 'pick' : 'graded bet';
  const kpis = `<div class="kpis">
    <div class="kpi kpi-hero"><div class="k">Units</div><div class="v ${gu ? netCls(net) : ''}">${gu ? netStr(net) : '0u'}</div><div class="s">${gu ? `${signedUsd(net * uUsd())} · ${gu} ${isModel ? (gu === 1 ? 'pick with money on it' : 'picks with money on them') : gu === 1 ? 'finished bet' : 'finished bets'} · ${range}` : `${isModel ? 'No picks with money on them finished yet' : 'Nothing finished yet'} · ${range}`}</div></div>
    <div class="kpi"><div class="k">${isModel && cur ? 'Picks right' : 'Record'}</div><div class="v">${isModel && cur && w + l ? pctStr(w / (w + l), 0) : recStr(w, l, p)}</div><div class="s">${w + l ? (isModel && cur ? `${recStr(w, l, p)} · goal: 60%` : `${pctStr(w / (w + l))} wins${isModel ? ' · every pick' : ''}`) : 'Won–lost'}</div></div>
    <div class="kpi"><div class="k">Return</div><div class="v">${risked ? signedPct(net / risked) : '–'}</div><div class="s">${risked ? `on ${fmtUsd(risked * uUsd())} bet` : 'Profit for every dollar bet'}</div></div>
    <div class="kpi"><div class="k">Pending</div><div class="v">${pend}</div><div class="s">${pend ? (isModel && pendPass ? `${pu} with money, ${pendPass} without` : 'Waiting on finals') : 'All settled'}</div></div>
  </div>`;
  const daily = d.daily || [];
  let cw = 0, cl = 0, cp = 0;
  const dayRows = daily.map(x => { cw += +x.w || 0; cl += +x.l || 0; cp += +x.p || 0; return { ...x, run: recStr(cw, cl, cp) }; }).reverse();
  const slateDate = k => new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6, 8));
  const dayTbl = dayRows.length ? `<details class="trk-days"${T.daysOpen ? ' open' : ''}><summary>Day by day</summary><div class="tbl-wrap"><table class="tbl tbl-s"><thead><tr><th>Day</th><th class="r">Record</th><th class="r">Units</th><th class="r">Overall</th></tr></thead><tbody>${dayRows.map(x => `<tr><td>${esc(dayFmt.format(slateDate(x.d)))}</td><td class="r">${recStr(+x.w || 0, +x.l || 0, +x.p || 0)}</td><td class="r ${netCls(x.net)}">${netStr(Number(x.net) || 0)}</td><td class="r"><b>${x.run}</b></td></tr>`).join('')}</tbody></table></div></details>` : '';
  const chartLabel = daily.length ? `Running record ${range}: ${recStr(cw, cl, cp)} after ${daily.length} day${daily.length === 1 ? '' : 's'} of results. Use the arrow keys to step through the days.` : 'Running record chart';
  // Closing-line value: how often DraftKings' line moved toward a pick after it was locked.
  const c = d.clv || {};
  const moved = (c.beat || 0) + (c.worse || 0);
  const clv = isModel ? `<p class="trk-clv"><b>Line moved our way</b> ${moved ? `<span class="num"><b>${c.beat} of ${moved}</b> times it moved${c.same ? ` (${c.same} didn’t move)` : ''}${c.spread_n ? ` · ${signed(c.spread_pts, 1)} pts on spreads, on average` : ''}</span>` : '<span class="muted">nothing yet</span>'}<span class="muted"> · after a pick locks, how often DraftKings’ line moves toward it. The best early sign the picks are sharp.</span></p>` : '';
  const card = `<section class="trk-card${st.status === 'loading' ? ' refreshing' : ''}">${kpis}${clv}
    <figure class="trk-chart" id="trk-chart"${daily.length ? ' tabindex="0"' : ''} aria-label="${esc(chartLabel)}"><figcaption class="ch-title">Running record <span class="ch-sub">wins minus losses</span></figcaption><div class="ch-host"></div><div class="trk-tip" hidden></div></figure>${dayTbl}</section>`;

  const brk = (title, rows, order, name) => {
    const list = order.map(k => rows.find(r => r.k === k)).filter(Boolean);
    for (const r of rows) if (!order.includes(r.k)) list.push(r);
    const shown = list.filter(r => (r.w || 0) + (r.l || 0) + (r.p || 0) > 0);
    if (!shown.length) return '';
    return `<section class="panel trk-brk"><h3 class="panel-title">${title}</h3><div class="tbl-wrap"><table class="tbl tbl-s"><thead><tr><th><span class="vh">Group</span></th><th class="r">Record</th><th class="r">Win %</th><th class="r">Units</th></tr></thead><tbody>${shown.map(r => {
      const rw = r.w || 0, rl = r.l || 0, rp = r.p || 0;
      return `<tr><td class="bet">${name(r.k)}</td><td class="r">${rw}–${rl}${rp ? `–${rp}` : ''}</td><td class="r">${rw + rl ? pctStr(rw / (rw + rl), 0) : '–'}</td><td class="r ${netCls(r.net)}">${r.risked ? `<b>${netStr(Number(r.net) || 0)}</b>` : '<span class="muted">–</span>'}</td></tr>`;
    }).join('')}</tbody></table></div></section>`;
  };
  const tierName = k => { const t = TIERS.find(x => x.key === k); return t ? `${tierBadge(k, t.label)}${isModel && TIER_UNITS[k] ? `<span class="muted u-note">${fmtUsd(stakeUsd(k))} each</span>` : ''}` : (k ? esc(k) : 'Not rated'); };
  const MK = { spread: 'Spread', ml: 'Who wins', total: 'Total', combo: 'Combo' };
  const BAND = { 80: '80 and up', 70: '70s', 60: '60s', 50: '50s' };
  // "nba 1.0", or "nba old" for picks made by the shared model (3.0) before each sport had its own.
  const modelName = k => { const [lg, v] = String(k).split(' '); const L = LEAGUES[lg]; return `${esc(L ? L.label : lg)} <span class="muted">${v === 'old' || !v ? 'shared 3.0' : `v${esc(v)}`}</span>`; };
  const brks = [
    // 6.0: does the confidence mean what it says? (Earlier models had stars.)
    isModel && !cur ? brk('By stars', d.tiers || [], ['strong', 'solid', 'lean', 'pass'], tierName) : brk('By confidence', d.scores || [], ['80', '70', '60', '50'], k => { const r = (d.scores || []).find(x => x.k === k); return `${BAND[k] || esc(k)}${r && r.said ? `<span class="muted u-note">we said ${Math.round(r.said)}%</span>` : ''}`; }),
    brk('By league', d.leagues || [], [...LEAGUE_ORDER, 'multi'], k => esc((LEAGUES[k] || {}).label || (k === 'multi' ? 'Multi-league' : k))),
    brk('By bet type', d.markets || [], ['ml', 'spread', 'total', 'combo'], k => esc(MK[k] || k)),
    // Earlier models only: each sport's versions, newest first (the current view has one per sport).
    isModel && !cur ? brk('By model', d.models || [], (d.models || []).map(r => r.k).sort((a, b) => {
      const [la, va] = String(a).split(' '), [lb, vb] = String(b).split(' '), num = v => (v === 'old' || !v ? -1 : parseFloat(v));
      return (LEAGUE_ORDER.indexOf(la) - LEAGUE_ORDER.indexOf(lb)) || (num(vb) - num(va));
    }), modelName) : '',
  ].join('');

  // Passes ride along at 0u, folded away under the real picks so the lists stay readable.
  const split = list => [list.filter(x => !isPassRow(x)), list.filter(isPassRow)];
  const recOf = list => { const n = r => list.filter(x => x.r === r).length; return `${n('won')}–${n('lost')}${n('push') ? `–${n('push')}` : ''}`; };
  const board = list => (list.length ? `<div class="board">${list.map(trkRow).join('')}</div>` : '');
  const passFold = (key, list, note) => (list.length
    ? `<details class="trk-passes" data-pk="${esc(key)}"${T.passOpen.has(key) ? ' open' : ''}><summary>${list.length} pass${list.length === 1 ? '' : 'es'}<span class="muted"> · ${note}</span></summary>${board(list)}</details>` : '');
  const pending = d.pending || [];
  const [pendPicks, pendPasses] = split(pending);
  const pendSec = pending.length ? `<section class="sec trk-sec"><div class="sec-head"><h2 class="sec-title">Pending <span class="cnt">${pendPicks.length}</span></h2></div>${board(pendPicks)}${passFold('pend', pendPasses, 'logged at 0u')}</section>` : '';
  const groups = new Map();
  for (const x of d.graded || []) { const k = ymd(new Date(x.st)); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const gradedSec = groups.size ? `<section class="sec trk-sec"><div class="sec-head"><h2 class="sec-title">Results</h2></div>${[...groups.entries()].map(([k, list]) => {
    const dl = dayLabel(new Date(list[0].st));
    const dn = list.reduce((a, x) => a + (Number(x.net) || 0), 0);
    const [picks, passes] = split(list);
    return `<div class="day"><div class="day-head"><h3 class="day-title">${esc(dl.title)}</h3><span class="muted">${esc(dl.sub)}</span><span class="day-net ${netCls(dn)}">${netStr(dn)}</span></div>${board(picks)}${passFold(`d:${k}`, passes, `${recOf(passes)} at 0u`)}</div>`;
  }).join('')}${(d.graded || []).length >= 300 ? '<p class="trk-note">Showing the latest 300 results.</p>' : ''}</section>` : '';

  return `<section class="sec">${head}${card}${brks ? `<div class="trk-brks">${brks}</div>` : ''}</section>${pendSec}${gradedSec}`;
}
const isPassRow = x => x.tr === 'pass' && !(x.u > 0);
function trkRow(x) {
  if (x.mk === 'combo') return comboRow(x);
  const pass = isPassRow(x);
  const L = LEAGUES[x.lg] || { label: String(x.lg || '').toUpperCase() };
  const mine = String(x.id).startsWith('u:');
  const RES = { won: 'Won', lost: 'Lost', push: 'Push', void: 'Void' };
  const res = x.r ? `<span class="res res-${x.r}"><i></i>${RES[x.r] || x.r}</span>` : x.st <= Date.now() ? '<span class="res res-live"><i></i>Live</span>' : '<span class="res res-pend"><i></i>Pending</span>';
  const scored = x.r && x.r !== 'void' && x.hs != null && x.aws != null;
  const mu = scored ? `${esc(x.a)} ${x.aws} – ${esc(x.h)} ${x.hs}` : `${esc(x.a)} @ ${esc(x.h)}`;
  const t = TIERS.find(z => z.key === x.tr);
  const right = pass || x.r === 'void' ? '<span class="muted">0u</span>' : x.r ? netStr(Number(x.net) || 0) : `<span class="tw">to win </span>${unitStr(toWin(x.u, x.pr))}`;
  return `<div class="trow${mine ? ' mine' : ''}${pass ? ' pass' : ''}">
    <div class="tr-res">${res}</div>
    <div class="tr-pick"><span class="tr-l">${esc(x.lb)}</span><span class="pr">${esc(fmtPrice(x.pr))}</span></div>
    <div class="tr-mu"><span class="lg">${esc(L.label)}</span> · <span class="num">${mu}</span>${x.r ? '' : ` · ${esc(whenShort(new Date(x.st).toISOString()))}`}<span class="tr-meta-m"> · ${t ? `${esc(t.label)} · ` : ''}${unitStr(x.u)}</span>${closeBit(x)}</div>
    <div class="tr-meta">${t ? tierBadge(x.tr, t.label) : ''}${x.cf != null ? `<span class="tr-cf num">${x.cf}</span>` : ''}${pass ? '' : `<span class="tr-u num">${unitStr(x.u)}</span>`}</div>
    <div class="tr-net num ${x.r && !pass ? netCls(x.net) : 'muted'}">${right}</div>
    ${mine ? `<button class="tr-x" data-act="trk-remove" data-id="${esc(x.id)}" aria-label="${esc(`Remove ${x.lb}`)}" title="Remove">${IC.close}</button>` : ''}
  </div>`;
}

// "close −4.5 +1.5": DraftKings' closing number for a model pick and how far it moved toward it.
function closeBit(x) {
  if (!String(x.id).startsWith('m:') || x.mk === 'combo') return '';
  let v = null, txt = '';
  if (x.mk === 'spread' && x.cl != null && x.ln != null) { v = x.ln - x.cl; txt = fmtLine(x.cl); }
  else if (x.mk === 'total' && x.cl != null && x.ln != null) { v = x.sd === 'over' ? x.cl - x.ln : x.ln - x.cl; txt = String(x.cl); }
  else if (x.mk === 'ml' && x.cp != null) { v = 100 * (amToProb(x.cp) - amToProb(x.pr)); txt = fmtPrice(x.cp); }
  if (v == null) return '';
  const cls = v > 0.001 ? 'pos' : v < -0.001 ? 'neg' : 'muted';
  const amt = Math.abs(v) < 0.001 ? 'same' : `${v > 0 ? '+' : '−'}${fmtNum(Math.abs(v), x.mk === 'ml' ? 0 : 1)}${x.mk === 'ml' ? '%' : ''}`;
  // Before the game it's DraftKings' line right now; after it, the closing line.
  return `<span class="tr-close"> · ${x.r ? 'close' : 'now'} ${esc(txt)} <b class="${cls}">${amt}</b></span>`;
}
function comboRow(x) {
  const legs = parseLegs(x.legs);
  const left = legs.filter(l => !l.r).length;
  const RES = { won: 'Won', lost: 'Lost', push: 'Push', void: 'Void' };
  // Live once one of its games has started; season-long picks have no game time, so they stay Pending.
  const started = legs.some(l => l.start && l.start <= Date.now());
  const res = x.r ? `<span class="res res-${x.r}"><i></i>${RES[x.r] || x.r}</span>` : started ? '<span class="res res-live"><i></i>Live</span>' : '<span class="res res-pend"><i></i>Pending</span>';
  const lg = x.lg === 'multi' ? 'Multi-league' : (LEAGUES[x.lg] || {}).label || '';
  const right = x.r ? (x.r === 'void' ? '<span class="muted">0u</span>' : netStr(Number(x.net) || 0)) : `<span class="tw">to win </span>${unitStr(toWin(x.u, x.pr))}`;
  const LEG = { won: 'hit', lost: 'missed', push: 'push', void: 'void' };
  const items = legs.map((l, i) => {
    const manual = !(LEAGUES[l.lg] && l.ev && ['ml', 'spread', 'total'].includes(l.market));
    const btn = (r, t) => `<button type="button" data-act="trk-leg" data-id="${esc(x.id)}" data-i="${i}" data-r="${r}" aria-label="${esc(`${l.label}: ${t}`)}">${t}</button>`;
    const acts = manual ? (l.r ? btn('clear', 'Undo') : `${btn('won', 'Hit')}${btn('lost', 'Miss')}`) : '';
    return `<li class="leg leg-${l.r || 'open'}"><i aria-hidden="true"></i><span class="leg-l">${esc(l.label)}</span>${l.r ? `<span class="vh"> (${LEG[l.r] || l.r})</span>` : ''}${acts ? `<span class="leg-acts">${acts}</span>` : ''}</li>`;
  }).join('');
  return `<div class="trow mine combo">
    <div class="tr-res">${res}</div>
    <div class="tr-pick"><span class="tr-l">${esc(x.lb)}</span><span class="pr">${esc(fmtPrice(x.pr))}</span></div>
    <div class="tr-mu"><span class="lg">${esc(lg)}</span> · ${legs.length} picks${!x.r && left && left < legs.length ? ` · ${left} to go` : ''}<span class="tr-meta-m"> · ${unitStr(x.u)}</span></div>
    <div class="tr-meta"><span class="tr-u num">${unitStr(x.u)}</span></div>
    <div class="tr-net num ${x.r ? netCls(x.net) : 'muted'}">${right}</div>
    <button class="tr-x" data-act="trk-remove" data-id="${esc(x.id)}" aria-label="${esc(`Remove ${x.lb}`)}" title="Remove">${IC.close}</button>
    <ul class="legs" aria-label="Picks">${items}</ul>
  </div>`;
}

// ---------------- running-units chart (drawn after the view is in the page, at its real width)
const recStr = (w, l, p) => `${w}–${l}${p ? `–${p}` : ''}`;
// Whole-number ticks for the running record, always with room above and below zero when flat.
function intTicks(lo, hi, n) {
  lo = Math.floor(lo); hi = Math.ceil(hi);
  if (lo === 0 && hi === 0) { lo = -1; hi = 1; }
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(s => s >= (hi - lo) / n) || Math.ceil((hi - lo) / n);
  const out = [];
  for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step; v += step) out.push(v);
  return out;
}
const recTick = v => (v === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(v)}`);
function drawTrackChart() {
  const fig = document.getElementById('trk-chart');
  if (!fig) return;
  const host = fig.querySelector('.ch-host'), tip = fig.querySelector('.trk-tip');
  const st = T.stats[statKey()];
  const daily = (st && st.data && st.data.daily) || [];
  if (!daily.length) { host.innerHTML = '<p class="trk-chart-empty">The line draws itself once the first picks are won or lost.</p>'; return; }
  const W = Math.max(260, Math.round(host.clientWidth || 600));
  const H = W < 560 ? 170 : 210;
  const dayMs = k => Date.UTC(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6, 8));
  // The line is the running record: up one for a win, down one for a loss, every pick counted.
  let cw = 0, cl = 0, cp = 0;
  const pts = daily.map(x => {
    const w = +x.w || 0, l = +x.l || 0, p = +x.p || 0;
    cw += w; cl += l; cp += p;
    return { t: dayMs(x.d), d: x.d, v: cw - cl, rec: recStr(cw, cl, cp), day: recStr(w, l, p), net: Number(x.net) || 0 };
  });
  pts.unshift({ t: pts[0].t - 86400e3, v: 0, origin: true });
  const vals = pts.map(p => p.v);
  const ticks = intTicks(Math.min(0, ...vals), Math.max(0, ...vals), W < 560 ? 3 : 4);
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const last = pts[pts.length - 1];
  const padL = Math.max(30, Math.max(...ticks.map(v => recTick(v).length)) * 7 + 10);
  const padR = Math.max(46, last.rec.length * 8 + 16), padT = 10, padB = 26;
  const t0 = pts[0].t, t1 = last.t;
  const X = t => padL + ((t - t0) / Math.max(1, t1 - t0)) * (W - padL - padR);
  const Y = v => padT + (1 - (v - lo) / Math.max(1e-9, hi - lo)) * (H - padT - padB);
  const f1 = n => n.toFixed(1);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${f1(X(p.t))} ${f1(Y(p.v))}`).join('');
  const area = `${path}L${f1(X(t1))} ${f1(Y(0))}L${f1(X(t0))} ${f1(Y(0))}Z`;
  const grid = ticks.map(v => `<line class="${Math.abs(v) < 1e-9 ? 'ch-zero' : 'ch-grid'}" x1="${padL}" x2="${f1(W - padR + 6)}" y1="${f1(Y(v))}" y2="${f1(Y(v))}"/><text class="ch-tick" x="${padL - 8}" y="${f1(Y(v) + 4)}" text-anchor="end">${recTick(v)}</text>`).join('');
  const short = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  const dOf = k => new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6, 8));
  const real = pts.slice(1);
  const xl = [`<text class="ch-tick" x="${padL}" y="${H - 6}" text-anchor="start">Start</text>`];
  if (real.length > 1 && X(real[0].t) - padL > 70 && X(t1) - X(real[0].t) > 70) xl.push(`<text class="ch-tick" x="${f1(Math.max(X(real[0].t), padL + 22))}" y="${H - 6}" text-anchor="middle">${esc(short.format(dOf(real[0].d)))}</text>`);
  xl.push(`<text class="ch-tick" x="${f1(X(t1))}" y="${H - 6}" text-anchor="end">${esc(short.format(dOf(last.d)))}</text>`);
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false">
    ${grid}
    <path class="ch-area" d="${area}"/>
    <path class="ch-line" d="${path}"/>
    <line class="ch-cross" x1="0" x2="0" y1="${padT}" y2="${f1(H - padB)}" style="display:none"/>
    <circle class="ch-dot" cx="${f1(X(t1))}" cy="${f1(Y(last.v))}" r="4"/>
    <circle class="ch-dot ch-hov" cx="0" cy="0" r="4.5" style="display:none"/>
    <text class="ch-end" x="${f1(X(t1) + 10)}" y="${f1(Y(last.v) + 4.5)}">${esc(last.rec)}</text>
    ${xl.join('')}
    <rect class="ch-hit" x="0" y="0" width="${W}" height="${H}" fill="transparent"/>
  </svg>`;
  const svg = host.querySelector('svg'), cross = svg.querySelector('.ch-cross'), hov = svg.querySelector('.ch-hov');
  const long = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  let cur = real.length - 1;
  const show = i => {
    cur = Math.max(0, Math.min(real.length - 1, i));
    const p = real[cur], x = X(p.t), y = Y(p.v);
    cross.setAttribute('x1', f1(x)); cross.setAttribute('x2', f1(x)); cross.style.display = '';
    hov.setAttribute('cx', f1(x)); hov.setAttribute('cy', f1(y)); hov.style.display = '';
    const row = (cls, text) => { const el = document.createElement('div'); el.className = cls; el.textContent = text; return el; };
    tip.replaceChildren(row('tv', p.rec), row('tl', `Record so far · ${long.format(dOf(p.d))}`), row('ts', `That day ${p.day} · ${netStr(p.net)}`));
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = host.offsetLeft + x + 14;
    if (left + tw > fig.clientWidth) left = host.offsetLeft + x - tw - 14;
    const top = host.offsetTop + Math.max(0, Math.min(H - th, y - th / 2));
    tip.style.left = `${Math.max(0, left)}px`; tip.style.top = `${top}px`;
  };
  const hide = () => { cross.style.display = 'none'; hov.style.display = 'none'; tip.hidden = true; };
  svg.addEventListener('pointermove', e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * (W / r.width);
    let best = 0;
    real.forEach((p, i) => { if (Math.abs(X(p.t) - x) < Math.abs(X(real[best].t) - x)) best = i; });
    show(best);
  });
  svg.addEventListener('pointerleave', () => { if (document.activeElement !== fig) hide(); });
  fig.onfocus = () => show(cur);
  fig.onblur = hide;
  fig.onkeydown = e => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowDown') { e.preventDefault(); show(cur - 1); }
    else if (k === 'ArrowRight' || k === 'ArrowUp') { e.preventDefault(); show(cur + 1); }
    else if (k === 'Home') { e.preventDefault(); show(0); }
    else if (k === 'End') { e.preventDefault(); show(real.length - 1); }
    else if (k === 'Escape') hide();
  };
}

// ---------------- tracking a bet from the game sheet
const trkTag = g => (T.mine.has(gkey(g)) ? `<span class="trk-tag">${IC.check}Tracked</span>` : T.legs.has(gkey(g)) ? `<span class="trk-tag">${IC.check}In combo</span>` : '');
const asciiLine = x => (x == null || !Number.isFinite(Number(x)) ? '' : Number(x) === 0 ? '0' : `${x > 0 ? '+' : '-'}${Math.abs(x)}`);
const asciiPrice = p => (p == null || !Number.isFinite(Number(p)) ? '' : p > 0 ? `+${Math.round(p)}` : String(Math.round(p)));
function betOptions(g) {
  const m = g.model;
  if (!m) return [];
  const H = g.home.abbr, A = g.away.abbr, out = [];
  const add = (market, side, x, label) => { if (x && Number.isFinite(Number(x.price))) out.push({ key: `${market}:${side}`, market, side, line: x.line ?? null, price: x.price, conf: x.conf || 0, p: x.p, edge: x.edge, label }); };
  if (m.bets.spread) {
    add('spread', 'away', m.bets.spread.away, `${A} ${fmtLine(m.bets.spread.away && m.bets.spread.away.line)}`);
    add('spread', 'home', m.bets.spread.home, `${H} ${fmtLine(m.bets.spread.home && m.bets.spread.home.line)}`);
  }
  if (m.bets.ml) { add('ml', 'away', m.bets.ml.away, `${A} ML`); add('ml', 'home', m.bets.ml.home, `${H} ML`); }
  if (m.bets.total && m.bets.total.over) {
    add('total', 'over', m.bets.total.over, `Over ${m.bets.total.line}`);
    add('total', 'under', m.bets.total.under, `Under ${m.bets.total.line}`);
  }
  const b = m.best, bk = b ? `${b.market}:${b.side}` : '';
  for (const o of out) if (o.key === bk) Object.assign(o, { line: b.line ?? null, price: b.price });
  out.sort((x, y) => (y.key === bk) - (x.key === bk));
  return out;
}
function formOptions(g, f) {
  const opts = betOptions(g);
  const b = f && f.editing ? (T.mine.get(gkey(g)) || []).find(x => x.id === f.editing) : null;
  if (b && !opts.some(o => o.key === `${b.market}:${b.side}`)) opts.push({ key: `${b.market}:${b.side}`, market: b.market, side: b.side, line: b.line, price: b.price, conf: b.conf || 0, p: null, edge: null, label: b.label });
  return opts;
}
const formDefaults = o => ({ line: o.market === 'total' ? String(o.line ?? '') : asciiLine(o.line), price: asciiPrice(o.price), units: '1' });
function trackBlock(g) {
  if (!T.on || g.state !== 'pre') return '';
  const f = T.form && T.form.key === gkey(g) ? T.form : null;
  if (f) return `<div class="trk-block">${trackForm(g, f)}</div>`;
  const mine = T.mine.get(gkey(g)) || [];
  const list = mine.map(b => `<div class="trk-mine"><span class="ok">${IC.check}</span><span class="txt">Tracking <b>${esc(b.label)}</b> <span class="num">${esc(fmtPrice(b.price))}</span> · <b class="num">${unitStr(b.units)}</b></span><span class="acts"><button type="button" data-act="trk-edit" data-id="${esc(b.id)}">Edit</button><button type="button" data-act="trk-remove" data-id="${esc(b.id)}">Remove</button></span></div>`).join('');
  const left = betOptions(g).filter(o => !mine.some(b => `${b.market}:${b.side}` === o.key));
  const combos = (T.legs.get(gkey(g)) || []).map(x => `<div class="trk-mine"><span class="ok">${IC.check}</span><span class="txt">In your ${esc(x.combo)}: <b>${esc(x.leg)}</b></span></div>`).join('');
  return `<div class="trk-block">${list}${combos}${left.length ? `<button type="button" class="btn trk-btn" data-act="trk-open">${IC.plus}<span>${mine.length ? 'Track another bet' : 'Track this bet'}</span></button>` : ''}</div>`;
}
function trackForm(g, f) {
  const opts = formOptions(g, f);
  const cur = opts.find(o => o.key === f.bet) || opts[0];
  if (!cur) return '';
  const b = g.model && g.model.best, bk = b ? `${b.market}:${b.side}` : '';
  const field = (name, label, val, extra = '') => `<label class="tf"><span>${label}</span><input name="${name}" value="${esc(val)}" autocomplete="off" autocapitalize="off" spellcheck="false"${extra}></label>`;
  return `<form class="trk-form" novalidate>
    <div class="tf-head">${f.editing ? 'Edit your bet' : 'Track a bet'}<span class="muted">${esc(LEAGUES[g.league].label)} · ${esc(g.away.abbr)} @ ${esc(g.home.abbr)}</span></div>
    <label class="tf"><span>Bet</span><select name="bet">${opts.map(o => `<option value="${o.key}"${o.key === cur.key ? ' selected' : ''}>${esc(`${o.label} ${fmtPrice(o.price)}${o.key === bk ? ' · Overlay’s pick' : ''}`)}</option>`).join('')}</select></label>
    <div class="tf-row">
      ${cur.market !== 'ml' ? field('line', cur.market === 'total' ? 'Total' : 'Line', f.line) : ''}
      ${field('price', 'Price', f.price)}
      ${field('units', 'Units', f.units, ' inputmode="decimal"')}
    </div>
    ${f.err ? `<p class="tf-err" role="alert">${esc(f.err)}</p>` : '<p class="tf-hint">Change the line or price to what you actually got.</p>'}
    <div class="tf-acts"><button type="submit" class="btn btn-primary"${f.busy ? ' disabled' : ''}>${f.busy ? 'Saving…' : f.editing ? 'Save changes' : 'Track bet'}</button><button type="button" class="btn" data-act="trk-cancel">Cancel</button></div>
  </form>`;
}
function openTrackForm(g, bet) {
  if (!g || g.state !== 'pre') return;
  if (bet) {
    T.form = { key: gkey(g), bet: `${bet.market}:${bet.side}`, line: bet.market === 'total' ? String(bet.line ?? '') : asciiLine(bet.line), price: asciiPrice(bet.price), units: String(bet.units), err: null, busy: false, editing: bet.id };
  } else {
    const mine = T.mine.get(gkey(g)) || [];
    const opts = betOptions(g);
    const o = opts.find(x => !mine.some(b => `${b.market}:${b.side}` === x.key)) || opts[0];
    if (!o) return;
    T.form = { key: gkey(g), bet: o.key, ...formDefaults(o), err: null, busy: false, editing: null };
  }
  renderSheet();
  const sel = document.querySelector('.trk-form select[name="bet"]');
  if (sel) { sel.focus({ preventScroll: true }); sel.closest('.trk-form').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}
function parseAm(s) {
  s = String(s ?? '').trim().replace(/[−–—]/g, '-').replace(/\s+/g, '');
  if (/^(ev|even)$/i.test(s)) return 100;
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return null;
  const x = Math.round(Number(s));
  return Math.abs(x) >= 100 && Math.abs(x) <= 50000 ? x : null;
}
function parseLineIn(s, market) {
  s = String(s ?? '').trim().replace(/[−–—]/g, '-').replace(/\s+/g, '').replace(/^[ou](?=\d)/i, '');
  if (market !== 'total' && /^(pk|pick|pickem|pick'em)$/i.test(s)) return 0;
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return null;
  const x = Number(s);
  if (market === 'total') return x > 0 && x < 400 ? x : null;
  return Math.abs(x) <= 100 ? x : null;
}
async function submitTrackForm() {
  const f = T.form;
  if (!f || f.busy) return;
  const g = findGame(f.key);
  if (!g) return;
  const o = formOptions(g, f).find(x => x.key === f.bet);
  if (!o) return;
  const price = parseAm(f.price);
  const line = o.market === 'ml' ? null : parseLineIn(f.line, o.market);
  const units = Number(String(f.units).replace(',', '.').replace(/u$/i, ''));
  let err = null;
  if (o.market !== 'ml' && line == null) err = o.market === 'total' ? 'Enter the total, like 47.5.' : 'Enter the line, like -3.5 or +7.';
  else if (price == null) err = 'Enter American odds, like -110 or +150.';
  else if (!(units > 0 && units <= 100)) err = 'Enter units between 0.1 and 100.';
  if (err) { f.err = err; renderSheet(); return; }
  const abbr = o.side === 'home' ? g.home.abbr : g.away.abbr;
  const label = o.market === 'ml' ? `${abbr} ML` : o.market === 'spread' ? `${abbr} ${fmtLine(line)}` : `${o.side === 'over' ? 'Over' : 'Under'} ${line}`;
  const bet = { league: g.league, event: g.id, start: Date.parse(g.date), slate: slateOf(g.date), home: g.home.abbr, away: g.away.abbr,
    homeName: g.home.name, awayName: g.away.name, market: o.market, side: o.side, line, price, label, conf: o.conf,
    tier: null, units: Math.round(units * 100) / 100, p: r4(o.p), edge: r4(o.edge), asof: Date.now() };
  f.busy = true; f.err = null; renderSheet();
  try {
    const res = await postJSON('/api/track/bet', { op: 'save', bet });
    const saved = res && res.bet;
    if (f.editing && saved && saved.id !== f.editing) await postJSON('/api/track/bet', { op: 'remove', id: f.editing }).catch(() => {});
    const list = (T.mine.get(gkey(g)) || []).filter(x => x.id !== f.editing && (!saved || x.id !== saved.id));
    if (saved) list.push(saved);
    T.mine.set(gkey(g), list);
    T.form = null;
    staleStats();
    toast(`Tracking ${label} ${fmtPrice(price)} · ${unitStr(bet.units)}`);
  } catch (e) {
    f.busy = false; f.err = `Couldn’t save that bet (${e.message}).`;
  }
  renderSheet(); renderMain();
  if (!T.form) { const el = document.querySelector('.sheet [data-act="trk-open"]') || document.querySelector('.sheet [data-act="trk-edit"]'); if (el) el.focus({ preventScroll: true }); }
}
async function removeBet(id) {
  if (!id || T.busy.has(id)) return;
  T.busy.add(id);
  try {
    await postJSON('/api/track/bet', { op: 'remove', id });
    for (const [k, list] of [...T.mine]) { const rest = list.filter(x => x.id !== id); if (rest.length) T.mine.set(k, rest); else T.mine.delete(k); }
    if (T.form && T.form.editing === id) T.form = null;
    toast('Bet removed');
    staleStats();
  } catch (e) { toast(`Couldn’t remove it (${e.message})`); }
  finally { T.busy.delete(id); }
  renderSheet(); renderMain();
}
function myBetsPast(g) {
  const mine = T.mine.get(gkey(g)) || [];
  const combos = (T.legs.get(gkey(g)) || []).map(x => `<div class="trk-mine"><span class="ok">${IC.check}</span><span class="txt">In your ${esc(x.combo)}: <b>${esc(x.leg)}</b>${x.r ? ` · ${x.r === 'won' ? 'hit' : x.r === 'lost' ? 'missed' : x.r}` : ''}</span></div>`).join('');
  if (!mine.length && !combos) return '';
  return `<div class="trk-block">${combos}${mine.map(b => `<div class="trk-mine"><span class="ok">${IC.check}</span><span class="txt">Your bet <b>${esc(b.label)}</b> <span class="num">${esc(fmtPrice(b.price))}</span> · <b class="num">${unitStr(b.units)}</b>${b.result ? ` · <b class="${netCls(b.net)}">${b.result === 'void' ? 'Void' : netStr(Number(b.net) || 0)}</b>` : ''}</span></div>`).join('')}</div>`;
}

// =================================================================== rendering: chrome
function renderHeader() {
  const busy = S.loading;
  const host = $('#acts');
  const focused = host.contains(document.activeElement) ? document.activeElement.dataset.act : null;
  host.innerHTML = `
    <span class="updated ${busy ? 'busy' : ''}"><span class="dot" aria-hidden="true"></span><span class="txt">${busy ? (S.hydrated ? 'Updating…' : 'Loading…') : S.updatedAt ? `Updated ${esc(agoText(S.updatedAt))}` : ''}</span></span>
    <button class="icon-btn ${busy ? 'spin' : ''}" data-act="refresh" aria-label="Refresh" title="Refresh">${IC.refresh}</button>
    <button class="icon-btn" data-act="menu" aria-label="Settings" aria-haspopup="dialog" title="Settings">${IC.gear}</button>`;
  if (focused) { const el = host.querySelector(`[data-act="${focused}"]`); if (el) el.focus({ preventScroll: true }); }
}
function renderTabs() {
  const count = lk => ((S.leagues[lk] && S.leagues[lk].games) || []).filter(g => g.state !== 'post').length;
  const items = VIEWS.map(v => {
    const sel = S.view === v;
    const label = v === 'top' ? `${IC.star}<span class="long">Top picks</span><span class="short">Top</span>` : v === 'track' ? `${IC.ledger}<span>Tracker</span>` : esc(LEAGUES[v].label);
    const c = v === 'top' ? topToday().filter(e => e.grp !== 'heavy').length : v === 'track' ? null : count(v);
    return `<button class="tab${v === 'top' ? ' tab-top' : ''}${v === 'track' ? ' tab-trk' : ''}" role="tab" aria-selected="${sel}" data-act="view" data-view="${v}">${label}${c != null && (S.hydrated || S.leagues[v]) ? `<span class="count">${c}</span>` : ''}</button>`;
  }).join('');
  $('#tabs').innerHTML = `<div class="tabs" role="tablist">${items}</div>`;
}
function renderFoot() {
  const bits = [];
  if (S.updatedAt) bits.push(`<span>Updated <b>${esc(timeFmt.format(new Date(S.updatedAt)))}</b></span>`);
  if (S.odds.remaining != null) bits.push(`<span>Odds API credits left <b class="num">${S.odds.remaining.toLocaleString()}</b></span>`);
  bits.push(`<span>Models ${LEAGUE_ORDER.map(k => `${esc(LEAGUES[k].label)} ${esc((sportModel(k) || {}).version || '')}`).join(' · ')}</span>`);
  $('#foot').innerHTML = bits.join('');
}
function render() {
  renderHeader(); renderTabs(); renderMain(); renderFoot(); renderSheet(); renderMenu();
}

// =================================================================== rendering: views
const byDate = (a, b) => Date.parse(a.date) - Date.parse(b.date);
// 6.0: one of our plays (see model.js PLAY): a big game's winner, a winner scored 60+, or a spread or
// total scored 55+. Every game shows its scores; only plays are listed here and tracked.
const isPick = b => !!(b && b.play);
// Top picks: one pick a game, its most confident (6.2). The big games first (James: the games everyone is
// watching), then the other winners, then the other spreads and totals, each by score.
const GRP = { big: 0, rest: 1, line: 2, heavy: 3 };
function topPicks() {
  const out = [];
  for (const g of allGames()) {
    if (g.state !== 'pre' || !g.model || !(Date.parse(g.date) > Date.now())) continue;
    const w = g.model.best, big = isMajor(g), heavy = !!(w && !isPick(w) && w.price != null && big); // every big game has a pick; past -400 it isn't a bet
    const b = surest([isPick(w) || heavy ? w : null, ...linePlays(g.model)]);
    if (b) out.push({ g, b, grp: b !== w ? (big ? 'big' : 'line') : heavy ? 'heavy' : big ? 'big' : 'rest' });
  }
  return out.sort((x, y) => (GRP[x.grp] - GRP[y.grp]) || (y.b.conf - x.b.conf) || byDate(x.g, y.g));
}
function topToday() {
  const t0 = dayStart(new Date()).getTime(), t1 = t0 + 86400e3;
  return topPicks().filter(e => { const t = Date.parse(e.g.date); return t >= t0 && t < t1; });
}
function topList() { return S.filter.picks === 'all' ? topPicks() : topToday(); } // after the Today / All switch (Today unless set)
const heroEntry = () => topList().find(x => x.grp !== 'heavy') || null;
function heroGame() { const e = heroEntry(); return e ? e.g : null; }
function renderMain() {
  const main = $('#main');
  if (S.view === 'track') {
    const need = needStats(), key = statKey();
    if (need) T.stats[key] = { ...(T.stats[key] || {}), status: 'loading', stale: false };
    main.innerHTML = trackView();
    drawTrackChart();
    if (need) fetchTrackStats(key);
    return;
  }
  if (!S.hydrated && !Object.keys(S.leagues).length) { main.innerHTML = skeleton(true); return; }
  main.innerHTML = S.view === 'top' ? topView() : leagueView(S.view);
}
function skeleton(withHead) {
  return `${withHead ? '<section class="sec"><div class="sec-head"><div class="sk" style="width:170px;height:30px"></div></div>' : ''}<div class="sk sk-hero"></div><div class="board">${'<div class="sk sk-row"></div>'.repeat(5)}</div>${withHead ? '</section>' : ''}`;
}
function bannersFor(lks) {
  const msgs = [];
  for (const lk of lks) for (const e of (S.leagues[lk] && S.leagues[lk].errors) || []) msgs.push(`${LEAGUES[lk].label}: ${e}`);
  return msgs.length ? `<div class="banner" role="status">${IC.alert}<div>${msgs.map(esc).join('<br>')}</div></div>` : '';
}
function topView() {
  const filt = S.filter.picks === 'all' ? 'all' : 'today';
  const bets = l => l.filter(e => e.grp !== 'heavy'), full = topList(), all = bets(topPicks()), list = bets(full);
  const live = allGames().filter(g => g.state === 'in');
  const ctrl = `<div class="seg" role="group" aria-label="Which picks"><button data-act="topfilter" data-f="today" aria-pressed="${filt === 'today'}">Today</button><button data-act="topfilter" data-f="all" aria-pressed="${filt === 'all'}">All</button></div>`;
  const sub = 'The number is our confidence: about how many times in 100 a pick like it is right';
  const head = `<div class="sec-head"><div><h1 class="sec-title">Top picks</h1><div class="sec-sub">${sub}</div></div>${ctrl}</div>`;
  let rank = 1;
  const group = (k, title, note, cap) => {
    const items = (k === 'heavy' ? full : list.slice(1)).filter(e => e.grp === k), shown = items.slice(0, cap), more = items.length - shown.length;
    if (!items.length) return '';
    return `<div class="grp"><h2 class="grp-title"><span>${title}</span><span class="muted">${items.length} · ${note}</span></h2><div class="board">${shown.map(e => playRow(e, ++rank)).join('')}</div>${more > 0 ? `<p class="grp-more">${more} more in the sport tabs.</p>` : ''}</div>`;
  };
  let body;
  if (list.length) {
    // the best big game up top, then each group by score
    body = heroPlay(list[0]) + group('big', 'Big games', 'the ones everyone’s watching', 30) + group('rest', 'Best of the rest', 'winners scored 60 or more', 15) + group('line', 'Spreads and totals', 'scored 55 or more; best bet early', 15);
  } else if (filt === 'today' && all.length) {
    body = `<div class="empty"><b>No picks left today</b>${all.length} pick${all.length === 1 ? '' : 's'} later this week — switch to All to see ${all.length === 1 ? 'it' : 'them'}.</div>`;
  } else {
    body = `<div class="empty"><b>No picks right now</b>No games with a line are coming up. Check back closer to game time.</div>`;
  }
  if (!list.length) rank = 0;
  body += group('heavy', 'Big games that pay too little', 'our pick, but it’s priced past −400, so we don’t count it as a bet', 15);
  const board = (title, games) => games.length ? `<section class="sec"><div class="sec-head"><h2 class="sec-title">${title}</h2></div><div class="board">${games.map(g => gameRow(g, false)).join('')}</div></section>` : '';
  return `${bannersFor(LEAGUE_ORDER)}<section class="sec">${head}${body}</section>${board('Live now', live)}`;
}
// What a pick pays on your unit ("Bet $5, win $3.60").
const payLine = b => (b && b.price != null ? `Bet ${fmtUsd(uUsd())}, win ${fmtUsd(payUsd(uUsd(), b.price))}` : '');
function heroPlay(e) {
  const { g, b } = e, tk = tierKey(b), L = LEAGUES[g.league];
  const a = S.analyses[gkey(g)];
  const lead = b === leadPick(g.model), d = lead ? heroBreakdown(g) : null;
  const why = d && (d.headline || d.summary)
    ? `<div class="hp-why">${d.headline ? `<h3>${esc(d.headline)}</h3>` : ''}${d.summary ? `<p>${esc(d.summary)}</p>` : ''}</div>`
    : a && a.status === 'loading' && lead
      ? `<div class="hp-why" aria-hidden="true"><div class="sk" style="width:58%;height:17px"></div><div class="sk" style="height:13px;margin-top:4px"></div><div class="sk" style="width:84%;height:13px"></div></div>`
      : `<div class="hp-why"><p>${reasonText(g, b)}. ${projSentence(g)}</p></div>`;
  const tm = t => `<span class="t">${logo(t, 28)}<span>${t.rank ? `<span class="rank">#${t.rank}</span>` : ''}<span class="long">${esc(t.name)}</span><span class="shortn">${esc(t.abbr)}</span></span></span>`;
  return `<article class="hero-play play-hero" role="button" tabindex="0" data-act="open" data-key="${esc(gkey(g))}" aria-label="${esc(`Top pick: ${b.label}, confidence ${b.conf}, ${g.away.name} at ${g.home.name}`)}">
    <div class="hp-top"><span class="hl-tag">Top pick</span><span class="hp-meta"><b>${esc(L.label)}</b> · ${esc(whenShort(g.date))}${g.broadcast ? ` · ${esc(g.broadcast.split('/')[0].trim())}` : ''}</span>${wxChip(g)}</div>
    <div class="hp-body">
      <div style="min-width:0">
        <div class="hp-matchup">${tm(g.away)}<span class="at">${g.neutral ? 'vs' : 'at'}</span>${tm(g.home)}</div>
        <div class="hp-pick">${esc(b.label)}<span class="pr">${esc(fmtPrice(b.price))}</span></div>
        <div class="hp-facts"><span class="hp-stake">${esc(payLine(b))}</span>${trkTag(g)}</div>
      </div>
      <div class="hp-side">${dial(b.conf, tk, 124)}<span class="lbl">Confidence</span></div>
    </div>
    ${why}
    <div class="hp-foot"><span>${d ? 'Breakdown by Claude' : ''}</span><span class="hp-more">Full breakdown${IC.chev}</span></div>
  </article>`;
}
function playRow(e, rank) {
  const { g, b } = e, tk = tierKey(b);
  const tm = t => `${logo(t, 20)}<span>${t.rank ? `<span class="rank">${t.rank}</span>` : ''}${esc(t.abbr)}</span>`;
  return `<article class="row play" role="button" tabindex="0" data-act="open" data-key="${esc(gkey(g))}" aria-label="${esc(`${g.away.name} at ${g.home.name}: ${b.label}, confidence ${b.conf}`)}">
    <span class="rk num" aria-hidden="true">${rank}</span>
    <div class="cf">${dial(b.conf, tk, 46)}</div>
    <div class="pk"><div class="pk-l">${esc(b.label)}<span class="pr">${esc(fmtPrice(b.price))}</span></div><div class="edge-s">${esc(payLine(b))}</div></div>
    <div class="mu"><span class="mu-t">${tm(g.away)}<span class="at">@</span>${tm(g.home)}</span><span class="mu-s"><span class="lg">${esc(LEAGUES[g.league].label)}</span> · ${esc(whenShort(g.date))}</span>${trkTag(g)}</div>
    <div class="why">${reasonText(g, b)}</div>
    <div class="wxc">${wxChip(g)}</div>
    <span class="chev" aria-hidden="true">${IC.chev}</span>
  </article>`;
}
function gameRow(g, grouped, only) { // only: the pick to show (college basketball's Top plays lists bets alone)
  const pre = g.state === 'pre', done = g.state === 'post';
  const m = pre ? g.model : null;
  const hs = g.home.score, as = g.away.score;
  const tm = (t, side) => {
    const sc = side === 'home' ? hs : as, other = side === 'home' ? as : hs;
    const p = m ? (side === 'home' ? m.proj.pHome : m.proj.pAway) : null;
    const cls = pre ? (m && m.winner.side === side ? ' fav' : '') : (done && sc != null && other != null && sc < other ? ' lose' : '');
    const right = pre ? `<span class="wp"${p != null ? ' title="Overlay win chance"' : ''}>${p != null ? pct(p) : ''}</span>` : `<span class="sc">${sc ?? '–'}</span>`;
    return `<div class="tm${cls}">${logo(t, 24)}<span class="ab">${t.rank ? `<span class="rank">${t.rank}</span>` : ''}${esc(t.abbr)}</span><span class="nm"><span class="nm-t">${esc(t.short || t.name)}</span>${t.record ? `<span class="rec">${esc(t.record)}</span>` : ''}</span>${right}</div>`;
  };
  let cf, gp;
  if (pre) {
    const b = only || shownPick(m), tag = !b ? `<span class="tier tier-none">${g.model ? 'No score' : 'No data'}</span>` : b.conf < 55 ? '<span class="tier tier-plain">Toss-up</span>' : '';
    cf = `${dial(b ? b.conf : null, tierKey(b), 46)}${tag}`;
    gp = b ? `<div class="pk-l">${esc(b.label)}${b.price != null ? `<span class="pr">${esc(fmtPrice(b.price))}</span>` : ''}</div>${trkTag(g)}<div class="why">${reasonText(g, b)}</div>`
      : `<div class="nopick">${g.model ? 'Our ratings for this game aren’t in yet, so no score.' : g.noModel === 'no-ratings' ? 'Not enough rating data for this matchup.' : 'Projection unavailable.'}</div>${trkTag(g)}`;
  } else {
    const first = shownOf(g.snap && g.snap.best, [g.snapS, g.snapT].map(x => x && x.best)), gr = first && g.state === 'post' ? gradePick(first, g.home.score, g.away.score) : null;
    cf = first ? `${dial(first.conf, tierKey(first), 46)}<span class="tier tier-plain">Pregame</span>` : '';
    gp = first ? `<div class="pk-l">${esc(first.label)}<span class="pr">${esc(fmtPrice(first.price))}</span></div>${gr ? gradeBadge(gr) : g.state === 'in' ? '<span class="why">In progress</span>' : ''}`
      : `<div class="nopick">No pregame pick saved on this device.</div>`;
  }
  return `<article class="row game${done ? ' done' : ''}" role="button" tabindex="0" data-act="open" data-key="${esc(gkey(g))}" aria-label="${esc(`${g.away.name} at ${g.home.name}`)}">
    <div class="gt">${statusBit(g, grouped)}${g.state !== 'in' && g.broadcast ? `<span class="bc" title="${esc(g.broadcast)}">${esc(g.broadcast)}</span>` : ''}</div>
    <div class="wxc">${wxChip(g)}</div>
    <div class="tms">${tm(g.away, 'away')}${tm(g.home, 'home')}</div>
    <div class="cf">${cf}</div>
    <div class="gp">${gp}</div>
    <span class="chev" aria-hidden="true">${IC.chev}</span>
  </article>`;
}
// 5.1.4: college basketball's lists (James): Top plays, every play that hasn't started, by score (6.0); Top 25,
// every game with a ranked team, by day like the other sports; and Top 75 (6.4), every game with a team in the
// top 75 of our own ratings, pick or not.
function cbbView() {
  const lk = 'ncaab', L = LEAGUES[lk], data = S.leagues[lk];
  const filt = ['top25', 'top75'].includes(S.filter.ncaab) ? S.filter.ncaab : 'plays', ovr = (S.raw[lk] || {}).ovr;
  const all = (data && data.games) || [];
  const best = g => (g.model ? [g.model.best, ...linePlays(g.model)].filter(isPick).sort((a, b) => b.conf - a.conf)[0] || null : null);
  const plays = all.filter(g => g.state === 'pre' && Date.parse(g.date) > Date.now() && best(g));
  const ranked = all.filter(g => g.home.rank || g.away.rank);
  const top75 = all.filter(g => [g.home, g.away].some(t => t.rank || ((ovr && ovr.teams && ovr.teams.get(t.id)) || {}).rk <= 75)), listed = filt === 'top75' ? top75 : ranked;
  const ctrl = `<div class="seg" role="group" aria-label="Which games"><button data-act="filter" data-league="ncaab" data-f="plays" aria-pressed="${filt === 'plays'}">Top plays${data ? ` ${plays.length}` : ''}</button><button data-act="filter" data-league="ncaab" data-f="top25" aria-pressed="${filt === 'top25'}">Top 25${data ? ` ${ranked.length}` : ''}</button><button data-act="filter" data-league="ncaab" data-f="top75" aria-pressed="${filt === 'top75'}">Top 75${data ? ` ${top75.length}` : ''}</button></div>`;
  const sub = filt === 'plays' ? 'Today and tomorrow · every pick, highest confidence first' : `Today and tomorrow · every game with a ${filt === 'top75' ? 'team in the top 75 of our ratings' : 'Top 25 team'} · the % beside each team is Overlay’s win chance`;
  const head = `<div class="sec-head"><div><h1 class="sec-title">${esc(L.label)}</h1><div class="sec-sub">${sub}</div></div>${ctrl}</div>`;
  if (!data) return `<section class="sec">${head}${skeleton(false)}</section>`;
  if (filt === 'plays') {
    if (!plays.length) return `${bannersFor([lk])}<section class="sec">${head}<div class="empty"><b>No college basketball picks right now</b>Check the Top 25 tab, or come back closer to tip-off.</div></section>`;
    const sorted = plays.slice().sort((a, b) => (best(b).conf - best(a).conf) || byDate(a, b));
    const groups = [[80, 101, '80 and up'], [70, 80, '70s'], [60, 70, '60s'], [50, 60, '50s: big games, spreads and totals']].map(([lo, hi, name]) => {
      const list = sorted.filter(g => best(g).conf >= lo && best(g).conf < hi);
      return list.length ? `<div class="grp"><h2 class="grp-title"><span>${name}</span><span class="muted">${list.length}</span></h2><div class="board">${list.map(g => gameRow(g, false, best(g))).join('')}</div></div>` : '';
    }).join('');
    return `${bannersFor([lk])}<section class="sec">${head}${groups}</section>`;
  }
  if (!listed.length) return `${bannersFor([lk])}<section class="sec">${head}<div class="empty"><b>No ${filt === 'top75' ? 'top 75' : 'Top 25'} teams play in this window</b>The Top plays tab has every pick.</div></section>`;
  const byDay = new Map();
  for (const g of listed) { const k = ymd(new Date(g.date)); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(g); }
  const days = [...byDay.values()].map(list => {
    const dl = dayLabel(new Date(list[0].date));
    return `<div class="day"><div class="day-head"><h2 class="day-title">${esc(dl.title)}</h2><span class="muted">${esc(dl.sub)}</span></div><div class="board">${list.map(g => gameRow(g, true)).join('')}</div></div>`;
  }).join('');
  return `${bannersFor([lk])}<section class="sec">${head}${days}</section>`;
}
function leagueView(lk) {
  if (lk === 'ncaab') return cbbView();
  const L = LEAGUES[lk];
  const data = S.leagues[lk];
  const college = lk === 'ncaab' || lk === 'ncaaf';
  const filt = S.filter[lk] || (college ? 'focus' : 'all');
  let games = (data && data.games) || [];
  const total = games.length;
  // (6.1.2: every big game shows, a bowl priced past -400 too, which isn't counted as a play)
  if (college && filt === 'focus') games = games.filter(g => g.state === 'in' || g.home.rank || g.away.rank || isMajor(g) || (g.model && (isPick(g.model.best) || linePlays(g.model).length)) || (g.state === 'post' && (g.snap || g.snapT)));
  const groups = new Map();
  for (const g of games) {
    const k = ymd(new Date(g.date));
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(g);
  }
  const ctrl = college ? `<div class="seg" role="group" aria-label="Filter"><button data-act="filter" data-league="${lk}" data-f="focus" aria-pressed="${filt === 'focus'}">Big games &amp; picks</button><button data-act="filter" data-league="${lk}" data-f="all" aria-pressed="${filt === 'all'}">All ${total}</button></div>` : '';
  const head = `<div class="sec-head"><div><h1 class="sec-title">${esc(L.label)}</h1><div class="sec-sub">${L.days > 2 ? 'This week' : 'Today and tomorrow'} · the % beside each team is Overlay’s win chance</div></div>${ctrl}</div>`;
  if (!data) return `<section class="sec">${head}${skeleton(false)}</section>`;
  if (!games.length) return `${bannersFor([lk])}<section class="sec">${head}<div class="empty"><b>No ${esc(L.label)} games in this window</b>${college && filt === 'focus' && total ? 'Switch to “All” to see every game.' : 'Check back later.'}</div></section>`;
  const days = [...groups.values()].map(list => {
    const dl = dayLabel(new Date(list[0].date));
    return `<div class="day"><div class="day-head"><h2 class="day-title">${esc(dl.title)}</h2><span class="muted">${esc(dl.sub)}</span></div><div class="board">${list.map(g => gameRow(g, true)).join('')}</div></div>`;
  }).join('');
  return `${bannersFor([lk])}<section class="sec">${head}${days}</section>`;
}

// =================================================================== rendering: detail sheet
function renderSheet() {
  const root = $('#sheet-root');
  if (!S.open) { root.hidden = true; root.innerHTML = ''; document.body.classList.remove('sheet-open'); return; }
  const g = findGame(S.open);
  if (!g) { closeSheet(); return; }
  const prev = root.querySelector('.sheet-body');
  const top = prev ? prev.scrollTop : 0;
  const active = document.activeElement;
  const hadFocus = root.contains(active);
  const focusAct = hadFocus && active.dataset ? active.dataset.act : null;
  const field = hadFocus && active.closest && active.closest('.trk-form') && active.name ? active.name : null;
  const range = field && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
  root.hidden = false;
  document.body.classList.add('sheet-open');
  const open = root.querySelector('.sheet');
  const fresh = !(open && open.dataset.key === S.open);
  if (fresh) root.innerHTML = sheetHtml(g);
  else { // same game: swap the contents only, so the dialog doesn't replay its opening animation
    const tmp = document.createElement('div');
    tmp.innerHTML = sheetHtml(g);
    open.replaceChildren(...tmp.querySelector('.sheet').childNodes);
  }
  const body = root.querySelector('.sheet-body');
  if (body) body.scrollTop = top;
  const fieldEl = field ? root.querySelector(`.trk-form [name="${field}"]`) : null;
  const target = fieldEl || (focusAct && root.querySelector(`.sheet [data-act="${focusAct}"]`)) || (fresh || hadFocus ? root.querySelector('.sheet [data-act="close"]') : null);
  if (target) {
    target.focus({ preventScroll: true });
    if (fieldEl && range && fieldEl.setSelectionRange) { try { fieldEl.setSelectionRange(range[0], range[1]); } catch {} }
  }
}
// =================================================================== the game page, in plain words (4.2)
// 6.0: three confidence scores first (who wins, the spread, the total), then who should win and why, and
// what DraftKings' line means in your own dollars. Everything else (the
// rating tables, every bet, injuries, recent games, Claude's write-up) folds away below.
const UNIT_CHOICES = [5, 10, 20, 50, 100];
const uUsd = () => { const v = Number(LS.get('ov:unit', 5)); return UNIT_CHOICES.includes(v) ? v : 5; };
const fmtUsd = x => { const v = Math.round(Number(x) * 100) / 100; return `$${Number.isInteger(v) ? v : v.toFixed(2)}`; };
const stakeUsd = tk => (TIER_UNITS[tk] || 0) * uUsd();
const payUsd = (stake, price) => stake * (amToDecimal(price) - 1);
const cap1 = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const isCollege = g => g.league === 'ncaab' || g.league === 'ncaaf';
// Team words: pro teams go by nickname ("the Falcons are"), college teams by school ("Duke is").
const tName = t => t.short || t.name || t.abbr;
const SINGULAR_NICK = /(Heat|Thunder|Magic|Jazz|Wild|Avalanche|Lightning|Kraken|Mammoth)$/;
const tMany = (g, t) => !isCollege(g) && /s$/i.test(tName(t)) && !SINGULAR_NICK.test(tName(t));
const tThe = (g, t) => (isCollege(g) ? tName(t) : `the ${tName(t)}`);
const tTheC = (g, t) => cap1(tThe(g, t));
const tBe = (g, t) => (tMany(g, t) ? 'are' : 'is');
const tHave = (g, t) => (tMany(g, t) ? 'have' : 'has');
const tVerb = (g, t, v) => (tMany(g, t) ? v : `${v}s`);
const tIts = (g, t) => (tMany(g, t) ? 'their' : 'its');
const uWord = (g, n) => (LEAGUES[g.league].kind === 'hockey' ? (Math.abs(n) === 1 ? 'goal' : 'goals') : Math.abs(n) === 1 ? 'point' : 'points');
const andList = a => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const FOLDS = new Set(LS.get('ov:folds', []));

// What a spread or total needs to happen, in game terms.
function spreadWords(g, t, line) {
  const x = Math.abs(line), whole = Number.isInteger(x), T = tTheC(g, t);
  if (x === 0) return `${T} just ${tMany(g, t) ? 'need' : 'needs'} to win.`;
  if (line < 0) return whole ? `${T} must win by ${x + 1} or more. By exactly ${x}: money back.` : `${T} must win by ${Math.ceil(x)} or more.`;
  const n = whole ? x - 1 : Math.floor(x);
  if (n < 1) return `${T} must win${whole ? `. Lose by exactly ${x}: money back.` : ' (a tie counts too).'}`;
  return `${T} can win, or lose by ${n} or less.${whole ? ` Lose by exactly ${x}: money back.` : ''}`;
}
function totalWords(g, line) {
  const u = uWord(g, 2);
  return Number.isInteger(line) ? `Over: ${line + 1} or more ${u} combined. Under: ${line - 1} or fewer. Exactly ${line}: money back.` : `Over: ${Math.ceil(line)} or more ${u} combined. Under: ${Math.floor(line)} or fewer.`;
}
// DraftKings' lines for the game, each with what it means and what your unit pays.
function lineRows(g) {
  const dk = g.dk, out = [];
  if (!dk) return out;
  const pay = p => (Number.isFinite(p) ? ` Bet ${fmtUsd(uUsd())}, win ${fmtUsd(payUsd(uUsd(), p))}.` : '');
  if (dk.spread && Number.isFinite(dk.spread.home)) {
    const h = dk.spread.home;
    const sides = h <= 0 ? [['home', h, dk.spread.homePrice], ['away', -h, dk.spread.awayPrice]] : [['away', -h, dk.spread.awayPrice], ['home', h, dk.spread.homePrice]];
    for (const [s, line, price] of sides) out.push({ k: `${g[s].abbr} ${fmtLine(line)}`, price: Number.isFinite(price) ? price : null, d: spreadWords(g, g[s], line) + pay(price) });
  }
  if (dk.ml && Number.isFinite(dk.ml.home) && Number.isFinite(dk.ml.away)) {
    const fav = dk.ml.home <= dk.ml.away ? 'home' : 'away';
    for (const s of [fav, fav === 'home' ? 'away' : 'home']) out.push({ k: `${g[s].abbr} to win`, price: dk.ml[s], d: `${tTheC(g, g[s])} just ${tMany(g, g[s]) ? 'need' : 'needs'} to win the game.${pay(dk.ml[s])}` });
  }
  if (dk.total && Number.isFinite(dk.total.line)) {
    const L = dk.total.line;
    const pr = [Number.isFinite(dk.total.overPrice) ? `Over ${fmtPrice(dk.total.overPrice)}` : '', Number.isFinite(dk.total.underPrice) ? `Under ${fmtPrice(dk.total.underPrice)}` : ''].filter(Boolean).join(', ');
    out.push({ k: `Total ${L}`, price: null, d: `${totalWords(g, L)}${pr ? ` Prices: ${pr}.` : ''}` });
  }
  return out;
}
// Our own numbers (before DraftKings' price is mixed in) against the line, in a sentence or two.
function lineRead(g) {
  const m = g.model, dk = g.dk, out = [];
  if (!m || !dk) return out;
  const hockey = LEAGUES[g.league].kind === 'hockey', o = m.proj.ours;
  if (!hockey && dk.spread && Number.isFinite(dk.spread.home)) {
    const mkHome = -dk.spread.home, gap = o.margin - mkHome, fav = mkHome > 0 ? g.home : mkHome < 0 ? g.away : null;
    const ours = Math.abs(o.margin) < 0.05 ? 'Our own number has it even' : `Our own number has ${tThe(g, o.margin > 0 ? g.home : g.away)} by ${fmtNum(Math.abs(o.margin))}`;
    out.push(`${ours}; DraftKings has ${fav ? `${tThe(g, fav)} by ${fmtNum(Math.abs(mkHome))}` : 'it even'}. ${Math.abs(gap) < 1 ? 'That’s about the same.' : `That’s ${fmtNum(Math.abs(gap))} ${uWord(g, Math.abs(gap))} apart.`}`);
  } else if (hockey && dk.ml && Number.isFinite(dk.ml.home) && Number.isFinite(dk.ml.away) && m.proj.price.pHome != null) {
    const ws = m.winner.side, us = ws === 'home' ? o.pHome : 1 - o.pHome, them = ws === 'home' ? m.proj.price.pHome : 1 - m.proj.price.pHome;
    out.push(`Our own number gives ${tThe(g, g[ws])} ${pct(us)} to win; DraftKings’ price says ${pct(them)}.`);
  }
  if (dk.total && Number.isFinite(dk.total.line) && o.total != null) {
    const wx = m.proj.adj.weather ? ` (${fmtNum(-m.proj.adj.weather)} fewer for the weather)` : '';
    out.push(`Our own total is ${fmtNum(o.total, hockey ? 1 : 0)} ${uWord(g, 2)}${wx}; DraftKings’ is ${dk.total.line}.`);
  }
  return out;
}
// The last five results for one side, from ESPN's game summary (loaded when the game opens).
function formOf(g, side) {
  const s = S.summaries[gkey(g)], list = s && s.data && s.data.last5 && s.data.last5[g[side].id];
  if (!list || !list.length) return null;
  return { w: list.filter(x => /^W/i.test(x.res || '')).length, l: list.filter(x => /^L/i.test(x.res || '')).length, n: list.length };
}
// Why the team we project to win should win: the ratings, home field, injuries, recent games and
// the sportsbook, each said plainly. Points against go in `watch`.
function winReasons(g) {
  const m = g.model, kind = LEAGUES[g.league].kind, hockey = kind === 'hockey', dk = g.dk;
  const ws = m.winner.side, ls = ws === 'home' ? 'away' : 'home', W = g[ws], Lo = g[ls], sg = ws === 'home' ? 1 : -1;
  const d1 = hockey ? 2 : 1, yes = [], watch = [];
  // 6.0: the pieces our number is made of, biggest first, each worth so many points (goals).
  const venue = kind === 'football' ? 'field' : hockey ? 'ice' : 'court', worth = x => `worth about ${fmtNum(Math.abs(x), d1)} ${uWord(g, x)}`;
  const names = sd => { const f = ((g.inj && g.inj[sd] && g.inj[sd].flagged) || []).filter(x => x.pts >= (hockey ? 0.02 : 0.15)), top = f.slice(0, 2).map(x => x.name); return f.length > 3 ? [...top, `${f.length - 2} more`] : f.map(x => x.name); };
  const Q = m.proj.qbs, ST = m.proj.starters, W0 = (m.best && m.best.why) || {}, split = W0.kind === 'win' && W0.price != null && W0.ours < 50; // DraftKings' price tips it, against our own number
  const say = (p, X, Y, xs, ys) => sayIt(p, X, Y, xs, ys).replace(/\.\.$/, '.');
  const sayIt = (p, X, Y, xs, ys) => {
    const out = names(ys);
    if (p.key === 'players') return `${tTheC(g, X)} ${tHave(g, X)} the stronger lineup tonight, ${worth(p.pts)}${out.length ? `. ${tTheC(g, Y)} ${tBe(g, Y)} missing ${andList(out)}` : ', going by every player’s stats this season'}.`;
    if (p.key === 'team') return m.proj.ours.players ? `${tTheC(g, X)}’${/s$/i.test(tTheC(g, X)) ? '' : 's'} results have been better than ${tIts(g, X)} players’ stats alone, ${worth(p.pts)}.` : `${tTheC(g, X)} ${tHave(g, X)} had the better results this season, ${worth(p.pts)}.`;
    if (p.key === 'tr') return `TeamRankings likes ${tThe(g, X)} too, ${worth(p.pts)}.`;
    if (p.key === 'qb') return Q && Q[xs].name && Q[ys].name ? `${Q[xs].name} over ${Q[ys].name} at quarterback is ${worth(p.pts)}${Q[ys].out ? ` (${Q[ys].out} is out)` : ''}.` : `${tTheC(g, X)} ${tHave(g, X)} the better quarterback, ${worth(p.pts)}.`;
    if (p.key === 'goalie') return ST ? `${ST[xs].name} over ${ST[ys].name} in goal is ${worth(p.pts)}.` : `${tTheC(g, X)} ${tHave(g, X)} the better goalie, ${worth(p.pts)}.`;
    if (p.key === 'missing') return out.length ? `${tTheC(g, Y)} ${tBe(g, Y)} missing ${andList(out)}, ${worth(p.pts)}.` : `${tTheC(g, X)} ${tBe(g, X)} healthier, ${worth(p.pts)}.`;
    if (p.key === 'rest') return `${tTheC(g, Y)} played yesterday, ${worth(p.pts)} to ${tThe(g, X)}.`;
    return `Home ${venue} is ${worth(p.pts)} to ${tThe(g, X)}.`;
  };
  for (const p of piecesFor(g, ws)) (p.pts > 0 ? yes : watch).push(p.pts > 0 ? say(p, W, Lo, ws, ls) : say(p, Lo, W, ls, ws));
  watch.reverse(); // the biggest one first
  const fw = formOf(g, ws), fl = formOf(g, ls);
  if (fw && fl && fw.w >= 3 && fl.l >= 3) yes.push(`${tTheC(g, W)} ${tHave(g, W)} won ${fw.w} of ${tIts(g, W)} last ${fw.n}; ${tThe(g, Lo)} ${tHave(g, Lo)} lost ${fl.l} of ${tIts(g, Lo)} last ${fl.n}.`);
  else if (fw && fw.w >= 4) yes.push(`${tTheC(g, W)} ${tHave(g, W)} won ${fw.w} of ${tIts(g, W)} last ${fw.n}.`);
  else if (fl && fl.l >= 4) yes.push(`${tTheC(g, Lo)} ${tHave(g, Lo)} lost ${fl.l} of ${tIts(g, Lo)} last ${fl.n}.`);
  if (fw && fw.n >= 4 && fw.w <= 1) watch.push(`${tTheC(g, W)} ${tHave(g, W)} won only ${fw.w} of ${tIts(g, W)} last ${fw.n}.`);
  if (!hockey && dk && dk.spread && Number.isFinite(dk.spread.home) && dk.spread.home !== 0) {
    const h = dk.spread.home, fav = h < 0 ? 'home' : 'away';
    if (fav === ws) yes[split ? 'unshift' : 'push'](split ? `DraftKings has ${tThe(g, W)} favored by ${fmtNum(Math.abs(h))}, and that tips a close one.` : `DraftKings agrees: ${tThe(g, W)} ${tBe(g, W)} favored by ${fmtNum(Math.abs(h))}.`);
    else watch.push(`DraftKings disagrees: it has ${tThe(g, Lo)} favored by ${fmtNum(Math.abs(h))}.`);
  } else if (dk && dk.ml && Number.isFinite(dk.ml.home) && Number.isFinite(dk.ml.away) && dk.ml.home !== dk.ml.away) {
    const fav = dk.ml.home < dk.ml.away ? 'home' : 'away';
    if (fav === ws) yes[split ? 'unshift' : 'push'](split ? `DraftKings has ${tThe(g, W)} favored (${fmtPrice(dk.ml[ws])}), and that tips a close one.` : `DraftKings agrees: ${tThe(g, W)} ${tBe(g, W)} favored (${fmtPrice(dk.ml[ws])}).`);
    else watch.push(`DraftKings disagrees: it has ${tThe(g, Lo)} favored (${fmtPrice(dk.ml[ls])}).`);
  }
  if (split) watch.unshift(`Our own number leans to ${tThe(g, Lo)}, ${100 - W0.ours} to ${W0.ours}.`);
  const mg = Math.abs(m.proj.margin), p = m.winner.p;
  const close = p < 0.55;
  const headline = close ? `Close to a coin flip, with a slight edge to ${tThe(g, W)}` : hockey ? `${tTheC(g, W)} should win` : `${tTheC(g, W)} should win by about ${Math.max(1, Math.round(mg))}`;
  const pw = ws === 'home' ? m.proj.homePts : m.proj.awayPts, pl = ws === 'home' ? m.proj.awayPts : m.proj.homePts;
  let score = '';
  if (pw != null && pl != null) { const dd = hockey || Math.round(pw) === Math.round(pl) ? 1 : 0; score = `${tName(W)} ${fmtNum(pw, dd)}, ${tName(Lo)} ${fmtNum(pl, dd)}`; }
  const k = Math.round((1 - p) * 10);
  const upset = `Upset chance: ${tThe(g, Lo)} ${tVerb(g, Lo, 'win')} ${k >= 1 ? `about ${k} in 10` : 'fewer than 1 in 10'} games like this.`;
  return { W, Lo, headline, score, p, yes: yes.slice(0, 5), watch: watch.slice(0, 3), upset };
}
// Is a locked pick still worth betting at today's DraftKings line?
function nowVerdict(g, b) {
  if (!b.locked || g.state !== 'pre') return '';
  const f = b.market === 'total' ? g.model.scores.total : b.market === 'spread' ? g.model.scores.spread : g.model.scores.win, dk = g.dk;
  let now = null, better = 0;
  if (b.market === 'spread' && dk && dk.spread && Number.isFinite(dk.spread.home)) { const x = b.side === 'home' ? dk.spread.home : -dk.spread.home; now = fmtLine(x); better = x - b.line; }
  else if (b.market === 'total' && dk && dk.total && Number.isFinite(dk.total.line)) { const x = dk.total.line; now = `${b.side === 'over' ? 'Over' : 'Under'} ${x}`; better = b.side === 'over' ? b.line - x : x - b.line; }
  else if (b.market === 'ml' && dk && dk.ml && Number.isFinite(dk.ml[b.side])) { now = fmtPrice(dk.ml[b.side]); better = amToDecimal(dk.ml[b.side]) - amToDecimal(b.price); }
  if (now == null) return '';
  const at = b.market === 'ml' ? fmtPrice(b.price) : b.market === 'total' ? `${b.side === 'over' ? 'Over' : 'Under'} ${b.line}` : fmtLine(b.line);
  const same = isPick(f) && f.market === b.market && f.side === b.side;
  const say = (k, t) => `<p class="pc-now ${k}"><b>Bet it now?</b> ${esc(t)}</p>`;
  const locked = ` (Our pick was at ${at}, ${agoText(b.locked.at)}.)`;
  if (same && Math.abs(better) < 1e-9) return say('yes', `Yes. DraftKings is still at ${now}.`);
  if (same) return say('yes', better > 0 ? `Yes, even better now at ${now}.${locked}` : `Yes. It moved to ${now}, and our numbers still like it there (${f.conf}).${locked}`);
  if (Math.abs(better) < 1e-9) return say('no', `Not anymore. The line hasn’t moved, but by now we score it close to a coin flip.`);
  return say('no', `Not at today’s line. It moved to ${now}, and there it’s close to a coin flip. Take it only at ${at} or better.`);
}
// The top of a game page: who should win and why, and the line in plain words.
function callCard(g) {
  const m = g.model;
  if (!m) return `<section class="call"><p class="note">${g.noModel === 'no-ratings' ? 'Overlay doesn’t have rating data for one of these teams yet, so there’s no projection.' : 'Projection unavailable for this game.'}</p></section>`;
  const r = winReasons(g), rows = lineRows(g), read = lineRead(g);
  const li = (cls, icon, t) => `<li class="${cls}">${icon}<span>${esc(t)}</span></li>`;
  const why = r.yes.length || r.watch.length ? `<ul class="call-why">${r.yes.map(t => li('y', IC.check, t)).join('')}${r.watch.map(t => li('w', IC.alert, t)).join('')}</ul>` : '';
  const line = rows.length
    ? `<div class="call-lines">${rows.map(x => `<div class="cl-row"><div class="cl-k">${esc(x.k)}${x.price != null ? `<span class="pr">${esc(fmtPrice(x.price))}</span>` : ''}</div><div class="cl-d">${esc(x.d)}</div></div>`).join('')}</div>${read.length ? `<p class="call-read">${read.map(esc).join(' ')}</p>` : ''}`
    : `<p class="note">${g.market ? 'DraftKings hasn’t posted this game yet.' : 'No betting line yet.'}</p>`;
  return `<section class="call">
    <div class="call-main">
      <div class="call-kick">The call</div>
      <h2 class="call-head">${esc(r.headline)}</h2>
      ${r.score ? `<p class="call-score">Projected score: <b class="num">${esc(r.score)}</b>. ${esc(tTheC(g, r.W))} ${tVerb(g, r.W, 'win')} <b>${pct(r.p)}</b> of the time.</p>` : ''}
      <h3 class="call-sub">Why ${esc(tThe(g, r.W))} ${tVerb(g, r.W, 'win')}</h3>
      ${why}
      <p class="call-upset">${esc(r.upset)}</p>
    </div>
    <div class="call-side">
      <div class="call-kick">The line<span>${esc((g.dk && g.dk.book) || 'DraftKings')}</span></div>
      ${line}
    </div>
  </section>`;
}
// 6.0: the top of every game: our confidence in who wins, the spread and the total, on one scale (James).
function scoreCards(g) {
  const m = g.model;
  if (!m || !m.scores || !m.scores.win) return '';
  const T0 = { win: 'Who wins', spread: LEAGUES[g.league].kind === 'hockey' ? 'The puck line' : 'The spread', total: 'The total' };
  const card = (k, b) => {
    if (!b) return `<div class="score-c none"><div class="sc-k">${T0[k]}</div><p class="sc-d">${k === 'total' && g.dk && g.dk.total ? 'Our total for this game isn’t in yet.' : 'No line yet.'}</p></div>`;
    const t = b.side === 'home' ? g.home : g.away, saved = k === 'spread' ? m.sp : k === 'total' ? m.tot : null, old = saved && saved.locked && isPick(saved) ? saved : null;
    const name = k === 'win' ? tName(t) : b.label, mean = k === 'spread' ? spreadWords(g, t, b.line) : k === 'total' ? `${b.side === 'over' ? `${Math.floor(b.line) + 1} or more` : `${Math.ceil(b.line) - 1} or fewer`} ${uWord(g, 2)} combined.` : '';
    const tag = isPick(b) || old ? '<span class="sc-t on">Our pick</span>' : b.conf <= 52 ? '<span class="sc-t">Coin flip</span>' : k === 'win' && b.conf < 60 ? '<span class="sc-t">Lean</span>' : k === 'win' && b.why && b.why.heavy ? '<span class="sc-t">Pays too little</span>' : k === 'win' ? '' : '<span class="sc-t">Slight lean</span>';
    const why = k === 'win' || !(isPick(b) || old) ? '' : whyText(g, isPick(b) ? b : old); // 6.1: a spread or total pick says why, on its card
    return `<div class="score-c${isPick(b) || old ? ' is-play' : ''}"><div class="sc-k">${T0[k]}${tag}</div>
      <div class="sc-m">${dial(b.conf, tierKey(b), 66)}<div class="sc-x"><div class="sc-l">${esc(name)}${b.price != null ? `<span class="pr">${esc(fmtPrice(b.price))}</span>` : ''}</div>
      <p class="sc-d">${mean ? `${esc(mean)} ` : ''}${b.price != null ? `${esc(payLine(b))}.` : 'No price yet.'}</p></div></div>${why ? `<p class="sc-w"><b>Why</b> ${esc(why)}</p>` : ''}${old ? nowVerdict(g, old) : ''}</div>`;
  };
  const S3 = m.scores;
  return `<section class="scores" aria-label="Our confidence"><div class="sc-head"><h2>Our confidence</h2><p>Out of 100: how often we’d expect each pick to be right. It moves with the news until the game starts.</p></div>
    <div class="sc-row">${card('win', S3.win)}${card('spread', S3.spread)}${card('total', S3.total)}</div>${trackBlock(g)}</section>`;
}
// The rest of the game, folded. Which sections are open is remembered across games.
function foldHtml(key, title, sub, inner) {
  return `<details class="fold" data-fold="${key}"${FOLDS.has(key) ? ' open' : ''}><summary><span class="ft">${esc(title)}</span>${sub ? `<span class="fs">${esc(sub)}</span>` : ''}<span class="fc" aria-hidden="true">${IC.chev}</span></summary><div class="fold-body">${inner}</div></details>`;
}
function foldsHtml(g, col) {
  const m = g.model, H = g.home.abbr, A = g.away.abbr;
  const a = S.analyses[gkey(g)];
  const claudeSub = !m ? '' : !a ? 'Tap to have Claude write it up' : a.status === 'loading' ? 'Writing…' : a.status === 'ok' ? 'Ready' : a.status === 'error' ? 'Couldn’t load' : a.status === 'nocredits' ? 'Out of API credits' : 'Off';
  const outs = side => injuriesFor(g, side).filter(i => statusWeight(i.status) >= 0.75).length;
  const fa = formOf(g, 'away'), fh = formOf(g, 'home');
  const kind = LEAGUES[g.league].kind;
  const w = g.wx;
  const items = [
    m ? ['claude', 'Claude’s take', claudeSub, breakdownInner(g)] : null,
    ['inj', bowlList(g) ? 'Injuries and opt-outs' : 'Injuries', `${A} ${outs('away')} out · ${H} ${outs('home')} out`, injuryInner(g)],
    ['form', 'Recent games', fa && fh ? `${A} ${fa.w}–${fa.l} · ${H} ${fh.w}–${fh.l} in the last 5` : '', formInner(g)],
    m && g.market ? ['bets', 'Every bet and the best prices', g.market.books > 1 ? `${g.market.books} sportsbooks` : '', betInner(g) + linesInner(g)] : null,
    m ? ['how', 'How we got this number', m.proj.pieces.length ? andList(m.proj.pieces.filter(x => x.pts).slice(0, 3).map(x => x.label.toLowerCase())) : '', projInner(g) + winInner(g, col)] : null,
    kind === 'football' ? ['wx', 'Weather', g.indoor === true ? 'Indoors' : w ? [w.temp != null ? `${Math.round(w.temp)}°F` : '', w.gust != null ? `gusts ${Math.round(w.gust)} mph` : ''].filter(Boolean).join(' · ') : '', weatherInner(g)] : null,
    ['words', 'What the bet words mean', '', glossaryInner()],
  ].filter(x => x && x[3]);
  return `<div class="folds">${items.map(([k, t, s, inner]) => foldHtml(k, t, s, inner)).join('')}</div>`;
}
function glossaryInner() {
  const u = uUsd();
  const rows = [
    ['Spread', 'A head start. Falcons +4.5 wins if the Falcons win, or lose by 4 or less. Browns −4.5 wins only if the Browns win by 5 or more.'],
    ['Moneyline', 'Just pick the winner. The price sets what it pays.'],
    ['Total (over/under)', 'A bet on the two teams’ combined score, not on who wins.'],
    ['The price', `−110 means bet ${fmtUsd(1.1 * u)} to win ${fmtUsd(u)}. +150 means bet ${fmtUsd(u)} to win ${fmtUsd(1.5 * u)}. Bigger minus numbers pay less; plus numbers pay more than you bet.`],
    ['Money back', 'When the score lands exactly on a whole-number line (a “push”), the bet is refunded.'],
    ['Confidence', 'The number in the circle: about how many times in 100 a pick like this is right. 50 is a coin flip; 70 is right 7 times in 10. Every bet on the site uses the same scale.'],
    ['Why a high number can pay little', 'DraftKings pays less for picks that are likely to win. A favorite at −300 has to win 3 of every 4 just to break even.'],
    ['Line moved our way', 'After we take a spread or total, DraftKings sometimes moves its line toward our side. That’s a good sign the pick was early.'],
  ];
  return `<dl class="gloss">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}

function sheetHtml(g) {
  const L = LEAGUES[g.league];
  const col = teamColors(g.home, g.away);
  const when = new Date(g.date);
  const pre = g.state === 'pre', m = pre ? g.model : null;
  const hs = g.home.score ?? 0, as = g.away.score ?? 0;
  const mid = pre
    ? `<span class="vs">${g.neutral ? 'VS' : 'AT'}</span>`
    : `<div class="mh-score num"><span class="${g.state === 'post' && as < hs ? 'dim' : ''}">${as}</span><span class="dim"> – </span><span class="${g.state === 'post' && hs < as ? 'dim' : ''}">${hs}</span></div>${g.state === 'in' ? `<span class="live">${esc(g.statusText || 'LIVE')}</span>` : `<span class="final">${esc(/final/i.test(g.statusText) ? g.statusText.toUpperCase() : 'FINAL')}</span>`}`;
  const team = (t, side) => {
    const p = m ? (side === 'home' ? m.proj.pHome : m.proj.pAway) : null;
    return `<div class="mh-team">${logo(t, 56)}<div class="nm">${t.rank ? `<span class="rank">#${t.rank}</span> ` : ''}${esc(t.name)}</div>${t.record ? `<div class="rec">${esc(t.record)}</div>` : ''}${p != null ? `<span class="wpc${m.winner.side === side ? ' fav' : ''}">${pct(p)} to win</span>` : ''}</div>`;
  };
  const facts = [
    g.venue ? `<span>${IC.pin}${esc(g.venue)}${g.neutral ? ' (neutral site)' : ''}</span>` : '',
    g.broadcast ? `<span>${IC.tv}${esc(g.broadcast)}</span>` : '',
    wxFact(g),
  ].filter(Boolean).join('');
  const hero = `<div class="mh" style="--away-c:${col.away};--home-c:${col.home}"><div class="mh-teams">${team(g.away, 'away')}<div class="mh-mid">${mid}</div>${team(g.home, 'home')}</div>${facts ? `<div class="mh-facts">${facts}</div>` : ''}</div>`;

  const body = pre
    ? `${hero}${scoreCards(g)}${callCard(g)}${m && m.scores && m.scores.win ? '' : g.market ? `<section class="pick-card none">${trackBlock(g)}</section>` : ''}${foldsHtml(g, col)}`
    : `${hero}<div class="cols"><div class="col">${pastPanel(g) + formPanel(g)}</div><div class="col">${injuryPanel(g)}</div></div>`;
  return `<div class="sheet-backdrop" data-act="close"></div>
  <div class="sheet" role="dialog" aria-modal="true" data-key="${esc(gkey(g))}" aria-label="${esc(`${g.away.name} at ${g.home.name}`)}">
    <div class="sheet-head"><span class="lg-chip">${esc(L.label)}</span><span class="meta">${esc(`${dayFmt.format(when)} · ${timeFmt.format(when)}`)}</span><button class="icon-btn" data-act="close" aria-label="Close">${IC.close}</button></div>
    <div class="sheet-body">${body}</div>
  </div>`;
}
// 'claude-sonnet-5-6' the way people write it: Claude Sonnet 5.6
function claudeName(id) {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(String(id || ''));
  return m ? `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}` : 'Claude';
}
function breakdownInner(g) {
  const a = S.analyses[gkey(g)];
  let inner;
  if (!g.model) return '';
  if (!a) inner = `<p class="note">Claude writes a plain-English preview: how the game should go, who to watch and what could flip it.</p><div><button class="btn" data-act="analysis">Write it up</button></div>`;
  else if (a.status === 'loading') inner = `<div class="sk sk-line" style="width:70%;height:18px"></div><div class="sk sk-line"></div><div class="sk sk-line"></div><div class="sk sk-line" style="width:84%"></div><div class="sk sk-line" style="width:60%"></div>`;
  else if (a.status === 'nokey') inner = `<p class="note">Claude breakdowns are off. Add <b>ANTHROPIC_API_KEY</b> as a secret on your Cloudflare worker to turn them on.</p>`;
  else if (a.status === 'badkey') inner = `<p class="note">Cloudflare has an <b>ANTHROPIC_API_KEY</b> saved, but Claude rejected it as not valid. Replace it with an API key from platform.claude.com and the written breakdowns turn on.</p>`;
  else if (a.status === 'nocredits') inner = `<p class="note" style="margin-bottom:12px">Your Claude API credits have run out. They’re separate from your Claude plan’s usage: add some at <a href="https://platform.claude.com/spending/billing" target="_blank" rel="noopener">platform.claude.com</a>, then try again. The picks don’t use them.</p><button class="btn" data-act="analysis" data-force="1">Try again</button>`;
  else if (a.status === 'error') inner = `<p class="note" style="margin-bottom:12px">Couldn’t get Claude’s breakdown (${esc(a.error)}).</p><button class="btn" data-act="analysis" data-force="1">Try again</button>`;
  else {
    const d = a.data || {};
    const wxIcon = g.outdoor && g.wx ? `<span class="wx"><span class="${wxKind(g.wx)}">${WX[wxKind(g.wx)]}</span></span>` : '';
    inner = `<div class="brk">${d.headline ? `<h4 class="brk-head">${esc(d.headline)}</h4>` : ''}${d.summary ? `<p>${esc(d.summary)}</p>` : ''}${(d.factors || []).length ? `<div class="watch"><b>What to watch</b><ul>${d.factors.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}${d.weather ? `<div class="wxnote">${wxIcon}<span>${esc(d.weather)}</span></div>` : ''}${d.risk ? `<div class="flip"><b>What could flip it</b><span>${esc(d.risk)}</span></div>` : ''}</div>
      <div class="brk-foot">${IC.spark}<span>Written by ${esc(claudeName(d.model))}${d.cached ? ' · saved' : ''}</span><button data-act="analysis" data-force="1">Rewrite</button></div>`;
  }
  return inner;
}
function winInner(g, col) {
  const m = g.model;
  const pr = predictorFor(g);
  const mk = g.market && g.market.ml ? g.market.ml.fairHome : null;
  const s = S.summaries[gkey(g)];
  const row = (lbl, small, pHome, extra) => pHome == null
    ? `<div class="src"><div class="lbl">${lbl}<small>${small}</small></div><div class="na">${extra || 'Not available'}</div></div>`
    : `<div class="src"><div class="lbl">${lbl}<small>${small}</small></div>${winbar(g, pHome, col, lbl)}<div class="vals"><span class="${pHome < 0.5 ? 'fav' : ''}">${esc(g.away.abbr)} ${pct(1 - pHome)}</span><span class="${pHome >= 0.5 ? 'fav' : ''}">${esc(g.home.abbr)} ${pct(pHome)}</span></div></div>`;
  const espnNote = g.league !== 'nhl' && s && s.status === 'loading' ? 'Loading…' : g.league === 'nhl' ? 'ESPN doesn’t publish one for NHL' : 'Not published for this game';
  return `<h4 class="fold-h">Who wins, three ways</h4><div class="srcs">
    ${row('Overlay', 'our model', m ? m.proj.pHome : null)}
    ${row('Sportsbooks', g.market ? (fromLive(g.market, 'ml') ? `${esc(g.market.book || 'one book')}, fee removed` : `${g.market.books} books, fees removed`) : 'average', mk, 'No line yet')}
    ${row('ESPN', 'predictor', pr ? pr.home : null, espnNote)}
  </div><div class="legend"><span><i style="background:${col.away}"></i>${esc(g.away.name)}</span><span><i style="background:${col.home}"></i>${esc(g.home.name)}</span></div>`;
}
function betInner(g) {
  const m = g.model;
  if (!m || !g.market) return '';
  const rows = [], ours = [m.scores && m.scores.win, m.scores && m.scores.spread, m.scores && m.scores.total].filter(Boolean);
  const add = (market, side, x, label) => {
    if (!x) return;
    const isBest = ours.some(b => b.market === market && b.side === side && isPick(b));
    rows.push(`<tr class="${isBest ? 'best' : ''}"><td class="bet">${esc(label)}${isBest ? '<span class="tag">Our pick</span>' : ''}</td><td>${esc(fmtPrice(x.price))}</td><td class="r">${x.pFair != null ? pct(x.pFair) : '<span class="muted">–</span>'}</td><td class="r"><b>${pct(x.p)}</b></td></tr>`);
  };
  const H = g.home.abbr, A = g.away.abbr;
  if (m.bets.spread) {
    add('spread', 'away', m.bets.spread.away, `${A} ${fmtLine(m.bets.spread.away && m.bets.spread.away.line)}`);
    add('spread', 'home', m.bets.spread.home, `${H} ${fmtLine(m.bets.spread.home && m.bets.spread.home.line)}`);
  }
  if (m.bets.ml) {
    add('ml', 'away', m.bets.ml.away, `${A} to win`);
    add('ml', 'home', m.bets.ml.home, `${H} to win`);
  }
  if (m.bets.total && m.bets.total.over) {
    add('total', 'over', m.bets.total.over, `Over ${m.bets.total.line}`);
    add('total', 'under', m.bets.total.under, `Under ${m.bets.total.line}`);
  }
  const noTot = m.bets.total && m.bets.total.noModel ? `<p class="tbl-note">Total ${m.bets.total.line}: no model total for this game yet${g.league === 'ncaaf' ? ' (needs recent scoring)' : ''}.</p>` : '';
  return `<h4 class="fold-h">Chance each bet wins</h4><p class="fold-note">Sportsbook: what DraftKings’ price says, with its fee taken out. Overlay: our confidence.</p><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Bet</th><th>Price</th><th class="r">Sportsbook</th><th class="r">Overlay</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>${noTot}`;
}
function projInner(g) {
  const m = g.model;
  if (!m) return '';
  const p = m.proj, H = g.home.abbr, A = g.away.abbr, fav = p.margin >= 0 ? H : A;
  const hockey = LEAGUES[g.league].kind === 'hockey', unit = hockey ? 'goals' : 'pts', d = hockey ? 2 : 1;
  const by = (x, dd = d) => (x == null ? '<span class="muted">–</span>' : Math.abs(x) < 0.05 ? 'Even' : `${esc(x > 0 ? H : A)} +${fmtNum(Math.abs(x), dd)}`);
  const sr = (t, pts, isFav) => `<div class="ps-row${isFav ? ' fav' : ''}">${logo(t, 28)}<span class="ab">${esc(t.abbr)}</span><span class="nm">${esc(t.short || t.name)}</span><span class="pts">${pts != null ? fmtNum(pts) : '–'}</span></div>`;
  const score = p.homePts != null ? `<div class="pscore">${sr(g.away, p.awayPts, p.margin < 0)}${sr(g.home, p.homePts, p.margin >= 0)}</div>` : '';
  // the pieces, our number, DraftKings' and the blend of the two that the page shows
  const extra = { qb: p.qbs ? `${p.qbs.away.name || 'the backup'} at ${p.qbs.home.name || 'the backup'}` : '', goalie: p.starters ? `${p.starters.away.name} at ${p.starters.home.name}` : '', players: 'each player’s stats this season, for the minutes he’d play tonight',
    team: p.ours.players ? 'what the team’s results say beyond its players' : 'from this season’s results' };
  const pieces = p.pieces.filter(x => Math.abs(x.pts) >= 0.005 || ['team', 'players', 'qb'].includes(x.key));
  const dkM = !hockey && g.dk && g.dk.spread && Number.isFinite(g.dk.spread.home) ? -g.dk.spread.home : null, share = Math.round(100 * (1 - (p.price.share || 0)));
  const rows = pieces.map(x => `<tr><td class="bet">${esc(x.label)}${extra[x.key] ? `<small>${esc(extra[x.key])}</small>` : ''}</td><td class="r">${by(x.pts)}</td></tr>`).join('')
    + `<tr class="avg"><td class="bet">Our own number</td><td class="r"><b>${by(p.ours.margin)}</b></td></tr>`
    + (dkM != null ? `<tr><td class="bet">DraftKings’ line</td><td class="r">${by(dkM)}</td></tr>` : p.price.pHome != null ? `<tr><td class="bet">DraftKings’ price</td><td class="r">${esc(H)} ${pct(p.price.pHome)}</td></tr>` : '')
    + (p.price.share ? `<tr class="avg"><td class="bet">What we go with<small>${share}% ours, ${100 - share}% DraftKings’</small></td><td class="r"><b>${by(p.margin)}</b></td></tr>` : '');
  const others = p.parts.filter(q => q.key !== 'overlay' && (q.margin != null || q.total != null));
  const oth = others.length ? `<h4 class="fold-h">What others say<span class="muted"> · for comparison</span></h4><div class="tbl-wrap src-wrap"><table class="tbl tbl-s src-tbl"><thead><tr><th>Source</th><th class="r">Wins by</th><th class="r">Total</th></tr></thead><tbody>${others.map(q => `<tr><td class="bet">${esc(q.label)}</td><td class="r">${by(q.margin, 1)}</td><td class="r">${q.total != null ? fmtNum(q.total) : '<span class="muted">–</span>'}</td></tr>`).join('')}</tbody></table></div>` : '';
  const miss = missingSources(g), adj = p.adj.weather ? `<div class="adj"><div><span>Weather, on the total</span><span>${esc(signed(p.adj.weather))}</span></div></div>` : '';
  const S0 = sportModel(g.league), t = S0 && S0.tests, tested = t ? `Tested on ${t.all[1].toLocaleString()} past games ${t.since}: this way of picking had the winner ${recP([t.all[0], t.all[1] - t.all[0]])}% of the time.` : '';
  return `<h4 class="fold-h">Projected score<span class="muted"> · ${esc(m.model.label)} ${esc(m.model.version)}</span></h4>
    ${score}
    <div class="stats"${score ? '' : ' style="margin-top:0;padding-top:0;border-top:0"'}>
      <div><div class="k">Wins by</div><div class="v">${esc(fav)} ${fmtNum(Math.abs(p.margin))}<small> ${unit}</small></div></div>
      <div><div class="k">Total</div><div class="v">${p.total != null ? fmtNum(p.total) : '–'}</div></div>
      <div><div class="k">A fair spread</div><div class="v">${esc(H)} ${esc(fmtLine(p.fairSpreadHome))}</div></div>
      <div><div class="k">A fair price</div><div class="v">${esc(H)} ${esc(fmtPrice(p.fairMl.home))}</div></div>
    </div>
    <h4 class="fold-h">What our number is made of</h4><div class="tbl-wrap pieces"><table class="tbl tbl-s"><tbody>${rows}</tbody></table></div>${adj}
    ${tested ? `<p class="src-note">${esc(tested)}</p>` : ''}
    ${oth}${miss.length ? `<p class="src-note">${esc(`No ${miss.join(' or ')} numbers for this game.`)}</p>` : ''}`;
}
function weatherInner(g) {
  if (LEAGUES[g.league].kind !== 'football') return '';
  if (g.indoor === true) return `<div class="wxcard"><div class="wxi wx"><span class="dome">${WX.dome}</span></div><div><div class="t">Indoors</div><div class="d">Weather doesn’t factor into this one.</div></div></div>`;
  const w = g.wx;
  if (!w) {
    const s = S.summaries[gkey(g)];
    return `<p class="note">${s && s.status === 'loading' ? 'Loading forecast…' : 'Forecast not posted yet. It usually shows up a day or two before kickoff.'}</p>`;
  }
  const k = wxKind(w);
  const adjv = g.model ? g.model.proj.adj.weather : weatherAdjustment(w);
  return `<div class="wxcard"><div class="wxi wx"><span class="${k}">${WX[k]}</span></div><div><div class="t">${w.temp != null ? `${Math.round(w.temp)}°F` : esc(WX_LABEL[k])}</div><div class="d">${esc(w.text || WX_LABEL[k])}</div></div></div>
    <div class="wxstats">
      <div><div class="k">Wind gusts</div><div class="v">${w.gust != null ? `${Math.round(w.gust)} mph` : '–'}</div></div>
      <div><div class="k">Precip</div><div class="v">${w.precip != null ? `${Math.round(w.precip)}%` : '–'}</div></div>
      <div><div class="k">On the total</div><div class="v">${adjv ? `${signed(adjv)} pts` : 'None'}</div></div>
    </div>
    <p class="wx-effect">${adjv ? `At kickoff. Overlay takes <b class="num">${fmtNum(-adjv)} points</b> off the projected total for these conditions.` : 'At kickoff. Mild enough that Overlay doesn’t change the total.'}</p>`;
}
function injuryPanel(g) {
  return `<section class="panel o7"><h3 class="panel-title">Injuries<span class="right">what each one costs his team</span></h3>${injuryInner(g)}</section>`;
}
// 6.3: whether either team's list is the bowl one (injuries, opt-outs and transfers).
const bowlList = g => g.league === 'ncaaf' && ['away', 'home'].some(s => injuriesFor(g, s).some(i => i.snaps != null));
function injuryInner(g) {
  const L = LEAGUES[g.league];
  const s = S.summaries[gkey(g)];
  const col = side => {
    const t = g[side];
    const flagged = (g.inj && g.inj[side] && g.inj[side].flagged) || [];
    const all = injuriesFor(g, side);
    const rest = all.filter(i => statusWeight(i.status) > 0 && !flagged.some(f => f.name === i.name))
      .sort((a, b) => statusWeight(b.status) - statusWeight(a.status)).slice(0, Math.max(0, 6 - flagged.length));
    const cls = st => { const w = statusWeight(st); return w >= 1 ? 'out' : w >= 0.75 ? 'doubt' : 'q'; };
    const hockey = L.kind === 'hockey';
    const li = (i, imp) => `<li><span class="who">${esc(i.name)}<small>${esc(i.pos)}${i.note ? ` · ${esc(i.note)}` : ''}</small></span>${imp >= (hockey ? 0.01 : 0.05) ? `<span class="imp">−${fmtNum(imp, hockey ? 2 : 1)} ${hockey ? 'g' : 'pts'}</span>` : ''}<span class="st ${cls(i.status)}"><i></i>${esc(i.status)}</span></li>`;
    const items = [...flagged.map(f => li(f, f.pts)), ...rest.map(i => li(i, 0))].join('');
    const reported = !!(S.raw[g.league] && S.raw[g.league].inj);
    return `<div><h4>${logo(t, 20)}${esc(t.abbr)}</h4>${items ? `<ul>${items}</ul>` : `<p class="none">${all.length || reported ? 'No significant injuries.' : 'No injury report for this game.'}</p>`}</div>`;
  };
  const credit = g.league === 'nba' || g.league === 'nhl' ? ' Player numbers are from Sleeper (ESPN when Sleeper doesn’t have them).' : bowlList(g) ? ' The list is Covers’ for the bowls, updated daily.' : '';
  const loading = !(S.raw[g.league] && S.raw[g.league].inj) && s && s.status === 'loading';
  return loading ? '<div class="sk sk-line"></div><div class="sk sk-line" style="width:70%"></div>' : `<p class="fold-note">The number beside a player is what his absence costs his team in our number.${credit}</p><div class="inj">${col('away')}${col('home')}</div>`;
}
function formPanel(g) {
  const inner = formInner(g);
  return inner ? `<section class="panel o8"><h3 class="panel-title">Last five<span class="right">most recent first</span></h3>${inner}</section>` : '';
}
function formInner(g) {
  const s = S.summaries[gkey(g)];
  const d = s && s.data;
  if (!d || !d.last5) {
    if (s && s.status === 'loading') return `<div class="sk sk-line"></div><div class="sk sk-line" style="width:80%"></div>`;
    return '';
  }
  const row = side => {
    const t = g[side];
    const list = d.last5[t.id] || [];
    if (!list.length) return '';
    return `<div class="form-row"><span class="ab">${esc(t.abbr)}</span><div class="pills">${list.map(x => `<span class="fp ${esc((x.res || '').toUpperCase())}" title="${esc(`${x.atVs || ''} ${x.opp}`)}"><i></i>${esc(x.res || '')} ${x.for ?? '–'}-${x.against ?? '–'}<span class="muted">${esc(x.opp ? `${x.atVs === '@' ? '@' : 'v'} ${x.opp}` : '')}</span></span>`).join('')}</div></div>`;
  };
  const rows = row('away') + row('home');
  return rows ? `<p class="fold-note">Last five games, most recent first.</p><div class="form">${rows}</div>` : '';
}
function linesInner(g) {
  const mk = g.market;
  if (!mk) return '';
  const H = g.home.abbr, A = g.away.abbr, out = [];
  const bk = x => (x ? `<small> ${esc(x.book)}</small>` : '');
  if (mk.spread) {
    const a = mk.spread.away.best, h = mk.spread.home.best;
    if (a) out.push([`${A} spread`, `${fmtLine(a.point)} ${fmtPrice(a.price)}`, a]);
    if (h) out.push([`${H} spread`, `${fmtLine(h.point)} ${fmtPrice(h.price)}`, h]);
  }
  if (mk.ml) {
    if (mk.ml.away.best) out.push([`${A} moneyline`, fmtPrice(mk.ml.away.best.price), mk.ml.away.best]);
    if (mk.ml.home.best) out.push([`${H} moneyline`, fmtPrice(mk.ml.home.best.price), mk.ml.home.best]);
  }
  if (mk.total) {
    if (mk.total.over.best) out.push(['Over', `o${mk.total.over.best.point} ${fmtPrice(mk.total.over.best.price)}`, mk.total.over.best]);
    if (mk.total.under.best) out.push(['Under', `u${mk.total.under.best.point} ${fmtPrice(mk.total.under.best.price)}`, mk.total.under.best]);
  }
  const stale = mk.src !== 'live' && mk.ageMin > 45;
  const right = mk.src === 'live' ? `${mk.book || 'Sportsbook'} line` : `${mk.books} sportsbooks${mk.src === 'mixed' ? ` + ${mk.book || 'live line'}` : ''}${stale ? ` · ${agoText(mk.asOf)}` : ''}`;
  return out.length ? `<h4 class="fold-h">${stale ? 'Best prices' : 'Best prices right now'}<span class="muted"> · ${esc(right)}</span></h4><div class="lines">${out.map(([k, v, x]) => `<div><span>${esc(k)}</span><span>${esc(v)}${bk(x)}</span></div>`).join('')}</div>` : '';
}
function pastPanel(g) {
  const saved = [g.snap, g.snapS, g.snapT].map(x => x && x.best), lead = shownOf(saved[0], saved.slice(1));
  const list = saved.filter(b => b && b !== lead); if (lead) list.unshift(lead); // (the one the lists showed comes first)
  if (!list.length) return `<section class="panel o1"><h3 class="panel-title">Pregame pick</h3><p class="note">No pregame pick was saved for this game on this device.</p>${myBetsPast(g)}</section>`;
  const one = (b, big) => { const gr = g.state === 'post' ? gradePick(b, g.home.score, g.away.score) : null; return `<div class="thepick">${dial(b.conf, tierKey(b), big ? 92 : 56)}<div style="min-width:0"><div class="big">${esc(b.label)}</div><div class="sub"><span class="num"><b>${esc(fmtPrice(b.price))}</b></span>${gr ? gradeBadge(gr) : g.state === 'in' ? '<span class="muted">In progress</span>' : ''}</div></div></div>`; };
  return `<section class="panel o1"><h3 class="panel-title">${list.length > 1 ? 'Pregame picks' : 'Pregame pick'}</h3>${list.map((b, i) => one(b, i === 0)).join('')}${myBetsPast(g)}</section>`;
}

// =================================================================== menu (settings)
const ACCENTS = [['volt', 'Volt', '#c6f135'], ['sky', 'Sky', '#7ccfff'], ['pink', 'Pink', '#ff94c8'], ['tangerine', 'Tangerine', '#ffb25a']];
// 4.7: cbbdata (free): college basketball data for testing, connected once from Settings. The
// password goes to cbbdata through the worker; only the worker keeps the key cbbdata sends back.
const CBB = { status: null, loading: false, busy: false, msg: '', err: false, u: '', e: '' };
function cbbBox() {
  if (!CBB.status) return '<p class="menu-note">Checking…</p>';
  if (CBB.status.connected) return '<p class="menu-note"><span class="on">Connected.</span> Overlay can read Bart Torvik’s past ratings to test them.</p>';
  if (!CBB.status.kv) return '<p class="menu-note">Needs KV bound as CACHE first.</p>';
  return `<form class="cbb-form" autocomplete="on">
    <p class="menu-note">A free cbbdata account lets Overlay test Bart Torvik’s ratings on past games. Your password goes straight to cbbdata. Overlay only keeps the key cbbdata sends back.</p>
    <label class="tf"><span>Username</span><input name="username" autocomplete="username" required minlength="3" maxlength="40" value="${esc(CBB.u)}"></label>
    <label class="tf"><span>Email <small>leave blank if you already have an account</small></span><input name="email" type="email" autocomplete="email" value="${esc(CBB.e)}"></label>
    <label class="tf"><span>Password</span><input name="password" type="password" autocomplete="new-password" required minlength="6"></label>
    <div class="tf-acts"><button class="btn" type="submit"${CBB.busy ? ' disabled' : ''}>${CBB.busy ? 'Connecting…' : 'Connect cbbdata'}</button></div>
    ${CBB.msg ? `<p class="${CBB.err ? 'tf-err' : 'tf-hint'}" role="status">${esc(CBB.msg)}</p>` : ''}
  </form>`;
}
function paintCbb() { const box = document.querySelector('#cbb-box'); if (box) box.innerHTML = cbbBox(); }
function loadCbbStatus() {
  if (CBB.status || CBB.loading) return;
  CBB.loading = true;
  getJSON('/api/cbbdata/status', { fresh: true }).then(r => { CBB.status = r.data || { connected: false, kv: true }; })
    .catch(() => { CBB.status = { connected: false, kv: true }; })
    .finally(() => { CBB.loading = false; paintCbb(); });
}
async function submitCbb(form) {
  const f = new FormData(form);
  const body = { username: String(f.get('username') || '').trim(), email: String(f.get('email') || '').trim(), password: String(f.get('password') || '') };
  Object.assign(CBB, { busy: true, msg: '', err: false, u: body.username, e: body.email });
  paintCbb();
  let msg = '', err = true;
  try {
    const r = await fetch('/api/cbbdata/connect', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (j.ok) { CBB.status = { connected: true, kv: true }; err = false; }
    else if (j.error === 'created_no_key') { msg = 'Account made. cbbdata emails your key (check spam). Add it in Cloudflare as a secret named CBBDATA_KEY.'; err = false; }
    else if (j.error === 'login_failed') msg = 'cbbdata didn’t accept that. If the username is taken, try another; if it’s yours, check the password.';
    else if (j.error === 'bad_request') msg = 'Username: 3 to 40 letters or numbers. Password: 6 or more characters.';
    else msg = 'cbbdata isn’t answering right now. Try again later.';
  } catch { msg = 'Couldn’t reach Overlay. Try again.'; }
  Object.assign(CBB, { busy: false, msg, err });
  paintCbb();
}
function renderMenu() {
  const root = $('#menu-root');
  if (!S.menu) { root.hidden = true; root.innerHTML = ''; return; }
  const cfg = S.config || {};
  const theme = LS.get('ov:theme', 'system');
  const accent = LS.get('ov:accent', 'volt');
  const t = v => `<button data-act="theme" data-theme="${v}" aria-pressed="${theme === v}">${v[0].toUpperCase() + v.slice(1)}</button>`;
  const focused = root.contains(document.activeElement) ? document.activeElement : null;
  const refocus = focused ? [focused.dataset.act, focused.dataset.theme || focused.dataset.accent || focused.dataset.v || ''] : null;
  root.hidden = false;
  const keepCbb = root.querySelector('#cbb-box form.cbb-form'); // typed values survive a re-render
  root.innerHTML = `<div class="menu-backdrop" data-act="menu"></div><div class="menu" role="dialog" aria-label="Settings">
    <div class="blk"><h3>Appearance</h3><div class="seg" role="group" aria-label="Theme">${t('system')}${t('light')}${t('dark')}</div>
      <div class="swatches" role="group" aria-label="Highlighter colour">${ACCENTS.map(([k, n, c]) => `<button class="sw" data-act="accent" data-accent="${k}" aria-pressed="${accent === k}" aria-label="${n} highlighter" title="${n}" style="--sw:${c}"></button>`).join('')}</div></div>
    <div class="blk"><h3>Your unit</h3><p class="menu-note">What one unit is in dollars. Stakes and payouts across the site use it.</p><div class="seg" role="group" aria-label="Unit size">${UNIT_CHOICES.map(v => `<button data-act="unit" data-v="${v}" aria-pressed="${uUsd() === v}">${fmtUsd(v)}</button>`).join('')}</div></div>
    <div class="blk"><h3>Status</h3>
      <div class="row2"><span>Claude breakdowns</span><span class="${cfg.claude ? 'on' : ''}">${cfg.claude ? 'On' : 'Off — add ANTHROPIC_API_KEY'}</span></div>
      <div class="row2"><span>Odds caching</span><span class="${cfg.kv ? 'on' : ''}">${cfg.kv ? (cfg.oddsAuto ? 'On · paced to your credits' : `On · ${cfg.oddsTtlMin} min`) : 'Basic — bind KV as CACHE'}</span></div>
      <div class="row2"><span>Pick tracker</span><span class="${cfg.track ? 'on' : ''}">${cfg.track ? 'On · synced' : S.config ? 'Off — bind D1 as DB' : '–'}</span></div>
      <div class="row2"><span>Odds API credits left</span><span class="num">${S.odds.remaining != null ? S.odds.remaining.toLocaleString() : '–'}</span></div>
      <div class="row2"><span>Claude model</span><span>${esc(cfg.model ? claudeName(cfg.model) : '–')}</span></div>
    </div>
    <div class="blk"><h3>College basketball data</h3><div id="cbb-box">${cbbBox()}</div></div>
    <div class="blk"><h3>How picks work</h3>${howPicks()}</div>
    <div class="blk"><form method="post" action="/api/logout"><button class="btn btn-block" type="submit">Sign out</button></form></div>
  </div>`;
  if (keepCbb && !CBB.busy && CBB.status && !CBB.status.connected) { const box = root.querySelector('#cbb-box'); if (box) box.replaceChildren(keepCbb); }
  loadCbbStatus();
  if (refocus) { const el = root.querySelector(`[data-act="${refocus[0]}"][data-theme="${refocus[1]}"], [data-act="${refocus[0]}"][data-accent="${refocus[1]}"], [data-act="${refocus[0]}"][data-v="${refocus[1]}"]`); if (el) el.focus({ preventScroll: true }); }
}
// "How picks work" (Settings), in plain words (6.0): what the one number means, how often each sport's
// winners came through in tests, what each sport looks at, then spreads and totals, what picks pay, and
// when a pick counts. The records come from the sport models, so this stays right when one changes.
function howPicks() {
  const sms = LEAGUE_ORDER.map(k => [k, sportModel(k)]).filter(x => x[1]), nameOf = sm => sm.label.replace(/ model$/, ''), u = uUsd();
  const cell = r => (r ? `<b>${Math.round(100 * r[0] / r[1])}%</b><small>of ${r[1].toLocaleString()}</small>` : '<span class="muted">–</span>');
  const rows = sms.map(([, sm]) => `<tr><th scope="row">${esc(nameOf(sm))}</th><td>${cell(sm.tests.big)}</td><td>${cell(sm.tests.hi)}</td><td>${cell(sm.tests.all)}</td></tr>`).join('');
  const cb = sportModel('ncaab').line, nb = [84, 147], won = r => `<b>${Math.round(100 * r[0] / r[1])}%</b> of ${r[1].toLocaleString()}`;
  return `<p>Every pick has one number: our <b>confidence</b>, out of 100. It’s about how often a pick like it is right. 50 is a coin flip. 70 is right 7 times in 10.</p>
    <p class="how-ex"><b>Example</b> Rockets to win, 72. If we made 100 picks like that, we’d expect the Rockets’ side to win about 72 of them, and lose 28.</p>
    <p>Every game gets three: who wins, the spread and the total, all on the same scale. The lists show the one we’re surest of. Open a game to see all three.</p>
    <h4 class="how-h">How often we’re right about who wins</h4>
    <div class="how-tbl-wrap"><table class="how-tbl"><thead><tr><th scope="col"><span class="vh">Sport</span></th><th scope="col">Big games</th><th scope="col">Scored 60+</th><th scope="col">Every game</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="menu-note how-tbl-note">From past games, each one picked using only what was known before it. Hockey is the closest sport: even DraftKings’ favorites win only about 57%.</p>
    <h4 class="how-h">Each sport is picked its own way</h4>
    <ul class="how-list">${sms.map(([, sm]) => `<li><b>${esc(nameOf(sm))}</b> <span class="muted">${esc(cap1(sm.inputs.join(', ')))}.</span></li>`).join('')}</ul>
    <p>Then every sport’s number is mixed with DraftKings’ price: 60% ours, 40% theirs. The price knows things we don’t, and the mix was right more often than our number alone in every sport.</p>
    <h4 class="how-h">Big games always get a pick</h4>
    <p>Every NFL game, every bowl and playoff game, every game on national TV, and college games with ranked teams get a pick on who wins, even when it’s close. Other games are picks when we’re at 60 or more.</p>
    <h4 class="how-h">Spreads and totals</h4>
    <p>These are set so each side wins about half the time, so most scores sit near 50. We call one a pick at 55 or more. That has worked best early, in college basketball: against DraftKings’ first lines, spreads scored 55+ won ${won(cb.spread)} and totals ${won(cb.total)}. That’s with a spread under 25: in bigger mismatches our number hasn’t beaten the line, so we skip both. NBA totals won ${won(nb)}. By game time the line has caught up, so the scores fade toward 50. In football, only wind has beaten the total: with 12 mph or more at kickoff, college games stayed under ${won([729, 1316])}.</p>
    <h4 class="how-h">Being right isn’t the same as making money</h4>
    <p>Favorites win more often, but they pay less. At −250, ${fmtUsd(u)} wins only ${fmtUsd(payUsd(u, -250))}, so it has to be right 71% of the time just to break even. In our tests, betting the same amount on every winner we picked lost about 2 to 6 cents per dollar, close to DraftKings’ cut. Combos multiply that cut. So use the number to know who should win, and look at the price before you bet.</p>
    <h4 class="how-h">When a pick counts</h4>
    <p>Who wins is like a forecast: it changes with injuries, starters and lines until the game starts, and the last one counts. A spread or total is saved at the line where we first took it. The Tracker shows how often each confidence level has really come through.</p>`;
}
const PAGE_COLOR = { dark: '#0d0e10', light: '#f5f3ee' };
function syncThemeColor() {
  const t = document.documentElement.getAttribute('data-theme');
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    const own = /dark/.test(m.getAttribute('media') || '') ? 'dark' : 'light';
    m.setAttribute('content', PAGE_COLOR[t === 'dark' || t === 'light' ? t : own]);
  }
}
function setTheme(v) {
  LS.set('ov:theme', v);
  if (v === 'light' || v === 'dark') document.documentElement.setAttribute('data-theme', v);
  else document.documentElement.removeAttribute('data-theme');
  syncThemeColor();
  render();
}
function setAccent(v) {
  if (!ACCENTS.some(a => a[0] === v)) return;
  LS.set('ov:accent', v);
  if (v === 'volt') document.documentElement.removeAttribute('data-accent');
  else document.documentElement.setAttribute('data-accent', v);
  renderMenu();
}

// =================================================================== interactions
function setView(v) {
  if (!VIEWS.includes(v)) return;
  S.view = v; LS.set('ov:view', v);
  renderTabs(); renderMain();
  window.scrollTo(0, 0);
  if (v === 'top') heroAnalysis();
  if (v === 'track') trackGrade();
}
let lastFocus = null;
async function openSheet(key, { push = true } = {}) {
  const g = findGame(key);
  if (!g) return;
  lastFocus = document.activeElement;
  S.open = key;
  if (push) history.pushState({ sheet: key }, '', `#${encodeURIComponent(key)}`);
  renderSheet();
  if (g.state === 'pre') {
    const s = await loadSummary(g);
    if (S.open !== key) return;
    computeGame(g);
    renderSheet();
    if (s && s.status === 'ok') persist();
    if (FOLDS.has('claude')) loadAnalysis(g);
    trackSoon(4000);
  }
}
function closeSheet({ fromPop = false } = {}) {
  if (!S.open) return;
  const key = S.open;
  S.open = null;
  T.form = null;
  renderSheet();
  renderMain();
  if (!fromPop && history.state && history.state.sheet) history.back();
  const back = (lastFocus && document.contains(lastFocus) && lastFocus) || document.querySelector(`[data-act="open"][data-key="${CSS.escape(key)}"]`);
  if (back) back.focus({ preventScroll: true });
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'view') setView(el.dataset.view);
  else if (act === 'open') openSheet(el.dataset.key);
  else if (act === 'close') closeSheet();
  else if (act === 'refresh') loadAll({ fresh: true });
  else if (act === 'menu') { S.menu = !S.menu; renderMenu(); }
  else if (act === 'theme') setTheme(el.dataset.theme);
  else if (act === 'accent') setAccent(el.dataset.accent);
  else if (act === 'unit') { LS.set('ov:unit', Number(el.dataset.v) || 5); renderMenu(); renderMain(); renderSheet(); }
  else if (act === 'filter') { S.filter[el.dataset.league] = el.dataset.f; LS.set('ov:filter', S.filter); renderMain(); }
  else if (act === 'topfilter') { S.filter.picks = el.dataset.f; LS.set('ov:filter', S.filter); renderMain(); heroAnalysis(); }
  else if (act === 'analysis') loadAnalysis(findGame(S.open), { force: el.dataset.force === '1' });
  else if (act === 'trk-src') { T.src = el.dataset.v === 'mine' ? 'mine' : 'model'; LS.set('ov:trk:src', T.src); renderMain(); }
  else if (act === 'trk-days') { T.days = Number(el.dataset.v) || 0; LS.set('ov:trk:days', T.days); renderMain(); }
  else if (act === 'trk-set') { T.set = el.dataset.v === 'old' ? 'old' : 'cur'; LS.set('ov:trk:set', T.set); renderMain(); }
  else if (act === 'trk-retry') { delete T.stats[statKey()]; renderMain(); }
  else if (act === 'trk-open') openTrackForm(findGame(S.open));
  else if (act === 'trk-edit') openTrackForm(findGame(S.open), (T.mine.get(S.open) || []).find(b => b.id === el.dataset.id));
  else if (act === 'trk-cancel') { T.form = null; renderSheet(); const b = document.querySelector('.sheet [data-act="trk-open"]'); if (b) b.focus({ preventScroll: true }); }
  else if (act === 'trk-remove') removeBet(el.dataset.id);
  else if (act === 'trk-leg') settleLeg(el.dataset.id, Number(el.dataset.i), el.dataset.r);
});
// the Track-bet form keeps its values in T.form, so a re-render (say, when Claude's breakdown lands) loses nothing
document.addEventListener('input', e => {
  const el = e.target;
  if (!T.form || !el.closest || !el.closest('.trk-form') || !['line', 'price', 'units'].includes(el.name)) return;
  T.form[el.name] = el.value;
  if (T.form.err) { T.form.err = null; const er = el.closest('.trk-form').querySelector('.tf-err'); if (er) er.remove(); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (!T.form || !el.closest || !el.closest('.trk-form') || el.name !== 'bet') return;
  const g = findGame(T.form.key);
  const o = g && formOptions(g, T.form).find(x => x.key === el.value);
  if (!o) return;
  Object.assign(T.form, { bet: o.key, ...formDefaults(o), err: null });
  renderSheet();
});
document.addEventListener('submit', e => {
  if (e.target.matches && e.target.matches('.cbb-form')) { e.preventDefault(); submitCbb(e.target); return; }
  if (!e.target.matches || !e.target.matches('.trk-form')) return;
  e.preventDefault();
  submitTrackForm();
});
document.addEventListener('toggle', e => {
  if (!e.target.matches) return;
  if (e.target.matches('.trk-days')) T.daysOpen = e.target.open;
  else if (e.target.matches('.fold')) {
    const k = e.target.dataset.fold;
    if (e.target.open) FOLDS.add(k); else FOLDS.delete(k);
    LS.set('ov:folds', [...FOLDS]);
    const g = S.open && findGame(S.open);
    if (k === 'claude' && e.target.open && g && !S.analyses[gkey(g)]) loadAnalysis(g);
  }
  else if (e.target.matches('.trk-passes')) { const k = e.target.dataset.pk; if (e.target.open) T.passOpen.add(k); else T.passOpen.delete(k); }
}, true);
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (S.view === 'track') drawTrackChart(); }, 150); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (S.menu) { S.menu = false; renderMenu(); }
    else if (T.form && document.activeElement && document.activeElement.closest && document.activeElement.closest('.trk-form')) { T.form = null; renderSheet(); const b = document.querySelector('.sheet [data-act="trk-open"]'); if (b) b.focus({ preventScroll: true }); }
    else if (S.open) closeSheet();
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"][data-act]')) { e.preventDefault(); e.target.click(); }
});
// broken team logo → colored initials
document.addEventListener('error', e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.classList.contains('logo')) return;
  const span = document.createElement('span');
  span.className = 'logo-fb';
  span.setAttribute('style', `${img.getAttribute('style') || ''};background:${img.dataset.fbc || '#667'}`);
  span.textContent = img.dataset.fb || '?';
  img.replaceWith(span);
}, true);
window.addEventListener('popstate', () => {
  const k = location.hash ? decodeURIComponent(location.hash.slice(1)) : null;
  if (S.open && (!k || k !== S.open)) closeSheet({ fromPop: true });
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { clearTimeout(liveTimer); return; }
  if (!S.loading && S.updatedAt && Date.now() - S.updatedAt > 5 * 60e3) loadAll();
  else scheduleLive();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!document.documentElement.getAttribute('data-theme')) render(); });
setInterval(() => { if (document.visibilityState === 'visible' && !S.loading) renderHeader(); }, 30e3);

// =================================================================== boot
(async function boot() {
  pruneSnaps();
  LS.del('ov:slp:buzz'); // 5.4.3: the fantasy adds and drops are gone
  syncThemeColor();
  const had = hydrate();
  if (had) { S.hydrated = true; }
  render();
  S.configReady = getJSON('/api/config').then(r => {
    S.config = r.data; T.on = !!(r.data && r.data.track);
    renderMenu();
    if (S.view === 'track') { renderTabs(); renderMain(); }
    if (T.on && S.updatedAt && !S.loading) trackSoon(300);
  }).catch(() => { if (T.on == null) { T.on = true; if (S.view === 'track') renderMain(); } });
  await loadAll();
  const k = location.hash ? decodeURIComponent(location.hash.slice(1)) : null;
  if (k && findGame(k)) { history.replaceState({ sheet: k }, '', location.href); openSheet(k, { push: false }); }
})();
})();
