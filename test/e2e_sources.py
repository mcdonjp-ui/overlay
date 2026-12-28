# 4.0.0: one model per sport, each built from at least three sources (Overlay's own ratings among
# them for college basketball and the NFL). Checks that every source loads, that each game sheet
# lists the sport's sources, that picks say why they were made, and that Claude gets the sources
# and the pick as an outcome with its reason (no prices or bet lists).
import json, os, re, sys, urllib.request
from playwright.sync_api import sync_playwright

def open_fold(pg, key):
    """4.2: the game page folds its details away; open one section (left open if it already is)."""
    f = pg.locator(f'.sheet .fold[data-fold={key}]')
    if f.count() and not f.first.evaluate('e => e.open'):
        f.first.locator('summary').click()
        pg.wait_for_timeout(250)

def fresh_packet(pg):
    """5.4: have the mock Claude (re)write the open game's preview and return the packet it got.
    A saved preview (the worker keeps them) gets a Rewrite, so the packet is always this game's."""
    url = 'http://127.0.0.1:9911/__calls'
    n = json.load(urllib.request.urlopen(url))['claude']
    open_fold(pg, 'claude')
    wrote = forced = False
    for _ in range(60):
        pg.wait_for_timeout(250)
        c = json.load(urllib.request.urlopen(url))
        if c['claude'] > n: return c.get('lastPacket') or {}
        w = pg.locator('.sheet .fold[data-fold=claude] .btn[data-act=analysis]:not([data-force])')  # "Write it up"
        r = pg.locator('.sheet .fold[data-fold=claude] [data-act=analysis][data-force="1"]')  # "Rewrite", "Try again"
        if r.count() and not forced: r.first.click(); forced = True
        elif w.count() and not wrote: w.first.click(); wrote = True
    return None

