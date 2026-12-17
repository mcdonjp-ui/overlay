# 4.2.1–4.2.2: Settings → "How picks work" in plain words, and pick levels shown as stars
# (★ $2.50, ★★ $5, ★★★ $10 at a $5 unit). Checks the example, the star sizes (and that they follow
# Your unit), the table of what each sport needs with its test records, the reasons the sports
# differ (hockey and the NBA stay at one star), the patterns, no leftover level words or jargon,
# star chips on Top plays and the Tracker, and no sideways scrolling on a phone.
import json, re, sys
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'test/out'
notes, problems = [], []
JARGON = ['grade', 'graded', 'Beat the close', '0.5u', '1u', '2u', 'in testing', 'pts from', 'Lean', 'Solid', 'Strong', 'LEAN', 'SOLID', 'STRONG']
NEED = ['Example', 'Bills −3', 'a ★★★ pick on the Bills −3', 'What earns ★★ and ★★★', 'Our number and the outside sources agree on the bet', 'That, plus a pattern that won in past seasons',
        'That, plus our number is far from DraftKings’ line', 'won 55% of 40', 'won 61% of 83', 'won 54% of 850', 'won 64% of 210', 'won 56% of 50', 'won 55% of 462', 'won 57% of 368',
        'won 57% of 451', 'won 66% of 140', 'Every major game gets a pick', 'every game on a national network', 'it’s our number’s side at ★', '(Playoff games: 3+)', 'College basketball underdogs of +20 or more stay at ★', 'won 55% of 799', 'won 58% of 345', 'won 62% of 55', 'only in the wind', 'shooting luck', 'bowl games 3 to 7 points off',
        'close to a coin flip', 'college basketball favorites less than 3 points off', 'bowl games 7+ points off', 'hockey underdogs past +150',
        'Totals', 'NFL totals are picked only in the wind', 'Why the sports are different', '2.5 points is a big gap', 'The NBA is the sharpest', 'College football bowls are a toss-up',
        'Hockey is its own thing', 'Earlier is better', 'The sources', 'Bart Torvik', 'TeamRankings', 'Locked picks', 'Line moved our way']


def menu_block(pg):
    pg.click('[data-act=menu]'); pg.wait_for_selector('.menu .how-tbl')
    return pg.locator('.menu .blk:has(h3:text-is("How picks work"))')


with sync_playwright() as p:
    b = p.chromium.launch()
    for label, vp, scheme in (('desktop', {'width': 1280, 'height': 900}, 'light'), ('phone', {'width': 390, 'height': 844}, 'dark')):
        ctx = b.new_context(viewport=vp, timezone_id='America/Chicago', color_scheme=scheme)
        ctx.route('https://site.web.api.espn.com/**', lambda r: r.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + r.request.url.split('site.web.api.espn.com', 1)[1])))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: problems.append(f'{label} pageerror: {e}'))
        pg.goto(BASE + '/'); pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
        pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(800)
        chips = pg.locator('.tier').all_inner_texts()
        words = [c for c in chips if re.search(r'lean|solid|strong', c, re.I)]
        if words: problems.append(f'{label}: level words on the page: {words[:3]}')
        if not pg.locator('.play .tier.stars').count(): problems.append(f'{label}: no star chips on Top picks')
        blk = menu_block(pg)
        t = blk.inner_text()
        if label == 'desktop': notes.append(t)
        for need in NEED:
            if need not in t: problems.append(f'{label}: missing {need!r}')
        for w in JARGON:
            if re.search(r'\b' + re.escape(w) + r'\b', t): problems.append(f'{label}: still says {w!r}')
        sizes = pg.locator('.menu .how-sizes').inner_text().replace('\n', ' ')
        if not re.search(r'★\s*\$2\.50.*★★\s*\$5.*★★★\s*\$10', sizes): problems.append(f'{label}: sizes {sizes!r}')
        trs = pg.locator('.menu .how-tbl tbody tr').count()
        if trs != 8: problems.append(f'{label}: table has {trs} rows (NFL, the NBA and college basketball each a spread and a total row, college football and the NHL one)')
        lad = pg.locator('.menu .how-ladder li').count()
        if lad != 3: problems.append(f'{label}: the star ladder has {lad} steps')
        xs = pg.locator('.menu .how-ladder li > span:not(.tier)').evaluate_all('els => [...new Set(els.map(e => Math.round(e.getBoundingClientRect().left)))]')
        if len(xs) != 1: problems.append(f'{label}: ladder text starts at {xs}')
        if pg.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1'): problems.append(f'{label}: page scrolls sideways')
        wide = pg.locator('.menu .how-tbl-wrap').evaluate('e => e.scrollWidth > e.clientWidth + 1')
        if wide: problems.append(f'{label}: the table scrolls sideways')
        # a $20 unit: ★ $10, ★★ $20, ★★★ $40
        pg.click('[data-act=unit][data-v="20"]'); pg.wait_for_timeout(200)
        sizes = pg.locator('.menu .how-sizes').inner_text().replace('\n', ' ')
        notes.append(f'{label} sizes at $20: {sizes}')
        if not re.search(r'\$10.*\$20.*\$40', sizes): problems.append(f'{label}: unit not applied: {sizes!r}')
        if pg.locator('.menu .how-ladder li').count() != 3: problems.append(f'{label}: the star ladder went missing after the unit change')
        pg.click('[data-act=unit][data-v="5"]')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        # the tracker: "By stars", star chips, nothing says graded
        pg.click('.tab:has-text("Tracker")'); pg.wait_for_timeout(1500)
        tt = pg.locator('main').inner_text()
        for m in re.finditer(r'.{0,60}(\bgraded\b|By tier|By level|\bLean\b|\bSolid\b|\bStrong\b).{0,40}', tt): problems.append(f'{label}: tracker says {m.group(0)!r}')
        if 'picks bet $10' not in tt: problems.append(f'{label}: tracker stakes line missing')
        ctx.close()
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
