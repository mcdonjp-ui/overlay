// API checks for the pick tracker, run against the local harness (node test/run_local.mjs 8787 full).
const B = process.env.BASE || 'http://127.0.0.1:8787';
let cookie = '';
let failed = 0, passed = 0;
const ok = (cond, msg, extra) => { if (cond) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg, extra !== undefined ? JSON.stringify(extra) : ''); } };
async function call(path, { method = 'GET', body, raw } = {}) {
  const r = await fetch(B + path, { method, headers: { cookie, ...(body ? { 'content-type': raw ? 'text/plain' : 'application/json' } : {}) }, body: body ? (raw ? body : JSON.stringify(body)) : undefined, redirect: 'manual' });
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data };
}
const lr = await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=' + encodeURIComponent('correct horse battery'), redirect: 'manual' });
cookie = (lr.headers.get('set-cookie') || '').split(';')[0];
ok(cookie.startsWith('ov_s='), 'signed in');

const now = Date.now(), H = 3600e3;
const base = (over) => ({ league: 'ncaab', home: 'DUKE', away: 'UNC', homeName: 'Duke Blue Devils', awayName: 'North Carolina Tar Heels', slate: '20261117', market: 'spread', side: 'home', line: -4.5, price: -110, label: 'DUKE −4.5', conf: 58, tier: 'solid', p: 0.56, edge: 0.04, ...over });
const fut = base({ event: '9001', start: now + 2 * H, asof: now - 60e3, mv: 'ncaab 4.0' });
const passPick = base({ event: '9002', start: now + 2 * H, asof: now - 60e3, tier: 'pass', conf: 40 });
const passDone = base({ event: '9007', start: now - 3 * H, asof: now - 3 * H - 10 * 60e3, side: 'away', line: 17.5, label: 'RUTG +17.5', price: -109, tier: 'pass', conf: 42, edge: 0.17 });
const passNoSide = base({ event: '9008', start: now + 2 * H, asof: now - 60e3, tier: 'pass', conf: 0, edge: -0.01 });
const late = base({ event: '9003', start: now - 3 * H, asof: now - 60e3 });
const backfill = base({ event: '9004', start: now - 3 * H, asof: now - 3 * H - 10 * 60e3, market: 'total', side: 'over', line: 140.5, label: 'Over 140.5', tier: 'strong', conf: 67, price: 105 });
const fav = base({ event: '9005', start: now - 4 * H, asof: now - 5 * H, market: 'ml', side: 'away', line: null, label: 'UNC ML', tier: 'lean', conf: 48, price: -150 });

console.log('config + guards');
let r = await call('/api/config');
ok(r.data && r.data.track === true, 'config reports the tracker on', r.data);
r = await call('/api/track/sync', { method: 'POST', body: 'x', raw: true });
ok(r.status === 400, 'non-JSON body is refused', r.status);

console.log('logging picks');
r = await call('/api/track/sync', { method: 'POST', body: { picks: [fut, passPick, passNoSide, late, backfill, fav, passDone] } });
ok(r.status === 200 && r.data.picks === 5, 'keeps Lean+ picks and passes that still have a side; drops a sideless pass and the after-kickoff pick', r.data);
r = await call('/api/track/stats?src=model&days=0');
ok(r.data.pending.length === 5 && r.data.total === 5, 'five pending model picks (two are passes)', { pending: r.data.pending.length, total: r.data.total });
const unitsOf = id => (r.data.pending.find(x => x.id === id) || {}).u;
ok(unitsOf('m:ncaab:9004:total') === 2 && unitsOf('m:ncaab:9001') === 1 && unitsOf('m:ncaab:9005') === 0.5, 'units by tier: Strong 2u, Solid 1u, Lean 0.5u', r.data.pending.map(x => [x.id, x.u]));
ok(unitsOf('m:ncaab:9002') === 0 && unitsOf('m:ncaab:9007') === 0, 'passes are logged at 0u', r.data.pending.map(x => [x.id, x.u]));
const mvOf = id => (r.data.pending.find(x => x.id === id) || {}).mv;
ok(mvOf('m:ncaab:9001') === 'ncaab 4.0' && mvOf('m:ncaab:9004:total') == null, 'each pick keeps the sport model that made it', r.data.pending.map(x => [x.id, x.mv]));
ok(Array.isArray(r.data.models) && r.data.models.some(x => x.k === 'ncaab 4.0' && x.n === 1) && r.data.models.some(x => x.k === 'ncaab old' && x.n === 4), 'stats by model version (older picks under "old")', r.data.models);
r = await call('/api/track/sync', { method: 'POST', body: { picks: [{ ...passPick, mv: 'drop table picks; --' }] } });
r = await call('/api/track/stats?src=model&days=0');
ok(mvOf('m:ncaab:9002') == null, 'a malformed model version is not stored', r.data.pending.map(x => [x.id, x.mv]));

