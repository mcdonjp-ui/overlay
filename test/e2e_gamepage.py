# 6.0: the game page opens with our confidence in who wins, the spread and the total (three scores, one
# scale), then who should win and why, and DraftKings' line in plain words and dollars, then folded
# sections that stay open once you open them. Checks a game in every sport on a computer and a phone,
# how the winner's number is put together, and the unit setting.
import json, re, sys, time, urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8787'
notes, problems = [], []
GAMES = [('NFL', 'GB'), ('NBA', 'CHI'), ('NHL', 'EDM'), ('NCAAB', 'DUKE'), ('NCAAF', 'OSU')]
JARGON = ['no vig', 'no margin', 'Fair line', 'Fair price', 'pts from DraftKings', 'Edge +', 'ML ']


def open_fold(pg, key):
    f = pg.locator(f'.sheet .fold[data-fold={key}]')
    if f.count() and not f.first.evaluate('e => e.open'):
        f.first.locator('summary').click(); pg.wait_for_timeout(250)


def check_game(pg, label, tab, abbr):
    pg.click(f'.tab:has-text("{tab}")'); pg.wait_for_timeout(400)
    if tab == 'NCAAB': pg.click('[data-act=filter][data-league=ncaab][data-f=top25]'); pg.wait_for_timeout(300)  # 5.1.4: Top plays / Top 25
    elif tab == 'NCAAF' and pg.locator('.seg button:has-text("All")').count():
        pg.click('.seg button:has-text("All")'); pg.wait_for_timeout(300)
    row = pg.locator(f'.game:has(.ab:text-is("{abbr}"))').first
    if not row.count(): problems.append(f'{label} {tab}: no {abbr} game'); return
    row.click()
    try: pg.wait_for_selector('.sheet .call-head', timeout=8000)
    except Exception: problems.append(f'{label} {tab}: no call card'); pg.keyboard.press('Escape'); return
    pg.wait_for_timeout(1200)  # the game summary (recent games) arrives
    head = pg.locator('.sheet .call-head').inner_text()
    why = pg.locator('.sheet .call-why li').all_inner_texts()
    lines = pg.locator('.sheet .cl-row').all_inner_texts()
    cards = pg.locator('.sheet .scores .score-c').all_inner_texts()
    nums = pg.locator('.sheet .scores .dial').evaluate_all('els => els.map(e => Number(e.textContent.trim()))')
    box = pg.locator('.sheet .scores .score-c').evaluate_all('els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; })')
    folds = pg.locator('.sheet .fold').evaluate_all('els => els.map(e => [e.dataset.fold, e.open])')
    if label == 'desktop': notes.append({tab: {'head': head, 'why': why, 'lines': len(lines), 'scores': [c.replace('\n', ' | ')[:140] for c in cards], 'folds': folds}})
    if not re.search(r'should win|coin flip', head): problems.append(f'{label} {tab}: odd headline {head!r}')
    if len(why) < 2: problems.append(f'{label} {tab}: only {len(why)} reasons')
    if len(lines) < 4: problems.append(f'{label} {tab}: only {len(lines)} line rows')
    if not any('Bet $' in l and ', win $' in l for l in lines): problems.append(f'{label} {tab}: lines show no dollars')
    want = ['Who wins', 'The puck line' if tab == 'NHL' else 'The spread', 'The total']
    if len(cards) != 3 or any(not c.startswith(w) for c, w in zip(cards, want)): problems.append(f'{label} {tab}: the three scores: {cards}')
    if len(nums) != 3 or any(not (50 <= n <= 99) for n in nums): problems.append(f'{label} {tab}: scores {nums}')
    if any('Bet $' not in c and 'No price yet' not in c for c in cards): problems.append(f'{label} {tab}: a score without what it pays: {cards}')
    # one row on a computer, stacked on a phone
    if label == 'desktop' and (len({b[1] for b in box}) != 1 or len({b[2] for b in box}) != 1): problems.append(f'{label} {tab}: the score cards are not one even row: {box}')
    if label == 'phone' and len({b[0] for b in box}) != 1: problems.append(f'{label} {tab}: the score cards do not stack: {box}')
    # the winner's score is the win chance beside the team, and the score line says the same
    wps = [int(x) for x in re.findall(r'(?m)^(\d+)% to win$', pg.locator('.sheet').inner_text())]  # the chips beside the teams
    wp = max(wps) if wps else None
    if wp is None: problems.append(f'{label} {tab}: no win chance beside the teams')
    if wp is not None and nums and abs(wp - nums[0]) > 1: problems.append(f'{label} {tab}: the score {nums[0]} and the win chance {wp}% disagree')
    # how the number is made: the pieces add up to ours; ours and DraftKings' line mix into the projection
    if label == 'desktop':
        open_fold(pg, 'how'); rows = pg.evaluate("() => [...document.querySelectorAll('.sheet .pieces tr')].map(r => [...r.children].map(c => c.innerText.split('\\n')[0].trim()))")
        def val(t):
            m = re.match(r'^(\S+) \+([\d.]+)$', t); return 0.0 if t == 'Even' else (float(m.group(2)) * (1 if m.group(1) == home else -1) if m else None)
        home = pg.locator('.sheet .fold[data-fold=how] .stats .v').nth(2).inner_text().split(' ')[0]
        vals = {k: val(v) for k, v in rows}; parts = [v for k, v in vals.items() if k not in ('Our own number', 'What we go with', 'DraftKings’ line', 'DraftKings’ price')]
        notes.append({f'{tab} number': rows})
        if vals.get('Our own number') is None or any(v is None for v in parts) or abs(sum(parts) - vals['Our own number']) > 0.16: problems.append(f'{tab}: the pieces do not add up: {rows}')
        if vals.get('DraftKings’ line') is not None and abs(0.6 * vals['Our own number'] + 0.4 * vals['DraftKings’ line'] - vals['What we go with']) > 0.45: problems.append(f'{tab}: 60% ours and 40% DraftKings is not the projection: {rows}')
        pg.locator('.sheet .fold[data-fold=how] summary').click(); pg.wait_for_timeout(150)
    text = pg.locator('.sheet').inner_text()
    for w in JARGON:
        if w in text: problems.append(f'{label} {tab}: still says {w!r}')
    if pg.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1'): problems.append(f'{label} {tab}: page scrolls sideways')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)


