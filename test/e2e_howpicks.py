# 4.2.1: Settings → "How picks work" in plain words. Checks the example, the three bet sizes in
# dollars (and that they follow Your unit), the "why each sport's bar is different" list, every
# sport's rules with "won X of Y" records, no leftover jargon, and no sideways scrolling on a phone.
import json, re, sys
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'test/out'
notes, problems = [], []
JARGON = ['grade', 'graded', 'Beat the close', '0.5u', '1u', '2u', 'in testing', '–62', 'pts from']


def menu_text(pg):
    pg.click('[data-act=menu]'); pg.wait_for_selector('.menu .how-list')
    return pg.locator('.menu .blk:has(h3:text-is("How picks work"))').inner_text()


with sync_playwright() as p:
    b = p.chromium.launch()
    for label, vp, scheme in (('desktop', {'width': 1280, 'height': 900}, 'light'), ('phone', {'width': 390, 'height': 844}, 'dark')):
        ctx = b.new_context(viewport=vp, timezone_id='America/Chicago', color_scheme=scheme)
        ctx.route('https://site.web.api.espn.com/**', lambda r: r.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + r.request.url.split('site.web.api.espn.com', 1)[1])))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: problems.append(f'{label} pageerror: {e}'))
        pg.goto(BASE + '/'); pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
        pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(800)
        t = menu_text(pg)
        if label == 'desktop': notes.append(t)
        for need in ['Example', 'Bills −3', 'Why each sport has its own bar', 'at least 53 of every 100',
                     'Each sport’s rules', 'Patterns', 'Locked picks', 'Line moved our way',
                     'College basketball (NCAAB)', 'College football (NCAAF)', 'NFL', 'NBA', 'NHL',
                     'won 76 of 138 (55%) in tests', 'won 22 of 40 (55%) in a small test', 'won 18 of 29 (62%) in a small test',
                     'about $11 profit per $100', 'checked only in the last 3 hours before the game',
                     'new, no test record yet', 'only from November to mid-December', '2.5 points is a big gap', 'it takes 5+', 'it needs 5+']:
            if need not in t: problems.append(f'{label}: missing {need!r}')
        for w in JARGON:
            if re.search(r'\b' + re.escape(w) + r'\b', t): problems.append(f'{label}: still says {w!r}')
        sizes = pg.locator('.menu .how-sizes').inner_text().replace('\n', ' ')
        if not re.search(r'Strong\s*\$10.*Solid\s*\$5.*Lean\s*\$2\.50', sizes, re.I): problems.append(f'{label}: sizes {sizes!r}')
        rows = pg.locator('.menu .how-sub li').count()
        if rows < 10: problems.append(f'{label}: only {rows} rule rows')
        # the dollar column lines up: every rule's text starts at the same x
        xs = pg.locator('.menu .how-sub li > span:not(.how-lv)').evaluate_all('els => [...new Set(els.map(e => Math.round(e.getBoundingClientRect().left)))]')
        if len(xs) != 1: problems.append(f'{label}: rule text starts at {xs}')
        over = pg.evaluate("[...document.querySelectorAll('.menu *')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0).map(e => e.className).slice(0, 5)")
        if over: notes.append(f'{label} wide elements: {over}')
        if pg.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1'): problems.append(f'{label}: page scrolls sideways')
        pg.locator('.menu .blk:has(h3:text-is("How picks work"))').scroll_into_view_if_needed()
        pg.locator('.menu .blk:has(h3:text-is("How picks work"))').screenshot(path=f'{OUT}/howpicks-{label}.png')
        # a $20 unit doubles... quadruples the sizes
        pg.click('[data-act=unit][data-v="20"]'); pg.wait_for_timeout(200)
        sizes = pg.locator('.menu .how-sizes').inner_text().replace('\n', ' ')
        notes.append(f'{label} sizes at $20: {sizes}')
        if not re.search(r'\$40.*\$20.*\$10', sizes): problems.append(f'{label}: unit not applied: {sizes!r}')
        lean_row = pg.locator('.menu .how-sub li').first.inner_text().replace('\n', ' ')
        if '$10' not in lean_row: problems.append(f'{label}: rule rows ignore the unit: {lean_row!r}')
        pg.click('[data-act=unit][data-v="5"]')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        # the tracker says "By level", and nothing there says graded
        pg.click('.tab:has-text("Tracker")'); pg.wait_for_timeout(1500)
        tt = pg.locator('main').inner_text()
        for m in re.finditer(r'.{0,60}(\bgraded\b|By tier).{0,40}', tt): problems.append(f'{label}: tracker says {m.group(0)!r}')
        ctx.close()
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
