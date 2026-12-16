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
const g = M.projectGame({ league: 'nfl', neutral: false, ratings: { home: kc, away: nyj }, lg: R.lg, market: mk, labels: { home: 'KC', away: 'NYJ' },
  injuries: { home: { adj: 0 }, away: { adj: 0 } }, outdoor: true, weather: { temp: 41, gust: 12, precip: 10, cond: 7 } });
assert.ok(g.ok); assert.equal(g.winner.side, 'home');
assert.ok(g.proj.margin > 4 && g.proj.margin < 16, 'margin plausible ' + g.proj.margin);
assert.ok(g.proj.total > 34 && g.proj.total < 50, 'total plausible ' + g.proj.total);
const sumPH = g.bets.ml.home.pWin + g.bets.ml.away.pWin; near(sumPH, 1, 1e-9, 'ml probs sum');
// No DraftKings lines: the pick is made against the consensus (KC −9.5), 2.5+ points away here.
assert.ok(g.best && g.best.market === 'spread' && g.best.side === 'home' && g.best.line === -9.5 && g.best.basis === 'number', 'consensus line pick ' + JSON.stringify(g.best && g.best.why));
assert.ok(g.best.why.gap >= 2.5 && g.best.why.gap < 3.5 && g.best.tier.key === 'lean', 'lean at 2.5+ points');
console.log('    NFL sample →', JSON.stringify({ proj: { h: g.proj.homePts, a: g.proj.awayPts, m: g.proj.margin, t: g.proj.total, pHome: +g.proj.pHome.toFixed(3) } }));
ok('NFL projection is sane and complete');

// determinism
const g2 = M.projectGame({ league: 'nfl', neutral: false, ratings: { home: kc, away: nyj }, lg: R.lg, market: mk, labels: { home: 'KC', away: 'NYJ' },
  injuries: { home: { adj: 0 }, away: { adj: 0 } }, outdoor: true, weather: { temp: 41, gust: 12, precip: 10, cond: 7 } });
assert.deepEqual(JSON.parse(JSON.stringify(g2)), JSON.parse(JSON.stringify(g)));
ok('same inputs → identical output');

// injuries lower the injured team's projection
const inj = M.injuryImpact('nfl', [{ cat: 'passingLeader', name: 'Patrick Mahomes' }, { cat: 'rushingLeader', name: 'Isiah Pacheco' }],
  [{ name: 'Patrick Mahomes', status: 'Out', pos: 'QB' }, { name: 'Someone Else', status: 'Out', pos: 'WR' }]);
assert.equal(inj.adj, -4); assert.equal(inj.flagged.length, 1);
const gi = M.projectGame({ league: 'nfl', ratings: { home: kc, away: nyj }, lg: R.lg, market: mk, labels: { home: 'KC', away: 'NYJ' }, injuries: { home: inj, away: { adj: 0 } } });
assert.ok(gi.proj.margin < g.proj.margin - 3.5, 'QB out moves margin');
ok('injury impact (starting QB out ≈ −4)');

// weather
assert.equal(M.weatherAdjustment({ gust: 22, precip: 75, temp: 18, cond: 22 }), -4);
assert.equal(M.weatherAdjustment({ gust: 8, precip: 0, temp: 70, cond: 1 }), 0);
ok('weather adjustment');

// huge disagreement is dampened, not rewarded
const fakeMk = JSON.parse(JSON.stringify(mk)); fakeMk.spread.homeLine = 10.5; fakeMk.spread.awayLine = -10.5; fakeMk.spread.line = 10.5;
const gd = M.projectGame({ league: 'nfl', ratings: { home: kc, away: nyj }, lg: R.lg, market: fakeMk, labels: { home: 'KC', away: 'NYJ' } });
const spHome = gd.bets.spread.home;
M.gradeCandidates([{ market: 'spread', side: 'home', ref: spHome }], gd.proj.parts);
assert.ok(spHome.edge > 0.25, 'big edge'); assert.ok(spHome.conf < 70, 'dampened conf ' + spHome.conf);
ok('implausible edges are dampened (conf ' + spHome.conf + ')');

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
assert.ok(gb.ok && gb.proj.pHome > 0.99, 'duke heavy fav ' + gb.proj.pHome);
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
near(both.proj.margin, (bOnly.proj.margin + (hpT - apT)) / 2, 0.06, 'margins averaged');
near(both.proj.total, (bOnly.proj.total + hpT + apT) / 2, 0.06, 'totals averaged');
assert.deepEqual(both.proj.parts.map(p => p.key), ['bpi', 'torvik']);
const tOnly = M.projectGame({ league: 'ncaab', ratings: {}, torvik: tvIn });
assert.ok(tOnly.ok && tOnly.proj.parts.map(p => p.key).join() === 'torvik', 'Torvik alone still projects');
ok('BPI + Torvik ensemble');

