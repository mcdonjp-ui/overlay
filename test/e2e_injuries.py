# 4.1: injuries in every sport, player by player. Opens one game per league with a known injury in
# the mock and checks the injury panel shows what the player costs, and that the projection moved.
import json, sys, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
notes, problems = [], []

def open_fold(pg, key):
    """4.2: the game page folds its details away; open one section (left open if it already is)."""
    f = pg.locator(f'.sheet .fold[data-fold={key}]')
    if f.count() and not f.first.evaluate('e => e.open'):
        f.first.locator('summary').click()
        pg.wait_for_timeout(250)

def fresh_packet(pg):
    """5.4: have the mock Claude (re)write the open game's preview and return the packet it got.
    A saved preview (the worker keeps them) gets a Rewrite, so the packet is always this game's."""
    url = 'http://127.0.0.1:9911/__calls'
    n = json.load(urllib.request.urlopen(url))['claude']
    open_fold(pg, 'claude')
    wrote = forced = False
    for _ in range(60):
        pg.wait_for_timeout(250)
        c = json.load(urllib.request.urlopen(url))
        if c['claude'] > n: return c.get('lastPacket') or {}
        w = pg.locator('.sheet .fold[data-fold=claude] .btn[data-act=analysis]:not([data-force])')  # "Write it up"
        r = pg.locator('.sheet .fold[data-fold=claude] [data-act=analysis][data-force="1"]')  # "Rewrite", "Try again"
        if r.count() and not forced: r.first.click(); forced = True
        elif w.count() and not wrote: w.first.click(); wrote = True
    return None

