# 6.0: Settings → "How picks work" in plain words: what the one score means, how often each sport's
# winners came through in tests, what each sport looks at, big games, spreads and totals, what picks pay,
# and when a pick counts. No stars or old level words anywhere but the tracker's Earlier models, no
# jargon, the pay example follows Your unit, and nothing scrolls sideways on a phone.
import json, re, sys
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'test/out'
notes, problems = [], []
JARGON = ['grade', 'graded', 'Beat the close', '0.5u', '1u', '2u', 'in testing', 'pts from', 'Lean', 'Solid', 'Strong', 'LEAN', 'SOLID', 'STRONG', 'log-odds', 'calibrated', 'model', 'walk-forward', 'closing line']
NEED = ['Every pick has one number: our confidence, out of 100', '50 is a coin flip. 70 is right 7 times in 10', 'Rockets to win, 72', 'who wins, the spread and the total', 'The lists show the one we’re surest of. Open a game to see all three.',
        'How often we’re right about who wins', 'Big games', 'Scored 60+', 'Every game', '66%', '70%', '59%', '72%', 'of 2,834', 'of 609', 'of 1,072',
        'Each sport is picked its own way', 'Every player’s stats and minutes this season', 'quarterbacks', 'goalies', 'TeamRankings', '60% ours, 40% theirs',
        'Big games always get a pick', 'Every NFL game, every bowl and playoff game, every game on national TV, and college games with ranked teams', 'Other games are picks when we’re at 60 or more',
        'Spreads and totals', 'We call one a pick at 55 or more', '59%', 'of 846', '56%', 'of 945', 'in bigger mismatches our number hasn’t beaten the line, so we skip both', 'of 147', 'only wind has beaten the total: with 12 mph or more at kickoff, college games stayed under 55% of 1,316',
        'Being right isn’t the same as making money', 'At −250, $5 wins only $2', 'right 71% of the time just to break even', 'lost about 2 to 6 cents per dollar', 'look at the price before you bet',
        'When a pick counts', 'the last one counts', 'saved at the line where we first took it']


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
        if pg.locator('.tier.stars').count() or '★' in pg.locator('body').inner_text(): problems.append(f'{label}: stars are still on the page')
        blk = menu_block(pg)
        t = blk.inner_text()
        if label == 'desktop': notes.append(t)
        for need in NEED:
            if need not in t: problems.append(f'{label}: missing {need!r}')
        for w in JARGON:
            if re.search(r'\b' + re.escape(w) + r'\b', t): problems.append(f'{label}: still says {w!r}')
        trs = pg.locator('.menu .how-tbl tbody tr').all_inner_texts()
        if len(trs) != 5: problems.append(f'{label}: the results table has {len(trs)} rows, one for each sport expected')
        if pg.locator('.menu .how-list li').count() != 5: problems.append(f'{label}: what each sport looks at: {pg.locator(".menu .how-list li").count()} sports')
        if pg.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1'): problems.append(f'{label}: page scrolls sideways')
        wide = pg.locator('.menu .how-tbl-wrap').evaluate('e => e.scrollWidth > e.clientWidth + 1')
        if wide: problems.append(f'{label}: the table scrolls sideways')
        # the pay example follows Your unit
        pg.click('[data-act=unit][data-v="20"]'); pg.wait_for_timeout(200)
        t2 = pg.locator('.menu .blk:has(h3:text-is("How picks work"))').inner_text()
        if 'At −250, $20 wins only $8' not in t2: problems.append(f'{label}: the pay example ignores the unit')
        pg.click('[data-act=unit][data-v="5"]')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        # the tracker: results by confidence, not stars; nothing says graded
        pg.click('.tab:has-text("Tracker")'); pg.wait_for_timeout(1500)
        tt = pg.locator('main').inner_text()
        for m in re.finditer(r'.{0,60}(\bgraded\b|By tier|By level|By stars|★|\bLean\b|\bSolid\b|\bStrong\b).{0,40}', tt): problems.append(f'{label}: tracker says {m.group(0)!r}')
        if 'at $5 each' not in tt: problems.append(f'{label}: tracker stakes line missing: {tt[:300]!r}')
        ctx.close()
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