// --- NFL: FPI and season scoring averaged
const piG = M.projectGame({ league: 'nfl', neutral: false, ratings: { home: kc, away: nyj }, lg: R.lg, pi: { home: { fpi: 5 }, away: { fpi: -3 } }, labels: { home: 'KC', away: 'NYJ' } });
const fpiPart = piG.proj.parts.find(p => p.key === 'fpi');
near(fpiPart.margin, 5 - -3 + M.LEAGUES.nfl.hfa, 0.05, 'FPI margin + home edge');
near(piG.proj.margin, (fpiPart.margin * 1 + g.proj.margin * 3.5) / 4.5, 0.06, 'weighted with season scoring (3.5 to 1 without Overlay ratings)');
near(piG.proj.total, g.proj.total, 0.05, 'FPI has no total, so scoring keeps it');
const noPi = M.projectGame({ league: 'nfl', neutral: false, ratings: { home: kc, away: nyj }, lg: R.lg, pi: { home: null, away: { fpi: 2 } }, labels: { home: 'KC', away: 'NYJ' } });
assert.deepEqual(noPi.proj.parts.map(p => p.key), ['scoring'], 'a missing rating drops out');
ok('NFL FPI + season scoring');

// --- win chances blended with the market
const blendMk = { books: 8, ml: null, total: null, spread: { line: -3.5, homeLine: -3.5, awayLine: 3.5, fairHome: 0.5, home: { price: -110 }, away: { price: -110 } } };
const ratings = { home: { bpi: 14, bpiOff: 8, bpiDef: 6 }, away: { bpi: 2, bpiOff: 1, bpiDef: 1 } };
const full = M.projectGame({ league: 'ncaab', ratings, market: blendMk, labels: { home: 'H', away: 'A' } });
const half = M.projectGame({ league: 'ncaab', ratings, market: blendMk, labels: { home: 'H', away: 'A' }, trust: 0.3 });
const fh = full.bets.spread.home, hh = half.bets.spread.home;
near(hh.pModel, fh.p, 1e-9, 'the raw model chance is kept');
near(hh.p, 0.3 * fh.p + 0.7 * 0.5, 1e-9, '30% model, 70% market');
assert.equal(hh.pFair, 0.5);
assert.ok(hh.edge < fh.edge, 'blending shrinks the edge');
assert.equal(half.proj.trust, 0.3);
ok('market blend');

// --- college basketball 7.1: picks only from the tested model (Overlay's own ratings), all season.
// An underdog 6+ points off DraftKings is ★★ (3-6 off is no longer a pick); a favorite 3+ off is ★ and no more.
// ovIn(m): Overlay ratings with the home team m points better (no home edge), so alone they give H by m.
const ovIn = m => ({ R: { lgE: 100, lgT: 70, hca: 0 }, home: { o: 100 + m / 0.7, d: 100, t: 70 }, away: { o: 100, d: 100, t: 70 } });
const withOv = (m, date) => M.projectGame({ league: 'ncaab', ratings, overlay: ovIn(m), market: blendMk, labels: { home: 'H', away: 'A' }, date });
assert.equal(half.best, null, 'BPI alone is only the fallback blend: no picks');
near(withOv(12).proj.margin, 12, 0.06, 'with Overlay ratings, BPI drops out of the number');
let b7 = withOv(12, '2027-01-20T00:00:00Z').best;
assert.ok(b7 && b7.basis === 'number' && b7.side === 'home' && b7.line === -3.5 && b7.tier.key === 'lean' && b7.why.dog === false, 'January, H by 12 against H −3.5: the favorite at ★');
b7 = withOv(-3, '2027-01-20T00:00:00Z').best;
assert.ok(b7 && b7.side === 'away' && b7.line === 3.5 && b7.tier.key === 'solid' && b7.why.dog === true && b7.why.gap === 6.5, 'A by 3 against A +3.5: the underdog 6.5 points off is ★★');
assert.equal(withOv(2).best, null, 'under 3 points off: no pick');
assert.equal(withOv(-1, '2027-01-20T00:00:00Z').best, null, '7.1: A by 1 against A +3.5, an underdog 4.5 points off, is no longer a pick');
b7 = withOv(-2.7, '2027-01-20T00:00:00Z').best;
assert.ok(b7 && b7.side === 'away' && b7.tier.key === 'solid' && b7.why.gap >= 6 && b7.why.gap < 6.5, 'just past 6 points off: the underdog at ★★');
const blend7 = M.projectGame({ league: 'ncaab', ratings, overlay: ovIn(10), tr: { home: 4, away: 0 }, torvik: tvIn, labels: { home: 'H', away: 'A' } });
const trM = blend7.proj.parts.find(x => x.key === 'tr').margin;
near(blend7.proj.margin, 0.8 * 10 + 0.2 * trM, 0.06, 'Overlay 80%, TeamRankings 20%');
assert.deepEqual(blend7.proj.parts.map(x => x.key), ['tr', 'overlay'], '7.1: Torvik is out of the number');
ok('college basketball 7.1 rules');

