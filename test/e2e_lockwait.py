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


# 6.5.1: after an update, the spread picks the last version saved still stand when the new one scores them the
# same way (college basketball 8.0 to 8.1), except in a blowout.
def update():
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='America/Chicago')
        ctx.route('https://site.web.api.espn.com/**', lambda r: r.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + r.request.url.split('site.web.api.espn.com', 1)[1])))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(BASE + '/')
        pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
        pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(4500)
        seeded = pg.evaluate("""async () => {
          const day = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
          const have = new Set((await (await fetch('/api/track/open')).json()).locked.map(x => x.id)), gs = [];
          for (const n of [0, 1]) for (const e of (await (await fetch(`/api/espn/scoreboard?league=ncaab&date=${day(n)}`)).json()).events || []) {
            const c = e.competitions[0], o = (c.odds || [])[0], h = c.competitors.find(t => t.homeAway === 'home').team, a = c.competitors.find(t => t.homeAway === 'away').team;
            if (e.status.type.state === 'pre' && Date.parse(e.date) > Date.now() && o && Number.isFinite(o.spread) && !have.has(`m:ncaab:${e.id}:spread`)) gs.push({ id: e.id, date: e.date, sp: o.spread, h, a });
          }
          const near = gs.find(g => Math.abs(g.sp) < 25), far = gs.find(g => Math.abs(g.sp) >= 25);
          const row = g => ({ league: 'ncaab', event: g.id, start: Date.parse(g.date), slate: g.date.slice(0, 10).replaceAll('-', ''), home: g.h.abbreviation, away: g.a.abbreviation, homeName: g.h.displayName, awayName: g.a.displayName,
            market: 'spread', side: 'home', line: g.sp + 1, price: -110, label: `${g.h.abbreviation} FIRST LINE`, conf: 55, tier: 'line', p: 0.552, edge: 0.03, mv: 'ncaab 8.0', asof: Date.now() - 12 * 3600e3, why: 'Saved yesterday.' });
          await fetch('/api/track/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ picks: [near, far].filter(Boolean).map(row) }) });
          return { near: near && near.id, far: far && far.id, label: near && `${near.h.abbreviation} FIRST LINE` };
        }""")
        pg.reload(); pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(5500)
        rows = pg.evaluate("async () => (await (await fetch('/api/track/open')).json()).locked.filter(x => /ncaab.*:spread$/.test(x.id)).map(x => [x.id.split(':')[2], x.mv, x.label])")
        pg.click('.tab:has-text("NCAAB")'); pg.click('.seg button[data-f=top75]'); pg.wait_for_timeout(800)
        card = pg.locator(f'.game[data-key="ncaab:{seeded["near"]}"]')
        shown = old = None
        if card.count():
            card.first.click(); pg.wait_for_timeout(1500)
            t = pg.locator('.sheet .score-c').nth(1).inner_text().lower() # the spread's card
            shown = 'our pick' in t and 'bet it now?' in t
        # 6.5.2: the site is updated while the page is open
        old = {'v': None}
        def config(r):
            res = r.fetch(); d = res.json(); d['version'] = '99.0'; r.fulfill(response=res, body=json.dumps(d))
        ctx.route('**/api/config', config)
        loads = []
        pg.on('domcontentloaded', lambda: loads.append(1))
        pg.evaluate("window.oldPage = 1"); pg.click('.sheet [data-act="trk-open"]'); pg.wait_for_timeout(300)
        form = pg.locator('.sheet form').count()
        pg.evaluate("document.querySelector('[data-act=refresh]').click()"); pg.wait_for_timeout(4000)
        typing = bool(pg.evaluate('window.oldPage || 0'))
        pg.click('.sheet [data-act="trk-cancel"]'); pg.evaluate("document.querySelector('[data-act=refresh]').click()"); pg.wait_for_timeout(9000)
        fresh = not pg.evaluate('window.oldPage || 0')
        again = pg.locator('.sheet .score-c').count() > 0
        pg.evaluate("document.querySelector('[data-act=refresh]').click()"); pg.wait_for_timeout(5000)
        old = {'form': form, 'kept while typing': typing, 'reloaded': fresh, 'game open again': again, 'loads': len(loads)}
        b.close()
        return {'seeded': seeded, 'rows': rows, 'shown': shown, 'after an update': old, 'errors': errs}


out['injuries down'] = run(True)
out['injuries up'] = run(False)
if out['injuries down']['locked_nfl'] != 0:
    problems.append(f"NFL picks locked without injuries: {out['injuries down']['locked_nfl']}")
if out['injuries up']['locked_nfl'] < 1:
    problems.append('no NFL pick locked with injuries in')
if out['injuries down']['nfl_games'] < 1:
    problems.append('NFL games missing when injuries are down')
u = out['update'] = update()
if not u['seeded']['near'] or not u['seeded']['far']:
    problems.append(f"the mock slate needs a close game and a blowout without a spread pick: {u['seeded']}")
if [u['seeded']['near'], 'ncaab 8.1', u['seeded']['label']] not in u['rows']:
    problems.append(f"the last version's spread pick is gone after an update: {u['rows']}")
if any(r[0] == u['seeded']['far'] and 'FIRST LINE' in r[2] for r in u['rows']):
    problems.append(f"a spread pick in a blowout is still up: {u['rows']}")
o = u['after an update'] or {}
if not (o.get('form') and o['kept while typing'] and o['reloaded'] and o['game open again'] and o['loads'] == 1):
    problems.append(f"a page left open across an update should load the new version once, and not while a bet is being typed: {o}")
if u['shown'] is False:
    problems.append("the kept pick isn't on the game's page")
for k, v in out.items():
    if v['errors']:
        problems.append(f'{k}: page errors {v["errors"]}')
print(json.dumps({'out': out, 'problems': problems}, indent=2))
