# 4.2: the game page opens with one card (who should win and why, and DraftKings' line in plain
# words and dollars), then the pick with "Bet it now?", then folded sections that stay open once
# you open them. Checks a game in every sport on a computer and a phone, and the unit setting.
import json, re, sys
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
notes, problems = [], []
GAMES = [('NFL', 'GB'), ('NBA', 'CHI'), ('NHL', 'EDM'), ('NCAAB', 'DUKE'), ('NCAAF', 'OSU')]
JARGON = ['no vig', 'no margin', 'Fair line', 'Fair price', 'pts from DraftKings', 'Edge +', 'ML ']


def open_fold(pg, key):
    f = pg.locator(f'.sheet .fold[data-fold={key}]')
    if f.count() and not f.first.evaluate('e => e.open'):
        f.first.locator('summary').click(); pg.wait_for_timeout(250)


def check_game(pg, label, tab, abbr):
    pg.click(f'.tab:has-text("{tab}")'); pg.wait_for_timeout(400)
    if tab == 'NCAAB': pg.click('[data-act=filter][data-league=ncaab][data-f=top25]'); pg.wait_for_timeout(300)  # 5.1.4: Top plays / Top 25
    elif tab == 'NCAAF' and pg.locator('.seg button:has-text("All")').count():
        pg.click('.seg button:has-text("All")'); pg.wait_for_timeout(300)
    row = pg.locator(f'.game:has(.ab:text-is("{abbr}"))').first
    if not row.count(): problems.append(f'{label} {tab}: no {abbr} game'); return
    row.click()
    try: pg.wait_for_selector('.sheet .call-head', timeout=8000)
    except Exception: problems.append(f'{label} {tab}: no call card'); pg.keyboard.press('Escape'); return
    pg.wait_for_timeout(1200)  # the game summary (recent games) arrives
    head = pg.locator('.sheet .call-head').inner_text()
    why = pg.locator('.sheet .call-why li').all_inner_texts()
    lines = pg.locator('.sheet .cl-row').all_inner_texts()
    pick = ' | '.join(pg.locator('.sheet .pick-card').all_inner_texts())
    folds = pg.locator('.sheet .fold').evaluate_all('els => els.map(e => [e.dataset.fold, e.open])')
    if label == 'desktop': notes.append({tab: {'head': head, 'why': why, 'lines': len(lines), 'pick': pick[:160].replace('\n', ' | '), 'folds': folds}})
    if not re.search(r'should win|coin flip', head): problems.append(f'{label} {tab}: odd headline {head!r}')
    if len(why) < 2: problems.append(f'{label} {tab}: only {len(why)} reasons')
    if len(lines) < 4: problems.append(f'{label} {tab}: only {len(lines)} line rows')
    if not any('Bet $' in l and ', win $' in l for l in lines): problems.append(f'{label} {tab}: lines show no dollars')
    # 5.1: a side pick and a total pick each get a card; no big-game calls
    if not re.search(r'Our (side |total )?pick', pick): problems.append(f'{label} {tab}: no pick card')
    if pg.locator('.sheet .pick-card.call').count(): problems.append(f'{label} {tab}: a big-game call card is still shown')
    if pg.locator('.sheet .pick-card').count() == 2 and not ('Our side pick' in pick and 'Our total pick' in pick): problems.append(f'{label} {tab}: two cards without side / total titles')
    if pg.locator('.sheet .pick-card:not(.none)').count():
        if not re.search(r'\$\d+(\.\d\d)? bet', pick): problems.append(f'{label} {tab}: pick shows no stake: {pick[:120]!r}')
        if 'to hit' not in pick: problems.append(f'{label} {tab}: pick shows no chance to hit')
    text = pg.locator('.sheet').inner_text()
    for w in JARGON:
        if w in text: problems.append(f'{label} {tab}: still says {w!r}')
    if pg.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1'): problems.append(f'{label} {tab}: page scrolls sideways')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)


with sync_playwright() as p:
    b = p.chromium.launch()
    for label, vp in (('desktop', {'width': 1280, 'height': 900}), ('phone', {'width': 390, 'height': 844})):
        ctx = b.new_context(viewport=vp, timezone_id='America/Chicago')
        ctx.route('https://site.web.api.espn.com/**', lambda r: r.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + r.request.url.split('site.web.api.espn.com', 1)[1])))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: problems.append(f'{label} pageerror: {e}'))
        pg.goto(BASE + '/'); pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
        pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(2500)
        calls_before = json.loads(pg.evaluate("fetch('http://127.0.0.1:9911/__calls').then(r => r.text()).catch(() => '{}')") or '{}')
        for tab, abbr in GAMES: check_game(pg, label, tab, abbr)
        if label == 'desktop':
            # sections start closed; one opened stays open on the next game; Claude writes only when asked
            pg.click('.tab:has-text("NFL")'); pg.wait_for_timeout(300)
            pg.locator('.game:has(.ab:text-is("GB"))').first.click(); pg.wait_for_selector('.sheet .call')
            if pg.locator('.sheet .fold[open]').count(): problems.append('a section starts open')
            if pg.locator('.sheet .brk-head').count(): problems.append('Claude wrote before being asked')
            open_fold(pg, 'inj'); open_fold(pg, 'claude')
            try: pg.wait_for_selector('.sheet .brk-head, .sheet .brk p', timeout=15000)
            except Exception: problems.append('Claude’s take did not load when opened')
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            pg.locator('.game:has(.ab:text-is("ATL"))').first.click(); pg.wait_for_selector('.sheet .call')
            opened = pg.locator('.sheet .fold[open]').evaluate_all('els => els.map(e => e.dataset.fold)')
            notes.append(f'open on the next game: {opened}')
            if sorted(opened) != ['claude', 'inj']: problems.append(f'open sections not remembered: {opened}')
            g = pg.locator('.sheet .fold[data-fold=words]')
            g.locator('summary').click(); pg.wait_for_timeout(200)
            if '−110 means bet $5.50 to win $5' not in g.inner_text(): problems.append('glossary lacks the $5 example')
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            # a $10 unit doubles the stakes
            pg.click('[data-act=menu]'); pg.wait_for_selector('.menu')
            pg.click('[data-act=unit][data-v="10"]'); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
            pg.locator('.game:has(.ab:text-is("GB"))').first.click(); pg.wait_for_selector('.sheet .pick-card')
            stake = pg.locator('.sheet .pc-stake').inner_text() if pg.locator('.sheet .pc-stake').count() else ''
            notes.append(f'stake at a $10 unit: {stake}')
            if stake not in ('$5 bet', '$10 bet', '$20 bet'): problems.append(f'unit change not applied: {stake!r}')
            if 'Bet $10, win $' not in pg.locator('.sheet .call-lines').inner_text(): problems.append('line rows ignore the $10 unit')
            pg.keyboard.press('Escape')
        ctx.close()
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
