# 4.1.2: the Tracker's Overlay picks split into Current models (the default) and Earlier models.
# Seeds a pick from an old NBA model on the finished game, lets the page grade it, then checks it
# counts only under Earlier models, while the picks the page logs now count only under Current.
import json, os, re, sys, time
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
OUT = sys.argv[1] if len(sys.argv) > 1 else None
notes, problems = [], []


def api(page, path, body=None):
    return page.evaluate('''async ([p, b]) => { const r = await fetch(p, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}); return { s: r.status, d: await r.json() }; }''', [path, body])


def kpis(pg):
    return pg.eval_on_selector_all('.kpi', 'els => els.map(e => e.innerText.replace(/\\n+/g, " | "))')


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='America/Chicago')
    ctx.route('https://site.web.api.espn.com/**', lambda r: r.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + r.request.url.split('site.web.api.espn.com', 1)[1])))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
    pg.goto(BASE + '/')
    pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
    pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(4500)
    sb = api(pg, '/api/espn/scoreboard?league=nba&date=' + time.strftime('%Y%m%d'))
    fin = [e for e in sb['d']['events'] if e['status']['type']['completed']][0]
    start_ms = int(pg.evaluate('d => Date.parse(d)', fin['date']))
    slate = pg.evaluate('d => { const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }); const p = Object.fromEntries(f.formatToParts(new Date(d)).map(x => [x.type, x.value])); return p.year + p.month + p.day; }', fin['date'])
    api(pg, '/api/track/sync', {'picks': [dict(league='nba', event=fin['id'], start=start_ms, slate=slate, home='BOS', away='MIA', homeName='Boston Celtics', awayName='Miami Heat',
                                               market='spread', side='home', line=-4.5, price=-110, label='BOS −4.5', conf=58, tier='solid', p=0.57, edge=0.05, asof=start_ms - 3600000, mv='nba 1.0')]})
    pg.reload(); pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(4500)
    pg.click('.tab-trk'); pg.wait_for_selector('.trk-card', timeout=10000); pg.wait_for_timeout(800)

    # Current models (the default)
    on = pg.eval_on_selector('[data-act="trk-set"][aria-pressed="true"]', 'e => e.innerText')
    k = kpis(pg); rows = pg.locator('.trow').all_inner_texts()
    notes.append(f'current: switch {on!r}, KPIs {k}, rows {len(rows)}')
    if on != 'Current models': problems.append(f'default view is {on!r}')
    if '0u' not in k[0] or '0–0' not in k[1]: problems.append(f'current view counts the old pick: {k}')
    if any('BOS −4.5' in r for r in rows): problems.append('the old model pick shows under Current models')
    if not rows: problems.append('no current-model picks listed')
    if pg.locator('.trk-brk h3:text-is("By model")').count(): problems.append('By model shows in the current view')
    sub = pg.locator('.sec-sub').first.inner_text()
    if not re.search(r'NBA \d+\.\d+', sub): problems.append(f'current view does not name the models: {sub!r}')
    if OUT: pg.screenshot(path=os.path.join(OUT, 'trk_current.png'))

    # Earlier models
    pg.click('[data-act="trk-set"][data-v="old"]'); pg.wait_for_selector('.trk-card', timeout=10000); pg.wait_for_timeout(1200)
    k = kpis(pg); rows = pg.locator('.trow').all_inner_texts()
    bym = pg.locator('.trk-brk:has(h3:text-is("By model")) tbody tr').all_inner_texts()
    notes.append(f'earlier: KPIs {k}, rows {rows}, by model {bym}')
    if '+0.91u' not in k[0] or '1–0' not in k[1]: problems.append(f'earlier view should show the old pick (+0.91u, 1–0): {k}')
    if not any('BOS −4.5' in r for r in rows): problems.append('the old model pick is missing under Earlier models')
    if not any('NBA' in r and 'v1.0' in r for r in bym): problems.append(f'By model lacks NBA v1.0: {bym}')
    if OUT: pg.screenshot(path=os.path.join(OUT, 'trk_earlier.png'), full_page=True)

    # the choice sticks after a reload; My bets has no model switch
    pg.reload(); pg.wait_for_selector('.play, .trk-card', timeout=25000); pg.wait_for_timeout(3000)
    if not pg.locator('.trk-card').count():
        pg.click('.tab-trk'); pg.wait_for_selector('.trk-card', timeout=10000)
    on = pg.eval_on_selector('[data-act="trk-set"][aria-pressed="true"]', 'e => e.innerText')
    if on != 'Earlier models': problems.append(f'switch did not stick after reload: {on!r}')
    pg.click('[data-act="trk-src"][data-v="mine"]'); pg.wait_for_timeout(800)
    if pg.locator('[data-act="trk-set"]').count(): problems.append('My bets shows the model switch')
    pg.set_viewport_size({'width': 390, 'height': 844}); pg.click('[data-act="trk-src"][data-v="model"]'); pg.wait_for_timeout(800)
    if pg.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1'): problems.append('phone: the page scrolls sideways')
    if OUT: pg.screenshot(path=os.path.join(OUT, 'trk_phone.png'))
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
