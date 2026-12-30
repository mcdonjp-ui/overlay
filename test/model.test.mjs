import assert from 'node:assert/strict';
import * as M from '../src/client/model.js';
import '../src/client/models/all.js';
import * as RT from '../src/client/ratings.js';
import * as IJ from '../src/client/injuries.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b} ± ${tol}`);
let n = 0; const ok = (name) => { n++; console.log('  ✓', name); };

// --- math
near(M.phi(0), 0.5, 1e-9, 'phi(0)'); near(M.phi(1.96), 0.975, 1e-3, 'phi(1.96)'); near(M.phi(-1.0), 0.1587, 1e-3, 'phi(-1)');
near(M.amToProb(-110), 0.5238, 1e-3, '-110'); near(M.amToProb(150), 0.4, 1e-9, '+150');
assert.equal(M.amToProb(50), null); assert.equal(M.probToAm(0.8), -400); assert.equal(M.probToAm(0.25), 300);
ok('odds and normal math');

// --- names
const T = (displayName, location, name, short) => ({ displayName, location, name, shortDisplayName: short || location });
assert.equal(M.teamSim('Los Angeles Lakers', T('Los Angeles Lakers', 'Los Angeles', 'Lakers')), 1);
assert.ok(M.teamSim('Los Angeles Clippers', T('LA Clippers', 'LA', 'Clippers')) >= 0.5, 'clippers');
assert.ok(M.teamSim('Los Angeles Clippers', T('Los Angeles Lakers', 'Los Angeles', 'Lakers')) < 0.5, 'clippers≠lakers');
assert.ok(M.teamSim('Miami Hurricanes', T('Miami (OH) RedHawks', 'Miami (OH)', 'RedHawks')) < 0.5, 'miami≠miami oh');
assert.ok(M.teamSim("St. John's Red Storm", T("St. John's Red Storm", "St. John's", 'Red Storm')) === 1, 'st johns');
assert.ok(M.teamSim('Montréal Canadiens', T('Montreal Canadiens', 'Montreal', 'Canadiens')) === 1, 'accents');
assert.ok(M.teamSim("Hawaii Rainbow Warriors", T("Hawai'i Rainbow Warriors", "Hawai'i", 'Rainbow Warriors')) >= 0.5, 'hawaii');
ok('team-name matching');

const games = [
  { id: 'g1', date: '2026-11-06T03:00Z', home: { team: T('LA Clippers', 'LA', 'Clippers') }, away: { team: T('Los Angeles Lakers', 'Los Angeles', 'Lakers') } },
  { id: 'g2', date: '2026-11-06T00:00Z', home: { team: T('Boston Celtics', 'Boston', 'Celtics') }, away: { team: T('Miami Heat', 'Miami', 'Heat') } },
];
const events = [
  { id: 'e2', commence_time: '2026-11-06T00:10:00Z', home_team: 'Boston Celtics', away_team: 'Miami Heat', bookmakers: [] },
  { id: 'e1', commence_time: '2026-11-06T03:00:00Z', home_team: 'Los Angeles Lakers', away_team: 'Los Angeles Clippers', bookmakers: [] }, // neutral-site style swap
];
const mm = M.matchOdds(games, events);
assert.equal(mm.get('g2').event.id, 'e2'); assert.equal(mm.get('g2').swapped, false);
assert.equal(mm.get('g1').event.id, 'e1'); assert.equal(mm.get('g1').swapped, true);
ok('event matching incl. swapped home/away');

// --- market consensus
const book = (title, hML, aML, hp, hSp, aSp, tot, o, u) => ({ key: title.toLowerCase(), title, markets: [
  { key: 'h2h', outcomes: [{ name: 'Kansas City Chiefs', price: hML }, { name: 'New York Jets', price: aML }] },
  { key: 'spreads', outcomes: [{ name: 'Kansas City Chiefs', price: hSp, point: hp }, { name: 'New York Jets', price: aSp, point: -hp }] },
  { key: 'totals', outcomes: [{ name: 'Over', price: o, point: tot }, { name: 'Under', price: u, point: tot }] },
] });
const ev = { id: 'x', commence_time: '2026-11-08T18:00:00Z', home_team: 'Kansas City Chiefs', away_team: 'New York Jets', bookmakers: [
  book('DraftKings', -395, 310, -9.5, -110, -110, 41.5, -110, -110),
  book('FanDuel', -410, 320, -9.5, -108, -112, 41.5, -105, -115),
  book('BetMGM', -380, 300, -9.0, -115, -105, 42.0, -110, -110),
] };
const mk = M.buildMarket(ev, false);
assert.equal(mk.books, 3); assert.equal(mk.spread.line, -9.5); assert.equal(mk.total.line, 41.5);
assert.equal(mk.spread.home.best.point, -9.0); assert.equal(mk.spread.home.best.book, 'BetMGM');
assert.equal(mk.total.over.best.point, 41.5); assert.equal(mk.total.under.best.point, 42.0);
assert.equal(mk.ml.away.best.price, 320); near(mk.ml.fairHome, 0.766, 0.01, 'fair home');
const mkSwapped = M.buildMarket(ev, true);
near(mkSwapped.ml.fairHome, 1 - mk.ml.fairHome, 1e-9, 'swapped orientation');
ok('market consensus, best lines, orientation');

// --- standings ratings + NFL projection
const L = M.LEAGUES.nfl;
const cur = new Map([['12', { gp: 8, pf: 220, pa: 160 }], ['20', { gp: 8, pf: 150, pa: 210 }], ['1', { gp: 8, pf: 180, pa: 180 }]]);
const prev = new Map([['12', { gp: 17, pf: 440, pa: 330 }], ['20', { gp: 17, pf: 300, pa: 400 }], ['1', { gp: 17, pf: 370, pa: 370 }]]);
const R = M.standingsRatings(cur, prev, L);
const kc = R.teams.get('12'), nyj = R.teams.get('20');
assert.ok(kc.off > R.lg && kc.def < R.lg, 'KC above average'); assert.ok(nyj.off < R.lg && nyj.def > R.lg, 'NYJ below average');
const nflIn = { league: 'nfl', neutral: false, ratings: { home: kc, away: nyj }, lg: R.lg, labels: { home: 'KC', away: 'NYJ' },
  injuries: { home: { adj: 0 }, away: { adj: 0 } }, outdoor: true, weather: { temp: 41, gust: 12, precip: 10, cond: 7 } };
const g = M.projectGame({ ...nflIn, market: mk });
assert.ok(g.ok); assert.equal(g.winner.side, 'home');
assert.ok(g.proj.margin > 4 && g.proj.margin < 16, 'margin plausible ' + g.proj.margin);
assert.ok(g.proj.total > 34 && g.proj.total < 50, 'total plausible ' + g.proj.total);
near(g.bets.ml.home.p + g.bets.ml.away.p, 1, 1e-9, 'the two win chances add up');
assert.equal(g.best, null, 'no Overlay ratings: no pick');
console.log('    NFL sample →', JSON.stringify({ proj: { h: g.proj.homePts, a: g.proj.awayPts, m: g.proj.margin, t: g.proj.total, pHome: +g.proj.pHome.toFixed(3) } }));
ok('NFL projection is sane and complete');

// determinism
assert.deepEqual(JSON.parse(JSON.stringify(M.projectGame({ ...nflIn, market: mk }))), JSON.parse(JSON.stringify(g)));
ok('same inputs → identical output');

// injuries lower the injured team's projection
const inj = M.injuryImpact('nfl', [{ cat: 'passingLeader', name: 'Patrick Mahomes' }, { cat: 'rushingLeader', name: 'Isiah Pacheco' }],
  [{ name: 'Patrick Mahomes', status: 'Out', pos: 'QB' }, { name: 'Someone Else', status: 'Out', pos: 'WR' }]);
assert.equal(inj.adj, -4); assert.equal(inj.flagged.length, 1);
const gn = M.projectGame(nflIn), gi = M.projectGame({ ...nflIn, injuries: { home: inj, away: { adj: 0 } } });
near(gn.proj.margin - gi.proj.margin, 4, 0.11, 'QB out moves the margin');
ok('injury impact (starting QB out ≈ −4)');

// weather
assert.equal(M.weatherAdjustment({ gust: 22, precip: 75, temp: 18, cond: 22 }), -4);
assert.equal(M.weatherAdjustment({ gust: 8, precip: 0, temp: 70, cond: 1 }), 0);
ok('weather adjustment');

