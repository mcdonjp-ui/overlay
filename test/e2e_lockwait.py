# 4.1.1: a pick doesn't lock until its sport's injuries are in. With the injury reports and the NFL
# snap counts down, the NFL games (all a day or more away) show picks but lock none; with them up,
# picks lock as before.
import json
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
out, problems = {}, []


def run(block):
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='America/Chicago')
        ctx.route('https://site.web.api.espn.com/**', lambda r: r.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + r.request.url.split('site.web.api.espn.com', 1)[1])))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
        if block:
            ctx.route('**/api/espn/injuries**', lambda r: r.fulfill(status=503, body='{"error":"down"}', content_type='application/json'))
            ctx.route('**/api/src/nflverse**', lambda r: r.fulfill(status=503, body='down', content_type='text/plain'))
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(BASE + '/')
        pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
        pg.wait_for_selector('.play', timeout=25000)
        pg.click('.tab:has-text("NFL")'); pg.wait_for_timeout(4000)
        locked = pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('ov:snap:nfl:') && (JSON.parse(localStorage.getItem(k)) || {}).lock).length")
        shown = pg.locator('.game').count()
        b.close()
        return {'locked_nfl': locked, 'nfl_games': shown, 'errors': errs}


out['injuries down'] = run(True)
out['injuries up'] = run(False)
if out['injuries down']['locked_nfl'] != 0:
    problems.append(f"NFL picks locked without injuries: {out['injuries down']['locked_nfl']}")
if out['injuries up']['locked_nfl'] < 1:
    problems.append('no NFL pick locked with injuries in')
if out['injuries down']['nfl_games'] < 1:
    problems.append('NFL games missing when injuries are down')
for k, v in out.items():
    if v['errors']:
        problems.append(f'{k}: page errors {v["errors"]}')
print(json.dumps({'out': out, 'problems': problems}, indent=2))
