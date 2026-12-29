"""End-to-end check of the site against the local Worker + mock upstreams.
Usage: python3 e2e.py <outdir>"""
import sys, os, json, time
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]
BASE = 'http://127.0.0.1:8787'
SETUP = 'http://127.0.0.1:8788'
os.makedirs(OUT, exist_ok=True)
problems, notes = [], []


def watch(page, tag):
    def on_console(m):
        if m.type in ('error', 'warning'):
            t = m.text
            if 'fonts.googleapis' in t or 'fonts.gstatic' in t or 'ERR_' in t and 'font' in t.lower():
                return
            # The sandbox blocks ESPN's web host; the page then falls back to the worker proxy.
            # (any other blocked host still shows up below as a failed request)
            if 'ERR_TUNNEL_CONNECTION_FAILED' in t:
                return
            problems.append(f'[{tag}] console {m.type}: {t}')
    page.on('console', on_console)
    page.on('pageerror', lambda e: problems.append(f'[{tag}] pageerror: {e}'))

    def on_fail(r):
        u = r.url
        if 'fonts.g' in u or u.startswith('https://site.web.api.espn.com/'):
            return
        problems.append(f'[{tag}] request failed: {u} {r.failure}')
    page.on('requestfailed', on_fail)

    def on_resp(r):
        if r.status >= 400 and '/api/' in r.url and 'fonts' not in r.url:
            problems.append(f'[{tag}] HTTP {r.status} {r.url}')
    page.on('response', on_resp)


# The page fetches ESPN's power index itself (browsers get it, servers don't); send that to the mock.
def wire(ctx):
    def espn(route):
        path = route.request.url.split('site.web.api.espn.com', 1)[1]
        route.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + path))
    ctx.route('https://site.web.api.espn.com/**', espn)
    ctx.route('https://fonts.googleapis.com/**', lambda route: route.fulfill(status=200, body='', content_type='text/css'))  # the sandbox has no web fonts


def shot(page, name, full=False):
    page.screenshot(path=os.path.join(OUT, name), full_page=full)

def open_fold(pg, key):
    """4.2: the game page folds its details away; open one section (left open if it already is)."""
    f = pg.locator(f'.sheet .fold[data-fold={key}]')
    if f.count() and not f.first.evaluate('e => e.open'):
        f.first.locator('summary').click()
        pg.wait_for_timeout(250)