// --- hockey distribution
const d = M.hockeyDist(3.05, 3.05);
near(d.reduce((s, c) => s + c.p, 0), 1, 1e-9, 'dist sums to 1');
const pHomeEq = d.filter(c => c.m > 0).reduce((s, c) => s + c.p, 0);
const over65 = d.filter(c => c.t > 6.5).reduce((s, c) => s + c.p, 0);
const over55 = d.filter(c => c.t > 5.5).reduce((s, c) => s + c.p, 0);
const pl = d.filter(c => c.m >= 2).reduce((s, c) => s + c.p, 0);
const meanT = d.reduce((s, c) => s + c.p * c.t, 0);
console.log('    NHL even teams →', { pHome: +pHomeEq.toFixed(3), over55: +over55.toFixed(3), over65: +over65.toFixed(3), homeMinus15: +pl.toFixed(3), meanTotal: +meanT.toFixed(2) });
near(pHomeEq, 0.51, 0.02, 'even teams'); assert.ok(over65 > 0.33 && over65 < 0.5, 'over 6.5'); assert.ok(over55 > 0.52 && over55 < 0.68, 'over 5.5');
near(meanT, 6.1, 0.35, 'mean total');
ok('hockey goal model calibrated');

// --- NCAAB via BPI (Duke vs Coastal Carolina; ESPN had Duke 99.5%)
const gb = M.projectGame({ league: 'ncaab', ratings: { home: { bpi: 22.78, bpiOff: 11.2, bpiDef: 11.59 }, away: { bpi: -9.5, bpiOff: -4.5, bpiDef: -5.0 } }, labels: { home: 'DUKE', away: 'CCU' } });
assert.ok(gb.ok && gb.proj.pHome >= 0.99, 'duke heavy fav ' + gb.proj.pHome);
assert.ok(gb.proj.total > 120 && gb.proj.total < 175, 'ncaab total ' + gb.proj.total);
assert.equal(gb.best, null, 'no market → no pick');
ok('NCAAB BPI projection');

// --- NCAAF via FPI + recent scoring
const rh = M.recentRating([{ for: 42, against: 19 }, { for: 38, against: 10 }, { for: 31, against: 24 }, { for: 45, against: 14 }], 28, 3);
const ra = M.recentRating([{ for: 35, against: 21 }, { for: 28, against: 27 }, { for: 41, against: 17 }], 28, 3);
const gf = M.projectGame({ league: 'ncaaf', ratings: { home: { fpi: 28.7 }, away: { fpi: 22.1 } }, recent: { home: rh, away: ra }, labels: { home: 'OSU', away: 'ORE' }, outdoor: true, weather: { temp: 55, gust: 12, precip: 0, cond: 4 } });
assert.ok(gf.ok && gf.proj.margin > 6 && gf.proj.margin < 12, 'fpi margin ' + gf.proj.margin);
assert.ok(gf.proj.total > 40 && gf.proj.total < 70, 'ncaaf total ' + gf.proj.total);
ok('NCAAF FPI projection');

// missing ratings → no projection
assert.equal(M.projectGame({ league: 'ncaaf', ratings: { home: { fpi: 10 }, away: null } }).ok, false);
ok('missing ratings handled');

// --- grading
const best = { market: 'spread', side: 'home', line: -9.5 };
assert.equal(M.gradePick(best, 27, 17), 'won'); assert.equal(M.gradePick(best, 24, 17), 'lost');
assert.equal(M.gradePick({ market: 'total', side: 'over', line: 41 }, 21, 20), 'push');
assert.equal(M.gradePick({ market: 'ml', side: 'away' }, 20, 23), 'won');
ok('pick grading');

assert.equal(M.fmtLine(-9.5), '−9.5'); assert.equal(M.fmtLine(3), '+3'); assert.equal(M.fmtLine(0), 'PK'); assert.equal(M.fmtPrice(-110), '−110'); assert.equal(M.fmtPrice(250), '+250');
ok('formatting');

// --- line sources
const mkt = (homeLine, fairHome, total, fairOver, books) => ({ books, ml: { fairHome, fairAway: 1 - fairHome, home: { price: -150 }, away: { price: 130 } },
  spread: { line: homeLine, homeLine, awayLine: -homeLine, fairHome: 0.5, home: { price: -110 }, away: { price: -110 } }, total: { line: total, fairOver, over: { price: -110 }, under: { price: -110 } } });
const booksMk = mkt(-3.5, 0.6, 47.5, 0.5, 9), liveSame = mkt(-3.5, 0.61, 47.5, 0.51, 1), liveMoved = mkt(-4.5, 0.62, 47.5, 0.5, 1);
let bl = M.blendMarkets(booksMk, liveSame, 30);
assert.equal(bl.src, 'books'); assert.equal(bl.books, 9);
bl = M.blendMarkets(booksMk, liveSame, 600);
assert.equal(bl.src, 'books'); assert.equal(bl.checked, true); assert.equal(bl.spread.homeLine, -3.5);
bl = M.blendMarkets(booksMk, liveMoved, 600);
assert.equal(bl.src, 'mixed'); assert.equal(bl.from.spread, 'live'); assert.equal(bl.from.total, 'books'); assert.equal(bl.from.ml, 'books'); assert.equal(bl.spread.homeLine, -4.5);
bl = M.blendMarkets(null, liveMoved, Infinity);
assert.equal(bl.src, 'live'); assert.equal(bl.books, 1);
bl = M.blendMarkets(booksMk, null, 600);
assert.equal(bl.src, 'books'); assert.equal(bl.checked, false);
assert.equal(M.blendMarkets(null, null, 0), null);
ok('multi-book consensus kept while the live line agrees');

// --- college basketball pace
const cbb = (pace) => M.projectGame({ league: 'ncaab', ratings: { home: { bpi: 10, bpiOff: 6, bpiDef: 4 }, away: { bpi: 4, bpiOff: 3, bpiDef: 1 } }, pace });
const flat = cbb(null), avg = cbb({ home: 70, away: 70, lg: 70 }), fast = cbb({ home: 77, away: 77, lg: 70 }), slow = cbb({ home: 63, away: 63, lg: 70 });
near(avg.proj.total, flat.proj.total, 0.05, 'average pace changes nothing');
assert.ok(fast.proj.total > flat.proj.total + 10, `two fast teams project higher: ${fast.proj.total} vs ${flat.proj.total}`);
assert.ok(slow.proj.total < flat.proj.total - 10, `two slow teams project lower: ${slow.proj.total} vs ${flat.proj.total}`);
near(fast.proj.pace.poss, 84.7, 0.05, 'possessions = home pace × away pace ÷ average');
assert.ok(Math.abs(fast.proj.margin - 3.2) > Math.abs(flat.proj.margin - 3.2), 'the margin grows with possessions');
assert.ok(fast.proj.pace && !flat.proj.pace, 'pace shows when it was used'); assert.deepEqual(fast.proj.parts.map(p => p.key), ['bpi']);
ok('college basketball pace');

// --- college basketball: the scoring level comes in from the page (fitted to the slate's lines)
const lvl = lg => M.projectGame({ league: 'ncaab', ratings: { home: { bpi: 10, bpiOff: 6, bpiDef: 4 }, away: { bpi: 4, bpiOff: 3, bpiDef: 1 } }, lg });
near(lvl(76).proj.total - lvl(72).proj.total, 8, 0.05, 'four more points a team = eight more on the total');
assert.equal(lvl(76).proj.lgBase, 76); assert.equal(lvl(null).proj.lgBase, null);
near(lvl(null).proj.total, lvl(M.LEAGUES.ncaab.lgFallback).proj.total, 1e-9, 'no fit → the fallback level');
ok('college scoring level');

// --- college basketball: BPI and Torvik averaged
const tvIn = { home: { oe: 115, de: 98, t: 70 }, away: { oe: 104, de: 104, t: 66 }, lg: { oe: 106.6, t: 68 } };
const bOnly = M.projectGame({ league: 'ncaab', ratings: { home: { bpi: 10, bpiOff: 6, bpiDef: 4 }, away: { bpi: 4, bpiOff: 3, bpiDef: 1 } }, lg: 75 });
const both = M.projectGame({ league: 'ncaab', ratings: { home: { bpi: 10, bpiOff: 6, bpiDef: 4 }, away: { bpi: 4, bpiOff: 3, bpiDef: 1 } }, lg: 75, torvik: tvIn });
const possT = 70 * 66 / 68, hpT = 115 * 104 / 106.6 * possT / 100 + 1.6, apT = 104 * 98 / 106.6 * possT / 100 - 1.6;
near(both.proj.parts.find(p => p.key === 'torvik').margin, hpT - apT, 0.06, 'Torvik margin, KenPom-style');
near(both.proj.margin, (1.5 * bOnly.proj.margin + (hpT - apT)) / 2.5, 0.08, 'margins averaged, BPI counting half again as much');
near(both.proj.total, (1.5 * bOnly.proj.total + hpT + apT) / 2.5, 0.08, 'totals too');
assert.equal(both.best, null, 'neither is ours: no pick');
assert.deepEqual(both.proj.parts.map(p => p.key), ['bpi', 'torvik']);
const tOnly = M.projectGame({ league: 'ncaab', ratings: {}, torvik: tvIn });
assert.ok(tOnly.ok && tOnly.proj.parts.map(p => p.key).join() === 'torvik', 'Torvik alone still projects');
ok('BPI + Torvik ensemble');