console.log('locked when first shown');
await call('/api/track/sync', { method: 'POST', body: { picks: [{ ...fut, label: 'OLD VIEW', asof: now - 10 * 60e3 }] } });
r = await call('/api/track/stats?src=model&days=0');
const row = id => r.data.pending.find(x => x.id === id) || {};
ok(row('m:ncaab:9001').lb === 'DUKE −4.5', 'an older view does not overwrite the pick');
await call('/api/track/sync', { method: 'POST', body: { picks: [{ ...fut, line: -5.5, label: 'DUKE −5.5', asof: now }] } });
r = await call('/api/track/stats?src=model&days=0');
ok(row('m:ncaab:9001').lb === 'DUKE −4.5', 'a newer view from the same model version does not move a locked pick', row('m:ncaab:9001'));
await call('/api/track/sync', { method: 'POST', body: { picks: [{ ...fut, line: -6, label: 'DUKE −6', mv: 'ncaab 6.0', why: 'Our number: DUKE by 9.6. DraftKings: DUKE −6.', asof: now + 500 }] } });
r = await call('/api/track/stats?src=model&days=0');
ok(row('m:ncaab:9001').lb === 'DUKE −6' && row('m:ncaab:9001').mv === 'ncaab 6.0' && /DUKE by 9.6/.test(row('m:ncaab:9001').wy), "a newer model version's first pick replaces an older version's, with its reason", row('m:ncaab:9001'));
await call('/api/track/sync', { method: 'POST', body: { picks: [{ ...fut, line: -7, label: 'DUKE −7', mv: 'ncaab 6.0', asof: now + 900 }] } });
r = await call('/api/track/stats?src=model&days=0');
ok(row('m:ncaab:9001').lb === 'DUKE −6' && row('m:ncaab:9001').at === now + 500, 'and is then locked at its first line and time', row('m:ncaab:9001'));
await call('/api/track/sync', { method: 'POST', body: { picks: [{ ...backfill, label: 'CHANGED', asof: now }] } });
r = await call('/api/track/stats?src=model&days=0');
ok(row('m:ncaab:9004:total').lb === 'Over 140.5', 'a pick cannot change after kickoff');

console.log('no withdrawals; older versions retire');
await call('/api/track/sync', { method: 'POST', body: { clear: [{ id: 'm:ncaab:9001', asof: now + 1000 }] } });
r = await call('/api/track/stats?src=model&days=0');
ok(!!r.data.pending.find(x => x.id === 'm:ncaab:9001'), 'a withdrawal (from an old page) no longer removes a pick');
await call('/api/track/sync', { method: 'POST', body: { retire: [{ id: 'm:ncaab:9001', mv: 'ncaab 6.0' }] } });
r = await call('/api/track/stats?src=model&days=0');
ok(!!r.data.pending.find(x => x.id === 'm:ncaab:9001'), "the current version's pick is never retired");
const oldV = base({ event: '9010', start: now + 3 * H, asof: now - 60e3, mv: 'ncaab 5.0', label: 'OLD 5.0 PICK' });
await call('/api/track/sync', { method: 'POST', body: { picks: [oldV] } });
r = await call('/api/track/sync', { method: 'POST', body: { retire: [{ id: 'm:ncaab:9010', mv: 'ncaab 6.0' }, { id: 'bad id', mv: 'ncaab 6.0' }] } });
ok(r.data.retired === 1, 'only well-formed retirements are accepted', r.data);
r = await call('/api/track/stats?src=model&days=0');
ok(!r.data.pending.find(x => x.id === 'm:ncaab:9010'), "an older version's pick for a game the new model passes is retired before the game");

console.log('closing lines');
const lines = (asof, l) => ({ lines: [{ id: 'm:ncaab:9001', asof, l }] });
r = await call('/api/track/sync', { method: 'POST', body: lines(now + 1000, { sh: -7.5, shp: -115, sap: -105, tl: 141.5, top: -110, tup: -110, mh: -300, ma: 240 }) });
ok(r.data.lines === 1, 'takes the current lines', r.data);
r = await call('/api/track/stats?src=model&days=0');
ok(row('m:ncaab:9001').cl === -7.5 && row('m:ncaab:9001').cp === -115, "keeps the pick's own side of the line (home −7.5, −115)", row('m:ncaab:9001'));
await call('/api/track/sync', { method: 'POST', body: lines(now + 500, { sh: -5, shp: -110, sap: -110 }) });
await call('/api/track/sync', { method: 'POST', body: lines(now + 3 * H, { sh: -9, shp: -110, sap: -110 }) });
r = await call('/api/track/stats?src=model&days=0');
ok(row('m:ncaab:9001').cl === -7.5, 'an older view or one from after the start does not change the close', row('m:ncaab:9001'));
r = await call('/api/track/open');
ok(Array.isArray(r.data.locked) && r.data.locked.some(x => x.id === 'm:ncaab:9001' && x.cl === -7.5 && x.mv === 'ncaab 6.0' && /DUKE/.test(x.why))
  && !r.data.locked.some(x => x.id === 'm:ncaab:9002' || x.id === 'm:ncaab:9010'), "open list carries the locked picks for every device (no passes, nothing retired)", r.data.locked);

