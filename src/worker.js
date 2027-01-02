// Overlay — private sports-pick site. One Cloudflare Worker serves the page, keeps your API
// keys on the server, proxies ESPN + The Odds API, and asks Claude for game breakdowns.
//
// Secrets (Workers → your worker → Settings → Variables and Secrets):
//   SITE_PASSWORD      the password you'll type to get in
//   ODDS_API_KEY       your The Odds API key
//   ANTHROPIC_API_KEY  your Claude API key (breakdowns are off without it)
// Optional: KV namespace bound as CACHE (saves Odds API credits; recommended)
//           D1 database bound as DB (the pick tracker: record, units and ROI)
//           CLAUDE_MODEL (default claude-sonnet-5-6), ODDS_TTL_MIN (default: paced to the credits left)
//
// Built file — edit src/ and rerun build.mjs rather than editing this by hand.

/*__ASSETS__*/

const VERSION = '6.5.3';
const DEFAULT_MODEL = 'claude-sonnet-5-6'; // writes the previews; the picks are our own formulas and use no Claude model
const PROMPT_VERSION = 'p13';

const LEAGUES = {
  nfl:   { espn: 'football/nfl',                       odds: 'americanfootball_nfl' },
  ncaaf: { espn: 'football/college-football',          odds: 'americanfootball_ncaaf', sb: '&groups=80&limit=300' },
  nba:   { espn: 'basketball/nba',                     odds: 'basketball_nba' },
  ncaab: { espn: 'basketball/mens-college-basketball', odds: 'basketball_ncaab', sb: '&groups=50&limit=400' },
  nhl:   { espn: 'hockey/nhl',                         odds: 'icehockey_nhl' },
};
const INJURY_LEAGUES = new Set(['nfl', 'nba', 'nhl']);
const PI_LEAGUES = new Set(['ncaaf', 'ncaab', 'nfl', 'nba']);
// Sportsbooks for the odds consensus. Ten books cost the same credits as one region, and Pinnacle,
// LowVig and BetOnline are the sharper prices the consensus leans on (see buildMarket).
const ODDS_BOOKS = 'pinnacle,draftkings,fanduel,betmgm,williamhill_us,betrivers,betonlineag,lowvig,bovada,mybookieag';

const COOKIE = 'ov_s';
const SESSION_DAYS = 30;

// ------------------------------------------------------------------ entry
export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch (err) {
      return json({ error: 'server', message: String((err && err.message) || err) }, 500);
    }
  },
};

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  // public, non-sensitive assets
  if (method === 'GET' || method === 'HEAD') {
    const pinned = url.searchParams.get('v') === ASSET_V; // fingerprinted links can be cached for good
    if (path === '/app.css') return asset(ASSETS.css, 'text/css; charset=utf-8', pinned);
    if (path === '/app.js') return asset(ASSETS.js, 'text/javascript; charset=utf-8', pinned);
    if (path === '/boot.js') return asset(ASSETS.boot, 'text/javascript; charset=utf-8', pinned);
    if (path === '/favicon.svg') return asset(ASSETS.favicon, 'image/svg+xml');
    if (path === '/manifest.webmanifest') return asset(ASSETS.manifest, 'application/manifest+json');
    if (path === '/icon-192.png') return png(ASSETS.icon192);
    if (path === '/icon-512.png') return png(ASSETS.icon512);
    if (path === '/apple-touch-icon.png' || path === '/apple-touch-icon-precomposed.png') return png(ASSETS.icon180);
    if (path === '/favicon.ico') return png(ASSETS.icon192);
    if (path === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain' } });
  }

  const missing = missingConfig(env);
  if (missing.length) {
    if (path.startsWith('/api/')) return json({ error: 'setup', missing }, 503);
    return page(setupPage(env));
  }

  if (path === '/api/login' && method === 'POST') return login(request, env);
  if (path === '/api/logout' && method === 'POST') return logout();

  const authed = await isAuthed(request, env);
  if (path === '/login') return authed ? redirect('/') : page(loginPage(url.searchParams.get('e')));
  if (!authed) {
    if (path.startsWith('/api/')) return json({ error: 'auth' }, 401);
    return page(loginPage(null));
  }

  if (path === '/' || path === '/index.html') return page(PAGE_HTML);

  if (path.startsWith('/api/')) {
    if (path === '/api/config') return json(configInfo(env));
    if (path === '/api/espn/scoreboard') return espnScoreboard(url, env);
    if (path === '/api/espn/standings') return espnStandings(url, env);
    if (path === '/api/espn/injuries') return espnInjuries(url, env);
    if (path === '/api/espn/powerindex') return espnPowerIndex(url, env);
    if (path === '/api/espn/teamstats') return espnTeamStats(url, env);
    if (path === '/api/espn/summary') return espnSummary(url, env);
    if (path === '/api/src/torvik') return torvikRatings(url, env);
    if (path === '/api/src/moneypuck') return moneypuckTeams(url, env);
    if (path === '/api/src/dratings') return dratingsPage(url, env);
    if (path === '/api/src/teamrankings') return teamrankingsRatings(url, env);
    if (path === '/api/src/nflverse') return nflverseTeamStats(url, env);
    if (path === '/api/src/covers') return coversInjuries(url, env);
    if (path === '/api/src/wind') return windForecast(url, env);
    if (path === '/api/src/cbbdata') return cbbdataData(url, env);
    if (path === '/api/src/sleeper') return sleeperData(url, env);
    if (path === '/api/cbbdata/status') return cbbdataStatus(env);
    if (path === '/api/cbbdata/connect' && method === 'POST') return cbbdataConnect(request, env);
    if (path === '/api/odds') return odds(url, env, ctx);
    if (path === '/api/analyze' && method === 'POST') return analyze(request, env, ctx);
    if (path.startsWith('/api/track/')) return track(request, url, env, ctx);
    return json({ error: 'not_found' }, 404);
  }
  return redirect('/');
}

function missingConfig(env) {
  const m = [];
  if (!env.SITE_PASSWORD) m.push('SITE_PASSWORD');
  if (!env.ODDS_API_KEY) m.push('ODDS_API_KEY');
  return m;
}
function configInfo(env) {
  return {
    version: VERSION,
    claude: !!env.ANTHROPIC_API_KEY,
    model: env.CLAUDE_MODEL || DEFAULT_MODEL,
    prompt: PROMPT_VERSION, // 5.4.1: a new prompt retires the write-ups saved in the browser
    kv: !!env.CACHE,
    oddsTtlMin: oddsTtlMin(env),
    oddsAuto: !env.ODDS_TTL_MIN,
    track: !!env.DB,
  };
}
const oddsTtlMin = env => Math.max(2, Math.min(1440, Number(env.ODDS_TTL_MIN) || 10));
// How long a league's odds snapshot is reused. With no explicit ODDS_TTL_MIN, the credits that
// are left are spread across the rest of the month (a league refresh costs 3; five leagues
// share the pool; a tenth is held back), so a small plan can't be drained by frequent visits.
function oddsTtlMs(env, rec) {
  const base = oddsTtlMin(env) * 60e3;
  if (env.ODDS_TTL_MIN) return base;
  const rem = rec && rec.remaining !== '' && rec.remaining != null ? Number(rec.remaining) : NaN;
  if (!Number.isFinite(rem)) return base;
  const now = Date.now(), d = new Date(now);
  const left = Math.max(3600e3, Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - now);
  const calls = Math.max(1, (rem * 0.9) / 3);
  const paced = Math.min(24 * 3600e3, Math.max(base, (left * 5) / calls));
  // Nothing on this league's board for more than a day (NFL midweek, college football early in the
  // week): hold the credits until about 30 hours before its next game.
  if (rec && rec.next && rec.t) { const hold = rec.next - 30 * 3600e3 - rec.t; if (hold > paced) return Math.min(hold, 60 * 3600e3); }
  return paced;
}
function nextStart(body, now = Date.now()) {
  let next = null;
  for (const m of body.matchAll(/"commence_time"\s*:\s*"([^"]+)"/g)) { const t = Date.parse(m[1]); if (t > now && (next == null || t < next)) next = t; }
  return next;
}
const base = (env, k, d) => (env[k] ? String(env[k]).replace(/\/+$/, '') : d);
const espnSite = env => base(env, 'ESPN_SITE_BASE', 'https://site.api.espn.com');
const espnWeb = env => base(env, 'ESPN_WEB_BASE', 'https://site.web.api.espn.com');
const torvikBase = env => base(env, 'TORVIK_BASE', 'https://barttorvik.com');
const moneypuckBase = env => base(env, 'MONEYPUCK_BASE', 'https://moneypuck.com');
const dratingsBase = env => base(env, 'DRATINGS_BASE', 'https://www.dratings.com');
const teamrankingsBase = env => base(env, 'TEAMRANKINGS_BASE', 'https://www.teamrankings.com');
const nflverseBase = env => base(env, 'NFLVERSE_BASE', 'https://github.com/nflverse/nflverse-data/releases/download');
const coversBase = env => base(env, 'COVERS_BASE', 'https://www.covers.com');
const windBase = env => base(env, 'WIND_BASE', 'https://api.open-meteo.com');
const cbbBase = env => base(env, 'CBBDATA_BASE', 'https://www.cbbdata.com');
const oddsBase = env => base(env, 'ODDS_BASE', 'https://api.the-odds-api.com');
const claudeBase = env => base(env, 'ANTHROPIC_BASE', 'https://api.anthropic.com');