with sync_playwright() as p:
    browser = p.chromium.launch()

    # --- setup page when secrets are missing
    ctx0 = browser.new_context(viewport={'width': 1280, 'height': 860}, timezone_id='America/Chicago', color_scheme='dark')
    pg0 = ctx0.new_page()
    pg0.goto(SETUP + '/')
    assert pg0.locator('text=Almost there').is_visible(), 'setup page should show'
    shot(pg0, '00-setup.png')
    ctx0.close()

    # --- sign in (desktop, dark)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='America/Chicago', color_scheme='dark')
    wire(ctx)
    pg = ctx.new_page()
    watch(pg, 'desktop')
    pg.goto(BASE + '/')
    assert pg.locator('text=Welcome back').is_visible(), 'login page should show'
    shot(pg, '01-login.png')
    pg.fill('input[name=password]', 'wrong one')
    pg.click('button[type=submit]')
    pg.wait_for_selector('.gate-err')
    notes.append('wrong password shows error')
    pg.fill('input[name=password]', 'correct horse battery')
    pg.click('button[type=submit]')
    t0 = time.time()
    pg.wait_for_selector('.play, .empty', timeout=25000)
    notes.append(f'top plays rendered in {time.time() - t0:.1f}s after sign-in')
    pg.wait_for_timeout(1200)
    plays = pg.locator('.play').count()
    notes.append(f'top plays shown: {plays}')
    # 6.0: one score a pick, no stars
    scores = pg.eval_on_selector_all('.play .dial', 'els => els.map(e => Number(e.textContent.trim()))')
    notes.append(f'scores: {scores}')
    if not scores or any(not (50 <= x <= 99) for x in scores): problems.append(f'[desktop] odd scores on Top picks: {scores}')
    if '★' in pg.locator('main').inner_text(): problems.append('[desktop] stars are still on Top picks')
    assert pg.locator('.hero-play').count() == 1, 'best-bet card should show'
    notes.append('hero pick: ' + pg.locator('.hero-play .hp-pick').inner_text().replace('\n', ' '))
    try:
        pg.wait_for_selector('.hero-play .hp-why h3', timeout=12000)
        notes.append('hero breakdown headline: ' + pg.locator('.hero-play .hp-why h3').inner_text())
    except Exception:
        problems.append('[desktop] hero breakdown never arrived')
    # 6.0: Top picks: big games, then winners scored 60+, then spreads and totals at 55+, then big games
    # that pay too little; the highest score first in each
    if 'Top picks' not in pg.locator('h1.sec-title').first.inner_text(): problems.append('[desktop] the first page is not Top picks')
    groups = pg.evaluate("() => [...document.querySelectorAll('.grp')].map(g => [g.querySelector('.grp-title span').textContent, [...g.querySelectorAll('.play')].map(p => [p.querySelector('.pk-l').textContent, Number(p.querySelector('.dial').textContent.trim())])])")
    notes.append(f'Top picks groups: {groups}')
    order = ['Big games', 'Best of the rest', 'Spreads and totals', 'Big games that pay too little']
    # 6.2: one pick a game (James)
    keys = pg.eval_on_selector_all('.hero-play, .grp .play', 'els => els.map(e => e.dataset.key)')
    if len(keys) != len(set(keys)): problems.append(f'[desktop] Top picks lists a game twice: {sorted(k for k in keys if keys.count(k) > 1)}')
    if [g[0] for g in groups] != [x for x in order if x in [g[0] for g in groups]] or not groups: problems.append(f'[desktop] Top picks groups: {[g[0] for g in groups]}')
    for name, rows in groups:
        sc = [x[1] for x in rows]
        if sc != sorted(sc, reverse=True): problems.append(f'[desktop] {name} is not highest score first: {sc}')
        if name == 'Best of the rest' and min(sc) < 60: problems.append(f'[desktop] a winner under 60 in {name}: {sc}')
        if name == 'Spreads and totals' and (min(sc) < 55 or any('to win' in x[0] for x in rows)): problems.append(f'[desktop] {name}: {rows}')
    if pg.locator('.tier-call').count(): problems.append('[desktop] big-game calls are still on the page')
    shot(pg, '02-top-dark.png')
    shot(pg, '02b-top-dark-full.png', full=True)

    # league tabs
    for lg in ['NFL', 'NCAAF', 'NBA', 'NCAAB', 'NHL']:
        pg.click(f'.tab:has-text("{lg}")')
        pg.wait_for_timeout(300)
        cnt = pg.locator('.game').count()
        nodata = pg.locator('.game .nopick:has-text("Not enough rating")').count() + pg.locator('.game .nopick:has-text("Projection unavailable")').count()
        picks = pg.locator('.game .pk-l').count()
        notes.append(f'{lg}: {cnt} game cards, {picks} with a pick, {nodata} without a model')
        if picks > cnt: problems.append(f'[desktop] {lg}: {picks} picks on {cnt} games')
        if pg.locator('.game .tier-call').count(): problems.append(f'[desktop] {lg}: a big-game call is still shown')
        # 6.0: every game with our ratings has a pick and its score (6.2: the surest one)
        pre = pg.evaluate("() => [...document.querySelectorAll('.game')].filter(e => e.querySelector('.tm .wp')).map(e => [((e.querySelector('.pk-l') || {}).textContent || ''), ((e.querySelector('.dial') || {}).textContent || '').trim()])")
        if any(not x[0] or not x[1].isdigit() for x in pre): problems.append(f'[desktop] {lg}: a game without a pick and a score: {pre}')
        if lg in ('NCAAF', 'NCAAB') and nodata:
            problems.append(f'[desktop] {lg}: {nodata} unmodeled games — power ratings not flowing')
        banner = pg.locator('.banner, .notice').all_inner_texts()
        if any('unavailable' in b for b in banner):
            problems.append(f'[desktop] {lg} shows an unavailable banner: {banner}')
        shot(pg, f'03-{lg.lower()}.png', full=True)
    # 5.1.4: college basketball's two tabs, Top plays (highest score first) and Top 25 (ranked teams)
    pg.click('.tab:has-text("NCAAB")')
    pg.click('[data-act=filter][data-league=ncaab][data-f=plays]'); pg.wait_for_timeout(200)
    plays = pg.locator('.game').count()
    grp = pg.eval_on_selector_all('.grp-title > span:first-child', 'els => els.map(e => e.textContent)')
    if [int(x[:2]) for x in grp] != sorted([int(x[:2]) for x in grp], reverse=True) or not grp: problems.append(f'[desktop] NCAAB Top plays groups are not highest first: {grp}')
    if pg.locator('.game .tier-none').count(): problems.append('[desktop] NCAAB Top plays lists a game without a pick')
    pg.click('[data-act=filter][data-league=ncaab][data-f=top25]'); pg.wait_for_timeout(200)
    ranked = pg.locator('.game').count()
    unranked = pg.eval_on_selector_all('.game', 'els => els.filter(e => !e.querySelector(".tm .rank")).length')
    if unranked: problems.append(f'[desktop] NCAAB Top 25 lists {unranked} games without a ranked team')
    segs = pg.locator('.seg button[data-league=ncaab]').all_inner_texts()
    if len(segs) != 3 or not segs[0].startswith('Top plays') or not segs[1].startswith('Top 25') or not segs[2].startswith('Top 75'): problems.append(f'[desktop] NCAAB tabs: {segs}')
    notes.append(f'NCAAB Top plays {plays} (groups {grp}) → Top 25 {ranked}')
    pg.click('[data-act=filter][data-league=ncaab][data-f=plays]')

    # open an NFL game with weather + injuries
    pg.click('.tab:has-text("NFL")')
    pg.click('.game:has-text("KC")')
    pg.wait_for_selector('.sheet .call')
    for need in ('.sheet .call-head', '.sheet .call-why li', '.sheet .cl-row', '.sheet .scores'):
        if not pg.locator(need).count(): problems.append(f'[desktop] game page lacks {need}')
    # James's ask: a score for who wins, the spread and the total at the top, above the call
    top3 = pg.evaluate("() => { const s = document.querySelector('.sheet .scores'), c = document.querySelector('.sheet .call'); return { above: s.getBoundingClientRect().top < c.getBoundingClientRect().top, cards: [...s.querySelectorAll('.score-c')].map(x => x.innerText.replace(/\\n/g, ' ')) }; }")
    notes.append(f'KC scores: {top3}')
    if not top3['above'] or len(top3['cards']) != 3 or not top3['cards'][0].startswith('Who wins') or not top3['cards'][1].startswith('The spread') or not top3['cards'][2].startswith('The total'): problems.append(f'[desktop] the three scores: {top3}')
    open_fold(pg, 'claude')
    pg.wait_for_selector('.brk-head, .brk p', timeout=15000)
    pg.wait_for_timeout(500)
    shot(pg, '04-sheet-nfl.png')
    body = pg.locator('.sheet-body')
    sheet_h = body.evaluate('e => e.scrollHeight')
    notes.append(f'sheet scrollHeight {sheet_h}')
    body.evaluate('e => e.scrollTo(0, e.scrollHeight)')
    pg.wait_for_timeout(300)
    shot(pg, '04b-sheet-nfl-bottom.png')
    sections = pg.eval_on_selector_all('.sheet .fold .ft', 'els => els.map(e => e.textContent.trim())')
    notes.append(f'sheet sections: {sections}')
    for want in ('Injuries', 'Every bet and the best prices', 'How we got this number', 'What the bet words mean'):
        if want not in sections: problems.append(f'[desktop] game page lacks the {want} section')
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(300)
    assert pg.locator('.sheet').count() == 0, 'Esc should close the sheet'

    # injured-QB game (ATL) and the live NBA game
    pg.click('.game:has-text("ATL")')
    pg.wait_for_selector('.sheet .call')
    open_fold(pg, 'inj')
    pg.wait_for_selector('.sheet .inj')
    inj = pg.locator('.sheet .inj').inner_text()
    notes.append('ATL injuries panel: ' + inj.replace('\n', ' | ')[:200])
    pg.keyboard.press('Escape')
    pg.click('.tab:has-text("NBA")')
    pg.click('.game:has-text("PHX")')
    pg.wait_for_selector('.sheet')
    pg.wait_for_timeout(500)
    shot(pg, '05-sheet-live.png')
    pg.keyboard.press('Escape')

    # light theme via settings
    pg.click('[data-act=menu]')
    pg.wait_for_selector('.menu')
    pg.wait_for_timeout(400)
    shot(pg, '06-menu.png')
    pg.click('[data-act=theme][data-theme=light]')
    pg.keyboard.press('Escape')
    pg.click('.tab:has-text("Top picks")')
    pg.wait_for_timeout(300)
    shot(pg, '07-top-light.png')
    pg.click('.play >> nth=0')
    pg.wait_for_selector('.brk-head, .brk p', timeout=15000)
    pg.wait_for_timeout(500)
    shot(pg, '08-sheet-light.png')
    pg.keyboard.press('Escape')
    pg.click('[data-act=menu]')
    pg.click('[data-act=theme][data-theme=system]')
    pg.keyboard.press('Escape')

    # refresh button keeps the page usable
    pg.click('[data-act=refresh]')
    pg.wait_for_timeout(2500)
    notes.append('after refresh plays: %d' % pg.locator('.play').count())
    cookies = ctx.cookies()
    import urllib.request
    calls = json.load(urllib.request.urlopen('http://127.0.0.1:9911/__calls'))
    calls.pop('lastPacket', None)
    # 6.1: the wind forecast for the open-air football games in the next day and a half, college by venue
    from datetime import datetime as _dt, timedelta as _td
    _k = _dt.now(ZoneInfo('America/Chicago')).replace(hour=11, minute=0) + _td(days=1)
    if (_k - _dt.now(ZoneInfo('America/Chicago'))) < _td(hours=36) and '41.66,-83.61' not in (calls.get('wind') or []): problems.append(f'no wind forecast asked for at the Glass Bowl: {calls.get("wind")}')
    ctx.close()

    # --- mobile, dark
    m = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                            timezone_id='America/Chicago', color_scheme='dark')
    m.add_cookies(cookies)
    wire(m)
    mp = m.new_page()
    watch(mp, 'mobile')
    mp.goto(BASE + '/')
    mp.wait_for_selector('.play, .empty', timeout=25000)
    mp.wait_for_timeout(800)
    sw = mp.evaluate('document.documentElement.scrollWidth')
    if sw > 390:
        problems.append(f'[mobile] horizontal overflow: scrollWidth {sw}')
    shot(mp, '09-mobile-top.png')
    shot(mp, '09b-mobile-top-full.png', full=True)
    mp.click('.play >> nth=0')
    mp.wait_for_selector('.sheet .call')
    open_fold(mp, 'claude')
    mp.wait_for_selector('.brk-head, .brk p', timeout=15000)
    mp.wait_for_timeout(500)
    shot(mp, '10-mobile-sheet.png')
    mp.locator('.sheet-body').evaluate('e => e.scrollTo(0, 900)')
    mp.wait_for_timeout(200)
    shot(mp, '10b-mobile-sheet-2.png')
    mp.keyboard.press('Escape')
    tabs_fit = mp.evaluate("(() => { const t = document.querySelector('.tabs'); return t.scrollWidth <= t.clientWidth + 1; })()")
    notes.append(f'mobile tabs all visible: {tabs_fit}')
    mp.click('.tab:has-text("NFL")')
    mp.wait_for_timeout(300)
    sw = mp.evaluate('document.documentElement.scrollWidth')
    if sw > 390:
        problems.append(f'[mobile NFL] horizontal overflow: scrollWidth {sw}')
    shot(mp, '11-mobile-nfl.png')
    m.close()

    browser.close()

print(json.dumps({'notes': notes, 'calls': calls, 'problems': problems}, indent=2))