console.log('my bets');
const myBet = base({ event: '9004', start: now - 3 * H, market: 'total', side: 'over', line: 141.5, price: -105, label: 'Over 141.5', units: 1.5, tier: 'strong', asof: now - 4 * H });
r = await call('/api/track/bet', { method: 'POST', body: { op: 'save', bet: myBet } });
ok(r.status === 200 && r.data.bet && r.data.bet.units === 1.5 && r.data.bet.id === 'u:ncaab:9004:total:over', 'saves a bet with my own stake', r.data);
r = await call('/api/track/bet', { method: 'POST', body: { op: 'save', bet: { ...myBet, price: -50 } } });
ok(r.status === 400, 'refuses a price that is not American odds', r.status);
r = await call('/api/track/bet', { method: 'POST', body: { op: 'save', bet: { ...myBet, event: '9006', market: 'spread', side: 'away', line: 3, label: 'UNC +3', units: 1 } } });
ok(r.status === 200, 'saves a second bet');
r = await call('/api/track/bet', { method: 'POST', body: { op: 'remove', id: 'u:ncaab:9006:spread:away' } });
ok(r.status === 200, 'removes a bet');
r = await call('/api/track/open');
ok(r.data.mine.length === 1 && r.data.mine[0].id === 'u:ncaab:9004:total:over', 'open list shows my remaining bet', r.data.mine.map(x => x.id));
ok(r.data.open.map(x => x.id).sort().join() === ['m:ncaab:9004:total', 'm:ncaab:9005', 'm:ncaab:9007', 'u:ncaab:9004:total:over'].sort().join(), 'open list: started, ungraded picks only', r.data.open.map(x => x.id));

console.log('grading');
r = await call('/api/track/grade', { method: 'POST', body: { grades: [
  { id: 'm:ncaab:9004:total', r: 'won', hs: 75, as: 70, cl: { tl: 142.5, top: -110, tup: -110 } }, { id: 'm:ncaab:9005', r: 'lost', hs: 75, as: 70, cl: { mh: -170, ma: 145 } },
  { id: 'u:ncaab:9004:total:over', r: 'won', hs: 75, as: 70 }, { id: 'm:ncaab:9001', r: 'won', hs: 1, as: 0 }, { id: 'bogus', r: 'won', hs: 1, as: 0 },
  { id: 'm:ncaab:9007', r: 'won', hs: 85, as: 73 },
] } });
ok(r.data.graded === 5, 'accepts well-formed grades only', r.data);
await call('/api/track/grade', { method: 'POST', body: { grades: [{ id: 'm:ncaab:9004:total', r: 'lost', hs: 0, as: 9 }] } });
r = await call('/api/track/stats?src=model&days=0');
const g4 = r.data.graded.find(x => x.id === 'm:ncaab:9004:total'), g5 = r.data.graded.find(x => x.id === 'm:ncaab:9005');
ok(g4 && g4.r === 'won' && Math.abs(g4.net - 2.1) < 1e-9, 'Strong +105 win pays 2.1u and stays graded', g4);
ok(g5 && g5.r === 'lost' && g5.net === -0.5, 'Lean loss costs 0.5u', g5);
ok(!!r.data.pending.find(x => x.id === 'm:ncaab:9001'), 'a future game cannot be graded early');
const s = r.data.summary;
ok(s.w === 2 && s.l === 1 && s.pend === 2 && s.gu === 2 && s.pu === 1 && Math.abs(s.net - 1.6) < 1e-9 && s.risked === 2.5, 'summary: record 2–1 counts the pass; +1.6u on 2.5u risked from the 2 unit picks; 2 pending (1 a pass)', s);
ok(r.data.tiers.length === 4 && r.data.daily.length === 1 && Math.abs(r.data.daily[0].net - 1.6) < 1e-9 && r.data.daily[0].w === 2 && r.data.daily[0].l === 1, 'tier groups and daily series: 2–1 that day, +1.6u', { tiers: r.data.tiers, daily: r.data.daily });
const passRow = r.data.tiers.find(x => x.k === 'pass'), g7 = r.data.graded.find(x => x.id === 'm:ncaab:9007');
ok(passRow && passRow.n === 2 && passRow.w === 1 && !passRow.risked && !passRow.net, 'passes get their own 0u tier row: 1–0, nothing risked', passRow);
ok(g7 && g7.r === 'won' && g7.u === 0 && !g7.net, 'a winning pass shows in results at 0u', g7);
const lgRow = r.data.leagues.find(x => x.k === 'ncaab'), mkRow = r.data.markets.find(x => x.k === 'spread');
ok(lgRow && lgRow.w === 2 && lgRow.l === 1 && Math.abs(lgRow.net - 1.6) < 1e-9 && mkRow && mkRow.w === 1 && !mkRow.risked, 'league and bet-type records count the pass; its units stay at 0', { lgRow, mkRow });
const cv = r.data.clv || {};
ok(cv.n === 2 && cv.beat === 1 && cv.worse === 1 && !cv.spread_n, 'beat the close, graded picks only: 1 of 2 (over 140.5 → 142.5; the favorite drifted to +145)', cv);
const c4 = r.data.graded.find(x => x.id === 'm:ncaab:9004:total');
ok(c4 && c4.cl === 142.5, "DraftKings' final total comes with the grade", c4);
r = await call('/api/track/stats?src=mine&days=7');
ok(r.data.summary.w === 1 && Math.abs(r.data.summary.net - 1.5 * 100 / 105) < 1e-3, 'my bets are graded on my own stake and price', r.data.summary);
r = await call('/api/track/stats?src=model&days=7');
ok(r.status === 200 && r.data.days === 7, 'range filter works');