BASE = 'http://127.0.0.1:8787'
notes, problems = [], []
EXPECT = {
    # 6.0: the table is what others say, for comparison; the pieces above it are what our number is made of
    'NCAAB': ['TeamRankings', 'ESPN BPI', 'Bart Torvik', 'DRatings'],
    'NFL': ['TeamRankings', 'ESPN FPI', 'nflverse EPA', 'DRatings', 'Season scoring'],
    'NBA': ['ESPN BPI', 'Team efficiency', 'TeamRankings', 'DRatings', 'Season scoring'],
    'NHL': ['MoneyPuck xG', 'Goals for and against', 'DRatings'],
    'NCAAF': ['TeamRankings', 'ESPN FPI', 'DRatings', 'Last five games'],
}
PIECES = {'NCAAB': ['Our team ratings', 'TeamRankings'], 'NFL': ['Team results', 'Quarterbacks'], 'NBA': ['Players tonight', 'Team results'], 'NHL': ['Team results'], 'NCAAF': ['Our team ratings', 'TeamRankings']}
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='America/Chicago', color_scheme='dark')
    def espn(route):
        route.fulfill(response=ctx.request.get('http://127.0.0.1:9911' + route.request.url.split('site.web.api.espn.com', 1)[1]))
    ctx.route('https://site.web.api.espn.com/**', espn)
    ctx.route('https://fonts.googleapis.com/**', lambda route: route.fulfill(status=200, body='', content_type='text/css'))  # the sandbox has no web fonts
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
    pg.on('console', lambda m: problems.append(f'console {m.type}: {m.text}') if m.type == 'error' else None)
    pg.goto(BASE + '/')
    pg.fill('input[name=password]', 'correct horse battery'); pg.click('button[type=submit]')
    pg.wait_for_selector('.play', timeout=25000); pg.wait_for_timeout(2500)
    caches = pg.evaluate("""() => { const k = Object.keys(localStorage); const g = p => { const x = k.find(z => z.startsWith(p)); return x ? JSON.parse(localStorage.getItem(x)) : null; };
      const n = p => { const c = g(p); return c && c.rows ? c.rows.length : 0; };
      return { dr: ['nfl', 'ncaaf', 'nba', 'ncaab', 'nhl'].map(l => l + ':' + n('ov:dr:' + l)).join(' '), tr: ['nfl', 'ncaaf', 'nba', 'ncaab'].map(l => l + ':' + n('ov:tr:' + l)).join(' '),
        trNhl: n('ov:tr:nhl'), epa: n('ov:epa:'), eff: n('ov:eff:nba'), torvik: n('ov:tv:'), moneypuck: n('ov:mp:'),
        ovb: ((g('ov:ovb:') || {}).teams || []).length, ovp: ((g('ov:ovp:') || {}).teams || []).length, ovn: Object.keys((g('ov:ovn:') || {}).weeks || {}).length }; }""")
    notes.append(f'caches: {caches}')
    for part in caches['dr'].split() + caches['tr'].split():
        if part.endswith(':0'): problems.append(f'source cache empty: {part}')
    for k in ('epa', 'eff', 'torvik', 'moneypuck', 'ovb', 'ovp', 'ovn'):
        if not caches[k]: problems.append(f'{k} not loaded')
    if caches['ovn'] and caches['ovn'] != 13: problems.append(f"Overlay NFL ratings kept {caches['ovn']} finished weeks, expected 13")
    if caches['trNhl']: problems.append('TeamRankings has no NHL ratings; nothing should be cached')
    foot = pg.locator('.foot, footer').first.inner_text() if pg.locator('.foot, footer').count() else ''
    if 'Models' not in foot: problems.append(f'footer lacks the model versions: {foot[:120]}')
    for tab, want in EXPECT.items():
        pg.click(f'.tab:has-text("{tab}")'); pg.wait_for_timeout(500)
        rows = pg.locator('.game')
        found = False
        for i in range(min(rows.count(), 8)):
            rows.nth(i).click()
            try:
                pg.wait_for_selector('.sheet .call', timeout=6000)
                if not pg.locator('.sheet .fold[data-fold=how]').count(): raise Exception('no projection')
                open_fold(pg, 'how')
                pg.wait_for_selector('.sheet .src-tbl', timeout=6000)
            except Exception:
                pg.keyboard.press('Escape'); pg.wait_for_timeout(200); continue
            if tab == 'NCAAF':
                pg.wait_for_timeout(1500)  # the last-five-games source arrives with the game summary
            got = pg.locator('.sheet .src-tbl tbody td.bet').all_inner_texts()
            head = pg.locator('.sheet .fold[data-fold=how] .fold-h').all_inner_texts()
            made = pg.locator('.sheet .pieces td.bet').evaluate_all('els => els.map(e => e.firstChild.textContent)')
            note = ' '.join(pg.locator('.sheet .src-note').all_inner_texts())
            notes.append(f'{tab}: {got} | {[h for h in head if "model" in h]} | made of {made} | {note}')
            if any(x not in made for x in PIECES[tab] + ['Our own number', 'What we go with']): problems.append(f'{tab}: our number should be made of {PIECES[tab]}: {made}')
            if not re.search(r'Tested on [\d,]+ past games since 20\d\d: this way of picking had the winner \d\d% of the time', note): problems.append(f'{tab}: no test record under the number: {note!r}')
            missing = [s for s in want if s not in got]
            if any('verlay' in x for x in got): problems.append(f'{tab}: our own rating is listed with the others: {got}')
            if missing:
                if tab == 'NCAAF' and missing == ['Last five games']:
                    notes.append('NCAAF: last five games not in yet (summary still loading)')
                else:
                    problems.append(f'{tab} sheet is missing sources {missing}')
            if not any('model' in h for h in head): problems.append(f'{tab} sheet does not name its model')
            found = True
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            break
        if not found: problems.append(f'no {tab} game sheet with a sources table')
    tiers = pg.evaluate("() => [...document.querySelectorAll('.game .tier')].map(e => e.textContent.trim()).filter(Boolean)")
    notes.append(f'tier badges: {len(tiers)} ({", ".join(sorted(set(tiers)))})')
    pg.click('.tab:has-text("Top picks")'); pg.wait_for_timeout(300)
    pg.click('.play >> nth=0')
    pg.wait_for_selector('.sheet .call')
    open_fold(pg, 'claude')
    pg.wait_for_selector('.brk-head, .brk p', timeout=15000)
    calls = json.load(urllib.request.urlopen('http://127.0.0.1:9911/__calls'))
    pk = calls.get('lastPacket') or {}
    pg.keyboard.press('Escape')
    # 5.4: the preview is for a viewer: a "What to watch" list, and each team's key players in the packet
    # (ATL: ESPN's season leaders with their numbers; Michael Penix Jr. is out, so he's left off)
    pg.click('.tab:has-text("NFL")'); pg.wait_for_timeout(500)
    row = pg.locator('.game:has(.ab:text-is("ATL"))').first
    if row.count():
        row.click(); pg.wait_for_selector('.sheet .call')
        atl = fresh_packet(pg) or {}
        # 6.0: who's under center tonight goes along too (Cousins, with Penix out)
        if (atl.get('quarterbacks') or {}).get('ATL') != 'Kirk Cousins': problems.append(f'the packet should name tonight\'s quarterbacks: {atl.get("quarterbacks")}')
        try:
            pg.wait_for_selector('.sheet .brk .watch > b', timeout=15000)
            watch = pg.locator('.sheet .brk .watch > b').first.inner_text()
            if watch != 'What to watch': problems.append(f'the preview has no "What to watch" list: {watch!r}')
        except Exception:
            problems.append('no "What to watch" list in the ATL preview')
        kp = atl.get('keyPlayers') or {}
        notes.append('ATL game key players: ' + json.dumps(kp))
        atl_p = (kp.get('ATL') or {}).get('players') or []
        if 'Bijan Robinson (RB): team leader in rushing (1,210 YDS, 11 TD) this season' not in atl_p: problems.append(f'ATL key players miss Bijan Robinson with his numbers: {kp}')
        if any('Penix' in x for x in atl_p): problems.append(f'ATL key players list Michael Penix Jr., who is out: {kp}')
        if 'season leaders' not in ((kp.get('ATL') or {}).get('who') or ''): problems.append(f'ATL key players don\'t say they are season leaders: {kp}')
        if len(kp) != 2: problems.append(f'the packet should list key players for both teams: {kp}')
        pg.keyboard.press('Escape')
    else:
        problems.append('no ATL game for the key players check')
    # 5.4.2: a weather line only when the weather matters (DEN at CHI: rain and 24 mph gusts; NYJ at KC:
    # 44 degrees, partly cloudy, 12 mph gusts), and a long "What to watch" item ends at its first sentence.
    for abbr, want_wx in (('CHI', True), ('KC', False)):
        pg.wait_for_timeout(300)
        row = pg.locator(f'.game:has(.ab:text-is("{abbr}"))').first
        if not row.count(): problems.append(f'no {abbr} game for the weather line check'); continue
        row.click(); pg.wait_for_selector('.sheet .call')
        fresh_packet(pg)
        try: pg.wait_for_selector('.sheet .brk .watch li', timeout=15000)
        except Exception: problems.append(f'{abbr}: no preview'); pg.keyboard.press('Escape'); continue
        pg.wait_for_timeout(300)
        has_wx = pg.locator('.sheet .brk .wxnote').count() > 0
        items = pg.locator('.sheet .brk .watch li').all_inner_texts()
        notes.append(f'{abbr} preview: weather line {has_wx}, first item {items[:1]}')
        if has_wx != want_wx: problems.append(f'{abbr}: weather line {"missing" if want_wx else "shown in mild weather"}')
        if not items or items[0] != 'Both lines are banged up, so the team that wins up front should control this one from the start.':
            problems.append(f'{abbr}: the long "What to watch" item should end at its first sentence: {items[:1]}')
        pg.keyboard.press('Escape')
    b.close()
notes.append('packet keys: ' + ', '.join(sorted(pk.keys())))
notes.append('packet pick: ' + json.dumps(pk.get('pick')))
notes.append('packet sources: ' + json.dumps((pk.get('model') or {}).get('sources'))[:300])
for k in ('allBets', 'market'):
    if k in pk: problems.append(f'packet still carries {k}')
if not (pk.get('model') or {}).get('sources'): problems.append('packet has no sources')
if pk.get('pick') and not pk['pick'].get('means'): problems.append('packet pick has no plain meaning')
if pk.get('pick') and not pk['pick'].get('reason'): problems.append('packet pick has no reason')
for w in ('DraftKings', 'spread', 'line'):
    if pk.get('pick') and w in (pk['pick'].get('reason') or ''): problems.append(f'packet reason uses betting words: {w}')
for k in ('price', 'breakEvenPct', 'edgePts', 'bet'):
    if pk.get('pick') and k in pk['pick']: problems.append(f'packet pick still has {k}')
print(json.dumps({'notes': notes, 'problems': problems}, indent=2, ensure_ascii=False))
