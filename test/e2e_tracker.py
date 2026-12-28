# Tracker end-to-end: logging, grading, the Tracker tab, and tracking a bet from the sheet.
import json, os, sys, time
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]
BASE = 'http://127.0.0.1:8787'
os.makedirs(OUT, exist_ok=True)
notes, problems = [], []

def watch(page, tag):
    page.on('console', lambda m: problems.append(f'[{tag}] console {m.type}: {m.text}') if m.type == 'error' and 'ERR_TUNNEL' not in m.text and 'fonts.g' not in m.text else None)
    page.on('pageerror', lambda e: problems.append(f'[{tag}] pageerror: {e}'))
    page.on('response', lambda r: problems.append(f'[{tag}] HTTP {r.status} {r.url}') if r.status >= 400 and '/api/' in r.url else None)

def wire(ctx):
    def espn(route):
        path = route.request.url.split('site.web.api.espn.com', 1)[1]
        route.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + path))
    ctx.route('https://site.web.api.espn.com/**', espn)
    ctx.route('https://fonts.googleapis.com/**', lambda route: route.fulfill(status=200, body='', content_type='text/css'))  # the sandbox has no web fonts

def api(page, path, body=None):
    return page.evaluate('''async ([p, b]) => { const r = await fetch(p, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}); return { s: r.status, d: await r.json() }; }''', [path, body])