// --- NFL: FPI and season scoring averaged
const calm = M.projectGame({ league: 'nfl', neutral: false, ratings: { home: kc, away: nyj }, lg: R.lg, labels: { home: 'KC', away: 'NYJ' } });
const piG = M.projectGame({ league: 'nfl', neutral: false, ratings: { home: kc, away: nyj }, lg: R.lg, pi: { home: { fpi: 5 }, away: { fpi: -3 } }, labels: { home: 'KC', away: 'NYJ' } });
const fpiPart = piG.proj.parts.find(p => p.key === 'fpi');
near(fpiPart.margin, 5 - -3 + M.LEAGUES.nfl.hfa, 0.05, 'FPI margin + home edge');
near(piG.proj.margin, (fpiPart.margin * 1 + calm.proj.margin * 3.5) / 4.5, 0.08, 'weighted with season scoring (3.5 to 1 without Overlay ratings)');
near(piG.proj.total, calm.proj.total, 0.05, 'FPI has no total, so scoring keeps it');
const noPi = M.projectGame({ league: 'nfl', neutral: false, ratings: { home: kc, away: nyj }, lg: R.lg, pi: { home: null, away: { fpi: 2 } }, labels: { home: 'KC', away: 'NYJ' } });
assert.deepEqual(noPi.proj.parts.map(p => p.key), ['scoring'], 'a missing rating drops out');
ok('NFL FPI + season scoring');

// --- who wins: 60% ours, 40% DraftKings' price (6.0)
const labels = { home: 'H', away: 'A' }, L6 = p => Math.log(p / (1 - p)), S6 = z => 1 / (1 + Math.exp(-z));
const ratings = { home: { bpi: 14, bpiOff: 8, bpiDef: 6 }, away: { bpi: 2, bpiOff: 1, bpiDef: 1 } };
// ovIn(m): Overlay ratings with the home team m points better at home or away (no home edge of its own).
const ovIn = m => ({ R: { lgE: 100, lgT: 70, hca: 0 }, home: { o: 100 + m / 0.7, d: 100, t: 70 }, away: { o: 100, d: 100, t: 70 } });
const dkOf = (home, total, mlH, mlA, o = {}) => ({ book: 'DraftKings', spread: home == null ? null : { home, homeOpen: o.open ?? home, homePrice: o.hp ?? -110, awayPrice: o.ap ?? -110 },
  total: total == null ? null : { line: total, open: o.topen ?? total, overPrice: -110, underPrice: -110 }, ml: mlH == null ? null : { home: mlH, away: mlA, homeOpen: mlH, awayOpen: mlA } });
const cbIn = (m, extra = {}) => ({ league: 'ncaab', labels, overlay: ovIn(m), tr: { home: m, away: 0 }, ...extra });
const w0 = M.projectGame(cbIn(6)), w1 = M.projectGame(cbIn(6, { dk: dkOf(-2.5, null, -140, 120) }));
const zCb = 0.0664 * 6 + 0.0992 * (6 + 3.2) - 0.0487, fairCb = M.noVig(-140, 120);
near(w0.proj.pHome, M.trimChance(S6(zCb), 0.015), 1e-9, 'no price: our chance alone');
near(w1.proj.ours.pHome, S6(zCb), 1e-9, 'ours is kept beside the blend');
near(w1.proj.price.pHome, fairCb, 1e-9, "DraftKings' price without its cut");
near(w1.proj.pHome, S6(0.6 * zCb + 0.4 * L6(fairCb)) - 0.015, 1e-9, '60% ours, 40% the price, in log-odds; then 1.5 points off (8.1)');
for (const [a, b] of [[0.6, 0.585], [0.75, 0.735], [0.8, 0.785], [0.85, 0.8425], [0.9, 0.9], [0.97, 0.97], [0.5, 0.5], [0.51, 0.505], [0.4, 0.415]]) near(M.trimChance(a, 0.015), b, 1e-9, `the trim: ${a} -> ${b}`);
near(w1.proj.margin, 0.6 * w1.proj.ours.margin + 0.4 * 2.5, 0.11, 'the projected margin is the same mix of ours and the line');
near(w1.proj.pieces.reduce((t, x) => t + x.pts, 0), w1.proj.ours.margin, 0.06, 'the pieces add up to our number');
assert.equal(w1.model.version, '8.1');
// The projected score never says one team while the pick says the other.
for (const [m, line, h, a] of [[1, 2.5, 125, -145], [-3, -4.5, -190, 160], [0.4, -1.5, -118, -102], [8, 3.5, 150, -175], [-9, -9.5, -420, 330]]) {
  const x = M.projectGame(cbIn(m, { dk: dkOf(line, 140, h, a) }));
  assert.equal(x.proj.margin > 0, x.best.side === 'home', `margin ${x.proj.margin} and the pick (${x.best.label}) agree`);
  assert.equal(x.winner.side, x.best.side); assert.equal(x.best.conf, Math.max(50, Math.round(100 * x.winner.p)), 'the score is the chance out of 100');
}
// Only a spread posted: its size stands in for the price.
near(M.projectGame(cbIn(6, { dk: dkOf(-6.5, null, null) })).proj.price.pHome, S6(6.5 / 6.611), 1e-9, 'no moneyline: the chance a 6.5-point favorite has');
ok("who wins: ours 60%, DraftKings' price 40%, and the score agrees");

// --- Pinnacle counts three times in the consensus
const pin = { id: 'p', commence_time: '2026-11-08T18:00:00Z', home_team: 'Kansas City Chiefs', away_team: 'New York Jets', bookmakers: [
  book('DraftKings', -400, 310, -7.5, -110, -110, 41.5, -110, -110), book('FanDuel', -400, 310, -7.5, -110, -110, 41.5, -110, -110),
  { ...book('Pinnacle', -300, 260, -6.5, -105, -105, 42.5, -105, -105), key: 'pinnacle' }] };
const pm = M.buildMarket(pin, false);
assert.equal(pm.books, 3, 'three distinct books'); assert.equal(pm.sharp, true);
assert.equal(pm.spread.line, -6.5, `Pinnacle's line wins the weighted median: ${pm.spread.line}`);
assert.equal(pm.total.line, 42.5);
ok('sharp books weighted');

// --- every sport has its own model, version, sources, inputs and test record (6.0)
for (const [k, v] of Object.entries({ ncaab: '8.1', nfl: '4.1', nba: '5.0', nhl: '5.0', ncaaf: '5.1' })) {
  const S = M.sportModel(k), T6 = S.tests;
  assert.ok(S && S.version === v && S.K > 0 && S.sources.length >= 3 && S.inputs.length >= 3, `${k} model ${S && S.version}`);
  for (const b of ['all', 'big', 'hi']) assert.ok(T6[b][0] > 0.55 * T6[b][1] && T6[b][0] < T6[b][1], `${k} ${b}: a real record`);
  assert.ok(T6.hi[0] / T6.hi[1] > T6.all[0] / T6.all[1], `${k}: a higher score wins more often`);
}
assert.equal(piG.model.label, 'NFL model'); assert.equal(piG.best, null); assert.equal(piG.tot, null);
ok('one model per sport, each with its version, inputs and test record');

// --- DraftKings lines as ESPN carries them
const espnOdds = (hOpen, hCur, tOpen, tCur, mlH, mlA, mlHo, mlAo) => ({ provider: { name: 'DraftKings' }, spread: hCur, overUnder: tCur,
  pointSpread: { home: { open: { line: String(hOpen), odds: '-110' }, close: { line: String(hCur), odds: '-108' } }, away: { open: { line: String(-hOpen), odds: '-110' }, close: { line: String(-hCur), odds: '-112' } } },
  total: { over: { open: { line: 'o' + tOpen, odds: '-110' }, close: { line: 'o' + tCur, odds: '-110' } }, under: { open: { line: 'u' + tOpen, odds: '-110' }, close: { line: 'u' + tCur, odds: '-105' } } },
  moneyline: { home: { open: { odds: String(mlHo) }, close: { odds: String(mlH) } }, away: { open: { odds: String(mlAo) }, close: { odds: String(mlA) } } } });
const dk1 = M.espnDkLines(espnOdds(-10.5, -10.5, 141.5, 141.5, -600, 425, -600, 425));
assert.deepEqual([dk1.spread.home, dk1.spread.homeOpen, dk1.spread.awayPrice, dk1.total.line, dk1.total.underPrice, dk1.ml.home], [-10.5, -10.5, -112, 141.5, -105, -600]);
assert.equal(M.espnDkLines({ pointSpread: { home: { close: { line: 'PK', odds: '-110' } }, away: { close: { line: 'PK', odds: '-110' } } } }).spread.home, 0, "pick'em");
assert.equal(M.espnDkLines(null), null);
ok('DraftKings open and current lines');

