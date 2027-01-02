# Overlay — source (v6.5.4)

Private sports-picks site that runs as a single Cloudflare Worker. Edit the files in `src/`; the
build bundles them into one `dist/worker.js`.

**Pushing to `main` deploys the live site.** Cloudflare (Workers Builds, connected to this repo)
runs the model tests, builds, and deploys with `wrangler.toml`. If the tests or the build fail,
nothing is deployed and the live site keeps the last good version. Work on a branch and merge
when it's ready; branches don't deploy.

## Layout

| Path | What it is |
|---|---|
| `src/worker.js` | The Worker: sign-in, API routes (ESPN, The Odds API, and passthroughs for Bart Torvik, MoneyPuck, DRatings, TeamRankings, nflverse and Sleeper), Claude breakdowns, the D1 pick tracker, and serving the page |
| `src/client/ratings.js` | Overlay's own ratings: every team's results this season, opponent- and home-adjusted, with each sport's luck taken out; NBA players and lineups, NFL quarterbacks and NHL goalies from their own game-by-game stats |
| `src/client/injuries.js` | Injuries player by player: each injured player's value over a replacement (ESPN player numbers, nflverse snap counts, college season leaders), times his share of games played, times the chance he misses |
| `src/client/model.js` | The shared core: DraftKings' lines, the 60/40 mix of our chance and their price, and the three scores for every game (`scorePicks`: who wins, the spread, the total) |
| `src/client/models/*.js` | One winner model per sport, each with its own version, inputs, weights and test record |
| `research/` | The backtest harness used to test sources and rules against past DraftKings lines (runs in the browser on the live site) |
| `src/client/app.js` | The page: loading data, the tracker, all of the UI |
| `src/client/app.css`, `index.html`, `boot.js` | Page styles, HTML shell and boot loader |
| `icons/` | App icons (`gen_icons.py` regenerates them) |
| `build.mjs` | Bundles everything into `dist/worker.js` |
| `test/` | Model unit tests, tracker API tests, a local mock of every upstream, and Playwright end-to-end tests |

## Build

Needs Node 22 or newer.

```
node build.mjs          # writes dist/worker.js
```

## Test

```
node test/model.test.mjs                     # model checks, no server needed

python3 test/mock_upstream.py &              # fake ESPN / odds / Claude / Torvik / MoneyPuck / DRatings / TeamRankings / nflverse / Sleeper on :9911
node test/run_local.mjs 8787 full &          # the Worker, locally, against the mock
node test/run_local.mjs 8788 nosecrets &     # second copy with no secrets (setup-page test)
node test/track_api.mjs                      # tracker API checks
node test/claude_api.mjs                     # how previews are asked for, and what happens when Claude says no
python3 test/e2e.py test/out                 # end-to-end page tests (needs Playwright for Python)
python3 test/e2e_sources.py                  # every sport's sources load and show on the game sheets
```

Restart the local servers between test files: they share one in-memory database.

## Deploy

Automatic on every push to `main` (see the top). Cloudflare's build settings for the `overlay` worker:

- Build command: `node test/model.test.mjs && node build.mjs`
- Deploy command: `npx wrangler deploy`

`wrangler.toml` names the worker and its bindings (KV namespace `CACHE`, D1 database `DB`). Secrets
never go in the repo; they stay in Cloudflare (Settings → Variables and Secrets):

- `SITE_PASSWORD`, `ODDS_API_KEY`, `ANTHROPIC_API_KEY` (breakdowns are off without it)
- Optional: `CLAUDE_MODEL`, `ODDS_TTL_MIN`

Your own copy (a different Cloudflare account) needs its own `name`, KV and D1 IDs in
`wrangler.toml`, and its own secrets.

## How picks work (6.2.0)

One score a pick, from 50 to 99: about how many times in 100 a pick like it is right. No stars, no separate
confidence, no rules or patterns. Every game page opens with three of them on the same scale: who wins, the
spread and the total (app.js `scoreCards`, model.js `scorePicks`).