def shot(page, name, full=False):
    page.screenshot(path=os.path.join(OUT, name), full_page=full)

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='America/Chicago', color_scheme='dark')
    wire(ctx)
    pg = ctx.new_page(); watch(pg, 'desktop')
    pg.goto(BASE + '/')
    pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
    pg.wait_for_selector('.play', timeout=25000)
    pg.wait_for_timeout(4500)
    r = api(pg, '/api/track/stats?src=model&days=0')
    notes.append(f"model picks logged after first load: {r['d'].get('total')} (pending {len(r['d'].get('pending', []))})")
    if not r['d'].get('total'): problems.append('no model picks were logged on load')
    tiers = sorted({x['tr'] for x in r['d'].get('pending', [])})
    notes.append(f'logged tiers: {tiers}')
    # 6.0: winners, spreads and totals, one unit each; a winner's row is the plain id, the others carry their bet
    pend = r['d'].get('pending', [])
    if not set(tiers) <= {'win', 'line'} or 'win' not in tiers: problems.append(f'odd kinds of picks: {tiers}')
    if any(x['u'] != 1 for x in pend): problems.append(f"every pick is one unit: {[(x['id'], x['u']) for x in pend if x['u'] != 1]}")
    if any(x['tr'] == 'win' and (x['mk'] != 'ml' or x['cf'] is None or x['pr'] < -400) for x in pend): problems.append('a logged winner has no score or costs more than -400')
    if any(x['tr'] == 'line' and (x['cf'] < 55 or x['id'].split(':')[-1] != x['mk']) for x in pend): problems.append('a logged spread or total is under 55 or has the wrong id')

    # seed the finished NBA game (MIA 108 @ BOS 115) with a model pick and one of my bets
    sb = api(pg, '/api/espn/scoreboard?league=nba&date=' + time.strftime('%Y%m%d'))
    fin = [e for e in sb['d']['events'] if e['status']['type']['completed']][0]
    start_ms = int(pg.evaluate('d => Date.parse(d)', fin['date']))
    slate = pg.evaluate('d => { const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }); const p = Object.fromEntries(f.formatToParts(new Date(d)).map(x => [x.type, x.value])); return p.year + p.month + p.day; }', fin['date'])
    seed = dict(league='nba', event=fin['id'], start=start_ms, slate=slate, home='BOS', away='MIA', homeName='Boston Celtics', awayName='Miami Heat')
    # made by the NBA model running now (the footer names it), so it lands under Current models
    nba_mv = 'nba ' + pg.evaluate("() => (document.body.innerText.match(/Models [^\\n]*NBA (\\d+\\.\\d+)/) || [])[1] || ''")
    r1 = api(pg, '/api/track/sync', {'picks': [dict(seed, market='ml', side='home', line=None, price=-150, label='BOS to win', conf=66, tier='win', p=0.66, edge=0.06, asof=start_ms - 3600000, mv=nba_mv),
                                               dict(seed, market='spread', side='home', line=-4.5, price=-110, label='BOS −4.5', conf=56, tier='line', p=0.56, edge=0.04, asof=start_ms - 3600000, mv=nba_mv)]})
    r2 = api(pg, '/api/track/bet', {'op': 'save', 'bet': dict(seed, market='ml', side='away', line=None, price=150, label='MIA ML', conf=30, tier='pass', units=1, asof=start_ms - 3600000)})
    notes.append(f"seeded final-game pick ({nba_mv}): {r1['d']}, my bet: {r2['s']}")
    if nba_mv == 'nba ': problems.append('could not read the NBA model version from the page')

    # reload: the page grades started picks from the finals it loads
    pg.reload(); pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(4500)
    pg.click('.tab-trk')
    pg.wait_for_selector('.trk-card', timeout=10000); pg.wait_for_timeout(800)
    kp = pg.eval_on_selector_all('.kpi', 'els => els.map(e => e.innerText.replace(/\\n+/g, " | "))')
    notes.append(f'model KPIs: {kp}')
    if '+1.58u' not in kp[0]: problems.append(f'model units should be +1.58u, got {kp[0]}')
    if 'Picks right' not in kp[1].title().replace('Picks Right', 'Picks right') or '100%' not in kp[1] or '2–0' not in kp[1] or 'goal: 60%' not in kp[1]: problems.append(f'the hit rate card: {kp[1]}')
    band = pg.locator('.trk-brk:has(h3:text-is("By confidence")) tbody tr').all_inner_texts()
    notes.append(f'by confidence: {band}')
    if len(band) < 2 or not band[0].startswith('60s') or 'we said 66%' not in band[0] or not band[1].startswith('50s') or 'we said 56%' not in band[1]: problems.append(f'results by confidence: {band}')
    if pg.locator('.trk-brk h3:text-is("By stars")').count(): problems.append('By stars shows for the current models')
    res = pg.eval_on_selector_all('.trk-sec .trow', 'els => els.map(e => e.innerText.replace(/\\s+/g, " ").trim())')
    notes.append(f'tracker rows: {len(res)}; first graded: {[x for x in res if "Won" in x or "Lost" in x][:2]}')
    notes.append(f"chart: {pg.locator('.ch-host svg .ch-line').count()} line, end label {pg.locator('.ch-end').text_content() if pg.locator('.ch-end').count() else None}")
    if pg.locator('.ch-host svg').count():
        box = pg.locator('.ch-host svg').bounding_box()
        pg.mouse.move(box['x'] + box['width'] * 0.8, box['y'] + 40); pg.wait_for_timeout(300)
        notes.append('tooltip: ' + (pg.locator('.trk-tip').inner_text().replace('\n', ' | ') if pg.locator('.trk-tip:not([hidden])').count() else 'hidden'))
        pg.mouse.move(5, 5)
    else:
        problems.append('chart did not draw: ' + pg.locator('.trk-chart').inner_text()[:120])
    shot(pg, 't1-tracker-model-dark.png', full=True)

    pg.click('[data-act=trk-src][data-v=mine]'); pg.wait_for_selector('.trow.mine', timeout=8000); pg.wait_for_timeout(500)
    kp = pg.eval_on_selector_all('.kpi', 'els => els.map(e => e.innerText.replace(/\\n+/g, " | "))')
    notes.append(f'my-bets KPIs: {kp}')
    if '−1u' not in kp[0]: problems.append(f'my units should be −1u, got {kp[0]}')
    shot(pg, 't2-tracker-mine-dark.png', full=True)

    # track a bet from a game sheet
    pg.click('.tab:has-text("NFL")'); pg.click('.game:has-text("KC")')
    pg.wait_for_selector('.sheet [data-act=trk-open]', timeout=15000)
    pg.click('.sheet [data-act=trk-open]')
    pg.wait_for_selector('.trk-form')
    opts = pg.eval_on_selector_all('.trk-form select option', 'els => els.map(e => e.textContent)')
    notes.append(f'bet options: {opts}')
    vals = pg.evaluate('() => [...document.querySelectorAll(".trk-form input")].map(i => i.name + "=" + i.value)')
    notes.append(f'form defaults: {vals}')
    pg.fill('.trk-form input[name=price]', '-50'); pg.click('.trk-form button[type=submit]')
    pg.wait_for_selector('.tf-err'); notes.append('bad price → ' + pg.locator('.tf-err').inner_text())
    pg.wait_for_timeout(2500)  # Claude's breakdown lands and re-renders the sheet; the form must survive
    notes.append('form survives re-render: ' + str(pg.locator('.trk-form input[name=price]').input_value()))
    pg.fill('.trk-form input[name=price]', '-108'); pg.fill('.trk-form input[name=units]', '1.5')
    shot(pg, 't3-sheet-form.png')
    pg.click('.trk-form button[type=submit]')
    pg.wait_for_selector('.trk-mine', timeout=8000)
    notes.append('after save: ' + pg.locator('.trk-mine').first.inner_text().replace('\n', ' '))
    shot(pg, 't4-sheet-tracked.png')
    pg.click('.trk-mine [data-act=trk-edit]'); pg.wait_for_selector('.trk-form')
    pg.fill('.trk-form input[name=units]', '2'); pg.click('.trk-form button[type=submit]')
    pg.wait_for_selector('.trk-mine', timeout=8000)
    notes.append('after edit: ' + pg.locator('.trk-mine').first.inner_text().replace('\n', ' '))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    notes.append(f"Tracked tags on NFL board: {pg.locator('.trk-tag').count()}")
    pg.click('.tab-trk'); pg.wait_for_selector('.trow.mine', timeout=8000); pg.wait_for_timeout(600)
    notes.append(f"my rows: {pg.locator('.trow.mine').count()} (pending {pg.locator('.trow.mine .res-pend').count()})")
    pg.locator('.trow.mine .res-pend').first.locator('xpath=ancestor::div[contains(@class,"trow")]').locator('.tr-x').click()
    pg.wait_for_timeout(1500)
    notes.append(f"after remove: {pg.locator('.trow.mine').count()} rows")
    # 5.1: one record for Overlay's picks (sides and totals); the Big-game calls tab is gone
    if pg.locator('[data-act=trk-src][data-v=call]').count() or 'Big-game calls' in pg.locator('main').inner_text(): problems.append('the Big-game calls tab is still there')
    # light theme
    pg.click('[data-act=menu]'); pg.click('[data-act=theme][data-theme=light]'); pg.keyboard.press('Escape')
    pg.click('[data-act=trk-src][data-v=model]'); pg.wait_for_timeout(900)
    shot(pg, 't5-tracker-model-light.png', full=True)
    pg.click('[data-act=menu]'); pg.click('[data-act=theme][data-theme=system]'); pg.keyboard.press('Escape')
    cookies = ctx.cookies(); ctx.close()

    for w, tag in [(390, 'phone'), (360, 'small')]:
        m = browser.new_context(viewport={'width': w, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='America/Chicago', color_scheme='dark')
        m.add_cookies(cookies); wire(m)
        mp = m.new_page(); watch(mp, tag)
        mp.goto(BASE + '/'); mp.wait_for_selector('.trk-card, .play', timeout=25000); mp.wait_for_timeout(2500)
        if mp.locator('.tab-trk[aria-selected=true]').count() == 0: mp.click('.tab-trk'); mp.wait_for_selector('.trk-card'); mp.wait_for_timeout(800)
        sw = mp.evaluate('document.documentElement.scrollWidth')
        tabs = mp.evaluate('() => [...document.querySelectorAll(".tab")].map(t => { const r = t.getBoundingClientRect(); return [t.textContent.trim(), Math.round(r.width), t.scrollWidth > t.clientWidth + 1]; })')
        notes.append(f'{tag} scrollWidth {sw}; tabs {tabs}')
        if sw > w: problems.append(f'[{tag}] horizontal overflow {sw}')
        if any(t[2] for t in tabs): problems.append(f'[{tag}] a tab label overflows: {tabs}')
        mp.screenshot(path=os.path.join(OUT, f't6-{tag}-tracker.png'), full_page=True)
        if tag == 'phone':
            mp.click('.tab:has-text("NFL")'); mp.click('.game:has-text("KC")'); mp.wait_for_selector('.sheet [data-act=trk-open]', timeout=15000)
            mp.click('.sheet [data-act=trk-open]'); mp.wait_for_selector('.trk-form'); mp.wait_for_timeout(500)
            mp.screenshot(path=os.path.join(OUT, 't7-phone-form.png'))
        m.close()
    browser.close()

print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