// --- 6.0: three scores a game (who wins, the spread, the total), on one scale
assert.deepEqual([[13, -3, -3], [12, -3, -3], [7, -3, -3], [2, -3, -3], [0, -3, -3], [13, -3, -4], [13, -3, -3.5], [NaN, -3, -3], [13, null, null]].map(x => M.freshness(...x)), [1, 1, 0.5, 0, 0, 0.5, 1, 0, 1],
  'an early line counts in full 12+ hours out, fades to nothing 2 hours out, and half as much once it has moved a point');
const cbAt = (m, dk, extra = {}) => M.projectGame(cbIn(m, { dk, hoursToStart: 20, ...extra }));
let p = cbAt(6, dkOf(-2.5, 140, -140, 120));
assert.deepEqual([p.best.market, p.best.label, p.best.price, p.best.tier.key, p.best.mv], ['ml', 'H to win', -140, 'win', 'ncaab 8.1']);
assert.ok(p.best.conf >= 60 && p.best.play, 'scored 60 or more at a fair price: one of our plays ' + p.best.conf);
assert.deepEqual([p.best.why.kind, p.best.why.ours, p.best.why.price, p.best.why.heavy], ['win', Math.round(100 * p.proj.ours.pHome), Math.round(100 * p.proj.price.pHome), false]);
p = cbAt(0.5, dkOf(-1.5, 140, -125, 105));
assert.ok(p.best.conf < 60 && !p.best.play, 'under 60 in an ordinary game: shown, not a play');
assert.ok(cbAt(0.5, dkOf(-1.5, 140, -125, 105), { major: true }).best.play, 'the same game on national TV: a play');
p = cbAt(14, dkOf(-12.5, 140, -900, 600), { major: true });
assert.ok(p.best.conf >= 80 && !p.best.play && p.best.why.heavy, 'priced past −400: our pick, but not a play, even in a big game');
assert.ok(!cbAt(14, dkOf(-12.5, 140, null)).best.play && cbAt(14, dkOf(-12.5, 140, null)).best.price === null, 'no moneyline posted: a score, no play');
assert.equal(M.projectGame({ league: 'ncaab', labels, ratings, dk: dkOf(-2.5, 140, -140, 120), major: true }).best, null, 'BPI alone is not our model: no scores');
// the spread: how far our number is from the line, worth something early (NCAAB: .0641 a point, up to 8)
const spOf = (m, line, { open, ...extra } = {}) => cbAt(m, dkOf(line, 140, null, null, { open }), extra).sp;
const ours6 = M.projectGame(cbIn(6)).proj.ours.margin; // about 8.4 with home court
p = spOf(6, -2.5);
const gap = 6.611 * zCb - 2.5;
near(p.p, S6(0.0641 * gap), 1e-9, 'early: .0641 of log-odds a point off the line');
assert.ok(p.side === 'home' && p.line === -2.5 && p.label === 'H −2.5' && p.tier.key === 'line' && p.play && p.conf >= 55, 'a play at 55 or more ' + JSON.stringify(p.why));
assert.deepEqual([p.why.kind, p.why.gap, p.why.our, p.why.early], ['spread', M.r1(gap), ours6, true]);
near(spOf(6, -2.5, { hoursToStart: 1 }).p, S6(0.01 * gap), 1e-9, 'an hour before the game the line has caught up: close to even');
assert.ok(!spOf(6, -2.5, { hoursToStart: 1 }).play);
assert.ok(spOf(6, -2.5, { open: -1.5 }).p < p.p, 'the line already moved a point: worth less');
near(spOf(30, -2.5).p, S6(0.0641 * 8), 1e-9, 'a gap counts up to 8 points');
p = spOf(6, -14.5); assert.ok(p.side === 'away' && p.line === 14.5 && p.why.our === -ours6, 'the underdog when the line is past our number');
// the total: ours against DraftKings'
const totOf = (extra, T0, topen) => cbAt(6, dkOf(null, T0, null, null, { topen }), extra).tot, mine = M.projectGame(cbIn(6)).proj.ours.total;
p = totOf({}, mine - 5); near(p.p, S6(0.04 * 5), 1e-3, 'early: .04 a point'); assert.ok(p.side === 'over' && p.play && p.why.kind === 'total');
p = totOf({ hoursToStart: 0.5 }, mine - 5); assert.equal(p.conf, 50, 'at game time: a coin flip'); assert.ok(!p.play);
p = totOf({ hoursToStart: 0.5 }, mine - 5, mine - 7); assert.ok(p.conf >= 55 && p.why.moved === 2, 'unless DraftKings has been moving our way');
p = totOf({ hoursToStart: 0.5 }, mine - 5, mine - 3); assert.equal(p.conf, 50, 'moving away from us is worth nothing');
// 8.1: no spread or total pick in a blowout (a spread of 25 or more)
assert.ok(spOf(18, -24.5).play && spOf(18, -24.5).line === 24.5, 'under 25: still a pick'); p = spOf(18, -25); assert.ok(!p.play && p.conf === 50, '25: a coin flip'); assert.ok(!spOf(-18, 30).play, 'the same with the road team favored');
const blow = (line, T0) => cbAt(6, dkOf(line, T0), {}).tot; assert.ok(blow(-24.5, mine - 6).play); assert.ok(!blow(-25.5, mine - 6).play && blow(-25.5, mine - 6).conf === 50, 'the total too');
const keeps = x => M.sportModel('ncaab').keeps(x); assert.deepEqual([keeps({ spread: -10.5 }), keeps({ spread: null }), keeps({ spread: 25 })], ['ncaab 8.0', 'ncaab 8.0', null], 'what 8.0 saved stands, except in a blowout');
ok('three scores: the winner, the spread and the total, early and late');

// --- college basketball 8.1: ours and TeamRankings, or either alone
const zOf = x => L6(x.proj.ours.pHome), cbz = (o, extra) => zOf(M.projectGame({ league: 'ncaab', labels, ...o, ...extra }));
near(cbz({ overlay: ovIn(6) }), 0.1734 * 6 - 0.0919, 1e-9, 'ours alone'); near(cbz({ tr: { home: 6, away: 0 } }), 0.1566 * (6 + 3.2) - 0.0167, 1e-9, 'TeamRankings alone');
near(cbz(cbIn(6), { injuries: { home: { adj: -4 }, away: { adj: -1 } } }), zCb - (0.0664 + 0.0992) * 3, 1e-9, 'missing players come off both');
near(cbz(cbIn(6), { neutral: true }), 0.0664 * 6 + 0.0992 * 6, 1e-9, 'a neutral floor: no home edge');
const cbAll = M.projectGame(cbIn(6, { ratings, torvik: tvIn, dr: { homePts: 80, awayPts: 70 } }));
near(zOf(cbAll), zCb, 1e-9, 'the other sources are shown, not counted'); assert.deepEqual(cbAll.proj.parts.map(x => x.key), ['tr', 'overlay', 'bpi', 'torvik', 'dr']);
near(cbAll.proj.ours.total, mine, 1e-9, 'the total is ours alone, as tested');
ok('college basketball 8.1');

// --- NBA 5.0: tonight's players, and what the team adds beyond them
const nbO = { home: { luck: 2, plain: 1, n: 30 }, away: { luck: -1, plain: 0.5, n: 30 }, total: 226 };
const lu = (r, t, typ = t) => ({ r, t, typ, out: [] }), nb = M.projectGame({ league: 'nba', labels, overlay: { ...nbO, lineup: { home: lu(3, 2, 4), away: lu(-1, 0.5) } }, pi: { home: { bpi: 9 }, away: { bpi: 0 } } });
near(zOf(nb), 0.1323 * 4 + 0.1903 * 1.5 + 0.2029, 1e-9, 'team, players and home court');
assert.deepEqual(nb.proj.pieces.map(x => x.key), ['players', 'team', 'home']); assert.equal(nb.proj.ours.players, true);
near(nb.proj.ours.total, 226 + 0.4 * (2 - 4), 1e-9, 'a missing star takes points off the total too');
const nbF = M.projectGame({ league: 'nba', labels, overlay: nbO, injuries: { home: { adj: -2 }, away: { adj: 0 } } });
near(zOf(nbF), 0.1544 * (3 + 2.2 - 2) - 0.1359, 1e-9, 'without the player stats: the team rating and the injury list'); assert.equal(nbF.proj.ours.players, false);
assert.equal(M.projectGame({ league: 'nba', labels, pi: { home: { bpi: 3 }, away: { bpi: 0 } }, dk: dkOf(-3.5, 228, -160, 135) }).best, null, 'no Overlay rating: no scores');
ok('NBA 5.0');

