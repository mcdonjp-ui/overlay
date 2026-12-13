// Timing checks for the Odds API credit pacing in src/worker.js.
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../src/worker.js', import.meta.url), 'utf8');
const grab = name => {
  const i = src.indexOf(`function ${name}(`);
  if (i >= 0) return src.slice(i, src.indexOf('\n}\n', i) + 3);
  const j = src.indexOf(`const ${name} = `);
  return src.slice(j, src.indexOf('\n', j) + 1);
};
const { oddsTtlMs, nextStart } = new Function([grab('oddsTtlMin'), grab('oddsTtlMs'), grab('nextStart')].join('\n') + 'return { oddsTtlMs, nextStart };')();
const now = Date.now(), H = 3600e3;
let failed = 0;
const check = (cond, msg, v) => { console.log(cond ? '  ✓' : '  ✗', msg, v); if (!cond) failed++; };
const body = JSON.stringify([{ commence_time: new Date(now + 50 * H).toISOString() }, { commence_time: new Date(now + 70 * H).toISOString() }, { commence_time: new Date(now - 2 * H).toISOString() }]);
const nx = nextStart(body, now);
check(Math.abs(nx - (now + 50 * H)) < 1000, 'next game found in the snapshot', `${((nx - now) / H).toFixed(1)}h`);
const idle = oddsTtlMs({}, { remaining: '365', t: now, next: nx }) / H;
check(Math.abs(idle - 20) < 0.01, 'idle league waits until ~30h before its next game', `${idle.toFixed(1)}h`);
const active = oddsTtlMs({}, { remaining: '365', t: now, next: now + 5 * H }) / H;
check(active > 0.15 && active <= 24, 'active league uses the paced interval', `${active.toFixed(1)}h`);
check(oddsTtlMs({}, { remaining: '365', t: now }) / H === active, 'records without a next time behave as before', '');
check(oddsTtlMs({ ODDS_TTL_MIN: '15' }, { remaining: '365', t: now, next: nx }) === 15 * 60e3, 'an explicit ODDS_TTL_MIN wins', '15 min');
const big = oddsTtlMs({}, { remaining: '20000', t: now, next: now + 2 * H }) / 60e3;
check(big < 120, 'a 20K-credit plan refreshes well inside the 2-hour freshness window', `${big.toFixed(0)} min`);
process.exit(failed ? 1 : 0);
