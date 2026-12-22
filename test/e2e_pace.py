# College basketball pace: the projection panel names the pace and totals move with it.
import json, os, sys
from playwright.sync_api import sync_playwright

def open_fold(pg, key):
    """4.2: the game page folds its details away; open one section (left open if it already is)."""
    f = pg.locator(f'.sheet .fold[data-fold={key}]')
    if f.count() and not f.first.evaluate('e => e.open'):
        f.first.locator('summary').click()
        pg.wait_for_timeout(250)

BASE = 'http://127.0.0.1:8787'
notes, problems = [], []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='America/Chicago', color_scheme='dark')
    hits = []
    def espn(route):
        hits.append(route.request.url.split('?')[0].rsplit('/', 1)[-1])
        route.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + route.request.url.split('site.web.api.espn.com', 1)[1]))
    ctx.route('https://site.web.api.espn.com/**', espn)
    ctx.route('https://fonts.googleapis.com/**', lambda route: route.fulfill(status=200, body='', content_type='text/css'))  # the sandbox has no web fonts
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
    pg.goto(BASE + '/')
    pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
    pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(1500)
    notes.append(f'ESPN web feeds the page called: {sorted(set(hits))}')
    cached = pg.evaluate("() => { const c = JSON.parse(localStorage.getItem('ov:pace:ncaab') || 'null'); return c && { lg: c.lg, teams: c.rows.length }; }")
    notes.append(f'pace cache: {cached}')
    if not cached: problems.append('pace was not loaded')
    pg.click('.tab:has-text("NCAAB")'); pg.wait_for_timeout(400)
    pg.click('[data-act=filter][data-league=ncaab][data-f=top25]'); pg.wait_for_timeout(300)  # 5.1.4: DUKE and TENN are ranked
    for team in ['DUKE', 'TENN']:
        row = pg.locator(f'.game:has-text("{team}")').first
        if not row.count(): problems.append(f'no {team} game'); continue
        row.click(); pg.wait_for_selector('.sheet .call', timeout=10000); open_fold(pg, 'how'); pg.wait_for_selector('.sheet .src-note', timeout=10000)
        notes.append(f'{team}: ' + pg.locator('.sheet .src-note').inner_text() + ' | total ' + pg.locator('.sheet .stats .v').nth(1).inner_text())
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
