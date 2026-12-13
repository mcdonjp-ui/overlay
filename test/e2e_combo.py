# Combo tracking in the browser: a combo with a finished game, an upcoming game and a player pick.
import json, os, sys, time
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; BASE = 'http://127.0.0.1:8787'
os.makedirs(OUT, exist_ok=True)
notes, problems = [], []

def wire(ctx):
    ctx.route('https://site.web.api.espn.com/**', lambda route: route.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + route.request.url.split('site.web.api.espn.com', 1)[1])))
    ctx.route('https://fonts.googleapis.com/**', lambda route: route.fulfill(status=200, body='', content_type='text/css'))  # the sandbox has no web fonts
def api(page, path, body=None):
    return page.evaluate('''async ([p, b]) => { const r = await fetch(p, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}); return { s: r.status, d: await r.json() }; }''', [path, body])
SLATE = 'd => { const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }); const p = Object.fromEntries(f.formatToParts(new Date(d)).map(x => [x.type, x.value])); return p.year + p.month + p.day; }'

with sync_playwright() as p:
    b = p.chromium.launch()
    for scheme, w, h in [('dark', 1280, 900), ('light', 390, 844)]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, timezone_id='America/Chicago', color_scheme=scheme, **({'device_scale_factor': 2, 'is_mobile': True, 'has_touch': True} if w < 500 else {}))
        wire(ctx); pg = ctx.new_page()
        pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
        pg.goto(BASE + '/')
        if pg.locator('input[name=password]').count():
            pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
        pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(1500)
        if scheme == 'dark':
            today = time.strftime('%Y%m%d')
            nba = api(pg, f'/api/espn/scoreboard?league=nba&date={today}')['d']['events']
            fin = [e for e in nba if e['status']['type']['completed']][0]
            nfl_events = []
            for i in range(7):
                d = time.strftime('%Y%m%d', time.localtime(time.time() + i * 86400))
                nfl_events += api(pg, f'/api/espn/scoreboard?league=nfl&date={d}')['d']['events']
            kc = [e for e in nfl_events if any(c['team']['abbreviation'] == 'KC' for c in e['competitions'][0]['competitors'])][0]
            ms = lambda iso: int(pg.evaluate('d => Date.parse(d)', iso))
            combo = {'id': 'x:uitest01', 'label': '3-pick combo', 'units': 1, 'price': 650, 'legs': [
                {'lg': 'nba', 'ev': fin['id'], 'start': ms(fin['date']), 'slate': pg.evaluate(SLATE, fin['date']), 'market': 'spread', 'side': 'home', 'line': -4.5, 'label': 'BOS −4.5', 'home': 'BOS', 'away': 'MIA'},
                {'lg': 'nfl', 'ev': kc['id'], 'start': ms(kc['date']), 'slate': pg.evaluate(SLATE, kc['date']), 'market': 'ml', 'side': 'home', 'label': 'Kansas City', 'home': 'KC', 'away': 'NYJ'},
                {'lg': 'nfl', 'market': 'prop', 'label': 'Travis Kelce 50+ yds'}]}
            r = api(pg, '/api/track/bet', {'op': 'combo', 'combo': combo})
            notes.append(f"saved combo: {r['s']}")
            pg.reload(); pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(4000)
        pg.click('.tab-trk'); pg.wait_for_timeout(500)
        pg.click('[data-act=trk-src][data-v=mine]'); pg.wait_for_selector('.trow.combo', timeout=10000); pg.wait_for_timeout(500)
        legs = pg.eval_on_selector_all('.trow.combo .leg', 'els => els.map(e => e.className.replace("leg ", "") + ": " + e.innerText.replace(/\\s+/g, " "))')
        notes.append(f'[{scheme}] combo row: ' + pg.locator('.trow.combo').inner_text().replace('\n', ' | ')[:160])
        notes.append(f'[{scheme}] legs: {legs}')
        if scheme == 'dark':
            if not any(l.startswith('leg-won') and 'BOS' in l for l in legs): problems.append('the finished NBA pick was not graded')
            pg.click('.trow.combo [data-act=trk-leg][data-r=won]'); pg.wait_for_timeout(1800)
            legs2 = pg.eval_on_selector_all('.trow.combo .leg', 'els => els.map(e => e.className.replace("leg ", ""))')
            notes.append(f'after Hit on the player pick: {legs2}; result chip: ' + pg.locator('.trow.combo .res').inner_text())
            if legs2.count('leg-won') != 2: problems.append('Hit did not mark the player pick')
            pg.screenshot(path=os.path.join(OUT, 'c1-desktop-dark.png'), full_page=True)
            pg.click('.tab:has-text("NFL")'); pg.wait_for_timeout(400)
            notes.append(f"In-combo tags on NFL board: {pg.locator('.trk-tag:has-text(\"In combo\")').count()}")
            pg.click('.game:has-text("KC")'); pg.wait_for_selector('.sheet .trk-block', timeout=15000)
            notes.append('sheet: ' + pg.locator('.sheet .trk-block').inner_text().replace('\n', ' | ')[:140])
            pg.keyboard.press('Escape')
        else:
            sw = pg.evaluate('document.documentElement.scrollWidth')
            notes.append(f'phone scrollWidth {sw}')
            if sw > w: problems.append(f'phone overflow {sw}')
            pg.locator('.trow.combo').screenshot(path=os.path.join(OUT, 'c2-phone-light-row.png'))
        ctx.close()
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