// --- NFL 4.1: tonight's quarterbacks and who's missing
const nfO = { home: 3, away: -1, total: 44 }, qbs = { home: { r: 2, q: 1.5, name: 'A. Starter' }, away: { r: -1, q: -1.8, name: 'B. Backup', out: 'C. Hurt' } };
const nf = M.projectGame({ league: 'nfl', labels, overlay: { ...nfO, qb: qbs }, injuries: { home: { adj: -5, adjNoQb: -1 }, away: { adj: 0, adjNoQb: 0 } } });
near(zOf(nf), 0.08932 * 3 + 0.25732 * 3.3 - 0.1387 + 0.2248, 1e-9, 'teams, quarterbacks, missing starters and home field');
near(nf.proj.pieces.find(x => x.key === 'missing').pts, -0.1387 * 7.202, 0.006, 'a missing starter takes about a point off');
const nfT = (a, q) => M.projectGame({ league: 'nfl', labels, overlay: { ...nfO, qb: qbs }, injuries: { home: { adj: a, adjNoQb: a - q, adjQb: q }, away: { adj: 0, adjNoQb: 0, adjQb: 0 } } }).proj.ours.total;
near(nfT(0, 0) - nfT(-3, 0), 0, 1e-9, 'three starters out: the total stays put'); near(nfT(0, 0) - nfT(-4, -4), 4, 1e-9, 'the quarterback out: it drops'); assert.equal(nf.proj.qbs.away.out, 'C. Hurt');
near(zOf(M.projectGame({ league: 'nfl', labels, overlay: nfO })), 0.116 * 4 + 0.16, 1e-9, 'no quarterback data: the team ratings');
p = M.projectGame({ league: 'nfl', labels, overlay: { ...nfO, qb: qbs }, dk: dkOf(-3.5, 44.5, -170, 145), major: true, hoursToStart: 48 });
assert.ok(p.best.play && p.sp.conf <= 51 && p.tot.conf <= 51 && !p.sp.play && !p.tot.play, 'NFL spreads and totals stay at a coin flip');
const windy = (tot, w, extra = {}) => M.projectGame({ league: 'nfl', labels, overlay: { ...nfO, total: tot, qb: qbs }, dk: dkOf(-3.5, 44.5, -170, 145), outdoor: true, wind: w, hoursToStart: 20, ...extra }).tot;
p = windy(40, 12.4); assert.ok(p.side === 'under' && p.conf === 60 && p.play && p.why.kind === 'wind' && p.why.mph === 12, 'wind, and our total under too: 60'); assert.deepEqual(p.why.rec, [135, 75]);
p = windy(47, 12.4); assert.ok(p.side === 'under' && p.conf === 53 && !p.play, 'wind alone: 53');
assert.ok(windy(40, 8.9).conf <= 51 && windy(40, 15, { outdoor: false }).conf <= 51 && windy(40, 15, { hoursToStart: 40 }).conf <= 51, 'light wind, a roof, or a forecast too far out: nothing');
ok('NFL 4.1');

// --- NHL 5.0: goalies, a second night in a row, missing skaters
const hkR = { home: { off: 3.3, def: 2.8 }, away: { off: 2.9, def: 3.2 } }, hkIn = (o = {}, extra = {}) => ({ league: 'nhl', labels, lg: 3.05, ratings: hkR, overlay: { home: 0.3, away: -0.1, ...o }, ...extra });
const h0 = 0.8416 * 0.4 + 0.8416 * RT.NHL_RATE.hca + 0.049, goalieIn = { adj: 0.3, home: { name: 'H1', status: 'Confirmed', goals: 0.2 }, away: { name: 'A1', status: 'Expected', goals: -0.1 } };
near(zOf(M.projectGame(hkIn())), h0, 1e-9, 'the team rating and home ice');
const hg = M.projectGame(hkIn({ goalie: goalieIn, b2b: { home: false, away: true } }, { injuries: { home: { adj: -0.5, adjNoG: -0.1 }, away: { adj: 0, adjNoG: 0 } } }));
near(zOf(hg), h0 + 0.7693 * 0.3 + 0.3058 - 1.1409 * 0.1, 1e-9, 'plus goalies, rest and missing skaters (a missing goalie is not counted twice)');
assert.ok(hg.proj.starters.home.name === 'H1' && hg.proj.starters.away.status === 'Expected', 'the starters ride along for the game page');
p = M.projectGame(hkIn({}, { dk: dkOf(-1.5, 6.5, -150, 130, { hp: 165, ap: -200 }), hoursToStart: 20 }));
assert.ok(p.best.conf >= 55 && p.sp.side === 'away' && p.sp.conf > 58 && !p.sp.play && !p.tot.play && p.sp.why.kind === 'puck', 'the puck line and the total are mostly the price: never plays');
assert.equal(M.projectGame({ league: 'nhl', labels, lg: 3.05, ratings: hkR, dk: dkOf(-1.5, 6.5, -150, 130) }).best, null, 'no Overlay rating: no scores');
// 4.2: goalies are rated against their own team's goaltending
const gkS = RT.nhlGoalieStats([{ h: 'P', a: 'Q', hg: 'g1', ag: 'g2', sh: 30, gh: 3, sa: 30, ga: 1 }, { h: 'Q', a: 'P', hg: 'g3', ag: 'g4', sh: 30, gh: 4, sa: 30, ga: 2 }]);
assert.deepEqual([gkS.G.get('g1'), gkS.G.get('g4'), gkS.T.get('P'), gkS.L, gkS.S], [[1, 30], [4, 30], [5, 60], 10 / 120, 30], "each game's shots and goals against go to the starter");
const gAdj = RT.nhlGoalieAdj(gkS, null, 'P', 'Q', 'g1', 'g3'), gr0 = (a, b) => (a + 3000 * (10 / 120)) / (b + 3000);
near(gAdj.home, (gr0(5, 60) - gr0(1, 30)) * 30, 1e-12, "P's starter against P's own goaltending, times the league's shots");
near(gAdj.adj, gAdj.home - gAdj.away, 1e-12, 'home minus away');
assert.ok(RT.nhlGoalieAdj(gkS, { g1: [30, 300] }, 'P', 'Q', 'g1', 'g3').home < gAdj.home, 'half of a bad last season pulls the starter down');
assert.equal(RT.nhlGoalieAdj(gkS, null, 'P', 'Q', 'g1', ''), null, 'a starter unknown: no adjustment');
ok('NHL 5.0');

// --- college football 5.1
const cfz = (o, tr, extra = {}) => zOf(M.projectGame({ league: 'ncaaf', labels, overlay: o, tr, ratings: { home: { fpi: 10 }, away: { fpi: 4 } }, ...extra })), H3 = RT.CFB_RATE.hfa;
near(cfz({ home: 10, away: 2 }, { home: 9, away: 3 }), 0.0302 * (8 + H3) + 0.0756 * (6 + H3) + 0.0045, 1e-9, 'ours and TeamRankings');
near(cfz({ home: 10, away: 2 }, { home: 9, away: 3 }, { neutral: true }), 0.0302 * 8 + 0.0756 * 6, 1e-9, 'a bowl: neutral');
near(cfz({ home: 10, away: 2 }, null, { neutral: true }), 0.1078 * 8, 1e-9, 'ours alone');
assert.equal(M.projectGame({ league: 'ncaaf', labels, ratings: { home: { fpi: 10 }, away: { fpi: 4 } }, dk: dkOf(-3.5, 52.5, -170, 145), major: true }).best, null, 'FPI alone: no scores');
p = M.projectGame({ league: 'ncaaf', labels, neutral: true, overlay: { home: 20, away: 0 }, tr: { home: 12, away: 2 }, dk: dkOf(-3.5, 52.5, -170, 145), major: true, hoursToStart: 60 });
assert.ok(p.best.play && p.best.side === 'home' && !p.sp.play, 'every bowl gets a winner; its spread stays close to 50 (' + p.sp.conf + ')');
const cfW = (w, extra = {}) => M.projectGame({ league: 'ncaaf', labels, overlay: { home: 10, away: 2 }, tr: { home: 9, away: 3 }, dk: dkOf(-3.5, 52.5, -170, 145), outdoor: true, wind: w, hoursToStart: 10, ...extra });
p = cfW(14.2).tot; assert.ok(p.side === 'under' && p.conf === 55 && p.play && p.why.kind === 'wind' && p.why.mph === 14 && p.why.our === null, 'a windy college game: the under at 55, even before our own total is in ' + JSON.stringify(p && p.why));
assert.deepEqual(p.why.rec, [729, 587]);
assert.equal(cfW(11.9).tot, null, 'under 12 mph and no total of ours: no score'); assert.equal(cfW(20, { outdoor: false }).tot, null, 'indoors: no'); assert.equal(cfW(20, { hoursToStart: 40 }).tot, null, 'too early for the forecast: not yet');
ok('college football 5.1');

