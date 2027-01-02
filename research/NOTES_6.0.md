# Overlay 6.0.0 plan (Dec 28, 2026) — James's asks: one score instead of stars+confidence; each sport predicts who
# wins with a confidence; ~60% with every big game picked (keep NCAAB Top 25 tab); three scores (winner, spread,
# total) at the top of each game page; use Sleeper player stats (not fantasy). Fantasy adds/drops removed (5.4.3 live).
Tests done (browser harness research/bt_win*.js, node research/bt_nfl_win.mjs). Final blend: 60% ours / 40% DK no-vig price (log-odds).
RESULTS (winner right): NFL 2378/3596 66.1% (all big; 2012-26), 60+ 1677/2342 71.6%; NBA 1810/2601 69.6%, big 404/609 66.3%, 60+ 1376/1859 74.0%;
 NHL 1676/2821 59.4%, big 148/238 62.2%, 60+ 724/1114 65.0%; NCAAB 3786/5253 72.1%, big 578/840 68.8%, 60+ 3150/4041 78.0%; NCAAF 995/1374 72.4%, big 470/664 70.8%, 60+ 815/1053 77.4%, bowls 42/63.
 price -400 or better: NFL 63.3% (-2.6% return), NBA 63.8 (-1.6), NHL 56.9 (-5.6), NCAAB 61.3 (-5.8), NCAAF about -3. Old NBA rating 67.4 -> 69.5 with players.
 Bands: NFL 50s 54/58, 60s 60/70, 70s 76, 80s 84. NBA 56/61/63/67/74/86. NHL 56/56/60/65/77. NCAAB 49/56/60/65/72/91.
 Spread/total scored 55+ at the OPENING line (out of sample): NCAAB side 300-206 (59%), total 357-265 (57%); NBA total 84-63 (57%); at the closing line ~50% everywhere. NFL and NCAAF sides: no edge (50-52). NBA side as shipped, at the open: 724-611 (54%) over all of 2025-26 and 2026-27, 27-23 at 55+; at the close 656-679.
WEIGHTS (logit, home minus away; home=0 if neutral), K = points of margin per unit:
 NBA z=.1323*(r'h-r'a)+.1903*(Th-Ta)+.2029*home, K 7.416 (fallback ov incl hca 2.2: .1544*ov-.1359*home)
 NFL z=(1.056*(rh-ra)+2.418*(qh-qa))/10+.206*home, K 7.281 (fallback .116*pm+.16*home); solve k=8 half-life 12wk hfa~1.7 prior below
 NHL z=.8416*ov(incl .1 ice)+.7693*goalie+.049*home+.3058*b2b(away-home)+1.1409*missing skaters(injH-injA, no goalies), K 1.444
 NCAAB z=.0664*(ov+inj)+.0992*(tr+3.2home+inj)-.0487*home, K 6.611 (ov only .1734/-.0919; tr only .1566/-.0167)
 NCAAF z=.0302*(ov+inj)+.0756*(tr+3home+inj)+.0045*home, K 8.93 (ov only .1078/.0266; tr only .1017/.0157)
 Spread z(home cover): NCAAB lerp(fresh,.10,.641)*clip(gap,8)/10; NBA lerp(0,.3)*gap8/10+lerp(.2,.1)*clip(luck,5)/10; NCAAF .15*fresh; NFL .05
 Total z(over): NCAAB fresh*.40*clip8/10+(1-fresh)*(moved our way .5+ ? .476*clip6/10:0); NBA fresh*.35*clip10/10 (total += .4*(lineup T now - usual)); NFL wind rule p .532/.597; NHL dist 25% ours/75% price
 fresh = clamp((hoursToStart-2)/10,0,1), halved if the line moved 1+ since open.
PLAYS: winner if price>=-400 and (big game or score>=60); spread/total if score>=55. tiers 'win' (follows news until start) and 'line' (locks). 1 unit each.
Versions: nfl 4.0, ncaaf 5.0, nba 5.0, ncaab 8.0, nhl 5.0; app 6.0.0; MODEL 6.0; PROMPT p13.
NBA prior r' (halved, by ESPN id): 1:1.0,2:2.8,3:-2.6,4:-1.8,5:1.6,6:-2.5,7:.5,8:2.1,9:.2,10:1.2,11:-2.9,12:.9,13:-.3,14:.9,15:-1.3,16:.9,17:-2.4,18:2.7,19:.2,20:-.6,21:.9,22:.6,23:-1.9,24:2.1,25:3.8,26:-2.7,27:-3.9,28:.5,29:-2.4,30:2.3
NFL priors/QB table: run  NFL_DATA=<folder with the nflverse files> ANYA=1 PTS=1 K=8 REG=0.65 EXPORT=1 node research/bt_nfl_win.mjs
Sleeper weekly player logs: api.sleeper.com/stats/<nba|nhl|nfl>/<yr>/<week>?season_type=regular (NBA/NHL weeks start Monday; stats.sp = seconds played)

Found while checking the live page (Dec 28): Sleeper's season files for past years have seconds played (`sp`) and no `min`, so last
 season's player totals weren't loading; app.js reads either. With them in, live player values match the harness (CLE 3.9, BOS 0.8 on Dec 27-28).