// ------------------------------------------------------------------ responses
const SEC_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};
const CSP = "default-src 'self'; img-src 'self' data: https://a.espncdn.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self' https://site.web.api.espn.com; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SEC_HEADERS, ...extra },
  });
}
function page(html, status = 200, extra = {}) {
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': CSP, ...SEC_HEADERS, ...extra },
  });
}
function asset(body, type, pinned) {
  return new Response(body, { headers: { 'content-type': type, 'cache-control': pinned ? 'public, max-age=31536000, immutable' : 'public, max-age=300', ...SEC_HEADERS } });
}
const withV = html => html.replace(/(\/(?:app\.js|app\.css|boot\.js))"/g, `$1?v=${ASSET_V}"`);
const PAGE_HTML = withV(ASSETS.html);
function png(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
}
function redirect(to, extra = {}) {
  return new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', ...extra } });
}

// ------------------------------------------------------------------ auth
const enc = s => new TextEncoder().encode(s);
function b64url(buf) {
  let s = '';
  const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function sha256(s) { return new Uint8Array(await crypto.subtle.digest('SHA-256', enc(s))); }
async function sha256hex(s) { return [...(await sha256(s))].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function sessionKey(env) {
  const raw = await sha256('overlay-session-v1:' + env.SITE_PASSWORD);
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
function readCookie(request, name) {
  const h = request.headers.get('cookie') || '';
  for (const part of h.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return null;
}
async function isAuthed(request, env) {
  const tok = readCookie(request, COOKIE);
  if (!tok) return false;
  const [exp, sig] = tok.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  try {
    return await crypto.subtle.verify('HMAC', await sessionKey(env), b64urlBytes(sig), enc(exp));
  } catch { return false; }
}
async function login(request, env) {
  let pw = '';
  const type = request.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    try { pw = String((await request.json()).password || ''); } catch {}
  } else {
    const form = await request.formData();
    pw = String(form.get('password') || '');
  }
  const a = await sha256(pw), b = await sha256(env.SITE_PASSWORD);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  if (diff !== 0 || !pw) {
    await new Promise(r => setTimeout(r, 700));
    return redirect('/login?e=1');
  }
  const exp = String(Date.now() + SESSION_DAYS * 86400e3);
  const sig = b64url(await crypto.subtle.sign('HMAC', await sessionKey(env), enc(exp)));
  return redirect('/', {
    'set-cookie': `${COOKIE}=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`,
  });
}
function logout() {
  return redirect('/login', { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
}

// ------------------------------------------------------------------ upstream helpers
const mem = new Map(); // per-isolate cache: key -> {t, v}
function memGet(key, maxAgeMs) {
  const e = mem.get(key);
  if (!e) return null;
  if (Date.now() - e.t > maxAgeMs) { mem.delete(key); return null; }
  return e.v;
}
function memSet(key, v) {
  if (mem.size > 400) mem.delete(mem.keys().next().value);
  mem.set(key, { t: Date.now(), v });
}
async function upstream(u, init = {}, ms = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(u, {
      ...init,
      signal: ctrl.signal,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; OverlayDesk/2.0)', accept: 'application/json', ...(init.headers || {}) },
    });
  } finally { clearTimeout(timer); }
}
function leagueOf(url) {
  const lk = url.searchParams.get('league');
  return LEAGUES[lk] ? lk : null;
}
// Stream an upstream response straight through: no parsing, so almost no Worker CPU.
async function passthrough(u, maxAge, type = 'application/json; charset=utf-8', init = {}) {
  let r;
  try { r = await upstream(u, init); }
  catch { return json({ error: 'upstream_timeout' }, 504); }
  if (!r.ok) return json({ error: 'upstream', status: r.status }, 502);
  return new Response(r.body, {
    headers: { 'content-type': type, 'cache-control': `private, max-age=${maxAge}`, ...SEC_HEADERS },
  });
}

// ------------------------------------------------------------------ Sleeper (5.3)
// Sleeper's free player stats (no account or key): every player's season numbers with his injury
// status, one file a sport (kind=stats; the NFL's only for quarterbacks, backs and receivers). Streamed
// through unparsed, so the page's browser cache keeps it (6 hours). 6.0: kind=week is every player's line
// in every game of one week, which the NBA's lineups and the NFL's quarterbacks are built from.
const sleeperBase = env => base(env, 'SLEEPER_BASE', 'https://api.sleeper.com');
function sleeperData(url, env) {
  const sport = url.searchParams.get('sport'), kind = url.searchParams.get('kind');
  if (!['nfl', 'nba', 'nhl'].includes(sport)) return json({ error: 'bad_request' }, 400);
  const season = url.searchParams.get('season') || '';
  if (!/^20\d\d$/.test(season)) return json({ error: 'bad_request' }, 400);
  if (kind === 'week') { // 6.0: every player's line in every game of one week (the NFL's quarterbacks only)
    const wk = Number(url.searchParams.get('week'));
    if (!(Number.isInteger(wk) && wk >= 1 && wk <= 30)) return json({ error: 'bad_request' }, 400);
    return passthrough(`${sleeperBase(env)}/stats/${sport}/${season}/${wk}?season_type=regular${sport === 'nfl' ? '&position[]=QB' : ''}`, 1800);
  }
  if (kind !== 'stats') return json({ error: 'bad_request' }, 400);
  const pos = sport === 'nfl' ? '&position[]=QB&position[]=RB&position[]=WR&position[]=TE' : '';
  return passthrough(`${sleeperBase(env)}/stats/${sport}/${season}?season_type=regular${pos}`, 21600);
}

// ------------------------------------------------------------------ independent ratings
// Bart Torvik's T-Rank (adjusted efficiency and tempo for every D-I team) and MoneyPuck's team
// expected goals. Neither site sends CORS headers, so the page reads them through here; both
// change about once a day.
const BROWSER_INIT = { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', accept: '*/*' } };
function torvikRatings(url, env) {
  if (url.searchParams.get('kind') === 'archive') return torvikArchive(url, env);
  const season = url.searchParams.get('season') || '';
  if (!/^20\d\d$/.test(season)) return json({ error: 'bad_request' }, 400);
  // kind=sked: every game of the season with T-Rank's pregame line and the final, for backtests.
  const file = url.searchParams.get('kind') === 'sked' ? 'super_sked' : 'team_results';
  return passthrough(`${torvikBase(env)}/${season}_${file}.json`, 21600, 'application/json; charset=utf-8', BROWSER_INIT);
}
// 4.5: the hourly wind forecast at a football stadium for a game's day and the next (UTC hours), from
// Open-Meteo (free, no key, the source the wind rule was tested on). Forecasts update hourly.
function windForecast(url, env) {
  const lat = url.searchParams.get('lat') || '', lon = url.searchParams.get('lon') || '', date = url.searchParams.get('date') || '';
  const coord = /^-?\d{1,3}(\.\d{1,4})?$/;
  if (!coord.test(lat) || !coord.test(lon) || Math.abs(+lat) > 90 || Math.abs(+lon) > 180 || !/^20\d\d-\d\d-\d\d$/.test(date)) return json({ error: 'bad_request' }, 400);
  const t = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(t)) return json({ error: 'bad_request' }, 400);
  const end = new Date(t + 864e5).toISOString().slice(0, 10);
  return passthrough(`${windBase(env)}/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=wind_speed_10m,wind_gusts_10m&wind_speed_unit=mph&timezone=GMT&start_date=${date}&end_date=${end}`, 1800);
}
// 4.7: cbbdata (cbbdata.com), a free college basketball data service with Bart Torvik's ratings day
// by day, for backtests. One free account; the API key it hands back is kept in KV (or set as the
// CBBDATA_KEY secret) and never sent to the page. The password only passes through to cbbdata.
const CBB_KEY = 'cfg:cbbdata-key';
const CBB_PATHS = new Set(['torvik/ratings/archive', 'torvik/game/prediction', 'torvik/ratings']);
async function cbbKey(env) { return env.CBBDATA_KEY || (env.CACHE ? await env.CACHE.get(CBB_KEY) : null); }
async function cbbdataStatus(env) { return json({ connected: !!(await cbbKey(env)), kv: !!env.CACHE }); }
async function cbbdataConnect(request, env) {
  if (!env.CACHE) return json({ error: 'no_kv' }, 503);
  let b = {};
  try { b = await request.json(); } catch {}
  const username = String(b.username || '').trim(), email = String(b.email || '').trim(), password = String(b.password || '');
  if (!/^[\w.-]{3,40}$/.test(username) || password.length < 6 || password.length > 200 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return json({ error: 'bad_request' }, 400);
  const post = (p, body) => upstream(`${cbbBase(env)}/api/auth/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, 15000);
  let created = false;
  if (email) {
    try {
      const r = await post('register', { username, email, password, confirm_password: password });
      created = r.status === 201;
      if (r.status >= 500) return json({ error: 'upstream', status: r.status }, 502);
    } catch { return json({ error: 'upstream_timeout' }, 504); }
  }
  let key = null;
  try {
    const r = await post('login', { username, password });
    if (r.ok) { const j = await r.json(); const v = Array.isArray(j) ? j[0] : j && typeof j === 'object' ? Object.values(j)[0] : j; key = typeof v === 'string' ? v : null; }
  } catch {}
  if (!key || key.length < 8) return json({ error: created ? 'created_no_key' : 'login_failed' }, created ? 202 : 401);
  await env.CACHE.put(CBB_KEY, key);
  return json({ ok: true, created });
}
async function cbbdataData(url, env) {
  const p = url.searchParams.get('path') || '';
  if (!CBB_PATHS.has(p)) return json({ error: 'bad_request' }, 400);
  const key = await cbbKey(env);
  if (!key) return json({ error: 'not_connected' }, 409);
  const q = new URLSearchParams();
  for (const [k, v] of url.searchParams) if (k !== 'path' && k !== 'key' && /^[a-z_]{1,20}$/.test(k) && v.length <= 60) q.set(k, v);
  q.set('key', key);
  let r;
  try { r = await upstream(`${cbbBase(env)}/api/${p}?${q}`, { headers: { accept: '*/*' } }, 45000); }
  catch { return json({ error: 'upstream_timeout' }, 504); }
  if (!r.ok) return json({ error: 'upstream', status: r.status }, 502);
  return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'cache-control': 'private, max-age=3600', ...SEC_HEADERS } });
}
// 4.3: T-Rank as it stood on a past date (Torvik's "time machine", one gzipped team_results file a
// day), so backtests can use Torvik's ratings without hindsight. Past files never change.
async function torvikArchive(url, env) {
  const date = url.searchParams.get('date') || '';
  if (!/^20\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(date)) return json({ error: 'bad_request' }, 400);
  let r;
  try { r = await upstream(`${torvikBase(env)}/timemachine/team_results/${date}_team_results.json.gz`, BROWSER_INIT, 20000); }
  catch { return json({ error: 'upstream_timeout' }, 504); }
  if (!r.ok) return json({ error: 'upstream', status: r.status }, 502);
  const buf = new Uint8Array(await r.arrayBuffer());
  // Gzipped unless the server already decoded it (Content-Encoding: gzip).
  const body = buf[0] === 0x1f && buf[1] === 0x8b ? new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')) : buf;
  return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, max-age=2592000', ...SEC_HEADERS } });
}
// DRatings' game predictions (win chances and projected scores), TeamRankings' predictive
// ratings and nflverse's play-by-play team stats. The pages are sent as plain text so a browser
// never renders another site's HTML on this origin; the page parses them itself.
const DR_SLUG = { nfl: 'nfl-football-predictions', ncaaf: 'ncaa-football-predictions', nba: 'nba-basketball-predictions', nhl: 'nhl-hockey-predictions', ncaab: 'ncaa-basketball-predictions' };
const TR_PATH = { nfl: 'nfl', ncaaf: 'college-football', nba: 'nba', nhl: 'nhl', ncaab: 'ncaa-basketball' };
const HTML_INIT = { headers: { ...BROWSER_INIT.headers, accept: 'text/html,application/xhtml+xml' } };
function dratingsPage(url, env) {
  const lk = leagueOf(url), page = Number(url.searchParams.get('page') || 1);
  const done = url.searchParams.get('kind') === 'completed';
  if (!lk || !Number.isInteger(page) || page < 1 || page > (done ? 250 : 8)) return json({ error: 'bad_request' }, 400);
  const path = page === 1 ? `/predictor/${DR_SLUG[lk]}/` : `/predictor/${DR_SLUG[lk]}/${done ? 'completed' : 'upcoming'}/${page}`;
  return passthrough(`${dratingsBase(env)}${path}`, 1800, 'text/plain; charset=utf-8', HTML_INIT);
}
function teamrankingsRatings(url, env) {
  const lk = leagueOf(url);
  const date = url.searchParams.get('date') || '';
  if (!lk || (date && !/^20\d\d-\d\d-\d\d$/.test(date))) return json({ error: 'bad_request' }, 400);
  return passthrough(`${teamrankingsBase(env)}/${TR_PATH[lk]}/ranking/predictive-by-other${date ? `?date=${date}` : ''}`, date ? 86400 : 21600, 'text/plain; charset=utf-8', HTML_INIT);
}
function nflverseTeamStats(url, env) {
  const season = url.searchParams.get('season') || '', k = url.searchParams.get('kind');
  if (!/^20\d\d$/.test(season)) return json({ error: 'bad_request' }, 400);
  // 4.1: every player's share of his team's snaps, week by week (who starts, for injuries).
  if (k === 'snaps') return passthrough(`${nflverseBase(env)}/snap_counts/snap_counts_${season}.csv`, 21600, 'text/csv; charset=utf-8', BROWSER_INIT);
  const kind = k === 'reg' ? 'reg' : 'week';
  return passthrough(`${nflverseBase(env)}/stats_team/stats_team_${kind}_${season}.csv`, 43200, 'text/csv; charset=utf-8', BROWSER_INIT);
}
// 4.1: Covers' college injury reports (ESPN doesn't publish college injuries), parsed in the page.
function coversInjuries(url, env) {
  const lk = url.searchParams.get('league');
  const path = { ncaab: 'basketball/ncaab', ncaaf: 'football/ncaaf' }[lk];
  if (!path) return json({ error: 'bad_request' }, 400);
  // 6.3: their bowl tracker: who each bowl team won't have (injuries, opt-outs, transfers), updated daily
  if (url.searchParams.get('kind') === 'bowls') return lk === 'ncaaf' ? passthrough(`${coversBase(env)}/ncaaf/bowl-game-opt-out-tracker`, 900, 'text/html; charset=utf-8', BROWSER_INIT) : json({ error: 'bad_request' }, 400);
  return passthrough(`${coversBase(env)}/sport/${path}/injuries`, 1800, 'text/html; charset=utf-8', BROWSER_INIT);
}
function moneypuckTeams(url, env) {
  const season = url.searchParams.get('season') || '';
  if (!/^20\d\d$/.test(season)) return json({ error: 'bad_request' }, 400);
  return passthrough(`${moneypuckBase(env)}/moneypuck/playerData/seasonSummary/${season}/regular/teams.csv`, 21600, 'text/csv; charset=utf-8', BROWSER_INIT);
}