# 6.1: 15 mph at the Glass Bowl tomorrow at 11: the under at 55, from the wind (forecasts count from 30 hours out)
def check_wind(pg, label):
    now = datetime.now(ZoneInfo('America/Chicago')); hrs = (now.replace(hour=11, minute=0, second=0) + timedelta(days=1) - now).total_seconds() / 3600
    if hrs > 30: notes.append('wind check skipped: the game is %.0f hours away' % hrs); return
    pg.click('.tab:has-text("NCAAF")'); pg.wait_for_timeout(400)
    if pg.locator('.seg button:has-text("All")').count(): pg.click('.seg button:has-text("All")'); pg.wait_for_timeout(300)
    pg.locator('.game:has(.ab:text-is("TOL"))').first.click(); pg.wait_for_selector('.sheet .scores .score-c', timeout=8000); pg.wait_for_timeout(600)
    card = pg.locator('.sheet .scores .score-c').nth(2).inner_text()
    if label == 'desktop': notes.append({'wind': card})
    who = pg.locator('.sheet .scores .score-c').nth(0).inner_text()
    if 'Our pick' not in who or 'Our pick' not in card: problems.append(f'{label}: both picks should be marked on the game page: {who!r} / {card!r}')
    if '55' not in card or 'Under' not in card or 'Why About 15 mph of wind is forecast at kickoff. Games that windy stayed under 729 of 1,316 times (55%).' not in card: problems.append(f'{label}: the windy game has no under pick: {card!r}')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # on Top picks its reason gives the gusts too, the number beside the weather icon
    pg.click('.tab:has-text("Top")'); pg.wait_for_timeout(300); pg.click('.seg button:has-text("All")'); pg.wait_for_timeout(400)
    # (6.2: the game is a toss-up, so the under is its surest pick and the only one listed, among the big games)
    row = pg.locator('.grp:has(.grp-title:has-text("Big games")) .play:has-text("TOL"):has-text("NCAAF")')
    if row.count() != 1 or 'Under' not in row.first.inner_text() or 'Wind: 15 mph at kickoff, gusts to 21' not in row.first.inner_text(): problems.append(f'{label}: the wind pick on Top picks: {row.all_inner_texts()}')