// --- players: a team is its players' value for the minutes they'd play tonight (NBA)
const box = (date, team, men) => ({ date, team, P: men });
const five = (pre, gs, m = 48) => Array.from({ length: 5 }, (_, i) => [`${pre}${i}`, m, gs]);
const plogs = [];
for (let d = 1; d <= 12; d++) { const dt = `2026-11-${String(d).padStart(2, '0')}`; plogs.push(box(dt, 'BOS', [['star', 48, 40], ...five('b', 15).slice(1)]), box(dt, 'NYK', five('n', 15))); }
const form = RT.nbaPlayerForm(plogs, new Map([['star', [2000, 2400]]]));
near(form.value('star'), 0.3 * 48 * ((12 * 40 + 0.4 * 2000 + 300 * 0.28) / (12 * 48 + 0.4 * 2400 + 300) - 0.36), 1e-9, 'his game score a minute, this season plus 40% of last, pulled toward a below-average player');
near(form.usual('star'), 48, 1e-9, 'his usual minutes'); assert.ok(form.value('star') > form.value('b1'), 'the star rates higher');
const bos = play => RT.nbaLineup(form, [{ id: 'star', min: 40, play }, ...[1, 2, 3, 4, 5].map(i => ({ id: 'b' + (i > 4 ? 1 : i), min: 40, play: 1 }))]);
assert.ok(bos(1) - bos(0) > 0.5 && Math.abs((bos(1) + bos(0)) / 2 - bos(0.5)) < 0.6, 'without him the team is worth less; a coin-flip chance is about halfway');
assert.ok(RT.nbaLineup(form, [{ id: 'star', min: 40 }]) < bos(1), 'minutes nobody covers go to a replacement');
const ngs = plogs.filter(l => l.team === 'BOS').map(l => ({ date: l.date, h: '2', a: '18', hs: 112, as: 100, neutral: true, bh: null, ba: null }));
const sp6 = RT.solveNbaPlayers(ngs, plogs, { now: Date.parse('2026-11-14') });
assert.equal(sp6.games, 12); const plainGap = RT.solveNba(ngs, { now: Date.parse('2026-11-14') }); const gapP = sp6.r.get('2') - sp6.r.get('18');
assert.ok(gapP > 0 && gapP < plainGap.get('2') - plainGap.get('18'), "part of the 12-point wins is the star's, so the team itself rates lower");
near(sp6.typ.get('2') - sp6.typ.get('18'), sp6.form.value('star') - sp6.form.value('b1'), 1e-9, "what the usual lineup adds");
ok('NBA players: values, lineups, and the team without them');

// --- quarterbacks (NFL)
const qg = (wk, h, a, hs, as) => ({ wk, h, a, hs, as }), ql = (wk, team, name, yds, td = 2, int = 0) => ({ wk, team, name, att: 35, yds, td, int, sk: 2, skYds: 14 });
const qgames = [], qlogs = [];
for (let w = 1; w <= 8; w++) { qgames.push(qg(w, 'X', 'Y', w === 8 ? 10 : 27, 20)); qlogs.push(ql(w, 'X', w === 8 ? 'Backup Bob' : 'Ace', w === 8 ? 120 : 310, w === 8 ? 0 : 3, w === 8 ? 2 : 0), ql(w, 'Y', 'Joe', 230, 1, 1)); }
const nq = RT.solveNflQb(qgames, qlogs, {});
assert.ok(nq.q('Ace') > nq.q('Joe') + 1 && nq.q('Joe') > nq.q('Backup Bob'), `passing rates them: ${[nq.q('Ace'), nq.q('Joe'), nq.q('Backup Bob')].map(x => x.toFixed(1))}`);
const runQ = car => RT.solveNflQb(qgames, qlogs.map(x => (x.name === 'Ace' ? { ...x, ...car } : x)), {}).q('Ace');
assert.ok(runQ({ car: 8, ryd: 60, rtd: 0.5, fl: 0 }) > nq.q('Ace') && runQ({ car: 5, ryd: 5, rtd: 0, fl: 1 }) < nq.q('Ace'), '6.1: good runs help him, bad ones and lost fumbles hurt');
near(nq.q('Nobody'), nq.backup, 1e-9, 'a quarterback with no games: a backup'); assert.deepEqual(nq.starts.get('X').map(x => x.name).slice(-2), ['Ace', 'Backup Bob'], 'who started each week');
const noQ = RT.solveNflQb(qgames, qlogs.map(x => ({ ...x, name: 'Same' })), {});
assert.ok(noQ.r.get('X') < nq.r.get('X') + 3 && Number.isFinite(noQ.r.get('X')), 'teams are rated with the quarterback taken out');
near(RT.solveNflQb([], [], { prior: { ace: [60, 500] }, key: () => 'ace' }).q('Ace'), 20 * (250 * -0.09 + 60) / 750, 1e-9, 'before week 1: last season, pulled toward a backup');
ok('NFL quarterbacks');

// --- Overlay's own ratings
// Four teams, one game each way and a neutral game; A is best, D worst.
const rows = [];
const add = (date, t1, t2, home, p1, p2, poss) => { const r = new Array(30).fill(0); r[1] = date; r[3] = `${t1} ${home ? 'at' : 'vs.'} ${t2}`; r[8] = t1; r[14] = t2; r[25] = poss; r[27] = p1; r[28] = p2; rows.push(r); };
for (let i = 0; i < 8; i++) {
  const d = `11/${3 + i}/26`;
  add(d, 'B', 'A', true, 62, 80, 68); add(d, 'D', 'C', true, 60, 71, 66); add(d, 'C', 'A', false, 58, 77, 67); add(d, 'D', 'B', true, 63, 70, 70);
}
const logs = RT.torvikGameLogs(rows);
assert.equal(logs.length, 32); assert.equal(logs[0].home, 't2'); assert.equal(logs[2].home, null); assert.equal(logs[0].date, '2026-11-03');
const Rr = RT.solveEfficiency(logs, { prior: null, newGap: 0, pk0: 0.5 });
const em = n => { const t = Rr.teams.get(n); return t.o - t.d; };
assert.ok(em('A') > em('B') && em('B') > em('C') && em('C') > em('D'), `order A>B>C>D: ${['A', 'B', 'C', 'D'].map(em).map(x => x.toFixed(1))}`);
const pj = RT.projectEfficiency(Rr, Rr.teams.get('A'), Rr.teams.get('D'), false), pn = RT.projectEfficiency(Rr, Rr.teams.get('A'), Rr.teams.get('D'), true);
near(pj.margin - pn.margin, 2 * Rr.hca * pj.poss / 100, 1e-9, 'home court = 2 × per-100 edge at the expected possessions');
assert.ok(pj.total > 110 && pj.total < 160, 'total ' + pj.total);
assert.equal(RT.solveEfficiency(logs, { asOf: '2026-11-03' }), null, 'nothing before the first game');
const later = RT.solveEfficiency(logs, { asOf: '2026-11-06' });
assert.equal(later.teams.get('A').n, 6, 'only games before the date count');
// A prior pulls a team with few games toward last season.
const prior = new Map([['A', { o: 100, d: 110, t: 68 }], ['B', { o: 110, d: 100, t: 68 }], ['C', { o: 105, d: 105, t: 68 }], ['D', { o: 105, d: 105, t: 68 }]]);
const early2 = RT.currentEfficiency(logs, prior, '2026-11-04');
assert.ok(early2.teams.get('B').o - early2.teams.get('B').d > early2.teams.get('A').o - early2.teams.get('A').d, 'one game in, last season still leads');
// NFL margins: opponent-adjusted, from last season's start.
const nfl = RT.solveMargins([{ h: '1', a: '2', hs: 30, as: 10 }, { h: '2', a: '3', hs: 20, as: 17 }], { prior: new Map([['1', 2], ['2', 0], ['3', -2], ['4', 6]]) });
assert.ok(nfl.get('1') > nfl.get('2') + 4 && nfl.get('1') > nfl.get('3'), 'a 20-point home win lifts the winner well above the loser');
// Team 2's 3-point home win is less than home field plus what its 20-point loss says, so 3 rates above 2.
assert.ok(nfl.get('3') > nfl.get('2'), 'opponent-adjusted, not just wins and losses');
near(nfl.get('4'), 0.5 * 6, 1e-9, 'a team with no games keeps half of last season');
ok('Overlay ratings: efficiency, home court, dates, priors, NFL margins');