// --- Pinnacle counts three times in the consensus
const pin = { id: 'p', commence_time: '2026-11-08T18:00:00Z', home_team: 'Kansas City Chiefs', away_team: 'New York Jets', bookmakers: [
  book('DraftKings', -400, 310, -7.5, -110, -110, 41.5, -110, -110), book('FanDuel', -400, 310, -7.5, -110, -110, 41.5, -110, -110),
  { ...book('Pinnacle', -300, 260, -6.5, -105, -105, 42.5, -105, -105), key: 'pinnacle' }] };
const pm = M.buildMarket(pin, false);
assert.equal(pm.books, 3, 'three distinct books'); assert.equal(pm.sharp, true);
assert.equal(pm.spread.line, -6.5, `Pinnacle's line wins the weighted median: ${pm.spread.line}`);
assert.equal(pm.total.line, 42.5);
ok('sharp books weighted');

// --- every sport has its own model, version and pick patterns
// College basketball 7.1 blends two rating sources (Overlay's own, built from Torvik's game files, and
// TeamRankings): Torvik's ratings added nothing in tests. Every other sport blends three or more.
for (const [k, v] of Object.entries({ ncaab: '7.1', nfl: '3.3', nba: '4.1', nhl: '4.0', ncaaf: '4.0' })) {
  const S = M.sportModel(k);
  assert.ok(S && S.version === v && S.sources.length >= (k === 'ncaab' ? 2 : 3) && S.edge && (S.edge.spread || S.edge.mlFav || S.edge.luckFade), `${k} model ${S && S.version}`);
  for (const A of S.angles) assert.ok(A.w > A.l && A.name && A.plain && A.since && ['strong', 'solid', 'lean'].includes(A.tier), `${k} ${A.key}`);
  // Each side has a ★ cutoff, a ★★ cutoff or both (★★ above ★), each with a winning record.
  for (const r of S.edge.spread || []) for (const R of r.dog || r.fav ? [r.dog, r.fav].filter(Boolean) : [r]) assert.ok((R.lean != null || R.solid != null)
    && (R.lean == null || (R.lean > 0 && R.rec.lean[0] > R.rec.lean[1]))
    && (R.solid == null || (R.solid > 0 && (R.lean == null || R.solid > R.lean) && R.rec.solid[0] > R.rec.solid[1])), `${k} spread rule`);
  assert.ok(!S.angles.some(A => A.key === 'favorite'), `${k}: no automatic favorite`);
}
assert.equal(piG.model.label, 'NFL model'); assert.equal(piG.best, null);
ok('one model per sport, each versioned, with tested rules and patterns');

// --- the old grading helpers still work (kept for reference)
const ag = (yes, n) => ({ yes, n });
assert.equal(M.gradeTier(80, ag(4, 4)).key, 'strong');
assert.equal(M.gradeTier(80, ag(3, 4)).key, 'solid', 'one dissent: no Strong');
assert.equal(M.gradeTier(80, ag(2, 4)).key, 'pass', 'a 2-2 split is not a pick');
const parts4 = [{ margin: 6 }, { margin: 4.5 }, { margin: 2 }, { margin: 5, total: 150 }];
assert.deepEqual(M.agreement(parts4, { market: 'spread', side: 'home', line: -3.5 }), { yes: 3, n: 4 });
ok('source agreement helpers');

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