**Who wins.** Each sport has its own model (`models/*.js`: `project()` returns `win.z`, the log-odds that
the home team wins, with the pieces it's made of):

| Sport | Built from | Right, all games | Big games | Scored 60+ |
|---|---|---|---|---|
| NFL 4.1 | tonight's quarterbacks by their passing and running game by game (Sleeper), each team's margins with its quarterback taken out, missing starters by their share of snaps (nflverse), home field | 66.3% of 2,834 | same | 71.6% |
| NBA 5.0 | every player's stats and minutes game by game (Sleeper) for the lineup playing tonight, what the team's results say beyond its players (shooting luck out), home court | 69.6% of 2,601 | 66.3% of 609 | 74.0% |
| NHL 5.0 | luck-free goal margins, tonight's starting goalies, missing skaters by their scoring (Sleeper), a second game in two nights, home ice | 59.4% of 2,821 | 62.2% of 238 | 65.0% |
| NCAAB 8.1 | our own efficiency ratings from every box score and TeamRankings, injuries, home court; 1.5 points off the winner's score | 71.1% of 6,367 | 70.1% of 1,072 | 78.1% |
| NCAAF 5.1 | our own ratings from every FBS game and TeamRankings, injuries, home field | 72.4% of 1,374 | 70.8% of 664 | 77.4% |

The final chance is 60% ours and 40% DraftKings' price without its cut (in log-odds), which beat either one
alone in every sport. Fitted only on games before each one tested; the scores are honest (a 65 wins about
65% of the time). The projected score is the same mix, so it always agrees with who we say wins. Research:
`research/bt_win*.js`, `research/bt_nfl_win.mjs`, `research/bt_nfl_41.mjs`; every number is in
`research/NOTES_6.0.md`.

**Being right isn't profit.** At prices of -400 or better, a flat bet on every winner returned NFL -2.6%,
NBA -1.6%, NHL -5.6%, NCAAB -5.8% and NCAAF about -3%: DraftKings' cut, since favorites pay less. Settings
says so in plain words.

**The spread and the total.** How far our number is from DraftKings', turned into a chance by what such gaps
did in tests (`spreadZ`, `totalZ`). They were worth something against an early line and nothing by game time,
so the chance fades from full at 12 hours out to none at 2 (`freshness`), and by half once the line has moved
a point. Scored 55+ against the opening line: college basketball spreads 501-345 and totals 528-417 when the
spread is under 25 (8.1 skips both above that: 139-138), NBA totals 84-63. Football spreads never beat the line, so they sit at 50-52.
Football totals have one thing that did, wind: unders at 9+ mph in the NFL, and at 12+ mph in college (729-587
against the closing total, 2015-26). Both come from the Open-Meteo forecast at the stadium for open-air games
within 30 hours (`loadWind`; college stadiums go by ESPN's venue id, `CFB_OPEN_AIR`). Hockey's puck line and
total are mostly DraftKings' own price.

**Which ones are our plays** (listed on Top picks, tracked at one unit): the winner of every big game
(`isMajor`: every NFL game, every bowl and playoff game, national TV, ranked college matchups), any other
winner scored 60+, and spreads or totals scored 55+. A winner priced past -400 is shown but isn't a play:
it pays pennies and would pad the record; on Top picks the big games like that have their own group at the end.

**One pick a game on the lists** (6.2; James). A game can have more than one play (Army to win and the under).
Top picks, the sport tabs and live rows show the surest one (`shownPick`, `shownOf`); the others stay marked
"Our pick" on the game's own page, and the tracker still counts each. A winner that pays too little to be a
play can still be the one shown; a lean gives way to a real pick. A big game's spread or total sits with the
big games on Top picks. College basketball's Top plays lists only bets, so there the surest bet shows.

**When they count.** Who wins is a forecast: it moves with injuries, starters and lines, and the last one
before the game is graded (tracker tier `win`, id `m:<league>:<event>`; a newer pre-game send replaces it,
and it's taken back if it stops being a play). A spread or total is saved at the line it first showed up with
(tier `line`, ids `...:spread` and `...:total`). The tracker shows how often we're right (goal: 60%) and
whether each score band comes through as often as it says. Picks from before 6.0 keep their stars under
Earlier models.

**Player data.** Sleeper's weekly files (`/api/src/sleeper?kind=week`) have every player's line in every game;
finished weeks are kept in the browser's CacheStorage (`Big` in app.js), so only the current week reloads.
Without them the NBA falls back to the team rating and the NFL to the team ratings.

## Earlier versions

- Each sport blends its sources, weighted by how well they predicted past games. College basketball
  (7.1) and college football (4.0) are 80% Overlay's own ratings and 20% TeamRankings; the NFL's
  Overlay ratings carry 35%.
- A pick needs our number to sit far enough from DraftKings' spread (college basketball: an underdog
  6+ points is ★★, a favorite 3+ is ★, all season; NFL 2.5+; college football 3 to 7 in bowls only, ★; the NBA only bets
  shooting luck, below), or, outside
  college basketball, a market pattern with a long record. A pattern that backs a number pick adds a
  star (4.7.0: patterns never pick alone). NHL picks a moneyline favorite only when our win chance
  beats DraftKings' by 4+ points. A moneyline is never ★★★.
- Injuries (4.1.0), every sport: ESPN's reports for the NFL, NBA and NHL, Covers' for college. Each
  injured player costs his team what he adds over a replacement player, scaled by the share of the
  season he has played and the chance he misses the game, capped per sport (an NFL player's share is
  his share of the team's snaps, so weeks already missed count against it, and the panel says how many
  straight games he has missed). 4.1.1: every sport's model moved up a version with injuries (college
  basketball 6.1, NFL 3.2, the others 3.1), so picks made before them retire before their games, and a
  pick doesn't lock until that sport's injury report is in (or the game is under two hours away).
- TV channels (4.1.2): national ones first. On a wide screen a long list wraps under the game time
  (two lines at most, the rest on hover and in the game's details) instead of running over the teams.
- Game page in plain words (4.2.0): one card says who should win and why (the ratings, home field,
  injuries, recent games, DraftKings), with an upset chance, and spells out DraftKings' spread,
  moneyline and total in game terms and dollars. The pick sits under it with its stake, what has to
  happen, and "Bet it now?" (is a locked pick still worth it at today's line). Injuries, recent games,
  every bet and best prices, how the number was built, weather, Claude's write-up (written only when
  opened) and a bet-words glossary fold away and stay open once opened. Settings has "Your unit"
  ($5 by default) for every dollar figure; the tracker shows dollars too.
- Tracker split by model (4.1.3): Overlay picks open on **Current models**, which counts only picks
  from the sport models running now (totals, chart, breakdowns, closing lines). **Earlier models**
  holds everything older, with a by-model table. My bets are not split.
- How picks work in plain words (4.2.1): Settings explains a pick with an example, shows the bet
  sizes in dollars, says why each sport's bar is different (each is the smallest gap that made money
  in that sport's tests; smaller gaps lost), and lists every rule as "won X of Y", flagging tests
  under 50 games and giving each pattern's profit per $100. Across the site, "graded" became "won or
  lost" and "tier" became "level".
- Stars (4.2.2): the pick levels Lean, Solid and Strong are now ★, ★★ and ★★★ everywhere ($2.50, $5
  and $10 at a $5 unit; the code keeps the keys lean/solid/strong, and reasons saved with older picks
  are shown in stars too). Settings → How picks work is one table: what each sport needs for ★ and ★★
  with its test record, why the sports differ (the NBA's test is small and hockey's rule is new, so
  both stay at ★), then the patterns.
- College basketball 7.0 (4.3.0): Overlay's ratings now read the box score in Torvik's game file and
  take shooting luck out (half of a team's hot or cold night from three and the free-throw line,
  against its own season rate shrunk toward the league's, comes off its points). The number is 80%
  those ratings, 10% TeamRankings, 10% Torvik; BPI and DRatings only stand in (with no picks) if
  Overlay's ratings fail to load. Tested on 2025-26 and 2026-27 through Dec 13 against DraftKings'
  opening lines (research/bt_box.js; TeamRankings stood in for Torvik, whose past ratings aren't
  kept): underdogs 3-6 points off 380-304, 6+ 219-139, favorites 3+ 52-51. The old mid-December
  cutoff is gone, and patterns only add a star. Bet early: this season the edge held against the
  opening line, not the closing one.
- NBA 4.0 (4.4.0): Overlay's own NBA rating (ratings.js, solveNba: every team's margins this season,
  opponent- and home-adjusted, recent games counting more, from half of last season's rating) carries
  80% of the number, the five outside sources 4% each. It's built twice, plain and with shooting luck
  out (threes and free throws against each team's own rate); when the luck-free version moves a game
  1.5+ points toward one side (both teams 10+ games in), that side is a ★ pick at DraftKings' spread.
  Nothing fitted: 268-212 against DraftKings' opening lines, 270-210 against the closing ones
  (2025-26 from mid-November and 2026-27 to Dec 13; research/bt_nba_ml.js), strongest November to
  January. 3.1's 5+ point gap rule is gone (about even in the bigger test); the under after a total
  drop still picks on its own. Daily ESPN scoreboards are kept per day in the browser (ov:ovnba).
- NFL research (research/bt_nfl.js): points, EPA per play and turnover-luck ratings are all about even
  against DraftKings' closing line; their big wins against ESPN's "opening" line come from openers
  posted long before the game (in 2026 the gap to the close grows week by week, 1.1 points in week 1
  to over 4 by week 11: summer lines). A 21-season test (research/bt_nfl_hist.mjs, nflverse closing
  lines 2006-26, 4,400 games) found no team rating that beats the closing spread (48-49% for points,
  EPA, and points with fumble, interception, kicking and return-score luck taken out).
- NFL 3.3 (4.5.0): wind first. For an open-air stadium (app.js NFL_OPEN_AIR; domes, retractable roofs
  and neutral sites are skipped) with 9+ mph forecast at kickoff (Open-Meteo through
  /api/src/wind, the average of the game's first four hours) and the game within 30 hours, the
  under at DraftKings' total is a ★ pick, whatever our number says, ahead of the spread rule. Unders
  that windy won 98-71 against the closing total with the day-before forecast (2024-26), 137-92
  with the same-day forecast (2022-26; research/bt_nfl_wind.mjs), and 686-558 (55%) since 2006 on the wind measured at
  kickoff (strongest at 10-16 mph). Open-Meteo's free tier is for non-commercial use: a paid site
  needs their paid plan or the National Weather Service's free API instead.
- NHL 4.0 (4.6.0): Overlay's own NHL rating (ratings.js, solveNhl: every team's goal margins this
  season, opponent- and home-adjusted with 0.1 goals of home ice, recent games counting more, from
  half of last season's rating, a shootout counted as a tie) with hockey's luck out: each goal
  against the shots that made it (ESPN's goalie saves and save %), at the shooter's rate plus the
  other goalie's goals-allowed rate less the league's, both pulled toward the league's by 3,000
  shots. It carries 80% of the number; MoneyPuck xG, goals for and against and DRatings share 20%
  and give the total. Daily ESPN scoreboards are kept per day in the browser (ov:ovnhl). The pick is
  still a moneyline favorite (-120 to -300) our win chance beats by 4+ points, ★ only, and only with
  Overlay's rating in: 34-21 at DraftKings' opening prices (+4.8%), 38-19 at the closing ones, Nov
  2025 to Dec 2026 (research/bt_nhl.js). A short record: nothing else beat the NHL line.
- 4.7.0: patterns only add a star, in every sport (college basketball 7.0 started it); none picks
  on its own. NBA 4.1 drops its only pattern (the under after a total drop, 210-179), since NBA
  picks are spreads and it had nothing to add a star to. cbbdata (cbbdata.com, free): Settings →
  College basketball data connects an account once (the password goes through the worker to
  cbbdata; the key it returns stays in KV as cfg:cbbdata-key, or set the CBBDATA_KEY secret), and
  /api/src/cbbdata passes Bart Torvik's day-by-day ratings archive through for backtests
  (test/cbbdata_api.mjs, test/e2e_cbbdata.py).
- 4.8.0: college basketball 7.1. Tested on two seasons 7.0 was never tuned on (2023-24 at
  DraftKings' lines, 2024-25 at ESPN BET's, from ESPN's odds archive; research/bt_ncaab_old.js):
  underdogs 3-6 points off went 398-398 at the opening line (52.7% over four seasons), so they no
  longer pick; underdogs 6+ won 132-68 (299-176 over four seasons) and stay ★★; favorites 3+ won
  82-67 (125-102) and stay ★. Torvik's day-by-day T-Rank (cbbdata, which has nothing after 2024-25)
  was less accurate than TeamRankings and added nothing to the picks, so TeamRankings takes the
  whole 20%; KenPom is the same kind of rating, so not worth buying. College basketball totals
  (Overlay's own) were 50% against the closing totals in every season: no totals picks.
- 4.9.0: college football 4.0. Overlay's own rating (ratings.js solveMargins with CFB_RATE: FBS-vs-FBS
  scoring margins, 3 points of home field, 70% of last season worth three games; NCAAF_PRIOR) from
  ESPN's FBS boards week by week, bowls included (ov:ovcf in the browser), is 80% of the number and
  TeamRankings 20%; DRatings and the last five games give the total. Picks only in bowls (James's
  call), ★ at 3 to 7 points off: 28-22 at the opening line over the 2023-25 bowls (27-20 at the
  close). 7+ off went 5-9 and 10-16, so it makes no pick there (a rule's max; model.js), with each
  team's rating from the games before the bowl
  (research/bt_ncaaf.js; older lines from ESPN's core API). No regular-season rule held up (about
  even for this rating and TeamRankings, 2024-26), so the regular season shows the number without a
  pick until it's retested.
- 5.0.0: big games always get Overlay's call (James: the site is for the weekend bettor, so the
  games people watch need a side). Big games: every NFL game, every bowl and playoff game, college
  games between two ranked teams or with a ranked team within 10 points, NBA and NHL games on
  national TV (app.js isBig). The call (model.js callFor) is the side our number likes at
  DraftKings' line however small the gap; for hockey, the moneyline side our win chance likes more
  than the price. A big game with a ★ pick shows the pick. Calls are tracked apart from the ★ picks
  (src 'call', ids c:<league>:<event>, one unit each) and follow the line until kickoff: the newest
  call a page sends before the game is graded (SQL_UPSERT_CALL). Tracker → Big-game calls; Top
  plays lists the next three days' big games; the college lists' focus filter is "Picks & big games".
  The tests behind the ★ rules say big-game lines are the hardest to beat, so the calls' record is
  watched on its own. 5.0.1: a big game with a ★ pick is recorded under calls at that pick, so the
  calls' record is every big game's side exactly as the page shows it.
- 5.1.0: one system, 1 to 3 stars (James: no separate calls, big games or top plays). Every game can
  have a side pick (the spread; the moneyline in hockey) and a total pick, each rated the same way in
  every sport (model.js picksFor; each sport's `stars.side` / `stars.total`):
  ★ our number and the outside sources (model.js sourcesOf: every source but Overlay's rating, plus
  the checks a sport keeps out of its number, one vote each) are on the same side of DraftKings' line;
  ★★ plus a pattern that won in past seasons; ★★★ plus our number far off the line. Tested on past
  seasons (research/bt_stars.js, research/bt_nfl_totals.mjs):
  - College basketball 7.2: Torvik's T-Rank back as the third source (80/10/10; BPI and DRatings are
    checks). Spread ★ underdogs any gap, favorites 3+ off (838-747); ★★ an underdog of +7.5 to +14 or
    6+ off (258-193); ★★★ 3+ off too (200-136). Totals ★ agree; ★★ 4+ off (439-360); ★★★ 6+ (200-145).
  - NFL 3.4: spread ★ agree, ★★ 2.5+, ★★★ 3.5+. Totals only in the wind: 9+ mph forecast is the under
    at ★★; our own total 2+ under too is ★★★ (135-75 since 2006). The total is 80% Overlay's new totals
    rating (ratings.js solveOffDef, NFL_TOT_PRIOR).
  - NBA 4.2: spread ★ agree, ★★ the shooting-luck fade (255-207). Totals ★ agree, ★★ 4+ off (210-158),
    from Overlay's luck-free offense and defense (solveOffDef with nbaLuckPoints, NBA_TOT_PRIOR). The
    loader now drops the All-Star game (its teams play nobody else and its scores skewed totals).
  - NHL 4.1: moneyline ★ when our win chance and the sources' both beat the price (underdogs to +150),
    ★★ the favorite rule (34-21). No totals.
  - College football 4.1: ★ agree all season; ★★ bowls 3 to 7 off (28-22); bowls 7+ off are no pick.
    No totals.
  - Without Overlay's own ratings no sport picks (pickable: false).
  The first page is Top picks: every pick before its game, today by default, ★★★ first, then by start
  time (a long ★ list stops at 25). Calls, Big games and the Tracker's calls tab are gone; old call rows
  stay in D1 but aren't shown. The tracker keeps a game's total pick at m:<league>:<event>:total beside
  the side at m:<league>:<event>; each locks on its own, closing lines reach both, and a newer model
  with no totals pick retires the old one. Each device keeps the total's snapshot at ov:snap:…:t.
  Claude's breakdown is about the game's leading pick (more stars; the side on a tie) and can mention
  the other one (PROMPT_VERSION p8).
- 5.1.1: every major game gets a pick (James): every NFL game, every bowl, playoff and tournament
  game, college games between two ranked teams or with a ranked team within 10 points, and NBA and NHL
  games on national TV (app.js isMajor, input.major). With no pick from the sport's rule, our number's
  side at ★ (not a hockey underdog past +150). College Football Playoff games (ESPN's note on the
  game, g.cfp) have no 7-point cutoff and are ★★ at 3+ points off (NCAAF 4.2; 7-2 in 2023-25).
  College basketball 7.3: underdogs of +20 or more get no pattern star (as ★★★ they went 108-88 at the
  open and 95-96 at the close), so the ladder is ★ 946-835, ★★ 258-193, ★★★ 92-48. Top picks opens on
  Today (its filter key is now `picks`, so the old Top plays "All" doesn't carry over).
  5.1.2: a major game where our number sits right on the spread gets the side the outside sources
  like, else the underdog (model.js onLine), so it still has a pick.
  5.1.3: major games include every game on a national network (James: "the games everyone is
  watching"): college games on ESPN, ESPN2, ABC, CBS, FOX, NBC, FS1, TNT, TBS or truTV too (app.js COLLEGE_TV).
  5.1.4: college basketball's list has two tabs (app.js cbbView): Top plays, every game with a pick
  before tip-off, grouped by its best pick's stars (★★★ first, then by start time), and Top 25,
  every game with a ranked team, by day. College football keeps Picks & ranked / All (6.2: Big games & picks / All).
  5.2.0 (Dec 26): a tweak per sport from the self-check and fix hunt (research/bt_self.js, bt_fix.js,
  graded at DraftKings' closing lines in both seasons). College basketball 7.4: a ★ side needs the
  outside sources 2+ points better than the line on our side and our number 1+ off (★ 399-311, ★★
  273-210, ★★★ 100-51 at the open); totals only when DraftKings' total has moved toward ours since it
  opened, ★ 2-4 off (254-215 at the close) and ★★ 4-6 (88-55), nothing 6+ off; a major game where our
  number and the sources disagree takes the sources' side (model.js srcSideBet, S.fallback). NBA 4.3:
  only the shooting-luck fade picks (273-219 / 274-218); no ★ from our rating alone and no totals.
  NFL 3.5: sides stay at ★ (every version is about even at the close); the wind unders are the ★★ and
  ★★★. NHL 4.2: tonight's starting goalies (ESPN's probable/confirmed starter, app.js goalieOf and
  starterId; ratings.js nhlGoalieStats / nhlGoalieAdj; models/nhl.js NHL_GOALIE_PRIOR) move Overlay's
  margin and show on the game page; the NHL's season cache is v2 (starters per game), so it refetches
  once. College football 4.3: no regular-season ★ (158-180 at the 2026 closing lines); major games
  still get one.
  5.2.1 (Dec 27): every version replayed on the same games (research/bt_versions.js; James: use the one
  that did best looking at it today), units at the site's bet sizes at the opening and closing lines.
  College basketball 7.4 (+143.9 / +89.1; 7.0-7.3 lost at the close), NBA 4.3 (+28.1 / +30.0) and
  NFL 3.5 (at the closing line, the only real one for the NFL: -5.1, vs 3.4's -22.1) stay. The NHL goes
  back to 4.0, favorites only (+2.4 / +6.0; 4.1 and 4.2's ★ picks lost), rated ★★; the starting goalies
  stay on the game page but out of the number (they didn't change the favorites' record). College
  football goes back to 4.0, bowl and Playoff games 3 to 7 points off whatever TeamRankings says (17-7 /
  14-11 vs 4.3's 26-19 / 21-22), rated ★★ (33-25 over the 2023-26 bowls at the opening lines).
  5.3.0 (Dec 27): Sleeper (James's fantasy app; its data is free and needs no account). The worker streams
  its files through /api/src/sleeper (SLEEPER_BASE / SLEEPER_V1_BASE): kind=stats, every player's season
  totals and injury status for the NBA, NHL and NFL (the NFL's quarterbacks, backs and receivers; team rows dropped), cached
  6 hours in the browser (ov:slp:<league>:<season>); kind=trending, the NFL players added or dropped most
  in the last day (30 minutes). NBA and NHL injured players are valued from Sleeper's numbers through the
  same formulas as ESPN's (injuries.js sleeperBasketballLine / sleeperHockeyLine; ESPN player by player
  only for players Sleeper doesn't have). NFL game pages show the fantasy buzz under each team's injuries
  (500+ moves, four a team) and Claude's packet carries it (fantasyBuzz); it isn't in the number, since
  Sleeper keeps no history of it to test.
  5.3.1 (Dec 27): a player on both the add and the drop list gets one buzz line with both counts
  ("dropped 41,328 and added 25,803 times"), ranked by the bigger one, instead of two lines.
  5.4.0 (Dec 27): Claude's take is written for someone about to watch the game (prompt p9): plain
  words, three numbers at most, nothing about ratings, testing or records (the page shows those): how
  the game should go, what has to happen for the pick, a "What to watch" list and what could flip it.
  The packet adds keyPlayers, each team's players to know from current data (NBA and NHL: the top three
  healthy scorers in Sleeper's season numbers; otherwise ESPN's season leaders with their numbers; NHL
  starting goalies; anyone out or doubtful left off) and occasion (a bowl's or playoff round's name).
  Saved write-ups moved to ov:ana4 / ov:anag4, so the old number-heavy ones are dropped.
  5.4.1 (Dec 27): prompt p10. keyPlayers says what each list is ({who, players}): in the NBA and NHL
  the top scorers who aren't ruled out (so Claude doesn't call the top healthy name the team's leading
  scorer when the star is out), elsewhere ESPN's season leaders ("team leader in rushing (1,210 YDS,
  11 TD)"). The weather line is dropped for indoor games. /api/config reports the prompt, and a saved
  write-up's key names it, so a new prompt retires the browser's old write-ups by itself (the client
  waits up to 3 seconds for the config before asking, so it never pays for the same preview twice).
  5.4.2 (Dec 27): prompt p11. Each "What to watch" item is one short sentence, and the worker cuts
  anything long at the end of a sentence (or at a word, with an ellipsis), never mid-word (tidy). The
  weather line shows only when the weather changes the game (weatherMatters: 15+ mph gusts, a 40%+
  chance of rain or snow, 32 degrees or colder, 90 or hotter, rain, storms, snow, fog or wind in the
  forecast, or a pick made for the wind); the page header shows the forecast either way.
  5.4.3 (Dec 28): the fantasy adds and drops are gone (James has no use for them): off the NFL game
  pages, out of Claude's packet (fantasyBuzz) and prompt (p12), and the worker's kind=trending route is
  removed. Sleeper stays for its player stats.
  6.0.0 (Dec 28): one score, a winner model for every sport, and three scores on every game page (above).
  6.1.0 (Dec 28): James's list of data sources, each tested on past games first. nflverse: NFL 4.1 counts
  quarterbacks' running and every missing starter (about a point for a full-timer, at any position); our
  own number went from 64.5% of winners to 65.5%, and mixed with the price it stays at 66%. College
  Football Data: no more winners beside our ratings and TeamRankings, but twelve seasons of its lines and
  weather gave NCAAF 5.1 its windy unders. MoneyPuck's expected goals called fewer winners, so they stay a
  comparison; StatsBomb and Football-Data.org are soccer. Also: a spread or total pick now says why on its
  own card (`whyText`).
  6.1.1 (Dec 28): a wind pick's short reason gives the gusts too ("Wind: 21 mph at kickoff, gusts to 30"), since
  the number beside the weather icon is ESPN's gusts.
  6.2.0 (Dec 28): one pick a game on the lists (above). The college football tab opens with every big game
  (`isMajor`), so a bowl priced past -400 shows there too; since 6.0 those had dropped out of its first view
  because they aren't counted as plays. On narrow screens the number circles line up and a pick's name stays
  on one line.
  6.2.1 (Dec 28): in a window 900 to 1000 px wide, a matchup of two ranked teams ran into the reason beside it;
  the columns are fixed now, and test/e2e_rows.py checks every list for text over text at six widths.
  6.3.0 (Dec 28): bowls and playoff games use Covers' bowl tracker (`/api/src/covers?league=ncaaf&kind=bowls`,
  `parseBowls`, `withBowls`): injuries, opt-outs and transfers with each player's snaps, updated daily. Covers'
  weekly injury page, the old source, goes stale once the regular season ends (it had Duke's quarterback
  healthy on the day of the Holiday Bowl). It loads in December and January only. A missing player counts by
  his snaps: the NFL's 1.07 points for a full-time starter, 5 for the top passer (`cfbBowlValue`). Checked
  against DraftKings' lines on that day's 18 bowls, in research/NOTES_6.0.md. A player hurt late in the season
  is "Likely out" (75%), one who's transferring counts 90%.
  6.4.0 (Dec 28): college basketball gets a third list, Top 75: every game with a team in the top 75 of our own
  ratings (`mapOverlay`'s `rk`) or in the AP Top 25, pick or not. Syracuse at Florida State (32nd and 64th, a
  1.5-point line, ACC Network) had been on neither list. Picks and the record are unchanged.
  6.5.0 (Dec 30): NCAAB 8.1, after an 8-15 start with eight of its eleven spreads and totals in games with a
  20-point spread or more (1-7). Replayed on two seasons (research/bt_ncaab_81.js): no spread or total pick
  when the spread is 25 or more, where they broke even, and 1.5 points off the winner's score (`trimChance`:
  all of it from 53 to 80, none from 90 up), which ran high. The winners we count: 64.9% right before, 65.8% after.
  6.5.1 (Dec 30): the switch to 8.1 had taken down the spread and total picks 8.0 saved the night before (an older
  version's picks are retired where the new one has none, and by game day these scores have faded). A model can now
  say which version's picks it `keeps`: they stay up, at the line they were saved at, and count for the new version.
  Use it when a new version scores spreads and totals the same way.
  6.5.2 (Dec 30): a page left open across an update kept running the old version and logging its picks over the new
  one's. Now each refresh checks the version first and loads the new page (a bet being typed waits), and the tracker
  ignores an older model version where a newer one has been (`VER` in worker.js). So a model's version only goes up.
  6.5.3 (Jan 1): Claude Sonnet 5.6 writes the previews (`DEFAULT_MODEL`; James). It thinks before it writes and
  refuses a forced tool call, so the shape is asked for with structured outputs at low effort (test/claude_api.mjs).
  The page names the model that wrote each one, and says so in plain words when the API credits run out.
  6.5.4 (Jan 1): a game opened with Claude's section left open was written up (and paid for) twice, before and after
  ESPN's page for it came in. Now once per game (`loadAnalysis`), and again only when the bet, how sure it is, an
  injury or game-changing weather moves (`analysisKey`), not with every tick of the price or a new model version.