console.log('combos');
const leg = (o) => ({ lg: 'ncaab', slate: '20261117', home: 'DUKE', away: 'UNC', ...o });
const combo = { id: 'x:test01', label: '3-pick combo', units: 1, price: 600, legs: [
  leg({ ev: '9004', start: now - 3 * H, market: 'spread', side: 'home', line: -4.5, label: 'DUKE −4.5' }),
  leg({ ev: '9005', start: now - 4 * H, market: 'ml', side: 'away', label: 'UNC ML' }),
  { lg: 'ncaaf', market: 'prop', label: 'Wayne Knight (UCLA)' },
] };
r = await call('/api/track/bet', { method: 'POST', body: { op: 'combo', combo: { ...combo, legs: combo.legs.slice(0, 1) } } });
ok(r.status === 400, 'a one-pick combo is refused', r.status);
r = await call('/api/track/bet', { method: 'POST', body: { op: 'combo', combo } });
ok(r.status === 200 && r.data.combo && r.data.combo.mk === 'combo' && r.data.combo.u === 1, 'saves a combo', r.data);
r = await call('/api/track/bet', { method: 'POST', body: { op: 'combo', combo } });
ok(r.status === 200, 'saving the same combo again updates it instead of duplicating');
r = await call('/api/track/open');
const oc = r.data.open.find(x => x.id === 'x:test01');
ok(oc && JSON.parse(oc.legs).length === 3, 'open list carries the combo and its picks', oc);
r = await call('/api/track/grade', { method: 'POST', body: { combos: [{ id: 'x:test01', legs: [{ i: 0, r: 'won', hs: 75, as: 70 }] }] } });
ok(r.data.combos === 1, 'grades one pick', r.data);
const comboRow = async () => (await call('/api/track/stats?src=mine&days=0')).data;
let st = await comboRow();
ok(st.pending.some(x => x.id === 'x:test01'), 'combo stays pending while picks are open');
await call('/api/track/bet', { method: 'POST', body: { op: 'leg', id: 'x:test01', i: 2, r: 'won' } });
await call('/api/track/grade', { method: 'POST', body: { combos: [{ id: 'x:test01', legs: [{ i: 1, r: 'won', hs: 70, as: 75 }, { i: 0, r: 'lost', hs: 0, as: 0 }] }] } });
st = await comboRow();
let g = st.graded.find(x => x.id === 'x:test01');
ok(g && g.r === 'won' && Math.abs(g.net - 6) < 1e-9, 'all picks hit: +600 on 1u pays 6u, and a graded pick is not re-graded', g && { r: g.r, net: g.net });
await call('/api/track/bet', { method: 'POST', body: { op: 'leg', id: 'x:test01', i: 2, r: 'clear' } });
st = await comboRow();
ok(st.pending.some(x => x.id === 'x:test01'), 'undoing a Hit puts the combo back to pending');
await call('/api/track/bet', { method: 'POST', body: { op: 'leg', id: 'x:test01', i: 2, r: 'lost' } });
st = await comboRow();
g = st.graded.find(x => x.id === 'x:test01');
ok(g && g.r === 'lost' && g.net === -1, 'one miss loses the combo', g && { r: g.r, net: g.net });
ok(st.markets.some(x => x.k === 'combo'), 'combos show up by bet type');
r = await call('/api/track/bet', { method: 'POST', body: { op: 'remove', id: 'x:test01' } });
st = await comboRow();
ok(r.status === 200 && !st.graded.some(x => x.id === 'x:test01'), 'removes a combo');