// --- 5.1: Overlay's totals rating: points scored and allowed, adjusted for the opponent
const odG = [{ h: '1', a: '2', hs: 34, as: 10 }, { h: '2', a: '3', hs: 24, as: 21 }, { h: '3', a: '1', hs: 17, as: 31 }, { h: '1', a: '3', hs: 28, as: 20 }];
const od = RT.solveOffDef(odG, { k: 0.001, hfa: 2 });
near(od.mu, odG.reduce((s, g) => s + g.hs + g.as, 0) / (2 * odG.length), 1e-9, "the league's points per team");
assert.ok(od.O.get('1') > od.O.get('3') && od.O.get('1') > od.O.get('2') && od.D.get('1') < od.D.get('2'), 'team 1 scores the most and allows the least');
near([...od.O.values()].reduce((a, b) => a + b, 0), 0, 1e-9, 'offenses average to zero');
near(RT.offDefTotal(od, '2', '3'), 2 * od.mu + od.O.get('2') + od.D.get('3') + od.O.get('3') + od.D.get('2'), 1e-9, 'a total: both offenses and both defenses');
assert.equal(RT.offDefTotal(od, '1', '9'), null, 'a team with no rating: no total');
const odP = RT.solveOffDef([{ h: '1', a: '2', hs: 20, as: 20 }], { prior: new Map([['1', [6, 0]], ['2', [-6, 0]]]), k: 3 });
assert.ok(odP.O.get('1') > 2 && odP.O.get('2') < -2, "one even game in, last season's offenses still lead");
const odR = RT.solveOffDef([{ date: '2026-10-01', h: '1', a: '2', hs: 140, as: 100 }, { date: '2026-12-10', h: '1', a: '2', hs: 100, as: 100 }], { ...RT.TOTALS_NBA, k: 0.001, now: Date.parse('2026-12-12') });
assert.ok(odR.mu < 110, 'with tau, the recent game counts more: ' + odR.mu.toFixed(1));
ok("Overlay's totals rating (offense and defense)");

// --- 4.3: the box score in Torvik's game file, and shooting luck taken out
const boxRow = (date, t1, t2, p1, p2, b) => { const r = new Array(51).fill(''); r[1] = date; r[3] = `${t1} at ${t2}`; r[8] = t1; r[14] = t2; r[25] = 70; r[27] = p1; r[28] = p2; r[50] = b; return r; };
// X makes 15 of 30 threes (50%) and 10 of 10 free throws; Y makes 6 of 20 (30%) and 10 of 20.
const bx = (fgm, tpm, tpa, ftm, fta, pts) => [fgm, 60, tpm, tpa, ftm, fta, 10, 25, 35, 12, 6, 3, 12, 18, pts].join(',');
const logs4 = RT.torvikGameLogs([boxRow('12/1/26', 'X', 'Y', 85, 66, `12/1/26,200,X,Y,${bx(30, 15, 30, 10, 10, 85)},${bx(25, 6, 20, 10, 20, 66)},70,,X,Y`),
  boxRow('12/2/26', 'Z', 'W', 70, 70, '')]);
assert.equal(logs4[0].b1.tpa, 30); assert.equal(logs4[0].b2.ftm, 10); assert.equal(logs4[1].b1, undefined, 'no box: score only');
const lk = RT.luckPoints(logs4, null, { a3: 0.5, aft: 0.5, k3: 250, kft: 100 });
const [q1, q2] = lk(logs4[0]);
// league rates: 21/50 threes (42%), 20/30 free throws. X's own: (15 + 250 × .42) / 280; Y's: (6 + 105) / 270.
near(q1, 85 - 0.5 * 3 * (15 - 30 * (15 + 105) / 280) - 0.5 * (10 - 10 * (10 + 100 * 2 / 3) / 110), 1e-9, 'a hot night from three and the line counts for less');
near(q2, 66 - 0.5 * 3 * (6 - 20 * (6 + 105) / 270) - 0.5 * (10 - 20 * (10 + 100 * 2 / 3) / 120), 1e-9, 'a cold one counts for more');
assert.ok(q1 < 85 && q2 > 66); assert.deepEqual(lk(logs4[1]), [70, 70]);
ok('Torvik box scores and shooting luck');

// --- 4.4: NBA ratings, plain and with shooting luck out
const nbaG = [];
for (let i = 0; i < 6; i++) {
  // X beats Y by 10 on a neutral floor every time, hitting 18 of 30 threes (60%); Y hits 10 of 30.
  nbaG.push({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, h: 'X', a: 'Y', hs: 110, as: 100, neutral: true, bh: { tpm: 18, tpa: 30, ftm: 15, fta: 20 }, ba: { tpm: 10, tpa: 30, ftm: 15, fta: 20 } });
}
const nowNba = Date.parse('2026-11-07T12:00:00Z');
const nPl = RT.solveNba(nbaG, { now: nowNba, k: 0.001 }), lk2 = RT.solveNba(nbaG, { now: nowNba, k: 0.001 }, RT.nbaLuckPoints(nbaG));
near(nPl.get('X') - nPl.get('Y'), 10, 0.01, 'plain: X is 10 points better');
assert.ok(lk2.get('X') - lk2.get('Y') < 10 - 5, 'with luck out, most of the gap was hot shooting');
const pr2 = RT.solveNba([], { prior: new Map([['1', 2], ['2', -2]]) });
assert.equal(pr2.get('1') - pr2.get('2'), 4, 'no games: last season\'s ratings');
ok('NBA ratings and shooting luck');

// --- 4.6: NHL ratings with shooting and goaltending luck out
const nhlR = [];
for (let i = 0; i < 6; i++) {
  // P wins 4-1 at home every time on even shots (30 each): 4 of 30 is hot shooting, 1 of 30 hot goaltending.
  nhlR.push({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, h: 'P', a: 'Q', hs: 4, as: 1, neutral: false, so: false, sh: 30, gh: 4, sa: 30, ga: 1 });
}
const nowNhl = Date.parse('2026-11-07T12:00:00Z');
const hPl = RT.solveNhl(nhlR, { now: nowNhl, k: 0.001 }, g => [g.hs, g.as]), hLk = RT.solveNhl(nhlR, { now: nowNhl, k: 0.001 });
near(hPl.get('P') - hPl.get('Q'), 3 - RT.NHL_RATE.hca, 0.01, 'plain: P is three goals better, less home ice');
// League rate 30/360; P's shooting and Q's goalie are pulled to (24 + 3000 × 1/12) / 3180, Q's and P's to (6 + 250) / 3180.
const xP = 274 / 3180 * 2 - 1 / 12, xQ = 256 / 3180 * 2 - 1 / 12;
near(hLk.get('P') - hLk.get('Q'), 30 * xP - 30 * xQ - RT.NHL_RATE.hca, 0.01, 'even shots: with the luck out, P is only a little better');
const lkF = RT.nhlLuckGoals([{ date: '2026-11-01', h: 'P', a: 'Q', hs: 3, as: 2, so: true, sh: 25, gh: 2, sa: 25, ga: 2 }]);
assert.deepEqual(lkF({ hs: 3, as: 2, so: true }), [2, 2], 'a shootout counts as a tie (no shots: plain)');
assert.equal(RT.solveNhl([], { prior: new Map([['17', 0.5], ['22', -0.4]]) }).get('17'), 0.5, "no games: last season's ratings");
ok('NHL ratings and luck');

// --- NFL EPA, NBA efficiency, NHL expected goals
const epaG = M.projectGame({ league: 'nfl', neutral: true, labels: { home: 'H', away: 'A' },
  epa: { home: { off: 0.10, def: -0.05, plays: 62 }, away: { off: -0.05, def: 0.05, plays: 60 }, lg: { e: 0, pts: 22 } } });
const epaPart = epaG.proj.parts.find(p => p.key === 'epa');
near(epaPart.total, 22 + (0.10 + 0.05) * 62 + 22 + (-0.05 - 0.05) * 60, 0.06, 'EPA points per play × plays');
near(epaPart.margin, (0.15 * 62) - (-0.10 * 60), 0.06, 'EPA margin');
const effG = M.projectGame({ league: 'nba', neutral: true, labels: { home: 'H', away: 'A' },
  eff: { home: { ortg: 118, drtg: 110, pace: 100 }, away: { ortg: 112, drtg: 114, pace: 98 }, lg: { rtg: 114, pace: 99 } } });
const effPart = effG.proj.parts.find(p => p.key === 'eff'), possN = 100 * 98 / 99;
near(effPart.total, (118 * 114 / 114 + 112 * 110 / 114) * possN / 100, 0.06, 'efficiency × possessions');
const nhlG = M.projectGame({ league: 'nhl', labels: { home: 'H', away: 'A' }, lg: 3.05, ratings: { home: { off: 3.3, def: 2.8 }, away: { off: 2.9, def: 3.2 } },
  xgr: { home: { off: 3.4, def: 2.7 }, away: { off: 2.8, def: 3.3 }, lg: 3.05 }, dr: { homePts: 3.5, awayPts: 2.7 }, overlay: { home: 0.3, away: -0.1 } });
assert.deepEqual(nhlG.proj.parts.map(p => p.key), ['xg', 'goals', 'dr', 'overlay']);
assert.deepEqual(nhlG.proj.parts.filter(p => p.key !== 'overlay').map(p => p.label).sort(), [...M.sportModel('nhl').sources].sort(), 'NHL part labels match its source names');
near(nhlG.proj.ours.pHome, S6(0.8416 * 0.4 + 0.8416 * RT.NHL_RATE.hca + 0.049), 1e-9, 'the others are shown for comparison, not counted');
assert.ok(nhlG.proj.pHome > 0.55, 'the better team at home is favored: ' + nhlG.proj.pHome);
ok('NFL EPA, NBA efficiency and NHL expected goals');