// ------------------------------------------------------------------ ESPN
function espnScoreboard(url, env) {
  const lk = leagueOf(url);
  const date = url.searchParams.get('date') || '';
  // 4.0.0: one whole football week (season=2026&week=10, regular season unless seasontype=3), for
  // Overlay's NFL ratings. A finished week never changes, so it's kept for a day.
  const week = Number(url.searchParams.get('week') || 0), season = url.searchParams.get('season') || '';
  if (week) {
    const st = url.searchParams.get('seasontype') === '3' ? 3 : 2;
    if (!['nfl', 'ncaaf'].includes(lk) || !Number.isInteger(week) || week < 1 || week > 25 || !/^20\d\d$/.test(season)) return json({ error: 'bad_request' }, 400);
    return passthrough(`${espnSite(env)}/apis/site/v2/sports/${LEAGUES[lk].espn}/scoreboard?dates=${season}&seasontype=${st}&week=${week}${LEAGUES[lk].sb || ''}`, url.searchParams.get('done') === '1' ? 86400 : 300);
  }
  if (!lk || !(/^\d{8}$/.test(date) || date === 'current')) return json({ error: 'bad_request' }, 400);
  const extra = url.searchParams.get('alt') === '1' ? '' : (LEAGUES[lk].sb || '');
  // date=current asks for ESPN's default board (the current week), which football keeps complete
  // even when a date query comes back empty.
  const q = `${date === 'current' ? '' : `dates=${date}`}${extra}`.replace(/^&/, '');
  return passthrough(`${espnSite(env)}/apis/site/v2/sports/${LEAGUES[lk].espn}/scoreboard${q ? `?${q}` : ''}`, 45);
}
function espnTeamStats(url, env) {
  const lk = leagueOf(url), page = Number(url.searchParams.get('page') || 1);
  if (!['ncaab', 'nba'].includes(lk) || !Number.isInteger(page) || page < 1 || page > 5) return json({ error: 'bad_request' }, 400);
  const sort = url.searchParams.get('order') === 'asc' ? '&sort=offensive.avgPoints:asc' : '';
  return passthrough(`${espnSite(env)}/apis/common/v3/sports/${LEAGUES[lk].espn}/statistics/byteam?limit=200&page=${page}${sort}`, 21600);
}
function espnStandings(url, env) {
  const lk = leagueOf(url);
  const season = url.searchParams.get('season');
  if (!lk || (season && !/^\d{4}$/.test(season))) return json({ error: 'bad_request' }, 400);
  return passthrough(`${espnSite(env)}/apis/v2/sports/${LEAGUES[lk].espn}/standings${season ? `?season=${season}` : ''}`, season ? 43200 : 900);
}
function espnInjuries(url, env) {
  const lk = leagueOf(url);
  if (!lk || !INJURY_LEAGUES.has(lk)) return json({ error: 'bad_request' }, 400);
  return passthrough(`${espnSite(env)}/apis/site/v2/sports/${LEAGUES[lk].espn}/injuries`, 600);
}
function espnPowerIndex(url, env) {
  const lk = leagueOf(url);
  const season = url.searchParams.get('season') || '';
  if (!lk || !PI_LEAGUES.has(lk) || !/^\d{4}$/.test(season)) return json({ error: 'bad_request' }, 400);
  return passthrough(`${espnWeb(env)}/apis/fitt/v3/sports/${LEAGUES[lk].espn}/powerindex?season=${season}&limit=1000`, 3600);
}
async function espnSummary(url, env) {
  const lk = leagueOf(url);
  const ev = url.searchParams.get('event') || '';
  if (!lk || !/^\d{1,12}$/.test(ev)) return json({ error: 'bad_request' }, 400);
  const key = `sum:${lk}:${ev}`;
  const hit = memGet(key, 5 * 60e3);
  if (hit) return json(hit, 200, { 'cache-control': 'private, max-age=300' });
  let r;
  try { r = await upstream(`${espnSite(env)}/apis/site/v2/sports/${LEAGUES[lk].espn}/summary?event=${ev}`); }
  catch { return json({ error: 'upstream_timeout' }, 504); }
  if (!r.ok) return json({ error: 'upstream', status: r.status }, 502);
  const out = compactSummary(await r.json());
  memSet(key, out);
  return json(out, 200, { 'cache-control': 'private, max-age=300' });
}
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };
function compactSummary(j) {
  const p = j.predictor;
  const predictor = p && p.homeTeam && p.awayTeam && num(p.homeTeam.gameProjection) != null
    ? { homeId: String(p.homeTeam.id ?? ''), awayId: String(p.awayTeam.id ?? ''), home: num(p.homeTeam.gameProjection), away: num(p.awayTeam.gameProjection) }
    : null;
  const w = j.gameInfo && j.gameInfo.weather;
  const weather = w ? {
    temp: num(w.temperature), hi: num(w.highTemperature), lo: num(w.lowTemperature), gust: num(w.gust),
    precip: num(w.precipitation), cond: w.conditionId != null ? String(w.conditionId) : null, text: w.displayValue || null,
  } : null;
  const last5 = {};
  for (const t of j.lastFiveGames || []) {
    const id = String((t.team && t.team.id) || '');
    if (!id) continue;
    last5[id] = (t.events || []).map(e => {
      const home = String(e.homeTeamId) === id;
      const hs = num(e.homeTeamScore), as = num(e.awayTeamScore);
      return {
        res: e.gameResult || null, for: home ? hs : as, against: home ? as : hs,
        opp: (e.opponent && (e.opponent.abbreviation || e.opponent.displayName)) || '', atVs: e.atVs || '', date: e.gameDate || null,
      };
    }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 5);
  }
  const injuries = {};
  for (const t of j.injuries || []) {
    const id = String((t.team && t.team.id) || '');
    if (!id) continue;
    injuries[id] = (t.injuries || []).map(i => ({
      name: (i.athlete && i.athlete.displayName) || '',
      pos: (i.athlete && i.athlete.position && i.athlete.position.abbreviation) || '',
      status: i.status || (i.type && i.type.description) || '',
      detail: (i.details && (i.details.type || i.details.detail)) || i.shortComment || '',
    })).filter(i => i.name).slice(0, 14);
  }
  return { predictor, weather, last5, injuries };
}