console.log('current vs earlier models');
{
  const all = (await call('/api/track/stats?src=model&days=0')).data;
  const rowsOf = d => [...(d.pending || []), ...(d.graded || [])];
  const cur = (await call('/api/track/stats?src=model&days=0&set=cur&mv=' + encodeURIComponent('ncaab 6.0|nba 9.9'))).data;
  const old = (await call('/api/track/stats?src=model&days=0&set=old&mv=' + encodeURIComponent('ncaab 6.0|nba 9.9'))).data;
  ok(rowsOf(cur).length > 0 && rowsOf(cur).every(x => x.mv === 'ncaab 6.0'), 'current models: only picks from the models named', rowsOf(cur).map(x => [x.id, x.mv]));
  ok(rowsOf(old).length > 0 && rowsOf(old).every(x => x.mv !== 'ncaab 6.0'), 'earlier models: every other pick, including ones from before sport models', rowsOf(old).map(x => [x.id, x.mv]));
  ok(cur.total + old.total === all.total && (cur.summary.n || 0) + (old.summary.n || 0) === (all.summary.n || 0), 'the two views add up to the combined one', { cur: cur.total, old: old.total, all: all.total });
  const sum = (a, b) => Math.round(((Number(a) || 0) + (Number(b) || 0)) * 1e4) / 1e4;
  ok(sum(cur.summary.net, old.summary.net) === Math.round((Number(all.summary.net) || 0) * 1e4) / 1e4, 'units add up too', { cur: cur.summary.net, old: old.summary.net, all: all.summary.net });
  ok(!(old.models || []).some(x => x.k === 'ncaab 6.0') && (cur.models || []).every(x => x.k === 'ncaab 6.0'), 'by-model rows follow the split', { cur: cur.models, old: (old.models || []).map(x => x.k) });
  const bad = (await call('/api/track/stats?src=model&days=0&set=cur&mv=' + encodeURIComponent("x' OR 1=1 --|NCAAB 6.0"))).data;
  ok(bad.total === 0 && bad.mv.length === 0, 'model names that are not "league x.y" are ignored', { total: bad.total, mv: bad.mv });
  const mine = (await call('/api/track/stats?src=mine&days=0&set=cur&mv=' + encodeURIComponent('ncaab 6.0'))).data;
  const mineAll = (await call('/api/track/stats?src=mine&days=0')).data;
  ok(mine.total === mineAll.total && mine.set === '', 'My bets ignore the model split', { mine: mine.total, all: mineAll.total });
}

console.log('side and total picks on one game (5.1)');
{
  const side = base({ league: 'nfl', event: '9401', start: now + 2 * H, asof: now - 60e3, mv: 'nfl 3.4', tier: 'lean', label: 'BUF −3.5', line: -3.5, home: 'BUF', away: 'MIA' });
  const tot = base({ league: 'nfl', event: '9401', start: now + 2 * H, asof: now - 60e3, mv: 'nfl 3.4', tier: 'strong', market: 'total', side: 'under', line: 44.5, label: 'Under 44.5', home: 'BUF', away: 'MIA', why: 'Wind: about 14 mph is forecast at kickoff.' });
  r = await call('/api/track/sync', { method: 'POST', body: { picks: [side, tot], lines: [{ id: 'm:nfl:9401', asof: now, l: { sh: -4, shp: -110, sap: -110, tl: 43.5, top: -110, tup: -110 } }] } });
  ok(r.status === 200 && r.data.picks === 2, 'takes both picks for one game', r.data);
  let st = (await call('/api/track/stats?src=model&days=0')).data;
  const pr = id => st.pending.find(x => x.id === id) || {};
  ok(pr('m:nfl:9401').mk === 'spread' && pr('m:nfl:9401:total').mk === 'total' && pr('m:nfl:9401:total').u === 2 && pr('m:nfl:9401').u === 0.5, 'the side at m:<league>:<event>, the total at …:total, each at its own stake', [pr('m:nfl:9401'), pr('m:nfl:9401:total')]);
  ok(pr('m:nfl:9401').cl === -4 && pr('m:nfl:9401:total').cl === 43.5, "the game's DraftKings lines reach both picks", [pr('m:nfl:9401').cl, pr('m:nfl:9401:total').cl]);
  const lk = (await call('/api/track/open')).data.locked || [];
  ok(lk.some(x => x.id === 'm:nfl:9401') && lk.some(x => x.id === 'm:nfl:9401:total' && x.market === 'total'), 'both are locked for every device', lk.map(x => x.id));
  r = await call('/api/track/sync', { method: 'POST', body: { retire: [{ id: 'm:nfl:9401:total', mv: 'nfl 3.5' }] } });
  st = (await call('/api/track/stats?src=model&days=0')).data;
  ok(r.data.retired === 1 && !st.pending.some(x => x.id === 'm:nfl:9401:total') && st.pending.some(x => x.id === 'm:nfl:9401'), "a newer model with no totals pick retires the old total, not the side", st.pending.filter(x => /9401/.test(x.id)).map(x => x.id));
  const done = base({ league: 'nfl', event: '9402', start: now - 3 * H, asof: now - 4 * H, mv: 'nfl 3.4', tier: 'solid', market: 'total', side: 'under', line: 44.5, label: 'Under 44.5' });
  await call('/api/track/sync', { method: 'POST', body: { picks: [done] } });
  r = await call('/api/track/grade', { method: 'POST', body: { grades: [{ id: 'm:nfl:9402:total', r: 'won', hs: 20, as: 17, cl: { sh: -3, shp: -110, sap: -110, tl: 42.5, top: -110, tup: -110 } }] } });
  ok(r.data.graded === 1, 'a totals pick is graded', r.data);
  st = (await call('/api/track/stats?src=model&days=0')).data;
  const gt = (st.graded || []).find(x => x.id === 'm:nfl:9402:total') || {};
  ok(gt.r === 'won' && gt.cl === 42.5, 'and keeps its closing total', gt);
}