// --- injuries, player by player (4.1)
assert.deepEqual(['Out', 'Out - Knee', 'Injured Reserve', 'Out For Season', 'Doubtful', 'Game Time Decision', 'Questionable - Undisclosed', 'Day-To-Day', 'Probable', ''].map(IJ.missChance),
  [1, 1, 1, 1, 0.75, 0.4, 0.25, 0.25, 0, 0]);
// ESPN athlete stats: the season's row, labels lined up (right-aligned when a row is short)
const espnB = { categories: [{ name: 'averages', labels: ['GP', 'GS', 'MIN', 'FG', 'FG%', '3PT', '3P%', 'FT', 'FT%', 'OR', 'DR', 'REB', 'AST', 'BLK', 'STL', 'PF', 'TO', 'PTS'],
  statistics: [{ season: { year: 2026 }, stats: ['70', '70', '36', '9-20', '45', '3-8', '37', '7-8', '87', '1', '7', '8', '8', '0.5', '1.5', '2.5', '4', '28'] },
    { season: { year: 2027 }, stats: ['21', '21', '36.5', '11.5-25.3', '45.4', '4.6-13', '35', '8.3-9.7', '86', '0.9', '5.9', '6.8', '7.9', '0.6', '1.9', '3', '4.9', '35.9'] }] }] };
const luka = IJ.basketballLine(IJ.espnSeasonStats(espnB, 2027));
assert.equal(luka.gp, 21); assert.deepEqual([luka.fgm, luka.fga, luka.ftm, luka.fta], [11.5, 25.3, 8.3, 9.7]);
near(IJ.basketballValue(luka, false), 5.4, 0.3, 'an NBA star is worth about 5 points');
assert.equal(IJ.basketballLine(IJ.espnSeasonStats(espnB, 2028)), null, 'no games this season: nothing to count');
const role = { gp: 20, min: 25, pts: 10, fgm: 4, fga: 9, ftm: 1, fta: 1.5, oreb: 1, dreb: 3, ast: 2, stl: 0.8, blk: 0.4, pf: 2, tov: 1 };
assert.ok(IJ.basketballValue(role, false) < 0.8 && IJ.basketballValue(role, false) > 0, 'a role player is worth well under a point');
assert.ok(IJ.basketballValue({ ...role, pts: 20, fgm: 7, fga: 14, ftm: 5, fta: 6, min: 34, ast: 3, dreb: 5 }, true) > 2.5, 'a college star is worth a few points');
const espnH = { categories: [{ name: 'right-wing', labels: ['GP', 'G', 'A', 'PTS', '+/-', 'PIM', 'SOG', 'SPCT', 'PPG', 'PPA', 'SHG', 'SHA', 'GWG', 'TOI/G', 'PROD'],
  statistics: [{ season: { year: 2027 }, stats: ['26', '10', '23', '33', '8', '8', '0', '13.2', '4', '7', '0', '0', '1', '20:35', '16:13'] }] }] };
const kuch = IJ.hockeyLine(IJ.espnSeasonStats(espnH, 2027));
assert.deepEqual([kuch.goalie, kuch.d, kuch.gp, kuch.pts], [false, false, 26, 33]); near(kuch.toi, 20.583, 0.001, 'ice time');
near(IJ.hockeyValue(kuch), 0.24, 0.02, 'an elite winger is worth about a quarter goal');
const espnG = { categories: [{ name: 'goaltender', labels: ['GP', 'GS', 'TOI/G', 'WINS', 'L', 'T', 'OTL', 'GA', 'GAA', 'SA', 'SV', 'SV%', 'SO'],
  statistics: [{ season: { year: 2027 }, stats: ['30', '29', '60:01', '19', '8', '0', '2', '70', '2.40', '850', '780', '.918', '3'] }] }] };
const vas = IJ.hockeyLine(IJ.espnSeasonStats(espnG, 2027));
assert.ok(vas.goalie && vas.gs === 29); near(IJ.hockeyValue(vas), 0.644 > 0.6 ? 0.6 : 0.644, 1e-9, 'a starting goalie, capped');
// 5.3: Sleeper's season totals give the same lines and values as ESPN's averages
const tot = (o, gp) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v * gp]));
const lukaS = IJ.sleeperBasketballLine({ gp: 21, ...tot({ min: 36.5, pts: 35.9, fgm: 11.5, fga: 25.3, ftm: 8.3, fta: 9.7, oreb: 0.9, dreb: 5.9, ast: 7.9, stl: 1.9, blk: 0.6, pf: 3, to: 4.9 }, 21) });
near(IJ.basketballValue(lukaS, false), IJ.basketballValue(luka, false), 1e-9, "Sleeper's totals: the same value as ESPN's averages");
assert.equal(IJ.sleeperBasketballLine({ gp: 0, pts: 10 }), null, 'no games: no line');
const kuchS = IJ.sleeperHockeyLine({ gp: 26, goals: 10, assists: 23, points: 33, minutes_on_ice: 26 * (20 + 35 / 60) }, 'RW');
near(IJ.hockeyValue(kuchS), IJ.hockeyValue(kuch), 1e-9, 'a skater, the same from Sleeper');
assert.ok(IJ.sleeperHockeyLine({ gp: 20, points: 10, minutes_on_ice: 400 }, 'D').d, 'a defenseman');
const vasS = IJ.sleeperHockeyLine({ gp: 30, gs: 29, goalie_saves: 780, goalie_shots_against: 850 }, 'G');
assert.ok(vasS.goalie && vasS.gs === 29); near(IJ.hockeyValue(vasS), IJ.hockeyValue(vas), 1e-9, 'a goalie, the same from Sleeper (capped)');
assert.equal(IJ.playerKey('Jaren Jackson Jr.'), IJ.playerKey('Jaren Jackson')); assert.equal(IJ.playerKey('Nikola Jokić'), 'nikola jokic');
near(IJ.nflValue('QB', 0.95), 4.275, 1e-9, 'starting QB'); near(IJ.nflValue('G', 1), 1.07, 1e-9, 'a full-time starter: about a point'); near(IJ.nflValue('CB', 0.5), 0.535, 1e-9, 'half the snaps: half that'); assert.equal(IJ.nflValue('LB', 0.14), 0, 'a backup: nothing'); near(IJ.nflValue('P', 1), 0.1, 1e-9);
assert.equal(IJ.cfbValue('passingLeader', 'QB'), 5); assert.equal(IJ.cfbValue(null, 'QB'), 0.5);
// 6.3: the bowls' list: a player's snaps this season, and why he's out
assert.deepEqual(['Opted out', 'Likely out', 'Transferring', 'Out first half', 'Suspended'].map(IJ.missChance), [1, 0.75, 0.9, 0.5, 1]);
const bv = (p, cat) => { const v = IJ.cfbBowlValue(p, cat); return v.value * v.share; };
near(bv({ pos: 'QB', snaps: 421, wk: 13 }, 'passingLeader'), 5, 1e-9, 'the starting quarterback'); near(bv({ pos: 'QB', snaps: 581, wk: 11 }, 'passingLeader'), 5 * 11 / 13, 1e-9, 'out since week 11: part of the season is already without him');
near(bv({ pos: 'LB', snaps: 700, wk: 13 }), 1.07, 1e-9, 'a full-time starter, as in the NFL'); near(bv({ pos: 'CB', snaps: 350, wk: 13 }), 0.535, 1e-9, 'half the snaps');
assert.equal(bv({ pos: 'WR', snaps: 0, wk: 0 }), 0, "hasn't played: nothing"); near(bv({ pos: 'QB', snaps: 700, wk: 13 }), 0.5, 1e-9, 'a backup quarterback');
assert.equal(IJ.teamGames('17-9-2'), 28);
// a team's total: value × games-played share × chance he misses, capped
const tb = IJ.teamImpact('nhl', [
  { name: 'Nikita Kucherov', pos: 'RW', status: 'Out', value: 0.24, share: 26 / 28 },
  { name: 'Brandon Hagel', pos: 'LW', status: 'Injured Reserve', value: 0.15, share: 1 },
  { name: 'Depth Guy', pos: 'C', status: 'Day-To-Day', value: 0.04, share: 1 },
  { name: 'Probable Guy', pos: 'C', status: 'Probable', value: 0.2, share: 1 },
]);
near(tb.adj, -(0.24 * 26 / 28 + 0.15 + 0.01), 1e-9, 'Kucherov and Hagel out');
assert.deepEqual(tb.flagged.map(f => f.name), ['Nikita Kucherov', 'Brandon Hagel', 'Depth Guy'], 'biggest first; a probable player does not count');
near(IJ.teamImpact('nhl', Array.from({ length: 10 }, (_, i) => ({ name: 'p' + i, status: 'Out', value: 0.3 }))).adj, -0.8, 1e-9, 'capped per sport');
ok('injuries: player values, games-played share, status, caps');

function nhlLabels() { return M.sportModel('nhl').sources; }
console.log(`\n${n} checks passed`);
