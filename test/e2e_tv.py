# 4.1.2: a long list of TV channels stays in its own column (wrapping to two lines on wide screens,
# cut short with … on phones) instead of running over the team names, and national channels come first.
import json, sys
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
OUT = sys.argv[1] if len(sys.argv) > 1 else None
problems, notes = [], []
with sync_playwright() as p:
    b = p.chromium.launch()
    for label, vp in (('desktop', {'width': 1280, 'height': 900}), ('phone', {'width': 390, 'height': 844})):
        ctx = b.new_context(viewport=vp, timezone_id='America/Chicago')
        ctx.route('https://site.web.api.espn.com/**', lambda r: r.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + r.request.url.split('site.web.api.espn.com', 1)[1])))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
        pg = ctx.new_page()
        pg.goto(BASE + '/')
        pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
        pg.wait_for_selector('.play', timeout=25000)
        pg.click('.tab:has-text("NHL")'); pg.wait_for_timeout(2500)  # 5.4.3: past the tracker's first sync, which redraws the list
        row = pg.locator('.game:has(.ab:text-is("TOR"))').first
        txt = row.locator('.bc').inner_text()
        notes.append(f'{label}: {txt!r}')
        if not txt.startswith('ESPN+ / NHL Network'):
            problems.append(f'{label}: national channels not first: {txt!r}')
        # every channel line on the page stays inside its column and clear of the teams
        bad = pg.evaluate("""() => [...document.querySelectorAll('.game')].map(r => {
            const gt = r.querySelector('.gt'), bc = r.querySelector('.gt .bc'), tms = r.querySelector('.tms');
            if (!bc) return null;
            const a = gt.getBoundingClientRect(), c = bc.getBoundingClientRect(), t = tms.getBoundingClientRect();
            const hit = !(c.right <= t.left + 0.5 || c.left >= t.right - 0.5 || c.bottom <= t.top + 0.5 || c.top >= t.bottom - 0.5);
            const out = c.right > a.right + 0.5;
            const lines = Math.round(c.height / parseFloat(getComputedStyle(bc).lineHeight));
            return (hit || out || lines > 2) ? { tv: bc.textContent, hit, out, lines } : null;
        }).filter(Boolean)""")
        if bad:
            problems.append(f'{label}: channels run over: {bad}')
        if OUT:  # a redraw can swap the row out mid-shot: find it again and retry
            for _ in range(3):
                try: pg.locator('.game:has(.ab:text-is("TOR"))').first.screenshot(path=f'{OUT}/tv_{label}.png'); break
                except Exception: pg.wait_for_timeout(700)
        ctx.close()
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