console.log('big-game calls (5.0)');
{
  const c1 = base({ event: '9301', start: now + 2 * H, asof: now - 60e3, mv: 'ncaab 7.1', why: 'Our number has Duke by 6, 1.5 points better for Duke than the line.' });
  r = await call('/api/track/sync', { method: 'POST', body: { calls: [c1] } });
  ok(r.status === 200 && r.data.calls === 1, 'takes a call', r.data);
  let st = (await call('/api/track/stats?src=call&days=0')).data;
  const crow = () => st.pending.find(x => x.id === 'c:ncaab:9301') || {};
  ok(st.src === 'call' && crow().u === 1 && crow().tr == null && crow().mv === 'ncaab 7.1' && /Duke by 6/.test(crow().wy || ''), 'a call keeps its own record: one unit, no stars, its model and reason', crow());
  await call('/api/track/sync', { method: 'POST', body: { calls: [{ ...c1, side: 'away', line: 4.5, label: 'UNC +4.5', asof: now }] } });
  st = (await call('/api/track/stats?src=call&days=0')).data;
  ok(crow().lb === 'UNC +4.5' && crow().sd === 'away', 'a newer call before the game replaces it (calls follow the line)', crow());
  await call('/api/track/sync', { method: 'POST', body: { calls: [{ ...c1, label: 'OLD VIEW', asof: now - 10 * 60e3 }] } });
  st = (await call('/api/track/stats?src=call&days=0')).data;
  ok(crow().lb === 'UNC +4.5', 'an older view does not', crow());
  r = await call('/api/track/sync', { method: 'POST', body: { calls: [base({ event: '9303', start: now - 3 * H, asof: now - 60e3 })] } });
  ok(r.data.calls === 0, 'a call made after kickoff is refused', r.data);
  const model = (await call('/api/track/stats?src=model&days=0')).data;
  ok(![...(model.pending || []), ...(model.graded || [])].some(x => String(x.id).startsWith('c:')), 'calls stay out of the picks record');
  const done = base({ league: 'nfl', event: '9302', start: now - 3 * H, asof: now - 4 * H, mv: 'nfl 3.3', label: 'BUF −3.5', line: -3.5 });
  await call('/api/track/sync', { method: 'POST', body: { calls: [done] } });
  const open = (await call('/api/track/open')).data;
  ok((open.open || []).some(x => x.id === 'c:nfl:9302'), 'a started call is in the list to grade', (open.open || []).map(x => x.id));
  r = await call('/api/track/grade', { method: 'POST', body: { grades: [{ id: 'c:nfl:9302', r: 'won', hs: 27, as: 20 }] } });
  ok(r.data.graded === 1, 'a call is graded', r.data);
  st = (await call('/api/track/stats?src=call&days=0')).data;
  const g = (st.graded || []).find(x => x.id === 'c:nfl:9302') || {};
  ok(g.r === 'won' && Math.abs(Number(g.net) - 100 / 110) < 0.01, 'and wins its unit at its price', g);
}