# league tab, team abbreviation in the game, injured player, the most he can cost, text his line must show
# (Romeo Doubs: out the last three of eight games, so half the snaps: 1.07 x 0.5 = 0.54, and the panel says so)
# 5.3: Coby White's and Zach Hyman's numbers come from Sleeper's file (different from their ESPN lines in
# the mock); Deandre Ayton isn't in it, so his are ESPN's. 5.4.3: no fantasy adds or drops anywhere, and
# the NFL's injuries note doesn't mention Sleeper (the NBA's and NHL's credit it for player numbers).
# 6.0: the cost is what his absence takes off our own number: an NBA player's from tonight's lineup (Ayton
# isn't in Sleeper's game logs, so he has no cost), an NFL quarterback's from the gap to his backup.
CASES = [('NFL', 'ATL', 'Michael Penix Jr.', 4.6, ''), ('NFL', 'GB', 'Romeo Doubs', 0.55, 'out 3 games'), ('NBA', 'CHI', 'Coby White', 6, '26 pts in 36 min'),
         ('NBA', 'LAL', 'Deandre Ayton', None, '15 pts in 30 min'), ('NHL', 'EDM', 'Zach Hyman', 0.3, '14 pts in 15 games'), ('NCAAB', 'DUKE', 'C. Foster', 6, ''),
         ('NCAAF', 'OSU', 'J. Sayin', 5.01, '')]
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='America/Chicago')
    ctx.route('https://site.web.api.espn.com/**', lambda r: r.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + r.request.url.split('site.web.api.espn.com', 1)[1])))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
    pg.goto(BASE + '/')
    pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
    pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(3000)
    # 6.3: a bowl's list (December and January): Covers' bowl tracker, with opt-outs, transfers and snaps
    if datetime.now(ZoneInfo('America/New_York')).month in (12, 1):
        pg.click('.tab:has-text("NCAAF")'); pg.wait_for_timeout(300); pg.click('.seg button:has-text("All")'); pg.wait_for_timeout(300)
        pg.locator('.game:has(.ab:text-is("NAVY"))').first.click(); pg.wait_for_selector('.sheet .call', timeout=8000); open_fold(pg, 'inj'); pg.wait_for_timeout(300)
        panel = pg.locator('.sheet .fold[data-fold=inj]').inner_text(); flat = ' '.join(panel.split())
        notes.append({'bowl list': flat[:700]})
        for need in ('Injuries and opt-outs', 'Covers’ for the bowls', 'Blake Horvath', '700 snaps', 'passing leader', '−4.7 pts', 'Some Backer', 'Opted out', '−0.9 pts', 'Likely out', 'Out first half', 'Transferring', 'out since week 5'):
            if need not in flat: problems.append(f'the bowl list lacks {need!r}: {flat[:500]!r}')
        for bad in ('The Coach', 'Never Played', 'Doubtful'):
            if bad in flat: problems.append(f'the bowl list shows {bad!r}')
        call = pg.locator('.sheet .call').inner_text()
        if 'Blake Horvath' not in call: problems.append(f'the call does not name the missing quarterback: {call[:400]!r}')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    for tab, abbr, who, most, must in CASES:
        pg.click(f'.tab:has-text("{tab}")'); pg.wait_for_timeout(500)
        if tab == 'NCAAB': pg.click('[data-act=filter][data-league=ncaab][data-f=top25]'); pg.wait_for_timeout(300)  # 5.1.4: Top plays / Top 25
        elif tab == 'NCAAF' and pg.locator('.seg button:has-text("All")').count():
            pg.click('.seg button:has-text("All")'); pg.wait_for_timeout(300)
        row = pg.locator(f'.game:has(.ab:text-is("{abbr}"))').first
        if not row.count():
            problems.append(f'{tab}: no {abbr} game'); continue
        row.click()
        try:
            pg.wait_for_selector('.sheet .call', timeout=8000)
            open_fold(pg, 'inj')
            pg.wait_for_selector('.sheet .inj', timeout=8000)
        except Exception:
            problems.append(f'{tab}: no injury panel'); pg.keyboard.press('Escape'); continue
        items = pg.locator('.sheet .inj li').all_inner_texts()
        note = pg.locator('.sheet .fold[data-fold=inj] .fold-note').inner_text() if pg.locator('.sheet .fold[data-fold=inj] .fold-note').count() else ''
        panel = pg.locator('.sheet .fold[data-fold=inj]').inner_text()
        if pg.locator('.sheet .inj .buzz').count() or 'added' in panel or 'dropped' in panel or 'antasy' in panel:
            problems.append(f'{tab} {abbr}: fantasy adds/drops still show: {panel[:200]!r}')
        if tab in ('NBA', 'NHL') and 'Sleeper' not in note: problems.append(f'{tab} {abbr}: the injuries note doesn\'t credit Sleeper: {note!r}')
        if tab == 'NFL' and 'Sleeper' in note: problems.append(f'{tab} {abbr}: the NFL injuries note still mentions Sleeper: {note!r}')
        hit = next((t for t in items if who in t), None)
        open_fold(pg, 'how')
        pieces = pg.locator('.sheet .pieces tr').all_inner_texts()
        notes.append(f'{tab} {abbr}: {hit!r}')
        if not hit:
            problems.append(f'{tab}: {who} not in the injury panel: {items}')
        else:
            import re
            m = re.search(r'−([\d.]+) (pts|g)', hit)
            if most is None:
                if m: problems.append(f'{tab}: {who} is not in the rotation but costs {m.group(1)}: {hit!r}')
            elif not m:
                problems.append(f'{tab}: {who} has no cost shown: {hit!r}')
            elif not (0 < float(m.group(1)) <= most):
                problems.append(f'{tab}: {who} costs {m.group(1)}, expected (0, {most}]')
            if must and must not in hit:
                problems.append(f'{tab}: {who} line lacks {must!r}: {hit!r}')
        want = {'NFL': 'Quarterbacks' if abbr == 'ATL' else 'Missing starters', 'NBA': 'Players tonight'}.get(tab, 'Missing players')
        row_ = next((t for t in pieces if t.startswith(want)), None)
        notes.append(f'{tab} {abbr} piece: {row_!r}')
        if not row_: problems.append(f'{tab} {abbr}: our number has no {want!r} piece: {pieces}')
        elif abbr == 'ATL' and 'Kirk Cousins' not in row_: problems.append(f'ATL: Michael Penix Jr. is out, so Kirk Cousins should start: {row_!r}')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # 5.4: the players Claude's preview gets: Sleeper's healthy scorers in the NBA (Aaron Gordon, day-to-day),
    # never a player who is out (Coby White, Zach Hyman), and ESPN's season leaders when Sleeper has no one
    kp = {}
    for tab, abbr in (('NBA', 'DEN'), ('NBA', 'CHI'), ('NHL', 'EDM')):
        pg.click(f'.tab:has-text("{tab}")'); pg.wait_for_timeout(500)
        row = pg.locator(f'.game:has(.ab:text-is("{abbr}"))').first
        if not row.count(): problems.append(f'{tab}: no {abbr} game for the key players check'); continue
        row.click(); pg.wait_for_selector('.sheet .call')
        pk = fresh_packet(pg)
        if pk is None: problems.append(f'{tab} {abbr}: Claude never got this game'); pg.keyboard.press('Escape'); continue
        kp[f'{tab.lower()} {abbr}'] = ((pk.get('keyPlayers') or {}).get(abbr) or {}).get('players')
        if abbr == 'DEN' and 'ruled out' not in (((pk.get('keyPlayers') or {}).get(abbr) or {}).get('who') or ''): problems.append(f'DEN key players don\'t say they are the scorers not ruled out: {pk.get("keyPlayers")}')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    notes.append(f'key players: {kp}')
    if 'Aaron Gordon (PF): 12 points, 6 rebounds and 3 assists a game (day-to-day)' not in (kp.get('nba DEN') or []): problems.append(f'DEN key players miss Sleeper\'s Aaron Gordon line: {kp}')
    for k, who in (('nba CHI', 'Coby White'), ('nhl EDM', 'Zach Hyman')):
        if any(who in x for x in kp.get(k) or []): problems.append(f'{k} key players list {who}, who is out: {kp}')
    if not any('Connor McDavid' in x for x in kp.get('nhl EDM') or []): problems.append(f'EDM key players miss ESPN\'s leader Connor McDavid: {kp}')
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
