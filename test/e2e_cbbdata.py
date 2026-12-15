"""4.7: connect cbbdata from Settings (the mock accepts jamesmock / secret123)."""
import json, sys
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
notes, problems = [], []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 420, 'height': 900})
    ctx.route('https://site.web.api.espn.com/**', lambda route: route.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + route.request.url.split('site.web.api.espn.com', 1)[1])))
    ctx.route('https://fonts.googleapis.com/**', lambda route: route.fulfill(status=200, body='', content_type='text/css'))
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
    pg.goto(BASE + '/')
    pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
    pg.wait_for_selector('.play, .empty', timeout=25000)
    pg.click('[data-act=menu]')
    pg.wait_for_selector('#cbb-box form.cbb-form', timeout=8000)
    box = pg.locator('#cbb-box')
    if 'A free cbbdata account' not in box.inner_text(): problems.append('no explainer in the box')
    pg.fill('#cbb-box input[name=username]', 'jamesmock'); pg.fill('#cbb-box input[name=password]', 'wrongpass')
    pg.click('#cbb-box button[type=submit]')
    pg.wait_for_selector('#cbb-box .tf-err', timeout=8000)
    err = pg.locator('#cbb-box .tf-err').inner_text(); notes.append('wrong password: ' + err)
    if pg.locator('#cbb-box input[name=username]').input_value() != 'jamesmock': problems.append('username was not kept after a failed try')
    if pg.locator('#cbb-box input[name=password]').input_value() != '': problems.append('password should be cleared')
    pg.fill('#cbb-box input[name=email]', 'j@example.com'); pg.fill('#cbb-box input[name=password]', 'secret123')
    pg.click('#cbb-box button[type=submit]')
    pg.wait_for_selector('#cbb-box .on', timeout=8000)
    notes.append('after: ' + box.inner_text())
    if 'Connected' not in box.inner_text(): problems.append('not connected after a good sign-up')
    # the menu re-renders (theme change) and stays connected
    pg.click('[data-act=theme][data-theme=dark]'); pg.wait_for_timeout(300)
    if 'Connected' not in pg.locator('#cbb-box').inner_text(): problems.append('lost the connected state on re-render')
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2))
sys.exit(1 if problems else 0)