# 6.2: once a game starts its row keeps the surest of the picks saved before it, and its page has them all.
# (The live NBA game never had a pregame pick here, so it borrows the windy game's two.)
def check_live(pg, label):
    pg.click('.tab:has-text("NCAAF")'); pg.wait_for_timeout(300); pg.click('[data-act=filter][data-f=all]'); pg.wait_for_timeout(300)
    src = pg.locator('.game:has(.ab:text-is("TOL"))').first.get_attribute('data-key')
    pg.click('.tab:has-text("Top")'); pg.wait_for_timeout(400)
    live = pg.locator('.game:has(.live)').first.get_attribute('data-key')
    n = pg.evaluate("([a, b]) => { let n = 0; for (const x of ['', ':t']) { const v = localStorage.getItem('ov:snap:' + a + x); if (v) { localStorage.setItem('ov:snap:' + b + x, v); n++; } } return n; }", [src, live])
    if n != 2: problems.append(f'{label}: the windy game saved {n} picks, two expected'); return
    pg.reload(); pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(2500)
    row = pg.locator(f'.game[data-key="{live}"]').first; txt = row.inner_text()
    if row.locator('.pk-l').count() != 1 or 'Under' not in txt or 'to win' in txt or 'In progress' not in txt: problems.append(f'{label}: a live game with two saved picks: {txt!r}')
    row.click(); pg.wait_for_selector('.sheet .thepick', timeout=8000); picks = pg.locator('.sheet .thepick .big').all_inner_texts()
    notes.append({'live row': txt, 'its page': picks})
    if len(picks) != 2 or not picks[0].startswith('Under') or 'to win' not in picks[1]: problems.append(f'{label}: a live game page lists {picks}')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    pg.evaluate("b => { for (const x of ['', ':t']) localStorage.removeItem('ov:snap:' + b + x); }", live)
    pg.reload(); pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(1500)


# 6.2: a list shows one pick a game, the surest of the ones marked on its page; a lean only when nothing is
def check_lists(pg, label):
    seen = both = 0
    for tab, f in (('NBA', None), ('NCAAF', 'all'), ('NCAAB', 'top25')):
        pg.click(f'.tab:has-text("{tab}")'); pg.wait_for_timeout(300)
        if f: pg.click(f'[data-act=filter][data-f={f}]'); pg.wait_for_timeout(300)
        rows = pg.evaluate("() => [...document.querySelectorAll('.game')].filter(e => e.querySelector('.tm .wp') && e.querySelector('.pk-l')).map(e => [e.dataset.key, e.querySelector('.pk-l').textContent, Number(e.querySelector('.dial').textContent.trim())])")
        for key, lab, n in rows:
            pg.click(f'.game[data-key="{key}"]'); pg.wait_for_selector('.sheet .scores .score-c', timeout=8000); pg.wait_for_timeout(120)
            cards = pg.evaluate("() => [...document.querySelectorAll('.sheet .scores .score-c')].map(c => [Number((c.querySelector('.dial') || {}).textContent || 0), ((c.querySelector('.sc-t') || {}).textContent || ''), ((c.querySelector('.sc-l') || {}).textContent || '')])")
            pg.keyboard.press('Escape'); pg.wait_for_timeout(60)
            marked = [i for i, c in enumerate(cards) if c[1] in ('Our pick', 'Pays too little')]
            want = max(marked, key=lambda i: (cards[i][0], -i)) if marked else 0
            got = 0 if 'to win' in lab else 2 if lab.startswith(('Over', 'Under')) else 1
            seen += 1; both += len(marked) > 1
            if got != want or abs(cards[got][0] - n) > 1: problems.append(f'{label} {tab} {key}: the list shows {lab!r} at {n}, its page has {cards}')
    notes.append(f'{label}: {seen} games checked, {both} with more than one pick')
    if not both: problems.append(f'{label}: no game with two picks to check')