Totals: NBA and NCAAB use our own total alone (as tested); the NFL's stays 80% ours, 20% the others.

6.1.0 (Dec 28, 2026) — James: "would it be possible to implement these as well" (nflverse, College Football Data / cfbfastR,
 MoneyPuck / QuantHockey, StatsBomb / Football-Data.org). Each tested on past games; only what called more winners (or beat a
 line) went in. "Mixed" is 60% ours, 40% DraftKings' price.
nflverse -> NFL 4.1 (bt_nfl_41.mjs; 2,834 games, 2016-26): quarterbacks' runs + missing starters. Ours alone 64.5% -> 65.5% of
 winners, log loss .6267 -> .6189 (7.7 per 1,000 better, standard error 2.0); weeks 1-16 only, 5.3 +/- 1.9. Mixed 1879-955 (66.3%),
 60+ 1383/1931 (71.6%), -2.5% at -400 or better. The closing price alone: 66.7%.
 A run is worth -.387 a carry, +.097 a yard, +1.67 a touchdown, -3.853 a lost fumble (nflverse's rushing EPA, r2 .61).
 A full-time starter who's out: about 1.07 points, any position but QB, K, P; times his share of snaps; none under 15%.
 Completion percentage over expected added nothing. By position, or only players just hurt: worse.
 z=.08932*(rh-ra)+.25732*(qh-qa)+.1387*(missing, home minus away, in points)+.2248*home, K 7.202; QB prior 250 plays, half-life 22 games.
College Football Data -> not for winners (bt_cfb_epa.mjs; 6,524 games since 2018, 1,282 with TeamRankings): adjusted EPA a play, FEI,
 Elo, talent and returning production add nothing beside our margins and TeamRankings (72.6% either way).
 -> NCAAF 5.1's windy unders (bt_cfb_wind.mjs; 8,406 outdoor games, 2015-26, wind measured at kickoff): 12+ mph 729-587 (55.4%)
 at the close, ten of twelve seasons above even; 332-229 (59%) at the open since 2021; calm days 50-50; neutral sites 20-22.
 Past forecasts couldn't be fetched here, so the rule stands on measured wind (the NFL's was tested on forecasts, and held).
MoneyPuck-style expected goals -> not used (bt_nhl_xg.mjs; 3,450 games, 2,345 with real prices): 57.2% against 58.4% alone, 57.6%
 against 59.1% mixed. Stays on the hockey page as a comparison. QuantHockey is scoring totals, which Sleeper already gives us.
StatsBomb, Football-Data.org: soccer only.
Checked: the site's quarterback and team numbers match the test's (2026, weeks 5, 10 and 14: quarterbacks within .003 points a game,
 teams within .1 on average, .26 at most).

6.3.0 (Dec 28, 2026): what a missing player is worth in college, from 18 bowls. Our number without anyone missing against
 DraftKings' spread, explained by quarterbacks out (share of the season played) and full-time starters out (snaps / 700), away
 minus home: quarterback 4.0 (standard error 2.6), starter 1.00 (0.46). The NFL's fit on 2,834 games gives 1.07 a starter, so
 that's the value; 5 for a quarterback. Average gap to the line 4.26 points before, 3.9 after. A small check, not a backtest.

6.5.0 (Dec 30, 2026) — James: "lets get some feedback as to why ncaab is starting so poorly", then "keep it to spreads under 25 and
 lower winner scores by about 1.5 points". NCAAB 8.0 was 8-15 (-10.95u): winners 6-6, spreads and totals 2-9.
Replay of 8.0's formulas (bt_ncaab_81.js; 7,434 rated games, 2025-26 and 2026-27 to Dec 29; opening lines, full freshness):
 spreads scored 55+ 606-447 (57.5%), by the size of the spread: 0-5 196-130, 5-10 136-100, 10-15 75-46, 15-20 49-28, 20-25 45-41,
 25+ 105-102. Totals 570-455 (55.6%): 236-163, 141-140, 85-57, 40-34, 26-23, 25+ 34-36 (overs 14-23). At the close spreads 50.6%.
 From Dec 20 on in 2025-26, spreads under 20 were 172-149 (53.6%): the edge is mostly early in the season.
 Winners at -400 or better: said 68.8, right 65.9% (2,559), -5.6% return; past -400 said 87.9, right 89.0%. DraftKings' price got
 67.0 / 66.5 for the same games. A heavier share for the price (0.2-0.4 ours) had a slightly better log loss in both seasons
 (.5490 against .5508, .4897 against .4939); James chose the 1.5-point trim instead.
 With the trim, the ones we count (big games at any score, others at 60+, -400 or better): 1708 of 2597 (65.8%, -5.0%) against 1818
 of 2802 (64.9%, -5.6%); 60+ 3603 of 4614 (78.1%); all 4528 of 6367; big 751 of 1072.
6.5.1-6.5.2 (Dec 30): 8.1 had retired six spread and total picks 8.0 saved on Dec 29 (all under 25: HC +3.5, MER +1.5, DAY -10.5, VT +1.5,
 UNCG over 140.5, DAY over 142.5); restored before tip-off at their first lines with `keeps`. An 8.0 page still open re-saved two totals at 10:23.