// --- picks: our number against the line, and the patterns
const labels = { home: 'H', away: 'A' };
const cbbR = { home: { bpi: 14, bpiOff: 8, bpiDef: 6 }, away: { bpi: 2, bpiOff: 1, bpiDef: 1 } };
const pickOf = (league, dk, extra = {}) => M.projectGame({ league, labels, dk, ratings: cbbR, hoursToStart: 2, ...extra }).best;
// BPI 10 vs 2 plus home court: H by 11.2. Against H −10.5 our number is 0.7 points the other way.
const r = (h, a) => ({ ratings: { home: { bpi: h }, away: { bpi: a } } });
// 7.1: Overlay's ratings (alone here, so our number is exactly m) against H −10.5, unchanged since it opened.
const ov = m => ({ overlay: ovIn(m) });
assert.equal(pickOf('ncaab', dk1, ov(5)), null, '7.1: the +10.5 underdog 5.5 points off is no longer a pick, and its pattern can’t make one');
let p = pickOf('ncaab', dk1, ov(4));
assert.ok(p && p.market === 'spread' && p.side === 'away' && p.line === 10.5 && p.price === -112, 'the +10.5 underdog');
assert.equal(p.label, 'A +10.5'); assert.equal(p.basis, 'number'); assert.equal(p.mv, 'ncaab 7.1');
assert.ok(p.angle && p.angle.key === 'mid-dog-quiet' && p.tier.key === 'strong' && p.why.gap === 6.5, '6.5 points off is ★★; the quiet underdog pattern adds a star');
assert.ok(p.p > 0.5 && p.edge > 0, 'a real edge');
// Ten hours out, "unchanged since it opened" isn't checked yet (every line is still at its opener).
p = pickOf('ncaab', dk1, { ...ov(4), hoursToStart: 10 });
assert.ok(p && !p.angle && p.tier.key === 'solid', 'quiet patterns wait for the last 3 hours: ★★');
p = pickOf('ncaab', dk1, ov(3));
assert.ok(p && p.tier.key === 'strong' && p.why.gap === 7.5, '6+ points off is ★★, plus the pattern: ★★★');
assert.equal(pickOf('ncaab', dk1, ov(9)), null, '1.5 points off: no pick, and a pattern no longer picks alone');
p = pickOf('ncaab', dk1, ov(15));
assert.ok(p && p.side === 'home' && p.line === -10.5 && p.tier.key === 'lean' && !p.angle, 'H by 15 against H −10.5: the favorite at ★');
assert.equal(pickOf('ncaab', dk1, ov(25)).tier.key, 'lean', 'favorites stay at ★');
p = pickOf('ncaab', M.espnDkLines(espnOdds(-9.5, -10.5, 141.5, 141.5, -600, 425, -550, 400)), ov(4));
assert.ok(p && p.angle.key === 'mid-dog' && p.tier.key === 'strong', 'line moved: the plain mid-size underdog pattern adds the star');
p = pickOf('ncaab', M.espnDkLines(espnOdds(-16.5, -16.5, 141.5, 141.5, -1500, 900, -1500, 900)), ov(10));
assert.ok(p && p.side === 'away' && p.tier.key === 'solid' && !p.angle, 'a 16.5-point underdog 6.5 points off: ★★, no pattern');
assert.equal(pickOf('ncaab', M.espnDkLines(espnOdds(-5.5, -5.5, 141.5, 141.5, -230, 190, -230, 190)), ov(6)), null, 'half a point off: no pick');
assert.equal(pickOf('ncaab', dk1, r(4, 2)), null, 'BPI alone (no Overlay ratings): no picks');
// NBA: the under after a drop
const nbaIn = { ratings: {}, pi: { home: { bpi: 3 }, away: { bpi: 0 } } };
p = pickOf('nba', M.espnDkLines(espnOdds(-4.5, -4.5, 230, 228.5, -190, 160, -190, 160)), nbaIn);
assert.equal(p, null, '4.7: patterns never pick on their own (the NBA has none left)');
assert.equal(M.totalDrop(M.espnDkLines(espnOdds(-4.5, -4.5, 230, 228.5, -190, 160, -190, 160)), 1).side, 'under', 'the total-drop test itself still works');
// NBA 4.0: the shooting-luck fade. Overlay's luck-free rating likes the home team 2 points more than its plain one.
const nbaOv = (hl, hp, al, ap, n = 20) => ({ ...nbaIn, overlay: { home: { luck: hl, plain: hp, n }, away: { luck: al, plain: ap, n } } });
const dkN = M.espnDkLines(espnOdds(3.5, 3.5, 228, 228, 140, -165, 140, -165));
p = pickOf('nba', dkN, nbaOv(1, -1, 0.5, 0.5));
assert.ok(p && p.market === 'spread' && p.side === 'home' && p.line === 3.5 && p.tier.key === 'lean' && p.why.kind === 'luck' && p.why.gap === 2, 'luck gap 2 toward home: the home side at ★');
near(p.p, (268 + 50) / (480 + 100), 1e-9, 'its chance is the record, shrunk toward a coin flip');
p = pickOf('nba', dkN, nbaOv(0, 0, 1.5, -0.5));
assert.ok(p && p.side === 'away' && p.line === -3.5 && p.why.gap === 2, 'and toward the away side');
assert.equal(pickOf('nba', dkN, nbaOv(1, 0, 0, 0)), null, 'a 1-point gap: no pick');
assert.equal(pickOf('nba', dkN, nbaOv(1, -1, 0.5, 0.5, 8)), null, 'under 10 games: no pick');
const nb4 = M.projectGame({ league: 'nba', labels, ...nbaOv(3, 1, 0, 0), dk: dkN });
const ovPart = nb4.proj.parts.find(x => x.key === 'overlay'), bpiPart = nb4.proj.parts.find(x => x.key === 'bpi');
near(ovPart.margin, 3 + M.LEAGUES.nba.hfa, 1e-9, "Overlay's luck-free rating, with home court");
near(nb4.proj.margin, (8 * ovPart.margin + 0.4 * bpiPart.margin) / 8.4, 0.06, 'Overlay 80%, each outside source 4%');
// NHL: a favorite only when our win chance clears DraftKings' by 4 points; never more than Lean.
const hockey = { home: { off: 3.3, def: 2.8 }, away: { off: 2.9, def: 3.2 } };
// 4.0: Overlay's own rating (0.5 goals better here) is 80% of the number; without it, no pick.
const nhlAt = (mlH, mlA, ov = { home: 0.5, away: 0 }) => M.projectGame({ league: 'nhl', labels, lg: 3.05, ratings: hockey, trust: 0.7, overlay: ov, dk: M.espnDkLines(espnOdds(-1.5, -1.5, 6.5, 6.5, mlH, mlA, mlH, mlA)) });
const nh = nhlAt(-130, 110);
const nhOv = nh.proj.parts.find(x => x.key === 'overlay'), nhGoals = nh.proj.parts.find(x => x.key === 'goals');
near(nhOv.margin, 0.5 + RT.NHL_RATE.hca, 1e-9, "Overlay's rating with its own home ice");
near(nh.proj.margin, (8 * nhOv.margin + (2 / 3) * nhGoals.margin) / (8 + 2 / 3), 0.06, 'Overlay 8, each outside source 2/3');
assert.ok(nh.proj.pHome - M.noVig(-130, 110) >= 0.04, 'our chance is well above the price: ' + nh.proj.pHome);
p = nh.best;
assert.ok(p && p.market === 'ml' && p.side === 'home' && p.basis === 'number' && p.tier.key === 'lean' && p.mv === 'nhl 4.0', 'NHL favorite our number backs');
assert.deepEqual([p.why.rec, p.why.roi], [[34, 21], 0.048], 'with its test record');
near(p.p, 0.7 * p.pModel + 0.3 * p.pFair, 1e-9, 'win chance: 70% ours, 30% the price');
assert.equal(nhlAt(-250, 205).best, null, 'a favorite priced past our chance: no pick');
assert.equal(nhlAt(-130, 110, null).best, null, "no Overlay rating: no pick");
// NFL: our number 2.5+ points from the spread.
p = M.projectGame({ league: 'nfl', labels, tr: { home: 5.5, away: -0.5 }, dk: M.espnDkLines(espnOdds(-4.5, -4.5, 44.5, 44.5, -220, 180, -220, 180)) }).best;
assert.ok(p && p.market === 'spread' && p.side === 'home' && p.tier.key === 'lean' && p.why.rec[0] === 22 && p.mv === 'nfl 3.3', 'NFL Lean at 2.5+ points: ' + JSON.stringify(p && p.why));
p = M.projectGame({ league: 'nfl', labels, tr: { home: 8, away: -1 }, dk: M.espnDkLines(espnOdds(-4.5, -4.5, 44.5, 44.5, -220, 180, -220, 180)) }).best;
assert.ok(p && p.tier.key === 'solid', 'NFL Solid at 3.5+ points');
// Its win chance is our cover chance (13-point spread of outcomes) leaning on our number over the price.
const nflCover = 1 - M.phi((4.5 - p.why.our) / M.LEAGUES.nfl.sigM);
near(p.pModel, nflCover, 1e-6, 'our cover chance'); near(p.p, p.pModel, 1e-9, 'no trust given: all model');
const pT = M.projectGame({ league: 'nfl', labels, tr: { home: 8, away: -1 }, trust: 0.7, dk: M.espnDkLines(espnOdds(-4.5, -4.5, 44.5, 44.5, -220, 180, -220, 180)) }).best;
near(pT.p, 0.7 * pT.pModel + 0.3 * pT.pFair, 1e-9, '70% our number, 30% the price');
assert.equal(M.projectGame({ league: 'nfl', labels, tr: { home: 4, away: -1 }, dk: M.espnDkLines(espnOdds(-4.5, -4.5, 44.5, 44.5, -220, 180, -220, 180)) }).best, null, 'NFL: 2 points is not enough');
// NFL 3.3: wind. 9+ mph forecast at kickoff outdoors, within 30 hours: the under, ahead of the spread rule.
const dkW = M.espnDkLines(espnOdds(-4.5, -4.5, 44.5, 44.5, -220, 180, -220, 180));
const nflW = (extra) => M.projectGame({ league: 'nfl', labels, tr: { home: 8, away: -1 }, dk: dkW, outdoor: true, wind: 12.4, hoursToStart: 20, ...extra }).best;
p = nflW();
assert.ok(p && p.market === 'total' && p.side === 'under' && p.line === 44.5 && p.label === 'Under 44.5' && p.tier.key === 'lean' && p.basis === 'number', 'wind 12 mph: the under at ★, over the 3.5-point spread pick: ' + JSON.stringify(p && p.why));
assert.ok(p.why.kind === 'wind' && p.why.mph === 12 && p.why.cut === 9 && p.why.rec[0] === 98 && p.mv === 'nfl 3.3', 'why: the wind and its record');
near(p.p, (98 + 50) / (169 + 100), 1e-9, 'its chance is the record, shrunk toward a coin flip');
assert.equal(nflW({ wind: 8.9 }).market, 'spread', 'under 9 mph: the spread rule as before');
assert.equal(nflW({ outdoor: false }).market, 'spread', 'indoors: no wind pick');
assert.equal(nflW({ hoursToStart: 40 }).market, 'spread', 'more than 30 hours out: not yet');
assert.equal(nflW({ wind: null }).market, 'spread', 'no forecast: no wind pick');
p = M.projectGame({ league: 'nfl', labels, tr: { home: 4, away: 0 }, dk: dkW, outdoor: true, wind: 15, hoursToStart: 3 }).best;
assert.ok(p && p.side === 'under', 'it picks even when our number sits right on the line');
assert.equal(M.projectGame({ league: 'ncaaf', labels, ratings: { home: { fpi: 10 }, away: { fpi: 4 } }, dk: M.espnDkLines(espnOdds(-6.5, -6.5, 52.5, 52.5, -250, 205, -240, 200)), outdoor: true, wind: 20, hoursToStart: 3 }).best, null, 'only the NFL has the wind rule');
// NCAAF 4.0: Overlay 80% and TeamRankings 20%; picks only in bowls, ★ at 3 to 7 points off (never ★★, nothing at 7+).
const dkCF = M.espnDkLines(espnOdds(-3.5, -3.5, 52.5, 52.5, -170, 145, -170, 145));
const cf = (ov, extra = {}) => M.projectGame({ league: 'ncaaf', labels, neutral: true, ratings: { home: { fpi: 10 }, away: { fpi: 4 } }, tr: { home: 12, away: 2 }, overlay: ov, dk: dkCF, ...extra });
const cfOv = m => ({ home: m, away: 0 }); // neutral field: Overlay alone says H by m
let c4 = cf(cfOv(20));
near(c4.proj.margin, 0.8 * 20 + 0.2 * (12 - 2), 0.06, 'Overlay 80%, TeamRankings 20% (a neutral field)');
assert.deepEqual(c4.proj.parts.map(x => x.key), ['overlay', 'tr'], 'FPI is out of the number');
assert.equal(c4.best, null, 'regular season: the number, no pick');
p = cf(cfOv(10), { postseason: true }).best;
assert.ok(p && p.market === 'spread' && p.side === 'home' && p.line === -3.5 && p.tier.key === 'lean' && p.mv === 'ncaaf 4.0', 'a bowl 3+ points off: ★ on our side ' + JSON.stringify(p && p.why));
assert.equal(cf(cfOv(30), { postseason: true }).best, null, '7+ points off: no pick (the line knows about opt-outs)');
assert.equal(cf(cfOv(11), { postseason: true }).best, null, 'just past 7 points off: no pick');
assert.equal(cf(cfOv(9), { postseason: true }).best.tier.key, 'lean', 'just under 7 points off: ★');
assert.equal(cf(cfOv(3), { postseason: true }).best, null, 'under 3 points off: no pick');
assert.equal(cf(null, { postseason: true }).best, null, 'without Overlay ratings (3.1 blend): no picks');
assert.equal(M.projectGame({ league: 'ncaaf', labels, ratings: { home: { fpi: 10 }, away: { fpi: 4 } }, dk: M.espnDkLines(espnOdds(-6.5, -6.5, 52.5, 52.5, -250, 205, -240, 200)) }).best, null, 'no automatic favorite');
// 5.0: the call: the side our number likes at the line, however small the gap (shown on big games).
const dkC = M.espnDkLines(espnOdds(-3.5, -3.5, 45.5, 45.5, -170, 145, -170, 145));
let cl = M.projectGame({ league: 'nfl', labels, tr: { home: 4, away: 0 }, dk: dkC }).call;
assert.ok(cl && cl.market === 'spread' && cl.side === 'home' && cl.line === -3.5 && cl.label === 'H −3.5' && cl.mv === 'nfl 3.3' && cl.gap > 0 && cl.our > 3.5, 'our number past the line: the favorite ' + JSON.stringify(cl));
cl = M.projectGame({ league: 'nfl', labels, tr: { home: 1, away: 0 }, dk: dkC }).call;
assert.ok(cl && cl.side === 'away' && cl.line === 3.5 && cl.label === 'A +3.5' && cl.our < 3.5, 'short of the line: the underdog ' + JSON.stringify(cl));
cl = M.projectGame({ league: 'nhl', labels, overlay: { home: 0.3, away: 0 }, dk: dkC }).call;
assert.ok(cl && cl.market === 'ml' && cl.our > cl.fair && Number.isInteger(cl.our) && cl.label.endsWith(' ML'), 'hockey: the moneyline side our win chance likes more than the price ' + JSON.stringify(cl));
assert.equal(M.projectGame({ league: 'nfl', labels, tr: { home: 4, away: 0 } }).call, null, 'no line: no call');
ok('picks: our number against the line, then the patterns');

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
assert.deepEqual(nhlG.proj.parts.map(p => p.label).sort(), [...M.sportModel('nhl').sources].sort(), 'NHL part labels match its source names');
const mOf = k => nhlG.proj.parts.find(p => p.key === k).margin;
near(nhlG.proj.margin, (8 * mOf('overlay') + (2 / 3) * (mOf('xg') + mOf('goals') + mOf('dr'))) / 10, 0.06, 'Overlay 80%, the outside sources 20% together');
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
near(IJ.nflValue('QB', 0.95), 4.275, 1e-9, 'starting QB'); near(IJ.nflValue('G', 1), 0.3, 1e-9); near(IJ.nflValue('XX', 1), 0.2, 1e-9);
assert.equal(IJ.cfbValue('passingLeader', 'QB'), 6); assert.equal(IJ.cfbValue(null, 'QB'), 0.5);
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
