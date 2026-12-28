# 6.2.1: the rows on Top picks and the sport tabs, at every window width from a small phone to a desktop: no two
# parts of a row may print over each other (two ranked teams used to run into the reason at 900 to 1000 px), and
# the number circles start at the same place on every row.
import json
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
notes, problems = [], []
JS = """() => { const bad = []; for (const row of document.querySelectorAll('.row')) { const parts = [...row.children].map(c => { const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT), R = []; let n; while ((n = w.nextNode())) { if (!n.data.trim()) continue; const r = document.createRange(); r.selectNodeContents(n); let el = n.parentElement, clip = null; while (el && el !== row) { const s = getComputedStyle(el); if (s.overflowX !== 'visible') { const b = el.getBoundingClientRect(); clip = clip ? { l: Math.max(clip.l, b.left), r: Math.min(clip.r, b.right), t: Math.max(clip.t, b.top), b: Math.min(clip.b, b.bottom) } : { l: b.left, r: b.right, t: b.top, b: b.bottom }; } el = el.parentElement; } for (const q of r.getClientRects()) { const x = { l: q.left, r: q.right, t: q.top, b: q.bottom }; if (clip) { x.l = Math.max(x.l, clip.l); x.r = Math.min(x.r, clip.r); x.t = Math.max(x.t, clip.t); x.b = Math.min(x.b, clip.b); } if (x.r - x.l > 1 && x.b - x.t > 1) R.push([x, n.data.trim().slice(0, 20)]); } } return R; });
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) for (const [a, ta] of parts[i]) for (const [b, tb] of parts[j]) if (a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 2 && a.b > b.t + 2) bad.push(ta + ' / ' + tb); } return bad; }"""
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='America/Chicago', color_scheme='dark')
    ctx.route('https://site.web.api.espn.com/**', lambda r: r.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + r.request.url.split('site.web.api.espn.com', 1)[1])))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
    pg = ctx.new_page(); pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
    pg.goto(BASE + '/'); pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
    pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(2500)
    seen = 0
    for w in (1280, 1000, 902, 774, 390, 340):
        pg.set_viewport_size({'width': w, 'height': 860}); pg.wait_for_timeout(200)
        for t in ('Top', 'NFL', 'NCAAF', 'NBA', 'NCAAB', 'NHL'):
            pg.click(f'.tab:has-text("{t}")'); pg.wait_for_timeout(250)
            a = pg.locator('.seg button:has-text("All")')
            if a.count(): a.first.click(); pg.wait_for_timeout(200)
            seen += pg.locator('.row').count()
            bad = pg.evaluate(JS); xs = pg.evaluate("() => [...new Set([...document.querySelectorAll('.game .dial, .play .dial')].map(e => Math.round(e.getBoundingClientRect().left)))]")
            if bad: problems.append(f'{w}px {t}: text over text: {bad[:3]}')
            if len(xs) > 1: problems.append(f'{w}px {t}: the number circles start at {xs}')
            if pg.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1'): problems.append(f'{w}px {t}: the page scrolls sideways')
    notes.append(f'{seen} rows checked')
    if seen < 200: problems.append(f'only {seen} rows checked')
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