// ------------------------------------------------------------------ The Odds API (cached)
async function odds(url, env, ctx) {
  const lk = leagueOf(url);
  if (!lk) return json({ error: 'bad_request' }, 400);
  const fresh = url.searchParams.get('fresh') === '1';
  const key = `odds:v1:${lk}`;

  let rec = memGet(key, 72 * 3600e3);
  if ((!rec || Date.now() - rec.t > 5 * 60e3) && env.CACHE) {
    try {
      const got = await env.CACHE.getWithMetadata(key, 'text');
      if (got && got.value && got.metadata && (!rec || got.metadata.t > rec.t)) { rec = { body: got.value, ...got.metadata }; memSet(key, rec); }
    } catch {}
  }
  const ttl = oddsTtlMs(env, rec);
  const held = !!(rec && rec.next && rec.next - Date.now() > 30 * 3600e3);
  const maxAge = fresh && !held ? Math.min(ttl, Math.max(2 * 60e3, ttl / 4)) : ttl;
  if (rec && Date.now() - rec.t < maxAge) return oddsResponse(rec, 'hit');
  // Nearly out of credits: keep serving what we have instead of spending the last few.
  if (rec && rec.remaining !== '' && rec.remaining != null && Number(rec.remaining) < 6) return oddsResponse(rec, 'stale', 'Odds API credits are nearly used up');

  const u = `${oddsBase(env)}/v4/sports/${LEAGUES[lk].odds}/odds/?bookmakers=${ODDS_BOOKS}&markets=h2h,spreads,totals&oddsFormat=american&dateFormat=iso&apiKey=${encodeURIComponent(env.ODDS_API_KEY)}`;
  let r;
  try { r = await upstream(u, {}, 15000); }
  catch { return rec ? oddsResponse(rec, 'stale') : json({ error: 'upstream_timeout' }, 504); }
  if (!r.ok) {
    let message = '';
    try { message = (await r.text()).slice(0, 300); } catch {}
    if (rec) return oddsResponse(rec, 'stale', message);
    return json({ error: 'odds_api', status: r.status, message }, r.status === 401 || r.status === 429 ? r.status : 502);
  }
  const body = await r.text();
  rec = { body, t: Date.now(), remaining: r.headers.get('x-requests-remaining') || '', used: r.headers.get('x-requests-used') || '', next: nextStart(body) };
  memSet(key, rec);
  if (env.CACHE) {
    ctx.waitUntil(env.CACHE.put(key, body, { metadata: { t: rec.t, remaining: rec.remaining, used: rec.used, next: rec.next }, expirationTtl: 259200 }).catch(() => {}));
  }
  return oddsResponse(rec, 'miss');
}
function oddsResponse(rec, state, note) {
  return new Response(rec.body, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, max-age=60',
      'x-odds-remaining': String(rec.remaining ?? ''),
      'x-odds-used': String(rec.used ?? ''),
      'x-odds-age': String(Math.max(0, Math.round((Date.now() - rec.t) / 1000))),
      'x-odds-cache': state,
      ...(note ? { 'x-odds-note': note.replace(/[^\x20-\x7e]/g, ' ').slice(0, 200) } : {}),
      ...SEC_HEADERS,
    },
  });
}

// ------------------------------------------------------------------ Claude breakdowns (cached)
// 5.4 (p9-p13): a preview for someone about to watch the game. The page around it already shows every
// number, so the write-up tells the story in plain words: how the game should go, who to watch, what
// to look for, and what has to happen for the pick. Players come only from the packet (current data).
const SYSTEM_PROMPT = [
  "You write the short game previews on Overlay, a private sports-picks site, for a fan who is about to watch the game. The page around your preview already shows every number (win chances, ratings, records, injuries and what they cost), so your job is what the numbers can't show: how this game should look on TV, told in plain everyday words, like a friend on the couch who follows both teams.",
  "You get one game as JSON: who Overlay picks to win (pick.sure says how sure it is: very, fairly, a little, or close to a coin flip) and why, Overlay's projected score, each team's key players (keyPlayers: season leaders or top scorers from current data, and the starting goalies in hockey), tonight's quarterbacks in the NFL, injuries, recent results, weather, pace and ESPN's predictor.",
  'Rules:',
  '- Use only the data given. Name only players who appear in it (keyPlayers, quarterbacks, injuries); rosters change, and the data is current. Never invent stats, injuries, streaks, matchups, quotes or news.',
  "- keyPlayers says what each team's list is (who): in the NBA and NHL, the top scorers who aren't ruled out, so a missing star won't be on it and the top name isn't always the team's leading scorer; elsewhere, the team's season leaders. Describe players by what the data says, never as tonight's starter unless the data says so. A player listed out in injuries won't play; say what his absence changes.",
  "- The pick is fixed. Show how it happens in the game, in your own words (\"means\" is a guide, not a phrase to copy): \"Houston wins, and it shouldn't be close\", \"Clemson wins, but Le Moyne hangs around\", \"neither offense gets going\". Don't overrule it.",
  "- Match how sure pick.sure is. Close to a coin flip: say it could go either way, then what might tip it. A little: they should win, but it's close. Very: say so plainly.",
  '- If secondPick is given (a margin or a combined score), mention it in one short clause at most, in game terms.',
  '- Talk like a fan, not an analyst: short sentences, everyday words, the teams\' short names. No jargon: no efficiency, possessions, metrics, ratings, projections, models, sample sizes, regression, variance, "expected", "per 100", EPA, DVOA or xG. Say fast or slow, not pace numbers.',
  "- Go light on numbers: three at most in the whole preview, and only ones a viewer cares about (a star's points a game, a final score). No percentages, no records of past picks, nothing about testing, sources or how Overlay works.",
  '- No betting language at all: no odds, prices, lines, spreads, juice, edge, value, units, sportsbooks, "the market", "the number", "ATS", "bet", "play", "lay", "fade", "lock", "cover", "hammer", "sharp", "the over" or "the under".',
  '- No disclaimers, no hedging filler.',
  'Keep it short: the whole preview under 140 words.',
].join('\n');
// 6.5.3: the shape the preview comes back in (structured outputs).
const SHAPE = {
  type: 'object',
  properties: {
    headline: { type: 'string', description: 'One plain line, the way a fan would sum up the game before it starts (for example "The Rockets should take over early" or "Expect a grind in the snow"), max 70 characters. No betting language.' },
    summary: { type: 'string', description: "2-3 short sentences on how the game should go: who has the upper hand, what it will look like, and what has to happen for the pick, in game terms. Plain words, one number at most." },
    factors: { type: 'array', items: { type: 'string' }, description: "What to watch: 2-3 things a viewer can see during the game. Each is ONE short sentence (under 100 characters) naming a player from the data or a team's strength, one number at most." },
    weather: { type: 'string', description: "Only if wind, rain, snow, heat or cold will change how the game looks: one plain sentence on what you'll see (for example \"wind makes the deep ball and long kicks hard\"). Otherwise an empty string; the page already shows the forecast." },
    risk: { type: 'string', description: 'What could flip it: the one thing a viewer would notice early that means the pick is in trouble, one plain sentence.' },
  },
  required: ['headline', 'summary', 'factors', 'weather', 'risk'],
  additionalProperties: false,
};

// 5.4.2: long text is cut at the end of a sentence (or else at a word, with an ellipsis), never mid-word.
// "St.", "Jr." and initials don't end a sentence.
const NOT_END = /(?:^|[\s.(])(?:St|Jr|Sr|Mr|Dr|Mt|Ft|vs|No|[A-Z])\.$/;
function tidy(s, n) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const head = t.slice(0, n + 1);
  let end = -1;
  for (const m of head.matchAll(/[.!?](?=\s)/g)) if (m.index < n && !NOT_END.test(head.slice(0, m.index + 1))) end = m.index;
  if (end >= n * 0.4) return head.slice(0, end + 1);
  const cut = t.slice(0, n - 1), sp = cut.lastIndexOf(' ');
  return (sp > n * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,;:(\u2013\u2014-]+$/, '') + '\u2026';
}
// 5.4.2: the weather line only when the weather changes how the game looks (the page header shows the
// forecast anyway): gusts of 15+ mph, a 40%+ chance of rain or snow, freezing or 90-degree heat, rain,
// storms, snow, fog or wind in the forecast, or a pick made for the wind.
function weatherMatters(packet) {
  const w = packet && packet.weather;
  if (!w || typeof w !== 'object') return false;
  const n = k => (w[k] == null || w[k] === '' ? NaN : Number(w[k]));
  return n('windGustMph') >= 15 || n('precipChancePct') >= 40 || n('tempF') <= 32 || n('tempF') >= 90
    || /rain|storm|snow|fog|wind/i.test(String(w.conditions || '')) || /wind/i.test(JSON.stringify(packet.pick || {}));
}