with sync_playwright() as p:
    b = p.chromium.launch()
    for label, vp in (('desktop', {'width': 1280, 'height': 900}), ('phone', {'width': 390, 'height': 844})):
        ctx = b.new_context(viewport=vp, timezone_id='America/Chicago')
        ctx.route('https://site.web.api.espn.com/**', lambda r: r.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + r.request.url.split('site.web.api.espn.com', 1)[1])))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: problems.append(f'{label} pageerror: {e}'))
        pg.goto(BASE + '/'); pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
        pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(2500)
        calls_before = json.loads(pg.evaluate("fetch('http://127.0.0.1:9911/__calls').then(r => r.text()).catch(() => '{}')") or '{}')
        for tab, abbr in GAMES: check_game(pg, label, tab, abbr)
        check_wind(pg, label)
        if label == 'desktop': check_lists(pg, label); check_live(pg, label)
        # 6.4: Top 75: every game with a team in the top 75 of our ratings, ranked or not, pick or not
        pg.click('.tab:has-text("NCAAB")'); pg.wait_for_timeout(300); pg.click('[data-act=filter][data-f=top25]'); pg.wait_for_timeout(200); n25 = pg.locator('.game').count()
        pg.click('[data-act=filter][data-f=top75]'); pg.wait_for_timeout(300); n75 = pg.locator('.game').count(); row = pg.locator('.game:has(.ab:text-is("FSU"))')
        if row.count() != 1 or n75 != n25 + 1: problems.append(f'{label}: Top 75 lists {n75} games against {n25} in the Top 25: {row.all_inner_texts()}')
        if pg.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1'): problems.append(f'{label}: the Top 75 list scrolls sideways')
        # 6.1.2: a big game priced past -400 (nobody ranked, on NBC) isn't a play, but the college tab opens with it
        pg.click('.tab:has-text("NCAAF")'); pg.wait_for_timeout(300); pg.click('.seg button:has-text("Big games")'); pg.wait_for_timeout(300)
        if not pg.locator('.game:has(.ab:text-is("ND"))').count(): problems.append(f'{label}: a national TV game is missing from the college tab: {pg.locator(".game .ab").all_inner_texts()}')
        if label == 'desktop':
            # sections start closed; one opened stays open on the next game; Claude writes only when asked
            pg.click('.tab:has-text("NFL")'); pg.wait_for_timeout(300)
            pg.locator('.game:has(.ab:text-is("GB"))').first.click(); pg.wait_for_selector('.sheet .call')
            if pg.locator('.sheet .fold[open]').count(): problems.append('a section starts open')
            if pg.locator('.sheet .brk-head').count(): problems.append('Claude wrote before being asked')
            open_fold(pg, 'inj'); open_fold(pg, 'claude')
            try: pg.wait_for_selector('.sheet .brk-head, .sheet .brk p', timeout=15000)
            except Exception: problems.append('Claude’s take did not load when opened')
            # 6.5.3: it says which Claude wrote it; out of API credits, it says so in plain words and works again after
            claude = lambda mode: urllib.request.urlopen(f'http://127.0.0.1:9911/__claude?mode={mode}').read()
            take = pg.locator('.sheet .fold[data-fold=claude]')
            if 'Written by Claude Sonnet 5.6' not in take.inner_text(): problems.append(f'the write-up does not name its model: {take.inner_text()[-80:]!r}')
            claude('broke'); take.locator('button:has-text("Rewrite")').click(); pg.wait_for_timeout(1500)
            broke = take.inner_text(); notes.append(f'out of credits: {broke!r}')
            if 'API credits have run out' not in broke or 'separate from your Claude plan' not in broke or '{' in broke: problems.append(f'out of credits is not explained: {broke!r}')
            claude('ok'); take.locator('button:has-text("Try again")').click()
            try: pg.wait_for_selector('.sheet .brk-head', timeout=8000)
            except Exception: problems.append('the write-up does not come back once there are credits')
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            pg.locator('.game:has(.ab:text-is("ATL"))').first.click(); pg.wait_for_selector('.sheet .call')
            opened = pg.locator('.sheet .fold[open]').evaluate_all('els => els.map(e => e.dataset.fold)')
            # 6.5.4: with the section left open, a game costs one write-up, even when ESPN's page for it comes in late;
            # none when it's opened again
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            ctx.route('**/api/espn/summary**', lambda r: (time.sleep(0.8), r.continue_()))
            pg.evaluate("Object.keys(localStorage).filter(k => /^ov:(sum|ana4|anag4):/.test(k)).forEach(k => localStorage.removeItem(k))")
            pg.reload(); pg.wait_for_selector('.play, .game', timeout=25000); pg.wait_for_timeout(6000)
            pg.click('.tab:has-text("NCAAB")'); pg.click('[data-act=filter][data-league=ncaab][data-f=top25]'); pg.wait_for_timeout(400); claude('ok')
            card = pg.locator('.game:not(.done):has(.cf .dial)').nth(2); key = card.get_attribute('data-key')
            card.click(); pg.wait_for_timeout(4000); once = json.loads(claude('ok'))
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300); pg.locator(f'.game[data-key="{key}"]').first.click(); pg.wait_for_timeout(2500); again = json.loads(claude('ok'))
            notes.append(f'write-ups asked for: {len(once)} for {key}, {len(again)} the second time')
            if len(once) != 1 or again: problems.append(f'opening {key} asked Claude {len(once)} times, then {len(again)} more')
            ctx.unroute('**/api/espn/summary**')
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            pg.click('.tab:has-text("NFL")'); pg.wait_for_timeout(300)
            pg.locator('.game:has(.ab:text-is("ATL"))').first.click(); pg.wait_for_selector('.sheet .call')
            notes.append(f'open on the next game: {opened}')
            if sorted(opened) != ['claude', 'inj']: problems.append(f'open sections not remembered: {opened}')
            g = pg.locator('.sheet .fold[data-fold=words]')
            g.locator('summary').click(); pg.wait_for_timeout(200)
            if '−110 means bet $5.50 to win $5' not in g.inner_text(): problems.append('glossary lacks the $5 example')
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            # a $10 unit doubles the stakes
            pg.click('[data-act=menu]'); pg.wait_for_selector('.menu')
            pg.click('[data-act=unit][data-v="10"]'); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
            pg.locator('.game:has(.ab:text-is("GB"))').first.click(); pg.wait_for_selector('.sheet .scores')
            pays = pg.locator('.sheet .score-c').first.inner_text()
            notes.append(f'at a $10 unit: {pays!r}')
            if 'Bet $10, win $' not in pays: problems.append(f'unit change not applied: {pays!r}')
            if 'Bet $10, win $' not in pg.locator('.sheet .call-lines').inner_text(): problems.append('line rows ignore the $10 unit')
            pg.keyboard.press('Escape')
        ctx.close()
    b.close()
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
