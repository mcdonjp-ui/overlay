# 4.1: injuries in every sport, player by player. Opens one game per league with a known injury in
# the mock and checks the injury panel shows what the player costs, and that the projection moved.
import json, sys
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
notes, problems = [], []

def open_fold(pg, key):
    """4.2: the game page folds its details away; open one section (left open if it already is)."""
    f = pg.locator(f'.sheet .fold[data-fold={key}]')
    if f.count() and not f.first.evaluate('e => e.open'):
        f.first.locator('summary').click()
        pg.wait_for_timeout(250)

# league tab, team abbreviation in the game, injured player, the most he can cost, text his line must show
# (Romeo Doubs: out the last three of eight games, so half the snaps: 0.6 x 0.5 = 0.30, and the panel says so)
# 5.3: Coby White's and Zach Hyman's numbers come from Sleeper's file (different from their ESPN lines in
# the mock); Deandre Ayton isn't in it, so his are ESPN's. ATL's page shows Sleeper's fantasy buzz
# (5.3.1: a player on both the add and drop lists gets one line with both counts).
CASES = [('NFL', 'ATL', 'Michael Penix Jr.', 4.6, ''), ('NFL', 'GB', 'Romeo Doubs', 0.31, 'out 3 games'), ('NBA', 'CHI', 'Coby White', 6, '26 pts in 36 min'),
         ('NBA', 'LAL', 'Deandre Ayton', 6, '15 pts in 30 min'), ('NHL', 'EDM', 'Zach Hyman', 0.3, '14 pts in 15 games'), ('NCAAB', 'DUKE', 'C. Foster', 6, ''),
         ('NCAAF', 'OSU', 'J. Sayin', 6.01, '')]
BUZZ = {'ATL': ['Kirk Cousins (QB) added 18,250 times', 'Bijan Robinson (RB) dropped 7,400 and added 5,200 times']}  # 5.3.1: one line a player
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
        if abbr in BUZZ:
            bz = ' | '.join(pg.locator('.sheet .inj .buzz').all_inner_texts())
            note = pg.locator('.sheet .fold[data-fold=inj] .fold-note').inner_text() if pg.locator('.sheet .fold[data-fold=inj] .fold-note').count() else ''
            notes.append(f'{tab} {abbr} buzz: {bz!r}')
            for want in BUZZ[abbr]:
                if want not in bz: problems.append(f'{tab} {abbr}: no Sleeper buzz line {want!r}: {bz!r}')
            if bz.count('Bijan Robinson') != 1: problems.append(f'{tab} {abbr}: Bijan Robinson should have one buzz line: {bz!r}')
            if 'Sleeper' not in note: problems.append(f'{tab} {abbr}: the injuries note doesn\'t credit Sleeper: {note!r}')
            if 'Nobody Special' in bz: problems.append(f'{tab} {abbr}: a 300-add player shows')
        hit = next((t for t in items if who in t), None)
        open_fold(pg, 'how')
        adj = pg.locator('.sheet .fold[data-fold=how] .adj').inner_text() if pg.locator('.sheet .fold[data-fold=how] .adj').count() else ''
        notes.append(f'{tab} {abbr}: {hit!r}')
        if not hit:
            problems.append(f'{tab}: {who} not in the injury panel: {items}')
        else:
            import re
            m = re.search(r'−([\d.]+) (pts|g)', hit)
            if not m:
                problems.append(f'{tab}: {who} has no cost shown: {hit!r}')
            elif not (0 < float(m.group(1)) <= most):
                problems.append(f'{tab}: {who} costs {m.group(1)}, expected (0, {most}]')
            if must and must not in hit:
                problems.append(f'{tab}: {who} line lacks {must!r}: {hit!r}')
        if 'Injuries, ' not in adj:
            problems.append(f'{tab}: the projection shows no injury change')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
