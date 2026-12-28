// Injuries, player by player (4.1). Each injured player is worth what he adds over a
// replacement-level player, in points (goals in hockey), times the share of his team's games he
// has played this season (the ratings already carry the games he missed), times the chance he
// misses this one. A team's total is capped per sport. Pure functions: the page fetches the
// injury reports and the player numbers (see app.js).
//
// Values (all per game, over a replacement player):
//   Basketball: Hollinger's game score less what a replacement player gives in the same minutes,
//     0.30 points of margin per point of game score in the NBA, 0.40 in college (40-minute games).
//     A 27 game-score NBA star in 36 minutes is worth about 5.4 points; a starting role player, 0.5.
//   Hockey: 0.28 goals per point above replacement scoring for the ice time he gets (1.2 points
//     per 60 minutes for forwards, 0.6 for defensemen), plus a little for heavy-minute defensemen;
//     a goalie, his save rate over a backup's (.895) on 28 shots a game. An elite winger is about
//     0.25 goals; a starting goalie at .915 about 0.55.
//   NFL (6.1): 1.07 points for a full-time starter at any position but quarterback, times his share of
//     the team's snaps this season (so games he has already missed count against it; under 15% counts
//     for nothing). Fitted on who sat out of 3,600 games since 2013 (nflverse snap counts,
//     research/bt_nfl_41.mjs): splitting it by position only made it worse. The quarterback is rated on
//     his own (ratings.js solveNflQb); his 4.5 here is for the comparison sources and totals.
//   College football: the team's season leaders (passing 6 points, rushing 1, receiving 0.9) by
//     their production, and a small position value for anyone else.

// The chance a listed player misses the game, by his status.
export function missChance(status) {
  const s = String(status || '').toLowerCase();
  if (/first half/.test(s)) return 0.5;
  if (/transferring/.test(s)) return 0.9; // (a few play before they leave)
  if (/likely out/.test(s)) return 0.75;
  if (/\bout\b|injured reserve|\bir\b|suspen|inactive|season/.test(s)) return 1;
  if (/doubtful/.test(s)) return 0.75;
  if (/game[- ]time|\bgtd\b/.test(s)) return 0.4;
  if (/questionable|day-to-day|day to day/.test(s)) return 0.25;
  return 0;
}
export const INJ_CAP = { nba: 12, ncaab: 10, nfl: 9, ncaaf: 10, nhl: 0.8 };
const num = v => { const x = parseFloat(String(v).replace(/,/g, '')); return Number.isFinite(x) ? x : 0; };
const minutes = v => { const m = /^(\d+):(\d+)$/.exec(String(v || '')); return m ? +m[1] + +m[2] / 60 : num(v); };
const madeAtt = v => { const m = /^([\d.]+)-([\d.]+)$/.exec(String(v || '')); return m ? [+m[1], +m[2]] : [0, 0]; };
export const teamGames = record => String(record || '').split('-').reduce((s, x) => s + (Number(x) || 0), 0);

// ESPN's athlete stats (common/v3 .../athletes/{id}/stats): {category name: {label: value}} for one
// season (the latest if no season is given). Labels come right-aligned when a row is short.
export function espnSeasonStats(json, season) {
  const out = {};
  for (const c of (json && json.categories) || []) {
    const rows = c.statistics || [];
    const row = season != null ? rows.find(r => r.season && Number(r.season.year) === Number(season)) : rows[rows.length - 1];
    if (!row || !Array.isArray(row.stats)) continue;
    const labels = c.labels || [], off = labels.length - row.stats.length, m = {};
    row.stats.forEach((v, i) => { const l = labels[i + Math.max(0, off)]; if (l != null && !(l in m)) m[l] = v; });
    out[c.name] = m;
  }
  return out;
}
// Per-game numbers from ESPN's basketball averages.
export function basketballLine(st) {
  const a = st.averages;
  if (!a) return null;
  const [fgm, fga] = madeAtt(a.FG), [ftm, fta] = madeAtt(a.FT);
  return { gp: num(a.GP), min: num(a.MIN), pts: num(a.PTS), fgm, fga, ftm, fta, oreb: num(a.OR), dreb: num(a.DR),
    ast: num(a.AST), stl: num(a.STL), blk: num(a.BLK), pf: num(a.PF), tov: num(a.TO) };
}
// A skater's or goalie's season from ESPN's hockey stats.
export function hockeyLine(st) {
  if (st.goaltender) { const g = st.goaltender; return { goalie: true, gp: num(g.GP), gs: num(g.GS), svp: num(g['SV%']), sa: num(g.SA) }; }
  const k = Object.keys(st).find(n => /wing|center|defense|forward/i.test(n));
  if (!k) return null;
  const s = st[k];
  return { goalie: false, d: /defense/i.test(k), gp: num(s.GP), pts: num(s.PTS), toi: minutes(s['TOI/G']) };
}

