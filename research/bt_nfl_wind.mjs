// NFL wind and totals with forecasts (Dec 2026): for every open-air NFL game since 2022, Open-Meteo's
// archived wind forecast at kickoff (the same-day forecast, and from 2024 the forecasts made one and
// two days earlier), against the closing total. Node 18+ (it fetches Open-Meteo, free, no key):
//   NFL_DATA=nfldata node research/bt_nfl_wind.mjs       (games.csv as in bt_nfl_hist.mjs)
// What it found (wind: the average of the four hours from kickoff, mph):
//   same-day forecast, 2022-26: 9+ mph unders 137-92 (60%), 10+ 99-67; under 6 mph 174-212
//   day-before forecast, 2024-26: 9+ mph 98-71 (58%), 10+ 76-58; two days before, 10+ 85-72
//   The same-day forecast reads about a mile an hour below the wind measured at the stadium
//   (7.1 vs 8.1 mph on average, correlation 0.65), so 9 mph forecast is about 10 mph measured.
// NFL 3.3 uses 9+ mph from a forecast at most 30 hours old, with the day-before record.
import fs from 'fs';
import { parseCSV } from './bt_nfl_hist.mjs';
const D = process.env.NFL_DATA || 'nfldata';
// open-air home stadiums (as in app.js NFL_OPEN_AIR, nflverse team codes)
const C = { BAL: [39.278, -76.623], BUF: [42.774, -78.787], CAR: [35.226, -80.853], CHI: [41.862, -87.617], CIN: [39.095, -84.516], CLE: [41.506, -81.7],
  DEN: [39.744, -105.02], GB: [44.501, -88.062], JAX: [30.324, -81.637], KC: [39.049, -94.484], MIA: [25.958, -80.239], NE: [42.091, -71.264],
  NYG: [40.814, -74.074], NYJ: [40.814, -74.074], PHI: [39.901, -75.168], PIT: [40.447, -80.016], SEA: [47.595, -122.332], SF: [37.403, -121.97],
  TB: [27.976, -82.503], TEN: [36.166, -86.771], WAS: [38.908, -76.864] };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const games = parseCSV(fs.readFileSync(`${D}/games.csv`, 'utf8')).filter(g => +g.season >= 2022 && g.location === 'Home' && g.roof === 'outdoors' && C[g.home_team] && g.total_line !== '' && g.result !== '');
const by = {};
for (const g of games) (by[`${g.home_team}|${g.season}`] = by[`${g.home_team}|${g.season}`] || []).push(g);
const avg4 = (H, key, i0) => { const v = H[key].slice(i0, i0 + 4).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
for (const [key, gs] of Object.entries(by)) {
  const [t, season] = key.split('|'), [lat, lon] = C[t], ds = gs.map(g => g.gameday).sort();
  const end = new Date(Date.parse(ds[ds.length - 1]) + 864e5).toISOString().slice(0, 10);
  const q = `latitude=${lat}&longitude=${lon}&start_date=${ds[0]}&end_date=${end}&wind_speed_unit=mph&timezone=America%2FNew_York`;
  const H0 = (await (await fetch(`https://historical-forecast-api.open-meteo.com/v1/forecast?${q}&hourly=wind_speed_10m`)).json()).hourly;
  const H1 = +season >= 2024 ? (await (await fetch(`https://previous-runs-api.open-meteo.com/v1/forecast?${q}&hourly=wind_speed_10m_previous_day1,wind_speed_10m_previous_day2`)).json()).hourly : null;
  for (const g of gs) {
    const at = `${g.gameday}T${g.gametime.slice(0, 2)}:00`, i0 = H0.time.indexOf(at);
    if (i0 >= 0) g.w0 = avg4(H0, 'wind_speed_10m', i0);
    const i1 = H1 ? H1.time.indexOf(at) : -1;
    if (i1 >= 0) { g.w1 = avg4(H1, 'wind_speed_10m_previous_day1', i1); g.w2 = avg4(H1, 'wind_speed_10m_previous_day2', i1); }
  }
  await sleep(800); // Open-Meteo's free tier: 600 calls a minute, and a long date range counts as several
}
const rec = f => { let w = 0, l = 0; for (const g of games) { if (!f(g)) continue; const c = +g.total_line - +g.total; if (c > 0) w++; else if (c < 0) l++; } return `${w}-${l} (${(100 * w / (w + l || 1)).toFixed(1)}%)`; };
for (const m of [6, 8, 9, 10, 12]) console.log(`same-day ${m}+ mph: unders ${rec(g => g.w0 >= m)} | day before: ${rec(g => g.w1 >= m)} | two days before: ${rec(g => g.w2 >= m)}`);
console.log(`same-day under 6 mph: unders ${rec(g => g.w0 != null && g.w0 < 6)}`);