async function analyze(request, env, ctx) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'no_claude_key' }, 503);
  const text = await request.text();
  if (text.length > 24000) return json({ error: 'too_large' }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: 'bad_json' }, 400); }
  const packet = body && body.packet;
  if (!packet || typeof packet !== 'object') return json({ error: 'bad_request' }, 400);
  const model = env.CLAUDE_MODEL || DEFAULT_MODEL;
  const cacheKey = 'ana:v1:' + (await sha256hex(`${PROMPT_VERSION}|${model}|${String(body.key || JSON.stringify(packet))}`));
  const force = body.force === true;

  if (!force) {
    const hit = memGet(cacheKey, 72 * 3600e3);
    if (hit) return json({ ...hit, cached: true });
    if (env.CACHE) {
      try {
        const kv = await env.CACHE.get(cacheKey, 'json');
        if (kv) { memSet(cacheKey, kv); return json({ ...kv, cached: true }); }
      } catch {}
    }
  }

  const userMsg = 'Game data (JSON):\n' + JSON.stringify(packet);
  // 6.5.3: Claude models since 5.5 think before they write and refuse a forced tool call, so the shape is asked
  // for with structured outputs. Low effort keeps the thinking short (it's billed as output); maxTokens is a
  // ceiling with room for it, not a target. A model that won't take that is asked for the same fields in plain
  // text. No sampling knobs: newer models refuse them.
  const attempt = async ({ shape = true, maxTokens = 4000 } = {}) => {
    const payload = { model, max_tokens: maxTokens, system: SYSTEM_PROMPT, messages: [{ role: 'user', content: userMsg }] };
    if (shape) payload.output_config = { effort: 'low', format: { type: 'json_schema', schema: SHAPE } };
    else payload.messages[0].content += '\n\nReply with only a JSON object (no markdown) with these keys:\n'
      + Object.entries(SHAPE.properties).map(([k, v]) => `- ${k}${v.type === 'array' ? ' (an array)' : ''}: ${v.description}`).join('\n');
    return upstream(`${claudeBase(env)}/v1/messages`, {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    }, 50000);
  };

  const tried = [];
  // Out of API credits (they're separate from a Claude plan): say so, and don't ask twice.
  const broke = t => /credit balance is too low/i.test(t);
  let res, errText = '', shape = true;
  try {
    res = await attempt();
    if (res.status === 400) {
      tried.push({ mode: 'shape', status: 400, error: (await res.text()).slice(0, 300) });
      if (broke(tried[0].error)) return json({ error: 'claude_credits' }, 402);
      shape = false;
      res = await attempt({ shape });
      if (res.status === 400) tried.push({ mode: 'text', status: 400, error: (await res.text()).slice(0, 300) });
    }
  } catch {
    return json({ error: 'claude_timeout' }, 504);
  }
  if (!res.ok) {
    if (!tried.length) { try { errText = (await res.text()).slice(0, 400); } catch {} } else errText = tried[tried.length - 1].error;
    if (broke(errText)) return json({ error: 'claude_credits' }, 402);
    return json({ error: 'claude', status: res.status, message: errText, tried }, res.status === 401 ? 401 : 502);
  }
  let j = await res.json();
  let out = parseBreakdown(j);
  // Cut off mid-answer (or out of shape): ask once more, with more room (or in plain text), before giving up.
  if ((!out || !out.headline) && ['max_tokens', 'schema_enforcement_failed'].includes(j.stop_reason)) {
    try { const r2 = await attempt({ shape: shape && j.stop_reason === 'max_tokens', maxTokens: 8000 }); if (r2.ok) { j = await r2.json(); out = parseBreakdown(j) || out; } } catch {}
  }
  if (!out || !(out.headline || out.summary)) return json({ error: 'claude_parse', message: 'Claude answered in a shape the site could not read', stop: j.stop_reason, tried }, 502);
  const rec = {
    headline: tidy(out.headline, 120),
    summary: tidy(out.summary, 900),
    factors: (Array.isArray(out.factors) ? out.factors : []).map(f => tidy(f, 200)).filter(Boolean).slice(0, 4),
    weather: weatherMatters(packet) ? tidy(out.weather, 220) : '', // 5.4.1: nothing to say indoors; 5.4.2: or in mild weather
    risk: tidy(out.risk, 240),
    model, at: Date.now(),
  };
  memSet(cacheKey, rec);
  if (env.CACHE) ctx.waitUntil(env.CACHE.put(cacheKey, JSON.stringify(rec), { expirationTtl: 3 * 86400 }).catch(() => {}));
  return json(body.debug === true ? { ...rec, debug: { mode: shape ? 'shape' : 'text', stop: j.stop_reason, usage: j.usage, tried } } : rec);
}
// JSON in the last text block is the normal path; the rest copes with tool calls, code fences
// and JSON that was cut off before it closed.
function parseBreakdown(j) {
  const blocks = (j && j.content) || [];
  const tool = blocks.find(b => b.type === 'tool_use');
  if (tool && tool.input && typeof tool.input === 'object' && (tool.input.headline || tool.input.summary)) return tool.input;
  const t = blocks.filter(b => b.type === 'text').map(b => b.text).join('\n').replace(/```(?:json)?/gi, '');
  const m = t.match(/\{[\s\S]*\}/);
  if (m) { try { const o = JSON.parse(m[0]); if (o && typeof o === 'object' && (o.headline || o.summary)) return o; } catch {} }
  const str = k => { const mm = t.match(new RegExp('"' + k + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"')); if (!mm) return ''; try { return JSON.parse('"' + mm[1] + '"'); } catch { return mm[1]; } };
  const headline = str('headline'), summary = str('summary');
  if (!headline && !summary) return t.trim() && !t.trim().startsWith('{') ? { headline: '', summary: t.trim().slice(0, 900), factors: [], weather: '', risk: '' } : null;
  const fm = t.match(/"factors"\s*:\s*\[([\s\S]*?)(?:\]|$)/);
  const factors = fm ? [...fm[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(x => { try { return JSON.parse('"' + x[1] + '"'); } catch { return x[1]; } }) : [];
  return { headline, summary, factors, weather: str('weather'), risk: str('risk') };
}

// ------------------------------------------------------------------ pick tracker (D1, optional)
// One table holds every Overlay pick (src 'model') and every bet you track (src 'mine'). The
// page sends picks while it shows them and final scores once games end — nothing runs on a
// schedule. 4.0.0: a model pick is locked the first time it's sent, at that line and price, and
// graded there; it is never withdrawn or changed, except that a newer model version's first pick
// replaces an older version's before the game. Until the game starts the page also sends
// DraftKings' current lines, and the final ones when it grades, so each pick keeps the closing
// line beside the one it was locked at (did the line move toward the pick?).
// Passes (from before 4.0.0) were logged at 0u: a record of their own, never units or ROI.
// 6.0: 'win' (who wins; follows the news until the game starts) and 'line' (a spread or total, kept at the
// line it was first sent with), one unit each. The star levels are from before it.
const TIER_UNITS = { win: 1, line: 1, strong: 2, solid: 1, lean: 0.5, pass: 0 };
const T_SIDES = { ml: ['home', 'away'], spread: ['home', 'away'], total: ['over', 'under'] };
const TRACK_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS picks (
    id TEXT PRIMARY KEY, src TEXT NOT NULL, league TEXT NOT NULL, event_id TEXT NOT NULL,
    start_ts INTEGER NOT NULL, slate TEXT NOT NULL, home TEXT NOT NULL, away TEXT NOT NULL,
    home_name TEXT, away_name TEXT, market TEXT NOT NULL, side TEXT NOT NULL, line REAL,
    price INTEGER NOT NULL, label TEXT NOT NULL, conf INTEGER, tier TEXT, units REAL NOT NULL,
    model_p REAL, edge REAL, active INTEGER NOT NULL DEFAULT 1, asof_ts INTEGER NOT NULL,
    created_ts INTEGER NOT NULL, result TEXT, home_score INTEGER, away_score INTEGER,
    net REAL, graded_ts INTEGER, legs TEXT)`,
  'CREATE INDEX IF NOT EXISTS picks_src_start ON picks (src, start_ts)',
  'CREATE INDEX IF NOT EXISTS picks_open ON picks (result, start_ts)',
];
// Set once the schema exists in this isolate. A flag, not a shared promise: Workers can't hand a
// promise from one request to another, and a cancelled first request would leave it stuck forever.
let trackSchemaOk = false;
async function trackDb(env) {
  if (!trackSchemaOk) {
    await env.DB.batch(TRACK_SCHEMA.map(s => env.DB.prepare(s)));
    // Combos (2.4.0) keep their picks in a legs column; older tables get it here. Once it exists
    // this throws "duplicate column", which is fine.
    try { await env.DB.prepare('ALTER TABLE picks ADD COLUMN legs TEXT').run(); } catch {}
    // 3.0.0: the sport model and version behind each of Overlay's picks ("nba 1.0").
    try { await env.DB.prepare('ALTER TABLE picks ADD COLUMN model_v TEXT').run(); } catch {}
    // 4.0.0: the closing line and price beside the locked ones, and why the pick was made.
    for (const c of ['close_line REAL', 'close_price INTEGER', 'close_ts INTEGER', 'why TEXT']) {
      try { await env.DB.prepare(`ALTER TABLE picks ADD COLUMN ${c}`).run(); } catch {}
    }
    trackSchemaOk = true;
  }
  return env.DB;
}
async function readJSON(request, max) {
  if (!/application\/json/i.test(request.headers.get('content-type') || '')) return null;
  const text = await request.text();
  if (text.length > max) return null;
  try { return JSON.parse(text); } catch { return null; }
}
const clipS = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const numOr = (v, d = null) => (v == null || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
const r4 = x => (x == null ? null : Math.round(x * 1e4) / 1e4);
function cleanPick(p, src) {
  if (!p || typeof p !== 'object') return null;
  const league = String(p.league || ''), event = String(p.event || ''), market = String(p.market || ''), side = String(p.side || '');
  if (!LEAGUES[league] || !/^\d{1,16}$/.test(event) || !T_SIDES[market] || !T_SIDES[market].includes(side)) return null;
  const start = numOr(p.start), price = numOr(p.price), asof = numOr(p.asof);
  if (start == null || start < 1.5e12 || start > 4e12 || asof == null || asof < 1.5e12) return null;
  if (price == null || Math.abs(price) < 100 || Math.abs(price) > 50000) return null;
  let line = numOr(p.line);
  if (market === 'ml') line = null;
  else if (line == null || Math.abs(line) > 400 || (market === 'total' && line <= 0)) return null;
  const slate = String(p.slate || '');
  if (!/^\d{8}$/.test(slate)) return null;
  const tier = ['win', 'line', 'strong', 'solid', 'lean', 'pass'].includes(p.tier) ? p.tier : null;
  let units;
  if (src === 'model') { units = TIER_UNITS[tier]; if (units == null || (tier === 'pass' && !(numOr(p.edge) > 0))) return null; }
  else if (src === 'call') units = 1; // 5.0: Overlay's call on a big game, counted at one unit
  else { units = numOr(p.units, TIER_UNITS[tier] || 1); if (!(units > 0 && units <= 100)) return null; }
  const conf = numOr(p.conf);
  return {
    // A game can have three of Overlay's picks: who wins (m:<league>:<event>), the spread (…:spread, 6.0) and
    // the total (…:total). Before 6.0 a spread pick had the plain id.
    id: src === 'model' ? `m:${league}:${event}${market === 'total' ? ':total' : market === 'spread' && tier === 'line' ? ':spread' : ''}` : src === 'call' ? `c:${league}:${event}` : `u:${league}:${event}:${market}:${side}`,
    league, event, start: Math.round(start), slate,
    home: clipS(p.home, 12) || 'HOME', away: clipS(p.away, 12) || 'AWAY',
    homeName: clipS(p.homeName, 60), awayName: clipS(p.awayName, 60),
    market, side, line, price: Math.round(price), label: clipS(p.label, 40) || `${side} ${market}`,
    conf: conf == null ? null : Math.max(0, Math.min(99, Math.round(conf))), tier,
    units: Math.round(units * 100) / 100, p: r4(numOr(p.p)), edge: r4(numOr(p.edge)), asof: Math.round(asof),
    mv: /^[a-z]{2,6} \d{1,2}\.\d{1,2}$/.test(String(p.mv || '')) ? String(p.mv) : null,
    why: src === 'model' || src === 'call' ? clipS(p.why, 320) || null : null,
  };
}
const PICK_COLS = 'id, src, league, event_id, start_ts, slate, home, away, home_name, away_name, market, side, line, price, label, conf, tier, units, model_p, edge, active, asof_ts, created_ts';
// A game's DraftKings lines from the page: {id: 'm:<league>:<event>', asof, <k>: {sh, shp, sap, tl, top, tup, mh, ma}}.
function cleanLines(x, k) {
  if (!x || typeof x !== 'object' || !/^m:[a-z]+:\d{1,16}$/.test(String(x.id || ''))) return null;
  const L = x[k] || {}, asof = Math.round(numOr(x.asof, 0));
  if (!(asof > 1.5e12)) return null;
  const pr = v => { const n = numOr(v); return n != null && Math.abs(n) >= 100 && Math.abs(n) <= 50000 ? Math.round(n) : null; };
  const ln = (v, lo, hi) => { const n = numOr(v); return n != null && n >= lo && n <= hi ? n : null; };
  const out = { sh: ln(L.sh, -400, 400), shp: pr(L.shp), sap: pr(L.sap), tl: ln(L.tl, 0.5, 400), top: pr(L.top), tup: pr(L.tup), mh: pr(L.mh), ma: pr(L.ma) };
  if (out.sh != null && (out.shp == null || out.sap == null)) { out.shp = out.shp ?? -110; out.sap = out.sap ?? -110; }
  if (out.tl != null && (out.top == null || out.tup == null)) { out.top = out.top ?? -110; out.tup = out.tup ?? -110; }
  if (Object.values(out).every(v => v == null)) return null;
  return { id: String(x.id), asof, [k]: out };
}
const JX = k => `json_extract(value, '$.${k}')`;
// Model picks: the first one sent for a game is kept. It is replaced only by a pick from a newer
// model version (a pick from before 4.0.0, a withdrawn one or a pass), before grading and never by
// an older view.
// 6.5.2: a model version as a number ('ncaab 8.1' is 8001), so a page left open on an older version can't
// replace or take down a newer one's picks. Versions only go up.
const VER = c => `(CAST(substr(COALESCE(${c}, 'x 0.0'), instr(COALESCE(${c}, 'x 0.0'), ' ') + 1) AS INTEGER) * 1000 + CAST(substr(COALESCE(${c}, 'x 0.0'), instr(COALESCE(${c}, 'x 0.0'), '.') + 1) AS INTEGER))`;
const SQL_UPSERT_MODEL = `INSERT INTO picks (${PICK_COLS}, model_v, why)
  SELECT ${JX('id')}, 'model', ${JX('league')}, ${JX('event')}, ${JX('start')}, ${JX('slate')}, ${JX('home')}, ${JX('away')}, ${JX('homeName')}, ${JX('awayName')},
    ${JX('market')}, ${JX('side')}, ${JX('line')}, ${JX('price')}, ${JX('label')}, ${JX('conf')}, ${JX('tier')}, ${JX('units')}, ${JX('p')}, ${JX('edge')}, 1, ${JX('asof')}, ?2, ${JX('mv')}, ${JX('why')}
  FROM json_each(?1) WHERE 1
  ON CONFLICT(id) DO UPDATE SET start_ts = excluded.start_ts, slate = excluded.slate, home = excluded.home, away = excluded.away,
    home_name = excluded.home_name, away_name = excluded.away_name, market = excluded.market, side = excluded.side, line = excluded.line,
    price = excluded.price, label = excluded.label, conf = excluded.conf, tier = excluded.tier, units = excluded.units,
    model_p = excluded.model_p, edge = excluded.edge, active = 1, asof_ts = excluded.asof_ts, created_ts = excluded.created_ts,
    model_v = excluded.model_v, why = excluded.why, close_line = NULL, close_price = NULL, close_ts = NULL
  WHERE picks.result IS NULL AND excluded.asof_ts >= picks.asof_ts AND ${VER('excluded.model_v')} >= ${VER('picks.model_v')}
    AND (picks.active = 0 OR picks.tier IS NULL OR picks.tier = 'pass' OR COALESCE(picks.model_v, '') <> COALESCE(excluded.model_v, '')
      OR (picks.tier = 'win' AND excluded.tier = 'win' AND excluded.asof_ts > picks.asof_ts))`; // 6.0: who wins is a forecast; the last one before the start counts
// 5.0: Overlay's calls on big games. Unlike picks, a call follows the line until the game starts:
// the newest one a page sends before kickoff is the one graded.
const SQL_UPSERT_CALL = `INSERT INTO picks (${PICK_COLS}, model_v, why)
  SELECT ${JX('id')}, 'call', ${JX('league')}, ${JX('event')}, ${JX('start')}, ${JX('slate')}, ${JX('home')}, ${JX('away')}, ${JX('homeName')}, ${JX('awayName')},
    ${JX('market')}, ${JX('side')}, ${JX('line')}, ${JX('price')}, ${JX('label')}, ${JX('conf')}, NULL, ${JX('units')}, ${JX('p')}, ${JX('edge')}, 1, ${JX('asof')}, ?2, ${JX('mv')}, ${JX('why')}
  FROM json_each(?1) WHERE 1
  ON CONFLICT(id) DO UPDATE SET start_ts = excluded.start_ts, slate = excluded.slate, market = excluded.market, side = excluded.side,
    line = excluded.line, price = excluded.price, label = excluded.label, conf = excluded.conf, model_p = excluded.model_p, edge = excluded.edge,
    active = 1, asof_ts = excluded.asof_ts, model_v = excluded.model_v, why = excluded.why
  WHERE picks.result IS NULL AND picks.src = 'call' AND excluded.asof_ts >= picks.asof_ts`;
// A game the current model version doesn't pick: an older version's pick for it is retired
// before the game (4.0.0's switch; picks from the current version are never withdrawn). 6.5.1: unless the
// current version says it keeps that one's picks (keep: it scores them the same way). Either way the row is the
// current version's from then on, so an older page can't bring back what a newer one took down.
const SQL_RETIRE = `UPDATE picks SET active = CASE WHEN picks.model_v = r.keep THEN 1 ELSE 0 END, model_v = r.mv
  FROM (SELECT ${JX('id')} AS id, ${JX('mv')} AS mv, ${JX('drop')} AS dropped, ${JX('keep')} AS keep FROM json_each(?1)) AS r
  WHERE picks.id = r.id AND picks.src = 'model' AND picks.result IS NULL AND picks.start_ts > ?2 AND ${VER('r.mv')} >= ${VER('picks.model_v')}
    AND (COALESCE(picks.model_v, '') <> r.mv OR (r.dropped = 1 AND picks.tier = 'win'))`; // 6.0: or a winner that's no longer a play
// The line and price for a pick's own bet, from a set of DraftKings lines (c): sh = home spread,
// shp / sap = home / away spread prices, tl = total, top / tup = over / under prices, mh / ma = moneylines.
const CLOSE_LINE = `CASE picks.market WHEN 'spread' THEN (CASE picks.side WHEN 'home' THEN c.sh ELSE -c.sh END) WHEN 'total' THEN c.tl ELSE NULL END`;
const CLOSE_PRICE = `CASE picks.market WHEN 'spread' THEN (CASE picks.side WHEN 'home' THEN c.shp ELSE c.sap END)
  WHEN 'total' THEN (CASE picks.side WHEN 'over' THEN c.top ELSE c.tup END) ELSE (CASE picks.side WHEN 'home' THEN c.mh ELSE c.ma END) END`;
const CLOSE_OK = `(CASE picks.market WHEN 'spread' THEN c.sh IS NOT NULL WHEN 'total' THEN c.tl IS NOT NULL ELSE c.mh IS NOT NULL AND c.ma IS NOT NULL END)`;
const CLOSE_SRC = k => `SELECT ${JX('id')} AS id, ${JX(`${k}.sh`)} AS sh, ${JX(`${k}.shp`)} AS shp, ${JX(`${k}.sap`)} AS sap, ${JX(`${k}.tl`)} AS tl,
    ${JX(`${k}.top`)} AS top, ${JX(`${k}.tup`)} AS tup, ${JX(`${k}.mh`)} AS mh, ${JX(`${k}.ma`)} AS ma, ${JX('asof')} AS asof FROM json_each(?1)`;
// Before the game: the newest line any page has seen.
const SQL_CLOSE = `UPDATE picks SET close_line = ${CLOSE_LINE}, close_price = ${CLOSE_PRICE}, close_ts = c.asof
  FROM (${CLOSE_SRC('l')}) AS c
  WHERE picks.id IN (c.id, c.id || ':total', c.id || ':spread') AND picks.src = 'model' AND picks.result IS NULL AND c.asof <= picks.start_ts AND c.asof >= COALESCE(picks.close_ts, 0) AND ${CLOSE_OK}`;
// At grading: DraftKings' own closing line from ESPN's final, when it has one.
const SQL_CLOSE_FINAL = `UPDATE picks SET close_line = ${CLOSE_LINE}, close_price = ${CLOSE_PRICE}, close_ts = picks.start_ts
  FROM (${CLOSE_SRC('cl')}) AS c
  WHERE picks.id IN (c.id, c.id || ':total', c.id || ':spread') AND picks.src = 'model' AND ${CLOSE_OK}`;
const SQL_GRADE = `UPDATE picks SET result = g.r, home_score = g.hs, away_score = g.aw, graded_ts = ?2,
    net = CASE g.r WHEN 'won' THEN ROUND(units * (CASE WHEN price > 0 THEN price / 100.0 ELSE 100.0 / -price END), 4)
                   WHEN 'lost' THEN -units ELSE 0 END
  FROM (SELECT ${JX('id')} AS id, ${JX('r')} AS r, ${JX('hs')} AS hs, ${JX('as')} AS aw FROM json_each(?1)) AS g
  WHERE picks.id = g.id AND picks.result IS NULL AND picks.start_ts < ?2`;
// Closing-line value, from the pick's side: points for spreads and totals, win chance (percentage
// points, from the prices) for moneylines. Above 0: the line moved toward the pick after it was locked.
const IMPL = x => `(CASE WHEN ${x} < 0 THEN -${x} / (100.0 - ${x}) ELSE 100.0 / (${x} + 100.0) END)`;
const CLV = `(CASE market WHEN 'spread' THEN line - close_line WHEN 'total' THEN (CASE side WHEN 'over' THEN close_line - line ELSE line - close_line END)
  WHEN 'ml' THEN 100.0 * (${IMPL('close_price')} - ${IMPL('price')}) END)`;
const CLV_AGG = `COUNT(${CLV}) AS n, SUM(${CLV} > 0.001) AS beat, SUM(ABS(${CLV}) <= 0.001) AS same, SUM(${CLV} < -0.001) AS worse,
  AVG(CASE WHEN market = 'spread' THEN ${CLV} END) AS spread_pts, SUM(market = 'spread' AND ${CLV} IS NOT NULL) AS spread_n`;
const SQL_SAVE_BET = `INSERT INTO picks (${PICK_COLS})
  VALUES (?1, 'mine', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, 1, ?20, ?20)
  ON CONFLICT(id) DO UPDATE SET start_ts = excluded.start_ts, slate = excluded.slate, line = excluded.line, price = excluded.price,
    label = excluded.label, conf = excluded.conf, tier = excluded.tier, units = excluded.units, model_p = excluded.model_p,
    edge = excluded.edge, active = 1, asof_ts = excluded.asof_ts
  WHERE picks.result IS NULL`;
// Records count every pick, passes included; units and ROI come only from picks that risk units
// (gu / pu: graded and pending picks with units).
const AGG = `COUNT(*) AS n, SUM(result = 'won') AS w, SUM(result = 'lost') AS l, SUM(result = 'push') AS p, SUM(result IS NULL) AS pend,
  SUM(CASE WHEN result IN ('won', 'lost') THEN units ELSE 0 END) AS risked, SUM(COALESCE(net, 0)) AS net,
  SUM(result IN ('won', 'lost', 'push') AND units > 0) AS gu, SUM(result IS NULL AND units > 0) AS pu`;
const ROW_COLS = `id, league AS lg, event_id AS ev, start_ts AS st, home AS h, away AS a, home_name AS hn, away_name AS an, market AS mk,
  side AS sd, line AS ln, price AS pr, label AS lb, conf AS cf, tier AS tr, units AS u, result AS r, home_score AS hs, away_score AS aws, net, legs, model_v AS mv,
  close_line AS cl, close_price AS cp, asof_ts AS at, why AS wy`;
// Combos (parlays): one row, the picks in `legs`. A combo loses as soon as one pick misses, wins
// when every pick hits; if a pick pushes or is voided and none miss, it's marked void so the book's
// own payout can be checked.
const LEG_MARKETS = ['ml', 'spread', 'total', 'prop'];
function cleanCombo(c) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.legs) || c.legs.length < 2 || c.legs.length > 15) return null;
  const legs = c.legs.map(l => {
    if (!l || typeof l !== 'object') return null;
    const market = LEG_MARKETS.includes(l.market) ? l.market : 'prop';
    const side = market === 'prop' ? '' : String(l.side || '');
    if (market !== 'prop' && !T_SIDES[market].includes(side)) return null;
    let line = market === 'spread' || market === 'total' ? numOr(l.line) : null;
    if ((market === 'spread' || market === 'total') && line == null) return null;
    const start = numOr(l.start);
    return { lg: LEAGUES[l.lg] ? l.lg : 'other', ev: /^\d{1,16}$/.test(String(l.ev || '')) ? String(l.ev) : '',
      start: start && start > 1.5e12 && start < 4e12 ? Math.round(start) : null, slate: /^\d{8}$/.test(String(l.slate || '')) ? String(l.slate) : '',
      market, side, line, label: clipS(l.label, 60) || 'Pick', home: clipS(l.home, 12), away: clipS(l.away, 12),
      r: ['won', 'lost', 'push', 'void'].includes(l.r) ? l.r : null, hs: null, as: null };
  });
  if (legs.some(x => !x)) return null;
  const units = numOr(c.units), price = numOr(c.price);
  if (!(units > 0 && units <= 100) || price == null || Math.abs(price) < 100 || Math.abs(price) > 1e6) return null;
  const starts = legs.map(l => l.start).filter(Boolean), slates = legs.map(l => l.slate).filter(Boolean).sort();
  const lgs = [...new Set(legs.map(l => l.lg))];
  return { id: /^x:[a-z0-9]{6,40}$/.test(String(c.id || '')) ? String(c.id) : `x:${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    legs, units: Math.round(units * 100) / 100, price: Math.round(price), label: clipS(c.label, 40) || `${legs.length}-pick combo`,
    league: lgs.length === 1 && LEAGUES[lgs[0]] ? lgs[0] : 'multi', start: starts.length ? Math.min(...starts) : Date.now(),
    slate: slates.length ? slates[slates.length - 1] : '' };
}
function settleCombo(legs, units, price) {
  if (legs.some(l => l.r === 'lost')) return { result: 'lost', net: -units };
  if (legs.every(l => l.r === 'won')) return { result: 'won', net: Math.round(units * (price > 0 ? price / 100 : 100 / -price) * 1e4) / 1e4 };
  if (legs.every(l => l.r)) return { result: 'void', net: 0 };
  return null;
}
async function updateLegs(db, id, apply, now, anyState) {
  const row = await db.prepare(`SELECT legs, units, price FROM picks WHERE id = ?1 AND src = 'mine' AND market = 'combo'${anyState ? '' : ' AND result IS NULL'}`).bind(id).first();
  if (!row || !row.legs) return false;
  let legs; try { legs = JSON.parse(row.legs); } catch { return false; }
  if (!apply(legs)) return false;
  const s = settleCombo(legs, row.units, row.price);
  await db.prepare('UPDATE picks SET legs = ?2, result = ?3, net = ?4, graded_ts = ?5 WHERE id = ?1').bind(id, JSON.stringify(legs), s ? s.result : null, s ? s.net : null, s ? now : null).run();
  return true;
}
const SQL_SAVE_COMBO = `INSERT INTO picks (${PICK_COLS}, legs)
  VALUES (?1, 'mine', ?2, '0', ?3, ?4, '', '', NULL, NULL, 'combo', 'combo', NULL, ?5, ?6, NULL, NULL, ?7, NULL, NULL, 1, ?8, ?8, ?9)
  ON CONFLICT(id) DO UPDATE SET league = excluded.league, start_ts = excluded.start_ts, slate = excluded.slate, price = excluded.price,
    label = excluded.label, units = excluded.units, legs = excluded.legs, asof_ts = excluded.asof_ts
  WHERE picks.result IS NULL`;

async function track(request, url, env, ctx) {
  if (!env.DB) return json({ error: 'no_db' }, 503);
  const db = await trackDb(env);
  const p = url.pathname, m = request.method, now = Date.now();

  if (p === '/api/track/stats' && m === 'GET') {
    const src = ['mine', 'call'].includes(url.searchParams.get('src')) ? url.searchParams.get('src') : 'model';
    const days = [7, 30].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 0;
    const since = days ? now - days * 86400e3 : 0;
    // 4.1.2: Overlay's picks split by model: set=cur keeps picks from the sport models named in mv
    // (the ones running now, "nfl 3.2|nba 3.1|..."), set=old every other pick.
    const set = src === 'model' && ['cur', 'old'].includes(url.searchParams.get('set')) ? url.searchParams.get('set') : '';
    const mv = set ? String(url.searchParams.get('mv') || '').split('|').map(x => x.trim()).filter(x => /^[a-z]{3,5} \d{1,3}\.\d{1,3}$/.test(x)).slice(0, 12) : [];
    const MV = set ? ` AND COALESCE(model_v, '') ${set === 'cur' ? 'IN' : 'NOT IN'} (SELECT value FROM json_each(?3))` : '';
    const W = `src = ?1 AND active = 1 AND start_ts >= ?2${MV}`;
    const args = set ? [src, since, JSON.stringify(mv)] : [src, since];
    const q = sql => db.prepare(sql).bind(...args);
    const res = await db.batch([
      q(`SELECT ${AGG} FROM picks WHERE ${W}`),
      q(`SELECT tier AS k, ${AGG} FROM picks WHERE ${W} GROUP BY tier`),
      q(`SELECT league AS k, ${AGG} FROM picks WHERE ${W} GROUP BY league`),
      q(`SELECT market AS k, ${AGG} FROM picks WHERE ${W} GROUP BY market`),
      q(`SELECT slate AS d, SUM(net) AS net, COUNT(*) AS n, SUM(result = 'won') AS w, SUM(result = 'lost') AS l, SUM(result = 'push') AS p
        FROM picks WHERE ${W} AND result IN ('won', 'lost', 'push') GROUP BY slate ORDER BY slate`),
      q(`SELECT ${ROW_COLS} FROM picks WHERE ${W} AND result IS NOT NULL ORDER BY start_ts DESC, id LIMIT 300`),
      db.prepare(`SELECT ${ROW_COLS} FROM picks WHERE src = ?1 AND active = 1 AND result IS NULL${MV} ORDER BY start_ts ASC, id LIMIT 300`).bind(...(set ? args : [src])),
      db.prepare(`SELECT MIN(created_ts) AS first, COUNT(*) AS n FROM picks WHERE src = ?1 AND active = 1${MV}`).bind(...(set ? args : [src])),
      // Each sport model's own record; picks from before 3.0.0 are "<league> old".
      q(`SELECT COALESCE(model_v, league || ' old') AS k, ${AGG} FROM picks WHERE ${W} GROUP BY k`),
      // How often the line moved toward the pick after it was locked (graded picks with a closing line;
      // 6.0: not who wins, which follows the line until the game starts).
      q(`SELECT ${CLV_AGG} FROM picks WHERE ${W} AND units > 0 AND result IS NOT NULL AND (tier IS NULL OR tier <> 'win') AND (close_line IS NOT NULL OR (market = 'ml' AND close_price IS NOT NULL))`),
      // 6.0: by score, and what those scores said on average (does a 65 win 65% of the time?). Only picks with one score.
      q(`SELECT CASE WHEN conf >= 80 THEN '80' WHEN conf >= 70 THEN '70' WHEN conf >= 60 THEN '60' ELSE '50' END AS k, AVG(CASE WHEN result IN ('won', 'lost') THEN conf END) AS said, ${AGG}
        FROM picks WHERE ${W} AND conf IS NOT NULL AND (src <> 'model' OR tier IN ('win', 'line')) GROUP BY k`),
    ]);
    const rows = i => (res[i] && res[i].results) || [];
    return json({ src, days, since, set, mv, summary: rows(0)[0] || {}, tiers: rows(1), leagues: rows(2), markets: rows(3), daily: rows(4),
      graded: rows(5), pending: rows(6), first: (rows(7)[0] || {}).first || null, total: (rows(7)[0] || {}).n || 0, models: rows(8),
      clv: rows(9)[0] || {}, scores: rows(10), at: now });
  }
  if (p === '/api/track/open' && m === 'GET') {
    const res = await db.batch([
      db.prepare(`SELECT id, league, event_id AS event, slate, start_ts AS start, market, side, line, legs FROM picks
        WHERE result IS NULL AND active = 1 AND start_ts < ?1 ORDER BY start_ts LIMIT 400`).bind(now),
      db.prepare(`SELECT id, league, event_id AS event, market, side, line, price, units, label, tier, conf, result, net, start_ts AS start, legs
        FROM picks WHERE src = 'mine' AND start_ts > ?1 ORDER BY start_ts LIMIT 400`).bind(now - 2 * 86400e3),
      // Overlay's locked picks for games that haven't finished, so every device shows the same pick.
      db.prepare(`SELECT id, league, event_id AS event, start_ts AS start, market, side, line, price, label, tier, conf, model_p AS p, model_v AS mv,
        asof_ts AS at, close_line AS cl, close_price AS cp, why FROM picks
        WHERE src = 'model' AND active = 1 AND result IS NULL AND units > 0 AND start_ts > ?1 ORDER BY start_ts LIMIT 600`).bind(now - 12 * 3600e3),
    ]);
    return json({ open: res[0].results || [], mine: res[1].results || [], locked: res[2].results || [], at: now });
  }
  if (m !== 'POST') return json({ error: 'not_found' }, 404);
  const body = await readJSON(request, 400000);
  if (!body || typeof body !== 'object') return json({ error: 'bad_request' }, 400);

  if (p === '/api/track/sync') {
    // A pick only counts if the page worked it out before kickoff (5 minutes of grace). Withdrawals
    // ("clear", sent by pages from before 4.0.0) are ignored: a pick stands once it's shown.
    const picks = (Array.isArray(body.picks) ? body.picks : []).slice(0, 600).map(x => cleanPick(x, 'model'))
      .filter(x => x && x.asof <= x.start + 300000 && x.asof <= now + 60000);
    const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 600).map(x => cleanLines(x, 'l')).filter(x => x && x.asof <= now + 60000);
    const calls = (Array.isArray(body.calls) ? body.calls : []).slice(0, 600).map(x => cleanPick(x, 'call'))
      .filter(x => x && x.asof <= x.start + 300000 && x.asof <= now + 60000);
    const retire = (Array.isArray(body.retire) ? body.retire : []).slice(0, 1500)
      .map(x => ({ id: String((x && x.id) || ''), mv: String((x && x.mv) || ''), drop: x && x.drop ? 1 : 0,
        keep: x && /^[a-z]{2,6} \d{1,2}\.\d{1,2}$/.test(String(x.keep || '')) && /:(total|spread)$/.test(String(x.id || '')) ? String(x.keep) : null }))
      .filter(x => /^m:[a-z]+:\d{1,16}(:total|:spread)?$/.test(x.id) && /^[a-z]{2,6} \d{1,2}\.\d{1,2}$/.test(x.mv));
    const stmts = [];
    if (retire.length) stmts.push(db.prepare(SQL_RETIRE).bind(JSON.stringify(retire), now));
    if (picks.length) stmts.push(db.prepare(SQL_UPSERT_MODEL).bind(JSON.stringify(picks), now));
    if (lines.length) stmts.push(db.prepare(SQL_CLOSE).bind(JSON.stringify(lines)));
    if (calls.length) stmts.push(db.prepare(SQL_UPSERT_CALL).bind(JSON.stringify(calls), now));
    if (stmts.length) await db.batch(stmts);
    return json({ ok: true, picks: picks.length, lines: lines.length, retired: retire.length, calls: calls.length });
  }
  if (p === '/api/track/grade') {
    const grades = (Array.isArray(body.grades) ? body.grades : []).slice(0, 600).map(g => ({
      id: String((g && g.id) || ''), r: String((g && g.r) || ''),
      hs: numOr(g && g.hs) == null ? null : Math.round(numOr(g.hs)), as: numOr(g && g.as) == null ? null : Math.round(numOr(g.as)),
    })).filter(g => /^[muc]:[a-z]+:\d{1,16}(:total|:spread|:[a-z]+:[a-z]+)?$/.test(g.id) && ['won', 'lost', 'push', 'void'].includes(g.r) && (g.r === 'void' || (g.hs != null && g.as != null)));
    if (grades.length) await db.prepare(SQL_GRADE).bind(JSON.stringify(grades), now).run();
    // DraftKings' closing lines from the finals, for the closing-line record.
    const closes = (Array.isArray(body.grades) ? body.grades : []).slice(0, 600).map(x => cleanLines(x && x.cl ? { id: String(x.id || '').replace(/:(total|spread)$/, ''), asof: now, cl: x.cl } : null, 'cl')).filter(Boolean);
    if (closes.length) await db.prepare(SQL_CLOSE_FINAL).bind(JSON.stringify(closes)).run();
    // Combo picks graded from final scores (only picks not already graded).
    let legs = 0;
    for (const c of (Array.isArray(body.combos) ? body.combos : []).slice(0, 15)) {
      const id = String((c && c.id) || '');
      if (!/^x:[a-z0-9]{6,40}$/.test(id) || !Array.isArray(c.legs)) continue;
      const ok = await updateLegs(db, id, list => {
        let changed = false;
        for (const u of c.legs) {
          const i = Number(u && u.i), r = String((u && u.r) || '');
          if (!Number.isInteger(i) || !list[i] || list[i].r || !['won', 'lost', 'push', 'void'].includes(r)) continue;
          list[i].r = r; list[i].hs = numOr(u.hs); list[i].as = numOr(u.as); changed = true;
        }
        return changed;
      }, now, false);
      if (ok) legs++;
    }
    return json({ ok: true, graded: grades.length, combos: legs });
  }
  if (p === '/api/track/bet') {
    if (body.op === 'remove') {
      const id = String(body.id || '');
      if (!/^(u:[a-z]+:\d{1,16}:[a-z]+:[a-z]+|x:[a-z0-9]{6,40})$/.test(id)) return json({ error: 'bad_request' }, 400);
      await db.prepare("DELETE FROM picks WHERE id = ?1 AND src = 'mine'").bind(id).run();
      return json({ ok: true });
    }
    if (body.op === 'combo') {
      const c = cleanCombo(body.combo);
      if (!c) return json({ error: 'bad_combo', message: 'That combo is missing its picks, price or stake.' }, 400);
      await db.prepare(SQL_SAVE_COMBO).bind(c.id, c.league, c.start, c.slate, c.price, c.label, c.units, now, JSON.stringify(c.legs)).run();
      return json({ ok: true, combo: await db.prepare(`SELECT ${ROW_COLS} FROM picks WHERE id = ?1`).bind(c.id).first() });
    }
    if (body.op === 'leg') { // settle (or un-settle) one pick by hand: props, or games outside the five leagues
      const id = String(body.id || ''), i = Number(body.i), r = String(body.r || '');
      if (!/^x:[a-z0-9]{6,40}$/.test(id) || !Number.isInteger(i) || !['won', 'lost', 'void', 'clear'].includes(r)) return json({ error: 'bad_request' }, 400);
      const ok = await updateLegs(db, id, list => { if (!list[i]) return false; list[i].r = r === 'clear' ? null : r; return true; }, now, true);
      return ok ? json({ ok: true }) : json({ error: 'not_found' }, 404);
    }
    const b = cleanPick(body.bet, 'mine');
    if (!b) return json({ error: 'bad_bet', message: 'That bet is missing a valid line, price or stake.' }, 400);
    await db.prepare(SQL_SAVE_BET).bind(b.id, b.league, b.event, b.start, b.slate, b.home, b.away, b.homeName, b.awayName, b.market, b.side,
      b.line, b.price, b.label, b.conf, b.tier, b.units, b.p, b.edge, now).run();
    const row = await db.prepare('SELECT id, league, event_id AS event, market, side, line, price, units, label, tier, conf, result, net, start_ts AS start FROM picks WHERE id = ?1').bind(b.id).first();
    return json({ ok: true, bet: row });
  }
  return json({ error: 'not_found' }, 404);
}

// ------------------------------------------------------------------ server-rendered pages
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function shell(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${esc(title)}</title><meta name="color-scheme" content="dark light"><meta name="theme-color" content="#0d0e10" media="(prefers-color-scheme: dark)"><meta name="theme-color" content="#f5f3ee" media="(prefers-color-scheme: light)"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..900&display=swap"><script src="/boot.js?v=${ASSET_V}"></script><link rel="stylesheet" href="/app.css?v=${ASSET_V}"></head><body class="gate-body">${body}</body></html>`;
}
const MARK = '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" class="mark-bg"/><circle cx="16" cy="16" r="7.5" class="mark-o"/><path d="M16 8.5a7.5 7.5 0 0 1 7.5 7.5" class="mark-hl"/></svg>';
function loginPage(err) {
  return shell('Overlay — sign in', `<main class="gate"><div class="gate-card"><div class="gate-brand">${MARK}<span class="wordmark">Overlay</span></div><h1 class="gate-title">Welcome back</h1><p class="gate-sub">Your picks, your model. Enter your password to continue.</p><form method="post" action="/api/login" class="gate-form"><label class="field"><span class="field-label">Password</span><input type="password" name="password" autocomplete="current-password" required autofocus></label>${err ? '<p class="gate-err" role="alert">That password didn’t match. Try again.</p>' : ''}<button type="submit" class="btn btn-primary btn-block">Sign in</button></form></div></main>`);
}
function setupPage(env) {
  const rows = [
    ['SITE_PASSWORD', true, 'The password you’ll type to get in. Pick something long.'],
    ['ODDS_API_KEY', true, 'Your key from the-odds-api.com.'],
    ['ANTHROPIC_API_KEY', false, 'Your Claude API key from platform.claude.com. Optional — the written breakdowns stay off without it.'],
  ];
  const items = rows.map(([k, required, d]) => {
    const set = !!env[k];
    const cls = set ? 'done' : required ? 'need' : 'opt';
    return `<li class="setup-row ${cls}"><span class="setup-dot" aria-hidden="true">${set ? '✓' : required ? '!' : '–'}</span><div><code>${k}</code><span class="setup-state">${set ? 'set' : required ? 'missing' : 'optional'}</span><p>${esc(d)}</p></div></li>`;
  }).join('');
  return shell('Overlay — finish setup', `<main class="gate"><div class="gate-card wide"><div class="gate-brand">${MARK}<span class="wordmark">Overlay</span></div><h1 class="gate-title">Almost there</h1><p class="gate-sub">Add these as <b>secrets</b> in Cloudflare: Workers &amp; Pages → this worker → Settings → Variables and Secrets. Deploy, then reload this page.</p><ul class="setup-list">${items}</ul><p class="gate-foot">Tip: also bind a KV namespace as <code>CACHE</code> (Bindings → Add binding → KV namespace). It saves Odds API credits and remembers Claude’s breakdowns. For the pick tracker, bind a D1 database as <code>DB</code>.</p></div></main>`);
}