// 5.3: the same lines from Sleeper's season stats (api.sleeper.com/stats/<sport>/<season>, season totals
// per player), so its numbers go through the same values as ESPN's.
export function sleeperBasketballLine(st) {
  const gp = Number(st && st.gp) || 0;
  if (!(gp > 0)) return null;
  const pg = k => (Number(st[k]) || 0) / gp;
  return { gp, min: pg('min'), pts: pg('pts'), fgm: pg('fgm'), fga: pg('fga'), ftm: pg('ftm'), fta: pg('fta'), oreb: pg('oreb'), dreb: pg('dreb'),
    ast: pg('ast'), stl: pg('stl'), blk: pg('blk'), pf: pg('pf'), tov: pg('to') };
}
export function sleeperHockeyLine(st, pos) {
  const gp = Number(st && st.gp) || 0;
  if (!(gp > 0)) return null;
  if (pos === 'G') {
    const sa = Number(st.goalie_shots_against) || 0, sv = Number(st.goalie_saves) || 0;
    return { goalie: true, gp, gs: Number(st.gs) || gp, svp: sa > 0 ? sv / sa : 0, sa };
  }
  const pts = st.points != null ? Number(st.points) || 0 : (Number(st.goals) || 0) + (Number(st.assists) || 0);
  return { goalie: false, d: pos === 'D', gp, pts, toi: (Number(st.minutes_on_ice) || 0) / gp };
}
// A player's name for matching across sources: no accents, punctuation or Jr./III.
export const playerKey = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’`.]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim().replace(/ (jr|sr|ii|iii|iv|v)$/, '');

const gameScore = s => s.pts + 0.4 * s.fgm - 0.7 * s.fga - 0.4 * (s.fta - s.ftm) + 0.7 * s.oreb + 0.3 * s.dreb + s.stl + 0.7 * s.ast + 0.7 * s.blk - 0.4 * s.pf - s.tov;
export function basketballValue(s, college) {
  if (!s || !(s.gp > 0) || !(s.min > 0)) return 0;
  return Math.max(0, (college ? 0.4 : 0.3) * (gameScore(s) - (college ? 0.2 : 0.25) * s.min));
}
export function hockeyValue(s) {
  if (!s || !(s.gp > 0)) return 0;
  if (s.goalie) return Math.min(0.6, Math.max(0, (s.svp - 0.895) * 28));
  const ppg = s.pts / s.gp, rep = (s.d ? 0.6 : 1.2) * s.toi / 60;
  return 0.28 * Math.max(0, ppg - rep) + (s.d ? 0.012 * Math.max(0, s.toi - 17) : 0);
}
export const NFL_POS = { QB: 4.5, K: 0.35, PK: 0.35, P: 0.1, LS: 0.05 }, NFL_STARTER = 1.07;
export const nflValue = (pos, share) => { const s = Math.max(0, Math.min(1, share || 0)), v = NFL_POS[String(pos || '').toUpperCase()]; return v != null ? v * s : s >= 0.15 ? NFL_STARTER * s : 0; };
// College football: a season leader by what he does (cat: passing / rushing / receiving), anyone
// else a small amount by position.
export const CFB_LEAD = { passingLeader: 5, rushingLeader: 1, receivingLeader: 0.9 };
export const cfbValue = (cat, pos) => CFB_LEAD[cat] ?? ({ QB: 0.5, RB: 0.2, WR: 0.2, TE: 0.2, OL: 0.25, OT: 0.25, G: 0.2, C: 0.2 }[String(pos || '').toUpperCase()] ?? 0.15);

// 6.3: a bowl team's missing player, by the snaps he played this season (a full-time starter plays about 700).
// The top passer counts for as much of the season as he played; anyone else is the NFL's 1.07 points for a
// full-time starter times his share of the snaps, whatever his position (under 15%: nothing). Checked against
// DraftKings' lines on 18 bowls (Dec 28, 2026): the gap between our number and the line is best explained by
// about 1.0 a starter (give or take 0.5) and 4 a quarterback (give or take 2.6).
export const CFB_STARTER = NFL_STARTER, CFB_SNAPS = 700;
export function cfbBowlValue(p, cat) {
  const part = Math.max(0, Math.min(1, (p.snaps || 0) / CFB_SNAPS)), qb = /^QB$/i.test(p.pos || '');
  if (qb && cat === 'passingLeader') return { value: CFB_LEAD.passingLeader, share: Math.max(0, Math.min(1, (p.wk ?? 13) / 13)) };
  return { value: part < 0.15 ? 0 : qb ? 0.5 : CFB_STARTER, share: part };
}

// entries: [{name, pos, status, value, share, note}] for one team. Returns the projection change
// (negative) and the players behind it, biggest first.
export function teamImpact(lk, entries) {
  const flagged = [];
  let sum = 0;
  for (const e of entries || []) {
    const miss = missChance(e.status), share = Math.max(0, Math.min(1, e.share ?? 1));
    const pts = (e.value || 0) * share * miss;
    if (!(pts > 0.005)) continue;
    sum += pts;
    flagged.push({ name: e.name, pos: e.pos || '', status: e.status, pts: Math.round(pts * 100) / 100, note: e.note || '' });
  }
  flagged.sort((a, b) => b.pts - a.pts);
  return { adj: -Math.min(INJ_CAP[lk] ?? 10, sum), flagged };
}