console.log('one score a pick (6.0)');
{
  const stats = async (q = '') => (await call('/api/track/stats?src=model&days=0' + q)).data;
  const find = (d, id) => [...(d.pending || []), ...(d.graded || [])].find(x => x.id === id) || {};
  const send = body => call('/api/track/sync', { method: 'POST', body });
  const win = base({ league: 'nba', event: '9601', start: now + 2 * H, asof: now - 60e3, mv: 'nba 5.0', tier: 'win', market: 'ml', side: 'home', line: null, label: 'BOS to win', price: -180, conf: 66, p: 0.662, home: 'BOS', away: 'CLE', why: 'Our number gives BOS a 68% chance.' });
  const sprd = base({ league: 'nba', event: '9601', start: now + 2 * H, asof: now - 60e3, mv: 'nba 5.0', tier: 'line', market: 'spread', side: 'away', line: 6.5, label: 'CLE +6.5', price: -110, conf: 56, p: 0.56, home: 'BOS', away: 'CLE' });
  const tot = base({ league: 'nba', event: '9601', start: now + 2 * H, asof: now - 60e3, mv: 'nba 5.0', tier: 'line', market: 'total', side: 'over', line: 221.5, label: 'Over 221.5', price: -110, conf: 57, p: 0.57, home: 'BOS', away: 'CLE' });
  // a pick an older model left on the game
  await send({ picks: [base({ league: 'nba', event: '9601', start: now + 2 * H, asof: now - 5 * 60e3, mv: 'nba 4.3', tier: 'solid', side: 'away', line: 7.5, label: 'CLE +7.5', home: 'BOS', away: 'CLE' })] });
  r = await send({ picks: [win, sprd, tot], lines: [{ id: 'm:nba:9601', asof: now, l: { sh: -7, shp: -110, sap: -110, tl: 223, top: -110, tup: -110, mh: -200, ma: 170 } }] });
  ok(r.data.picks === 3, 'takes all three picks for one game', r.data);
  let d = await stats();
  const W = 'm:nba:9601', SP = 'm:nba:9601:spread', TT = 'm:nba:9601:total';
  ok(find(d, W).lb === 'BOS to win' && find(d, W).mv === 'nba 5.0', "the winner replaces an older model's pick on the game", find(d, W));
  ok([W, SP, TT].every(id => find(d, id).u === 1) && find(d, SP).mk === 'spread' && find(d, W).tr === 'win' && find(d, SP).tr === 'line', 'each has its own row, one unit', [W, SP, TT].map(id => find(d, id)));
  ok(find(d, W).cl == null && find(d, W).cp === -200 && find(d, SP).cl === 7 && find(d, TT).cl === 223, "the game's lines reach all three, each on its own side", [W, SP, TT].map(id => [find(d, id).cl, find(d, id).cp]));
  // who wins follows the news; the spread and total keep their first line
  await send({ picks: [{ ...win, side: 'away', label: 'CLE to win', price: 105, conf: 52, p: 0.521, asof: now - 30e3 }, { ...sprd, line: 5.5, label: 'CLE +5.5', asof: now - 30e3 }] });
  d = await stats();
  ok(find(d, W).lb === 'CLE to win' && find(d, W).cf === 52 && find(d, W).pr === 105, 'a newer forecast of who wins replaces the last one', find(d, W));
  ok(find(d, SP).lb === 'CLE +6.5', 'a spread keeps the line it was first taken at', find(d, SP));
  await send({ picks: [{ ...win, label: 'OLD VIEW', asof: now - 50e3 }] });
  ok(find(await stats(), W).lb === 'CLE to win', 'an older view does not');
  await send({ picks: [{ ...win, mv: 'nba 4.3', tier: 'solid', label: 'OLD PAGE', asof: now }] });
  ok(find(await stats(), W).lb === 'CLE to win', "a page left open on an older version can't replace a winner");
  const op = (await call('/api/track/open')).data.locked || [];
  ok(op.some(x => x.id === SP && x.tier === 'line' && x.conf === 56), 'every device gets the saved spread and its score', op.filter(x => /9601/.test(x.id)));
  await send({ picks: [{ ...win, asof: now + 1000 }] });
  // no longer a play: taken back before the game, and only the winner can be
  r = await send({ retire: [{ id: W, mv: 'nba 5.0', drop: 1 }, { id: SP, mv: 'nba 5.0', drop: 1 }, { id: TT, mv: 'nba 5.0' }] });
  d = await stats();
  ok(r.data.retired === 3 && !find(d, W).id && find(d, SP).id && find(d, TT).id, 'a winner that is no longer a play is taken back; saved spreads and totals stay', [r.data, W, SP, TT].map(x => (typeof x === 'string' ? [x, !!find(d, x).id] : x)));
  await send({ picks: [{ ...win, asof: now + 2000 }] });
  ok(find(await stats(), W).lb === 'BOS to win', 'and comes back when it is one again');
  r = await send({ retire: [{ id: SP, mv: 'nba 5.1' }] });
  ok(!find(await stats(), SP).id, 'a newer model retires an older spread');
  await send({ picks: [{ ...sprd, asof: now + 2500 }] });
  ok(!find(await stats(), SP).id, "and a page left open on the older one can't bring it back");
  // 6.5.1: unless it scores spreads and totals the same way and says so (keep)
  const cur51 = '&set=cur&mv=' + encodeURIComponent('nba 5.1'), [sp5, tot5, win5] = [sprd, tot, win].map(x => ({ ...x, event: '9605' })), W5 = 'm:nba:9605', S5 = W5 + ':spread', T5 = W5 + ':total';
  await send({ picks: [sp5, tot5, win5] });
  await send({ retire: [{ id: S5, mv: 'nba 5.1', keep: 'nba 5.0' }] });
  let kept = find(await stats(cur51), S5);
  ok(kept.mv === 'nba 5.1' && kept.lb === sprd.label && kept.ln === sprd.line, 'a newer model can keep an older spread at its first line', kept);
  await send({ retire: [{ id: S5, mv: 'nba 5.1', keep: 'nba 5.0' }], picks: [{ ...sp5, mv: 'nba 5.1', line: sprd.line - 2, label: 'LATER LINE', asof: now + 3000 }] });
  kept = find(await stats(cur51), S5);
  ok(kept.lb === sprd.label && kept.ln === sprd.line, 'and its own later line does not replace it', kept);
  // 6.5.2: a page left open on the older version
  await send({ retire: [{ id: S5, mv: 'nba 5.0' }], picks: [{ ...sp5, line: sprd.line - 3, label: 'OLD PAGE', asof: now + 4000 }] });
  kept = find(await stats(cur51), S5);
  ok(kept.mv === 'nba 5.1' && kept.lb === sprd.label, "an older page can't take it down or replace it", kept);
  await send({ retire: [{ id: T5, mv: 'nba 5.1', keep: 'nba 4.9' }, { id: W5, mv: 'nba 5.1', keep: 'nba 5.0' }] });
  d = await stats();
  ok(!find(d, T5).id && !find(d, W5).id, 'only the version it names is kept, and never a winner', [find(d, T5), find(d, W5)]);
  await send({ retire: [{ id: S5, mv: 'nba 5.10' }] });
  ok(!find(await stats(), S5).id, 'one that keeps nothing retires it (5.10 is newer than 5.1)');
  // started games: the last forecast before the start is the one graded
  const st2 = { start: now - 3 * H }, winD = { ...win, event: '9602', ...st2, asof: now - 4 * H, conf: 71, p: 0.71 };
  await send({ picks: [winD, { ...sprd, event: '9602', ...st2, asof: now - 4 * H }, { ...win, event: '9603', ...st2, asof: now - 4 * H, conf: 63, p: 0.63 }, { ...win, event: '9604', ...st2, asof: now - 4 * H, conf: 64, p: 0.64 }] });
  await send({ picks: [{ ...winD, side: 'away', label: 'TOO LATE', asof: now - 60e3 }], retire: [{ id: 'm:nba:9602', mv: 'nba 5.0', drop: 1 }] });
  ok(find(await stats(), 'm:nba:9602').lb === 'BOS to win', 'nothing changes a forecast after the start, not even taking it back');
  r = await call('/api/track/grade', { method: 'POST', body: { grades: [{ id: 'm:nba:9602', r: 'won', hs: 110, as: 100 }, { id: 'm:nba:9602:spread', r: 'lost', hs: 110, as: 100, cl: { sh: -8, shp: -110, sap: -110 } }, { id: 'm:nba:9603', r: 'won', hs: 110, as: 100 }, { id: 'm:nba:9604', r: 'lost', hs: 90, as: 100 }] } });
  ok(r.data.graded === 4, 'a winner and a spread are graded', r.data);
  d = await stats('&set=cur&mv=' + encodeURIComponent('nba 5.0'));
  ok(Math.abs(find(d, 'm:nba:9602').net - 100 / 180) < 1e-3 && find(d, 'm:nba:9602:spread').cl === 8, 'at one unit and its price, the spread with its closing line', [find(d, 'm:nba:9602'), find(d, 'm:nba:9602:spread')]);
  const sc = k => (d.scores || []).find(x => x.k === k) || {};
  ok(sc('70').w === 1 && sc('70').l === 0 && Math.abs(sc('70').said - 71) < 1e-6 && sc('60').w === 1 && sc('60').l === 1 && Math.abs(sc('60').said - 63.5) < 1e-6 && sc('50').l === 1, 'results by score: what we said against how often it came through', d.scores);
  ok(d.clv.n === 1 && d.clv.worse === 1, 'line moves count for the spread only: a forecast has no line to beat', d.clv);
  const old = await stats('&set=old&mv=' + encodeURIComponent('nba 5.0'));
  ok(!(old.scores || []).length, 'star picks from earlier models have no score bands', old.scores);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
