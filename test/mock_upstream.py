"""Mock ESPN + The Odds API + Claude, shaped like the real responses, dated relative to today
(America/Chicago). Used only for local testing of the Worker and the page."""
import json, random, re, sys, math, base64, zlib
from datetime import datetime, timedelta, time
from zoneinfo import ZoneInfo
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

CT = ZoneInfo('America/Chicago')
UTC = ZoneInfo('UTC')
random.seed(7)
NOW = datetime.now(CT)
TODAY = NOW.date()
CALLS = {'claude': [], 'odds': 0}


def logo(abbr, color):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#{color}"/>'
           f'<text x="32" y="38" font-family="Arial" font-weight="700" font-size="{18 if len(abbr) > 3 else 20}" fill="#fff" text-anchor="middle">{abbr}</text></svg>')
    return 'data:image/svg+xml;base64,' + base64.b64encode(svg.encode()).decode()


def T(tid, abbr, location, name, color, alt, strength, display=None, short=None, rank=None, leaders=None):
    return dict(id=str(tid), abbr=abbr, location=location, name=name, color=color, alt=alt, s=strength,
                display=display or f'{location} {name}', short=short or location, rank=rank, leaders=leaders or [])


NFL = {t['abbr']: t for t in [
    T(12, 'KC', 'Kansas City', 'Chiefs', 'e31837', 'ffb612', 6.5, short='Chiefs', leaders=[('passingLeader', 'Patrick Mahomes', 'QB'), ('rushingLeader', 'Isiah Pacheco', 'RB'), ('receivingLeader', 'Rashee Rice', 'WR')]),
    T(20, 'NYJ', 'New York', 'Jets', '115740', 'ffffff', -5.0, short='Jets', leaders=[('passingLeader', 'Justin Fields', 'QB')]),
    T(1, 'ATL', 'Atlanta', 'Falcons', 'a71930', '000000', 0.5, short='Falcons', leaders=[('passingLeader', 'Michael Penix Jr.', 'QB', '2,950 YDS, 18 TD'), ('rushingLeader', 'Bijan Robinson', 'RB', '1,210 YDS, 11 TD'), ('receivingLeader', 'Drake London', 'WR', '1,045 YDS, 7 TD')]),
    T(4, 'CIN', 'Cincinnati', 'Bengals', 'fb4f14', '000000', 1.5, short='Bengals', leaders=[('passingLeader', 'Joe Burrow', 'QB')]),
    T(6, 'DAL', 'Dallas', 'Cowboys', '002a5c', 'b0b7bc', -1.0, short='Cowboys', leaders=[('passingLeader', 'Dak Prescott', 'QB')]),
    T(11, 'IND', 'Indianapolis', 'Colts', '003b75', 'ffffff', 2.0, short='Colts', leaders=[('passingLeader', 'Daniel Jones', 'QB')]),
    T(8, 'DET', 'Detroit', 'Lions', '0076b6', 'bbbbbb', 5.0, short='Lions', leaders=[('passingLeader', 'Jared Goff', 'QB')]),
    T(15, 'MIA', 'Miami', 'Dolphins', '008e97', 'fc4c02', -2.5, short='Dolphins', leaders=[('passingLeader', 'Tua Tagovailoa', 'QB')]),
    T(19, 'NYG', 'New York', 'Giants', '003c7f', 'c9243f', -3.0, short='Giants', leaders=[('passingLeader', 'Jaxson Dart', 'QB')]),
    T(21, 'PHI', 'Philadelphia', 'Eagles', '06424d', '000000', 5.5, short='Eagles', leaders=[('passingLeader', 'Jalen Hurts', 'QB')]),
    T(14, 'LAR', 'Los Angeles', 'Rams', '003594', 'ffd100', 3.5, short='Rams', leaders=[('passingLeader', 'Matthew Stafford', 'QB')]),
    T(28, 'WSH', 'Washington', 'Commanders', '5a1414', 'ffb612', 1.0, short='Commanders', leaders=[('passingLeader', 'Jayden Daniels', 'QB')]),
    T(7, 'DEN', 'Denver', 'Broncos', '0a2343', 'fc4c02', 3.0, short='Broncos', leaders=[('passingLeader', 'Bo Nix', 'QB')]),
    T(29, 'CAR', 'Carolina', 'Panthers', '0085ca', '000000', -1.5, short='Panthers', leaders=[('passingLeader', 'Bryce Young', 'QB')]),
    T(9, 'GB', 'Green Bay', 'Packers', '204e32', 'ffb612', 4.0, short='Packers', leaders=[('passingLeader', 'Jordan Love', 'QB')]),
    T(3, 'CHI', 'Chicago', 'Bears', '0b1c3a', 'e64100', 0.0, short='Bears', leaders=[('passingLeader', 'Caleb Williams', 'QB')]),
]}
NBA = {t['abbr']: t for t in [
    T(2, 'BOS', 'Boston', 'Celtics', '007a33', 'ffffff', 4.0, short='Celtics', leaders=[('pointsPerGame', 'Jaylen Brown', 'G')]),
    T(14, 'MIA', 'Miami', 'Heat', '98002e', 'f9a01b', 0.5, short='Heat', leaders=[('pointsPerGame', 'Tyler Herro', 'G')]),
    T(13, 'LAL', 'Los Angeles', 'Lakers', '552583', 'fdb927', 2.5, short='Lakers', leaders=[('pointsPerGame', 'Luka Doncic', 'G'), ('reboundsPerGame', 'Deandre Ayton', 'C')]),
    T(12, 'LAC', 'LA', 'Clippers', 'c8102e', '1d428a', 1.0, display='LA Clippers', short='Clippers', leaders=[('pointsPerGame', 'Kawhi Leonard', 'F')]),
    T(7, 'DEN', 'Denver', 'Nuggets', '0e2240', 'fec524', 5.5, short='Nuggets', leaders=[('pointsPerGame', 'Nikola Jokic', 'C')]),
    T(21, 'PHX', 'Phoenix', 'Suns', '29127a', 'e56020', -2.0, short='Suns', leaders=[('pointsPerGame', 'Devin Booker', 'G')]),
    T(19, 'ORL', 'Orlando', 'Magic', '0077c0', 'c4ced4', 2.0, short='Magic', leaders=[('pointsPerGame', 'Paolo Banchero', 'F')]),
    T(18, 'NY', 'New York', 'Knicks', '1d428a', 'f58426', 4.5, short='Knicks', leaders=[('pointsPerGame', 'Jalen Brunson', 'G')]),
    T(4, 'CHI', 'Chicago', 'Bulls', 'ce1141', '000000', -4.0, short='Bulls', leaders=[('pointsPerGame', 'Coby White', 'G')]),
    T(15, 'MIL', 'Milwaukee', 'Bucks', '00471b', 'eee1c6', 0.0, short='Bucks', leaders=[('pointsPerGame', 'Giannis Antetokounmpo', 'F')]),
    T(25, 'OKC', 'Oklahoma City', 'Thunder', '007ac1', 'ef3b24', 8.0, short='Thunder', leaders=[('pointsPerGame', 'Shai Gilgeous-Alexander', 'G')]),
    T(9, 'GS', 'Golden State', 'Warriors', '1d428a', 'ffc72c', 1.5, short='Warriors', leaders=[('pointsPerGame', 'Stephen Curry', 'G')]),
]}
NHL = {t['abbr']: t for t in [
    T(10, 'MTL', 'Montreal', 'Canadiens', 'c41230', '13294b', 0.25, short='Canadiens', leaders=[('points', 'Cole Caufield', 'RW'), ('goals', 'Cole Caufield', 'RW'), ('assists', 'Lane Hutson', 'D')]),
    T(129764, 'UTA', 'Utah', 'Mammoth', '6cace4', '090909', 0.05, short='Mammoth', leaders=[('points', 'Clayton Keller', 'RW')]),
    T(21, 'TOR', 'Toronto', 'Maple Leafs', '00205b', 'ffffff', 0.2, short='Maple Leafs', leaders=[('points', 'Auston Matthews', 'C')]),
    T(1, 'BOS', 'Boston', 'Bruins', 'ffb81c', '000000', -0.05, short='Bruins', leaders=[('points', 'David Pastrnak', 'RW')]),
    T(13, 'NYR', 'New York', 'Rangers', '0038a8', 'ce1126', 0.1, short='Rangers', leaders=[('points', 'Artemi Panarin', 'LW')]),
    T(7, 'CAR', 'Carolina', 'Hurricanes', 'cc0000', '000000', 0.55, short='Hurricanes', leaders=[('points', 'Sebastian Aho', 'C')]),
    T(6, 'EDM', 'Edmonton', 'Oilers', '041e42', 'ff4c00', 0.4, short='Oilers', leaders=[('points', 'Connor McDavid', 'C')]),
    T(17, 'COL', 'Colorado', 'Avalanche', '6f263d', '236192', 0.45, short='Avalanche', leaders=[('points', 'Nathan MacKinnon', 'C')]),
    T(37, 'VGK', 'Vegas', 'Golden Knights', 'b4975a', '333f42', 0.3, short='Golden Knights', leaders=[('points', 'Jack Eichel', 'C')]),
    T(9, 'DAL', 'Dallas', 'Stars', '006847', '8f8f8c', 0.35, short='Stars', leaders=[('points', 'Jason Robertson', 'LW')]),
]}
NCAAB = {t['abbr']: t for t in [
    T(150, 'DUKE', 'Duke', 'Blue Devils', '001a57', 'ffffff', 22.8, rank=3),
    T(324, 'CCU', 'Coastal Carolina', 'Chanticleers', '006f71', 'a27752', -6.0),
    T(2633, 'TENN', 'Tennessee', 'Volunteers', 'ff8200', 'ffffff', 18.5, rank=8),
    T(2747, 'WOF', 'Wofford', 'Terriers', '886a3c', '000000', -2.5),
    T(2305, 'KU', 'Kansas', 'Jayhawks', '0051ba', 'e8000d', 19.5, rank=6),
    T(96, 'UK', 'Kentucky', 'Wildcats', '0033a0', 'ffffff', 17.0, rank=12),
    T(2250, 'GONZ', 'Gonzaga', 'Bulldogs', '041e42', 'c8102e', 18.0, rank=9),
    T(41, 'CONN', 'UConn', 'Huskies', '000e2f', 'e4002b', 20.0, rank=4),
    T(248, 'HOU', 'Houston', 'Cougars', 'c8102e', 'ffffff', 21.0, rank=2),
    T(2509, 'PUR', 'Purdue', 'Boilermakers', 'cfb991', '000000', 19.0, rank=5),
    T(127, 'MSU', 'Michigan State', 'Spartans', '18453b', 'ffffff', 15.5, rank=15),
    T(2649, 'TOL', 'Toledo', 'Rockets', '15397f', 'f6b800', 2.0),
    T(251, 'TEX', 'Texas', 'Longhorns', 'bf5700', 'ffffff', 13.0, rank=22),
    T(2241, 'GWEB', 'Gardner-Webb', "Runnin' Bulldogs", 'bf2e1a', '000000', -9.0),
    T(57, 'FLA', 'Florida', 'Gators', '0021a5', 'fa4616', 21.5, rank=1),
    T(294, 'JAX', 'Jacksonville', 'Dolphins', '004f40', 'ffffff', -4.0),
    T(2, 'AUB', 'Auburn', 'Tigers', '0c2340', 'f26522', 16.0, rank=10),
    T(2390, 'MIA', 'Miami', 'Hurricanes', 'f47321', '005030', 6.0),
    T(183, 'SYR', 'Syracuse', 'Orange', 'f76900', '000e54', 12.6),
    T(52, 'FSU', 'Florida State', 'Seminoles', '782f40', 'ceb888', 9.0),
]}
NCAAF = {t['abbr']: t for t in [
    T(194, 'OSU', 'Ohio State', 'Buckeyes', 'bb0000', '666666', 28.7, rank=2, leaders=[('passingLeader', 'Julian Sayin', 'QB'), ('rushingLeader', 'Bo Jackson', 'RB')]),
    T(2483, 'ORE', 'Oregon', 'Ducks', '154733', 'fee123', 22.1, rank=5),
    T(61, 'UGA', 'Georgia', 'Bulldogs', 'ba0c2f', '000000', 24.0, rank=4),
    T(145, 'MISS', 'Ole Miss', 'Rebels', '14213d', 'ce1126', 18.5, rank=9),
    T(251, 'TEX', 'Texas', 'Longhorns', 'bf5700', 'ffffff', 21.0, rank=7),
    T(142, 'MIZ', 'Missouri', 'Tigers', 'f1b82d', '000000', 12.5, rank=18),
    T(245, 'TA&M', 'Texas A&M', 'Aggies', '500000', 'ffffff', 17.0, rank=11),
    T(2579, 'SC', 'South Carolina', 'Gamecocks', '73000a', '000000', 10.0),
    T(201, 'OU', 'Oklahoma', 'Sooners', '841617', 'fdf9d8', 13.0),
    T(57, 'FLA', 'Florida', 'Gators', '0021a5', 'fa4616', 9.0),
    T(333, 'ALA', 'Alabama', 'Crimson Tide', '9e1b32', 'ffffff', 22.5, rank=6),
    T(99, 'LSU', 'LSU', 'Tigers', '461d7c', 'fdd023', 16.5, rank=14),
    T(87, 'ND', 'Notre Dame', 'Fighting Irish', '0c2340', 'c99700', 23.5),
    T(2426, 'NAVY', 'Navy', 'Midshipmen', '00205b', 'b5a167', 6.0, leaders=[('passingLeader', 'Blake Horvath', 'QB')]),
    T(2649, 'TOL', 'Toledo', 'Rockets', '15397f', 'f6b800', 1.5),
    T(195, 'OHIO', 'Ohio', 'Bobcats', '00694e', 'ffffff', 5.2),
]}
LEAGUE = {
    'nfl': dict(teams=NFL, path='football/nfl', odds='americanfootball_nfl', hfa=1.6, lg=22.5, scale=1.0),
    'nba': dict(teams=NBA, path='basketball/nba', odds='basketball_nba', hfa=2.2, lg=114.5, scale=1.0),
    'nhl': dict(teams=NHL, path='hockey/nhl', odds='icehockey_nhl', hfa=0.17, lg=3.05, scale=1.0),
    'ncaab': dict(teams=NCAAB, path='basketball/mens-college-basketball', odds='basketball_ncaab', hfa=3.2, lg=72.0, scale=1.0),
    'ncaaf': dict(teams=NCAAF, path='football/college-football', odds='americanfootball_ncaaf', hfa=2.6, lg=28.0, scale=1.0),
}
PATH2LG = {v['path']: k for k, v in LEAGUE.items()}
ODDS2LG = {v['odds']: k for k, v in LEAGUE.items()}

# ------------------------------------------------------------------ schedule
def at(day_off, hh, mm):
    d = TODAY + timedelta(days=day_off)
    return datetime.combine(d, time(hh, mm), CT)

GAMES = []  # dicts
_id = [401990000]
def game(lg, away, home, when, state='pre', venue='', city='', indoor=None, neutral=False, bc='', score=None, detail='', offset=0.0, tot_off=0.0, wx=None, swap_odds=False, odds_name=None):
    _id[0] += 1
    GAMES.append(dict(id=str(_id[0]), lg=lg, away=away, home=home, when=when, state=state, venue=venue, city=city,
                      indoor=indoor, neutral=neutral, bc=bc, score=score, detail=detail, offset=offset, tot_off=tot_off,
                      wx=wx, swap=swap_odds, odds_name=odds_name or {}))

# NFL: tomorrow night, a full Sunday at +4, Monday night at +5
game('nfl', 'DEN', 'CHI', at(1, 19, 15), venue='Soldier Field', city='Chicago, IL', indoor=False, bc='Prime Video', offset=-1.5, wx=dict(temperature=38, highTemperature=40, lowTemperature=36, gust=24, precipitation=70, conditionId='18'))
game('nfl', 'CIN', 'ATL', at(4, 8, 30), venue='Santiago Bernabéu', city='Madrid', indoor=True, neutral=True, bc='NFL Network', offset=0.5, swap_odds=True)
game('nfl', 'NYJ', 'KC', at(4, 12, 0), venue='GEHA Field at Arrowhead Stadium', city='Kansas City, MO', indoor=False, bc='CBS', offset=-3.0, tot_off=-3.5, wx=dict(temperature=44, highTemperature=46, lowTemperature=41, gust=12, precipitation=10, conditionId='4'))
game('nfl', 'DAL', 'IND', at(4, 12, 0), venue='Lucas Oil Stadium', city='Indianapolis, IN', indoor=True, bc='FOX', offset=1.0)
game('nfl', 'DET', 'MIA', at(4, 12, 0), venue='Hard Rock Stadium', city='Miami Gardens, FL', indoor=False, bc='FOX', offset=0.0, wx=dict(temperature=81, highTemperature=83, lowTemperature=78, gust=9, precipitation=20, conditionId='3'))
game('nfl', 'NYG', 'PHI', at(4, 12, 0), venue='Lincoln Financial Field', city='Philadelphia, PA', indoor=False, bc='CBS', offset=2.5, wx=dict(temperature=29, highTemperature=33, lowTemperature=27, gust=16, precipitation=60, conditionId='22'))
game('nfl', 'LAR', 'WSH', at(4, 15, 25), venue='Northwest Stadium', city='Landover, MD', indoor=False, bc='FOX', offset=0.0, wx=dict(temperature=52, highTemperature=55, lowTemperature=49, gust=11, precipitation=0, conditionId='1'))
game('nfl', 'CAR', 'GB', at(5, 19, 15), venue='Lambeau Field', city='Green Bay, WI', indoor=False, bc='ESPN', offset=-2.0, wx=dict(temperature=33, highTemperature=36, lowTemperature=30, gust=14, precipitation=15, conditionId='7'))

# NBA: today (one final, one live, two tonight) + tomorrow
game('nba', 'MIA', 'BOS', max(NOW - timedelta(hours=3), at(0, 0, 5)), state='post', venue='TD Garden', city='Boston, MA', indoor=True, score=(108, 115), detail='Final')
game('nba', 'ORL', 'PHX', max(NOW - timedelta(hours=1), at(0, 0, 10)), state='in', venue='PHX Arena', city='Phoenix, AZ', indoor=True, bc='NBA TV', score=(61, 58), detail='3rd 7:42')
game('nba', 'NY', 'CHI', at(0, 19, 0), venue='United Center', city='Chicago, IL', indoor=True, bc='ESPN', offset=2.5)
game('nba', 'LAC', 'LAL', at(0, 21, 30), venue='Crypto.com Arena', city='Los Angeles, CA', indoor=True, bc='TNT', offset=-1.0, odds_name={'LAC': 'Los Angeles Clippers'})
game('nba', 'OKC', 'DEN', at(1, 20, 0), venue='Ball Arena', city='Denver, CO', indoor=True, bc='ESPN', offset=3.0)
game('nba', 'GS', 'MIL', at(1, 19, 0), venue='Fiserv Forum', city='Milwaukee, WI', indoor=True, offset=0.0)

# NHL: today + tomorrow
game('nhl', 'UTA', 'MTL', at(0, 18, 0), venue='Bell Centre', city='Montréal, QC', indoor=True, bc='ESPN+', offset=0.0, odds_name={'MTL': 'Montréal Canadiens'})
game('nhl', 'BOS', 'TOR', at(0, 18, 0), venue='Scotiabank Arena', city='Toronto, ON', indoor=True, offset=0.15,
     bc=[('home', 'Sportsnet Ontario'), ('away', 'NESN'), ('national', 'ESPN+'), ('national', 'NHL Network'), ('home', 'The Spot - MTN')])
game('nhl', 'COL', 'EDM', at(1, 20, 0), venue='Rogers Place', city='Edmonton, AB', indoor=True, bc='TNT', offset=-0.1, tot_off=0.5)
game('nhl', 'NYR', 'CAR', at(1, 18, 0), venue='Lenovo Center', city='Raleigh, NC', indoor=True, offset=0.0)
game('nhl', 'DAL', 'VGK', at(1, 21, 0), venue='T-Mobile Arena', city='Las Vegas, NV', indoor=True, offset=0.2)

# NCAAB: today + tomorrow (ranked + unranked)
game('ncaab', 'CCU', 'DUKE', at(0, 18, 0), venue='Cameron Indoor Stadium', city='Durham, NC', indoor=True, bc='ACCN', offset=2.0)
game('ncaab', 'WOF', 'TENN', at(0, 18, 0), venue='Food City Center', city='Knoxville, TN', indoor=True, bc='SECN+', offset=-1.5)
game('ncaab', 'UK', 'KU', at(0, 20, 30), venue='United Center', city='Chicago, IL', indoor=True, neutral=True, bc='ESPN', offset=1.0)
game('ncaab', 'GONZ', 'CONN', at(1, 18, 30), venue='XL Center', city='Hartford, CT', indoor=True, bc='FOX', offset=-2.0)
game('ncaab', 'PUR', 'HOU', at(1, 20, 0), venue='Fertitta Center', city='Houston, TX', indoor=True, bc='ESPN2', offset=0.5)
game('ncaab', 'TOL', 'MSU', at(1, 18, 0), venue='Breslin Center', city='East Lansing, MI', indoor=True, bc='BTN', offset=0.0)
game('ncaab', 'GWEB', 'TEX', at(1, 19, 0), venue='Moody Center', city='Austin, TX', indoor=True, bc='SECN+', offset=1.5)
game('ncaab', 'JAX', 'FLA', at(1, 18, 0), venue='Exactech Arena', city='Gainesville, FL', indoor=True, bc='SECN+', offset=0.0)
game('ncaab', 'MIA', 'AUB', at(0, 19, 30), venue='Neville Arena', city='Auburn, AL', indoor=True, bc='SECN', offset=-1.0)

# NCAAF: Thursday night + a Saturday slate at +3
game('ncaaf', 'OHIO', 'TOL', at(1, 11, 0), venue='Glass Bowl', city='Toledo, OH', indoor=False, bc='ESPN', offset=2.0, wx=dict(temperature=41, highTemperature=43, lowTemperature=39, gust=21, precipitation=55, conditionId='12'))
game('ncaaf', 'ORE', 'OSU', at(3, 11, 0), venue='Ohio Stadium', city='Columbus, OH', indoor=False, bc='FOX', offset=-2.0, wx=dict(temperature=55, highTemperature=55, lowTemperature=55, gust=12, precipitation=0, conditionId='4'))
game('ncaaf', 'UGA', 'MISS', at(3, 14, 30), venue='Vaught-Hemingway Stadium', city='Oxford, MS', indoor=False, bc='CBS', offset=1.5, wx=dict(temperature=66, highTemperature=68, lowTemperature=60, gust=8, precipitation=10, conditionId='2'))
game('ncaaf', 'TEX', 'MIZ', at(3, 11, 0), venue='Faurot Field', city='Columbia, MO', indoor=False, bc='ABC', offset=-1.0, wx=dict(temperature=50, highTemperature=52, lowTemperature=47, gust=17, precipitation=30, conditionId='6'))
game('ncaaf', 'TA&M', 'SC', at(3, 18, 0), venue='Williams-Brice Stadium', city='Columbia, SC', indoor=False, bc='ESPN', offset=0.5, wx=dict(temperature=61, highTemperature=64, lowTemperature=57, gust=6, precipitation=0, conditionId='33'))
game('ncaaf', 'OU', 'FLA', at(3, 15, 0), venue='Ben Hill Griffin Stadium', city='Gainesville, FL', indoor=False, bc='SECN', offset=0.0, wx=dict(temperature=74, highTemperature=77, lowTemperature=70, gust=10, precipitation=40, conditionId='14'))
game('ncaaf', 'ALA', 'LSU', at(3, 18, 30), venue='Tiger Stadium', city='Baton Rouge, LA', indoor=False, bc='ABC', offset=2.0, wx=dict(temperature=70, highTemperature=72, lowTemperature=66, gust=7, precipitation=10, conditionId='35'))
game('ncaaf', 'NAVY', 'ND', at(3, 14, 30), venue='Notre Dame Stadium', city='Notre Dame, IN', indoor=False, bc='NBC', offset=-1.5, wx=dict(temperature=43, highTemperature=45, lowTemperature=40, gust=19, precipitation=35, conditionId='7'))

game('ncaab', 'SYR', 'FSU', at(1, 17, 0), venue='Donald L. Tucker Center', city='Tallahassee, FL', indoor=True, bc='ACC Network', offset=0.0)  # 6.4: nobody ranked, but both in our top 75
next(g for g in GAMES if g['lg'] == 'ncaaf' and g['away'] == 'NAVY')['bowl'] = True  # 6.3: a bowl, with Covers' bowl list

# ------------------------------------------------------------------ derived numbers
def margin_of(g):
    L = LEAGUE[g['lg']]
    a, h = L['teams'][g['away']], L['teams'][g['home']]
    return (h['s'] - a['s']) + (0 if g['neutral'] else L['hfa'])


def total_of(g):
    L = LEAGUE[g['lg']]
    base = {'nfl': 44.5, 'nba': 228.5, 'nhl': 6.1, 'ncaab': 146.0, 'ncaaf': 52.5}[g['lg']]
    a, h = L['teams'][g['away']], L['teams'][g['home']]
    return base + (a['s'] + h['s']) * {'nfl': 0.4, 'nba': 0.3, 'nhl': 0.8, 'ncaab': 0.25, 'ncaaf': 0.15}[g['lg']]


def iso(dt):
    return dt.astimezone(UTC).strftime('%Y-%m-%dT%H:%MZ')


def team_obj(t, lg):
    return {'id': t['id'], 'uid': f"s:x~t:{t['id']}", 'abbreviation': t['abbr'], 'displayName': t['display'], 'shortDisplayName': t['short'],
            'name': t['name'], 'location': t['location'], 'color': t['color'], 'alternateColor': t['alt'], 'logo': logo(t['abbr'], t['color'])}


def records(t, lg):
    gp = {'nfl': 8, 'nba': 6, 'nhl': 15, 'ncaab': 1, 'ncaaf': 9}[lg]
    if lg == 'nhl':
        w = max(2, min(12, round(gp * (0.5 + t['s'] * 0.4))))
        otl = 2
        l = max(0, gp - w - otl)
        return f'{w}-{l}-{otl}'
    if lg == 'ncaab':
        return '1-0' if t['s'] > 0 else '0-1'
    scale = {'nfl': 0.06, 'nba': 0.05, 'ncaaf': 0.025}[lg]
    w = max(0, min(gp, round(gp * (0.5 + t['s'] * scale))))
    return f'{w}-{gp - w}'


def american(p):
    p = min(0.97, max(0.03, p))
    return -round(100 * p / (1 - p)) if p >= 0.5 else round(100 * (1 - p) / p)


def dk_odds(g):
    """DraftKings' numbers the way ESPN carries them: "open" and "close" (the current line before the
    game). Even ids keep the opening spread and price; every third id's total has dropped 1.5."""
    lg = g['lg']
    m = margin_of(g) + g['offset']
    hockey = lg == 'nhl'
    sp = (-1.5 if m > 0 else 1.5) if hockey else -round(m * 2) / 2
    quiet = int(g['id']) % 2 == 0
    sp_open = sp if (quiet or hockey) else sp + (0.5 if sp <= 0 else -0.5)
    tot = round((total_of(g) + g['tot_off']) * 2) / 2
    tot_open = tot + (1.5 if int(g['id']) % 3 == 0 else 0)
    sigma = {'nfl': 13.0, 'ncaaf': 15.5, 'nba': 12.0, 'ncaab': 10.5, 'nhl': 2.4}[lg]
    ph = 0.5 * (1 + math.erf(m / sigma / math.sqrt(2)))
    mh, ma = american(ph + 0.02), american(1 - ph + 0.02)
    mh_o, ma_o = (mh, ma) if quiet else (american(ph - 0.01 + 0.02), american(1 - ph + 0.01 + 0.02))
    s = lambda x: ('+' if x > 0 else '') + (str(x).rstrip('0').rstrip('.') if isinstance(x, float) else str(x))
    return {'provider': {'id': '100', 'name': 'DraftKings', 'displayName': 'DraftKings'}, 'details': f"{g['home']} {s(sp)}", 'spread': sp, 'overUnder': tot,
            'pointSpread': {'home': {'open': {'line': s(sp_open), 'odds': '-110'}, 'close': {'line': s(sp), 'odds': '-108'}},
                            'away': {'open': {'line': s(-sp_open), 'odds': '-110'}, 'close': {'line': s(-sp), 'odds': '-112'}}},
            'total': {'over': {'open': {'line': f'o{tot_open}', 'odds': '-110'}, 'close': {'line': f'o{tot}', 'odds': '-110'}},
                      'under': {'open': {'line': f'u{tot_open}', 'odds': '-110'}, 'close': {'line': f'u{tot}', 'odds': '-110'}}},
            'moneyline': {'home': {'open': {'odds': s(mh_o)}, 'close': {'odds': s(mh)}}, 'away': {'open': {'odds': s(ma_o)}, 'close': {'odds': s(ma)}}}}


VENUE_ID = {'Glass Bowl': '3739', 'Ohio Stadium': '3861'}  # ESPN's ids: the college wind forecast goes by them (6.1)


def event_json(g):
    L = LEAGUE[g['lg']]
    a, h = L['teams'][g['away']], L['teams'][g['home']]
    comp = lambda t, side, sc: {
        'id': t['id'], 'homeAway': side, 'score': str(sc if sc is not None else 0), 'team': team_obj(t, g['lg']),
        'records': [{'name': 'overall', 'abbreviation': 'Game', 'type': 'total', 'summary': records(t, g['lg'])}],
        'curatedRank': {'current': t['rank'] or 99},
        'leaders': [{'name': L[0], 'displayName': re.sub(r'(?<!^)([A-Z])', r' \1', L[0]).title(), 'leaders': [{'displayValue': L[3] if len(L) > 3 else '', 'athlete': {'id': '1', 'displayName': L[1], 'position': {'abbreviation': L[2]}}}]} for L in t['leaders']],  # 5.4: (category, name, position[, season numbers])
    }
    sc = g['score'] or (None, None)
    st = {'pre': ('pre', False, 'Scheduled', g['when'].strftime('%-m/%-d - %-I:%M %p CT')), 'in': ('in', False, 'In Progress', g['detail']), 'post': ('post', True, 'Final', 'Final')}[g['state']]
    ev = {
        'id': g['id'], 'date': iso(g['when']), 'name': f"{a['display']} at {h['display']}",
        'status': {'type': {'state': st[0], 'completed': st[1], 'description': st[2], 'detail': st[3], 'shortDetail': st[3]}},
        'competitions': [{
            'id': g['id'], 'neutralSite': g['neutral'],
            'venue': {'id': VENUE_ID.get(g['venue'], '0'), 'fullName': g['venue'], 'address': {'city': g['city'].split(',')[0], 'state': (g['city'].split(', ') + [''])[1]}, **({'indoor': g['indoor']} if g['indoor'] is not None else {})},
            'broadcasts': ([{'market': m, 'names': [n]} for m, n in g['bc']] if isinstance(g['bc'], list) else [{'market': 'national', 'names': [g['bc']]}]) if g['bc'] else [],
            'competitors': [comp(h, 'home', sc[1]), comp(a, 'away', sc[0])],
            **({'odds': [dk_odds(g)]} if g['state'] in ('pre', 'post') else {}),
        }],
    }
    if g.get('bowl'):
        ev['season'] = {'year': TODAY.year, 'type': 3}
    if g['wx'] and (g['when'] - NOW).total_seconds() < 30 * 3600:  # scoreboard weather only close to kickoff
        ev['weather'] = {'displayValue': 'Rain', 'temperature': g['wx']['temperature'], 'highTemperature': g['wx']['highTemperature'], 'conditionId': g['wx']['conditionId']}
    return ev


NFL_WEEK = 14  # the mock's current NFL week


def scoreboard(lg, date_str):
    if not date_str and lg == 'nfl':  # ESPN's default board: this week, with its number
        evs = [event_json(g) for g in GAMES if g['lg'] == lg]
        return {'leagues': [{'name': lg}], 'season': {'year': TODAY.year if TODAY.month >= 6 else TODAY.year - 1, 'type': 2}, 'week': {'number': NFL_WEEK}, 'events': evs}
    evs = [event_json(g) for g in GAMES if g['lg'] == lg and g['when'].strftime('%Y%m%d') == date_str]
    if lg == 'nba' and date_str:
        evs += [event_json(g) for g in nba_day(datetime.strptime(date_str, '%Y%m%d').date())]
    return {'leagues': [{'name': lg}], 'events': evs}


# 6.0: an NBA season so far (final scores), and Sleeper's player lines for the same games. A team's
# players add up to half its strength; the best one (Coby White in Chicago, who's out tonight) is well
# above the rest.
NBA_START = max(datetime(TODAY.year if TODAY.month >= 10 else TODAY.year - 1, 10, 21).date(), TODAY - timedelta(days=60))
SLP_NBA = {'NY': 'NYK', 'GS': 'GSW'}
NBA_MIN = [34, 32, 30, 28, 26, 24, 22, 22, 22]


def nba_day(day):
    n = (day - NBA_START).days
    if n < 0 or n % 2 or day >= TODAY:
        return []
    rnd = random.Random(day.toordinal())
    order = sorted(NBA)
    rnd.shuffle(order)
    out = []
    for i in range(0, len(order), 2):
        a, h = order[i], order[i + 1]
        m = NBA[h]['s'] - NBA[a]['s'] + 2.2 + rnd.gauss(0, 9)
        hs, as_ = round(114 + m / 2), round(114 - m / 2)
        if hs == as_:
            hs += 1
        out.append(dict(id=str(403000000 + day.toordinal() % 100000 * 10 + i // 2), lg='nba', away=a, home=h, when=datetime.combine(day, time(19, 0), CT), state='post', venue='', city='X, Y', indoor=True,
                        neutral=False, bc='', score=(as_, hs), detail='Final', offset=0.0, tot_off=0.0, wx=None, swap=False, odds_name={}))
    return out


def sleeper_nba_week(wk):
    mon = NBA_START - timedelta(days=NBA_START.weekday()) + timedelta(days=7 * (wk - 1))
    named = {(team, 0): f'nba{i}' for i, (nm, team, *_) in enumerate(SLEEPER['nba'])}
    rows = []
    for d in range(7):
        for g in nba_day(mon + timedelta(days=d)):
            for side, opp in ((g['away'], g['home']), (g['home'], g['away'])):
                code, rate = SLP_NBA.get(side, side), 0.36 + NBA[side]['s'] / 144
                for i, mins in enumerate(NBA_MIN):
                    r = rate + (0.24 if i == 0 else -0.24 * 34 / (240 - 34))  # the best player carries more
                    rows.append({'player_id': named.get((code, i), f'{code}{i}'), 'team': code, 'opponent': SLP_NBA.get(opp, opp), 'date': g['when'].strftime('%Y-%m-%d'), 'game_id': g['id'],
                                 'stats': {'sp': mins * 60, 'pts': round(r * mins, 2)}, 'player': {'first_name': code, 'last_name': f'Player {i}', 'position': 'G', 'team': code}})
                rows.append({'player_id': code, 'team': code, 'date': g['when'].strftime('%Y-%m-%d'), 'stats': {'sp': 14400, 'pts': 114}, 'player': {'first_name': code, 'last_name': 'Team', 'position': 'TEAM', 'team': code}})
    return rows


def sleeper_qb_week(wk):
    """Each NFL team's quarterback in a finished week: its listed passer, by team strength. Kirk Cousins
    started weeks 5 and 6 for Atlanta, so he's next now that Michael Penix Jr. is out."""
    if wk >= NFL_WEEK:
        return []
    rows = []
    for t in NFL.values():
        nm = next(l[1] for l in t['leaders'] if l[0] == 'passingLeader')
        if t['abbr'] == 'ATL' and wk in (5, 6):
            nm = 'Kirk Cousins'
        first, last = nm.split(' ', 1)
        cous = nm == 'Kirk Cousins'
        rows.append({'player_id': 'q' + t['abbr'], 'team': NFL_SLP.get(t['abbr'], t['abbr']), 'week': wk, 'stats': {'pass_att': 34, 'pass_yd': 170 if cous else round(225 + 12 * t['s']), 'pass_td': 0 if cous else 2, 'pass_int': 2 if cous else 1, 'pass_sack': 2, 'pass_sack_yds': 13, 'rush_att': 4, 'rush_yd': 18, 'rush_td': 0, 'fum_lost': 0},
                     'player': {'first_name': first, 'last_name': last, 'position': 'QB', 'team': t['abbr']}})
    return rows


NFL_SLP = {'WSH': 'WAS'}


def nfl_week(week, seasontype):
    """A finished NFL week (weeks before NFL_WEEK): every mock team plays, scores from team strength."""
    if seasontype != '2' or week >= NFL_WEEK:
        return {'leagues': [{'name': 'nfl'}], 'week': {'number': week}, 'events': [e for e in scoreboard('nfl', '')['events']] if week == NFL_WEEK else []}
    rnd = random.Random(1000 + week)
    abbrs = sorted(NFL)
    rnd.shuffle(abbrs)
    evs = []
    for i in range(0, len(abbrs) - 1, 2):
        a, h = abbrs[i], abbrs[i + 1]
        m = NFL[h]['s'] - NFL[a]['s'] + 1.6 + rnd.gauss(0, 10)
        tot = 44 + rnd.gauss(0, 8)
        hs, as_ = max(0, round((tot + m) / 2)), max(0, round((tot - m) / 2))
        g = dict(id=str(402000000 + week * 100 + i), lg='nfl', away=a, home=h, when=NOW - timedelta(days=7 * (NFL_WEEK - week)), state='post', venue='', city='X, Y',
                 indoor=None, neutral=False, bc='', score=(as_, hs), detail='Final', offset=0.0, tot_off=0.0, wx=None, swap=False, odds_name={})
        evs.append(event_json(g))
    return {'leagues': [{'name': 'nfl'}], 'week': {'number': week}, 'events': evs}


def super_sked(season):
    """Torvik's season game file: every game's date, teams, possessions and points (indexes as in the
    real file). The mock's college teams plus filler teams, so everyone has a full schedule."""
    rnd = random.Random(season)
    names = [({'DUKE': 'Duke', 'TENN': 'Tennessee'}.get(t['abbr'], t['location']), t['s']) for t in NCAAB.values()]
    names += [(f'Torvik Filler {i}', -4.0 + (i % 9)) for i in range(120)]
    cur = season == (TODAY.year + 1 if TODAY.month >= 8 else TODAY.year)
    start = datetime(season - 1, 11, 3, tzinfo=CT)
    days = max(1, (NOW - start).days) if cur else 130
    rows = []
    for d in range(days):
        day = start + timedelta(days=d)
        if d % 3:
            continue
        order = names[:]
        rnd.shuffle(order)
        for i in range(0, len(order) - 1, 2):
            (a, sa), (h, sh) = order[i], order[i + 1]
            neutral = rnd.random() < 0.15
            poss = 68 + rnd.gauss(0, 4)
            m = sh - sa + (0 if neutral else 3.2) + rnd.gauss(0, 10)
            tot = 142 + rnd.gauss(0, 14)
            p1, p2 = max(30, round((tot - m) / 2)), max(30, round((tot + m) / 2))
            r = [0] * 30
            r[1] = f'{day.month}/{day.day}/{str(day.year)[2:]}'
            r[3] = f"{a} {'vs.' if neutral else 'at'} {h}"
            r[8], r[14], r[25], r[27], r[28] = a, h, round(poss, 2), p1, p2
            rows.append(r)
    return rows


def standings(lg, season):
    L = LEAGUE[lg]
    prev = season is not None
    gp = {'nfl': 17 if prev else 8, 'nba': 82 if prev else 6, 'nhl': 82 if prev else 15}[lg]
    lgavg = L['lg']
    entries = []
    for t in L['teams'].values():
        s = t['s'] * (0.8 if prev else 1.0)
        rnd = random.Random(int(t['id']) + (1 if prev else 0))
        off = lgavg + s * 0.55 + rnd.uniform(-0.6, 0.6) * (lgavg * 0.02)
        de = lgavg - s * 0.45 + rnd.uniform(-0.6, 0.6) * (lgavg * 0.02)
        stats = [{'name': 'pointsFor', 'value': round(off * gp)}, {'name': 'pointsAgainst', 'value': round(de * gp)}]
        if lg == 'nhl':
            w = round(gp * 0.5 + s * 10)
            stats += [{'name': 'gamesPlayed', 'value': gp}, {'name': 'wins', 'value': w}, {'name': 'losses', 'value': gp - w - 3}, {'name': 'otLosses', 'value': 3}, {'name': 'overall', 'displayValue': f'{w}-{gp - w - 3}-3'}]
        else:
            w = max(0, min(gp, round(gp * (0.5 + s * 0.05))))
            stats += [{'name': 'wins', 'value': w}, {'name': 'losses', 'value': gp - w}]
            if lg == 'nfl':
                stats.append({'name': 'ties', 'value': 0})
            if lg == 'nba':
                stats += [{'name': 'avgPointsFor', 'value': off}, {'name': 'avgPointsAgainst', 'value': de}]
        entries.append({'team': {'id': t['id'], 'displayName': t['display'], 'abbreviation': t['abbr']}, 'stats': stats})
    half = len(entries) // 2
    return {'name': lg, 'season': season or 2026, 'children': [{'name': 'Conf A', 'standings': {'entries': entries[:half]}}, {'name': 'Conf B', 'standings': {'entries': entries[half:]}}]}


def teamstats(page):
    # Possessions = FGA - ORB + TOV + 0.475*FTA; DUKE plays fast (~76), TENN slow (~64), others in between.
    teams = []
    if page == 1:
        for t in NCAAB.values():
            tempo = {'DUKE': 76.0, 'TENN': 64.0}.get(t['abbr'], 66 + (int(t['id']) % 9))
            fga, orb, fta = 60.0, 10.0, 20.0
            tov = tempo - (fga - orb + 0.475 * fta)
            vals = [fga, orb, tov, fta]
            teams.append({'team': {'id': str(t['id']), 'abbreviation': t['abbr'], 'displayName': t['display'], 'name': t['name'], 'nickname': t['location'], 'shortDisplayName': t['short']},
                          'categories': [{'name': 'general', 'displayName': 'Own General', 'values': [5]},
                                         {'name': 'general', 'displayName': 'Opponent General', 'values': [5]},
                                         {'name': 'offensive', 'displayName': 'Own Offensive', 'values': vals},
                                         {'name': 'offensive', 'displayName': 'Opponent Offensive', 'values': vals}]})
        for i in range(60):  # filler teams so the feed looks like a real league
            tempo = 66 + (i % 9)
            vals = [60.0, 10.0, tempo - (60 - 10 + 9.5), 20.0]
            teams.append({'team': {'id': str(900000 + i), 'abbreviation': f'F{i}', 'displayName': f'Filler {i}'},
                          'categories': [{'name': 'general', 'displayName': 'Own General', 'values': [4]},
                                         {'name': 'offensive', 'displayName': 'Own Offensive', 'values': vals},
                                         {'name': 'offensive', 'displayName': 'Opponent Offensive', 'values': vals}]})
    return {'pagination': {'count': len(teams), 'page': page, 'pages': 1},
            'categories': [{'name': 'general', 'names': ['gamesPlayed']}, {'name': 'general', 'names': []},
                           {'name': 'offensive', 'names': ['avgFieldGoalsAttempted', 'avgOffensiveRebounds', 'avgTurnovers', 'avgFreeThrowsAttempted']},
                           {'name': 'offensive', 'names': []}],
            'teams': teams}


def powerindex(lg):
    teams = []
    names = None
    for t in LEAGUE[lg]['teams'].values():
        if lg in ('ncaaf', 'nfl'):
            vals = [t['s'], 1.0, 0.0, 8.0, 3.0]
            cats = [{'name': 'fpi', 'displayName': 'FPI', 'values': vals, 'totals': [str(v) for v in vals]}]
            names = ['fpi', 'epaoffense', 'epadefense', 'epaspecialteams', 'fpirank']
        elif lg == 'nba':  # the NBA feed has no rank-change column, so offense/defense sit one earlier
            o = round(t['s'] * 0.52, 4)
            d = round(t['s'] - o, 4)
            vals = [t['s'], 1.0, o, d, t['s'], 0.0, 0.0, 10.0, 5.0]
            cats = [{'name': 'bpi', 'displayName': 'BPI', 'values': vals, 'totals': [str(v) for v in vals]}]
            names = ['bpi', 'bpirank', 'bpioffense', 'bpidefense', 'playoffbpi', 'offtalent', 'deftalent', 'numwins', 'numlosses']
        else:
            o = round(t['s'] * 0.52, 4)
            d = round(t['s'] - o, 4)
            vals = [t['s'], 1.0, 0.0, o, d, 50.0, 20.0, 1.0, 0.0, 20.0, 11.0]
            cats = [{'name': 'bpi', 'displayName': 'BPI', 'values': vals, 'totals': [str(v) for v in vals]}]
            names = ['bpi', 'bpirank', 'bpisevendaychangerank', 'bpioffense', 'bpidefense', 'chancewinconfortie', 'sosremrank', 'wins', 'losses', 'projtotalwins', 'projtotallosses']
        teams.append({'team': {'id': t['id'], 'displayName': t['display'], 'abbreviation': t['abbr']}, 'categories': cats})
    cat = 'fpi' if lg in ('ncaaf', 'nfl') else 'bpi'
    return {'pagination': {'count': len(teams), 'limit': 1000, 'page': 1, 'pages': 1}, 'categories': [{'name': cat, 'names': names or []}], 'teams': teams}


def torvik_rows():
    # [rank, team, conf, record, adjoe, rk, adjde, rk, barthag, ... , adj tempo at index 44]
    rows = []
    def row(i, name, s, tempo):
        r = [i, name, 'X', '4-1', 106.6 + s * 0.55, i, 106.6 - s * 0.45, i, 0.5] + [0] * 35 + [tempo]
        assert len(r) == 45
        return r
    for i, t in enumerate(NCAAB.values()):
        tempo = {'DUKE': 74.0, 'TENN': 63.0}.get(t['abbr'], 65 + (int(t['id']) % 9))
        name = {'DUKE': 'Duke', 'TENN': 'Tennessee'}.get(t['abbr'], t['location'])
        rows.append(row(i + 1, name, t['s'], tempo))
    for i in range(120):  # the rest of D-I, unmatched in the mock
        rows.append(row(100 + i, f'Torvik Filler {i}', 0.0, 68.0))
    return rows


MP_CODES = {'UTA': 'UTA', 'TB': 'TBL', 'LA': 'LAK', 'NJ': 'NJD', 'SJ': 'SJS'}


def moneypuck_csv():
    head = ['team', 'season', 'name', 'team', 'position', 'situation', 'games_played', 'flurryScoreVenueAdjustedxGoalsFor', 'flurryScoreVenueAdjustedxGoalsAgainst', 'goalsFor', 'goalsAgainst']
    lines = [','.join(head)]
    teams = list(NHL.values())
    for i in range(24):
        if i < len(teams):
            t = teams[i]
            code = MP_CODES.get(t['abbr'], t['abbr'])
            s = t['s']
        else:
            code, s = f'F{i}', 0.0
        gp = 20
        xgf, xga = round(gp * (3.0 + s * 0.5), 2), round(gp * (3.0 - s * 0.5), 2)
        for sit in ('all', '5on5'):
            lines.append(','.join(str(x) for x in [code, 2026, code, code, 'Team Level', sit, gp, xgf, xga, round(xgf), round(xga)]))
    return '\n'.join(lines) + '\n'


# ------------------------------------------------------------------ other sites' models (3.0.0)
DR_SLUG = {'nfl-football-predictions': 'nfl', 'ncaa-football-predictions': 'ncaaf', 'nba-basketball-predictions': 'nba',
           'nhl-hockey-predictions': 'nhl', 'ncaa-basketball-predictions': 'ncaab'}
DR_NAMES = {('nba', 'LAC'): 'Los Angeles Clippers', ('nhl', 'MTL'): 'Montreal Canadiens'}


def dratings_html(lg, page):
    """One day of DRatings predictions, laid out like the real page: the upcoming table (projected
    points or goals), then a finished-games table with other columns. Page 1 is today."""
    day = TODAY + timedelta(days=page - 1)
    hockey = lg == 'nhl'
    unit = 'Goals' if hockey else 'Points'
    rows = []
    for g in GAMES:
        if g['lg'] != lg or g['state'] != 'pre' or g['when'].date() != day:
            continue
        L = LEAGUE[lg]
        a, h = L['teams'][g['away']], L['teams'][g['home']]
        m = margin_of(g) + (0.15 if hockey else 0.8)
        tot = total_of(g) + (0.1 if hockey else 1.0)
        hp, ap = (tot + m) / 2, (tot - m) / 2
        pa = 1 / (1 + math.exp(m / (1.1 if hockey else 6.0)))
        an, hn = DR_NAMES.get((lg, g['away']), a['display']), DR_NAMES.get((lg, g['home']), h['display'])
        when = g['when'].astimezone(UTC).strftime('%Y-%m-%dT%H:%M:%SZ')
        rows.append(f'<tr><td><time datetime="{when}">{g["when"].strftime("%I:%M %p")}</time></td>'
                    f'<td><span><a href="/teams/{a["id"]}">{an}</a><br><a href="/teams/{h["id"]}">{hn}</a></span></td>'
                    + ('<td>Goalie A<br>Goalie B</td>' if hockey else '')
                    + f'<td><span class="tc--red">{pa * 100:.1f}%</span><br><span class="tc--green">{(1 - pa) * 100:.1f}%</span></td>'
                    f'<td>+120<br>-140</td><td>+1.5<br>-1.5</td><td>{ap:.2f}<br>{hp:.2f}</td><td>{tot:.2f}</td><td>--</td></tr>')
    up = ''
    if rows:
        up = ('<h2>Upcoming Games for ' + day.strftime('%B %d, %Y') + '</h2><table class="tablesaw"><thead><tr><th>Time<span class="i"></span></th><th>Teams</th>'
              + ('<th>Goalies</th>' if hockey else '') + f'<th>Win</th><th>Best ML</th><th>Best Spread</th><th>{unit}</th><th>Total {unit}</th>'
              '<th>Bet Value<span class="tip">We use three graphics</span></th></tr></thead><tbody>' + ''.join(rows) + '</tbody></table>')
    done = ('<h2>Completed Games</h2><table><thead><tr><th>Time</th><th>Teams</th><th>Orig. Win %</th><th>Closing ML</th>'
            f'<th>Orig. Total {unit}</th><th>Final Score</th></tr></thead><tbody><tr><td><time datetime="2026-01-01T00:00:00Z">x</time></td>'
            '<td><a href="#">Old Team A</a><br><a href="#">Old Team B</a></td><td>50%<br>50%</td><td>-110<br>-110</td><td>100</td><td>1<br>2</td></tr></tbody></table>')
    return f'<html><body><div class="wrap">{up}{done}</div></body></html>'


TR_PATH = {'nfl': 'nfl', 'college-football': 'ncaaf', 'nba': 'nba', 'ncaa-basketball': 'ncaab'}
# TeamRankings' own spellings for a few schools (the page matches them back to ESPN's names).
TR_SLUG = {('ncaab', 'MSU'): 'michigan-st-spartans', ('ncaab', 'CONN'): 'connecticut-huskies', ('ncaaf', 'MISS'): 'mississippi-rebels',
           ('ncaaf', 'TA&M'): 'texas-am-aggies', ('nba', 'LAC'): 'los-angeles-clippers', ('ncaab', 'GWEB'): 'gardner-webb-runnin-bulldogs'}


def teamrankings_html(lg):
    L = LEAGUE[lg]
    scale = {'nfl': 1.0, 'nba': 1.0, 'ncaab': 1.0, 'ncaaf': 1.0}[lg]
    rows = []
    teams = list(L['teams'].values())
    for i, t in enumerate(sorted(teams, key=lambda t: -t['s'])):
        slug = TR_SLUG.get((lg, t['abbr'])) or re.sub(r'[^a-z0-9]+', '-', t['display'].lower().replace('&', '')).strip('-')
        rows.append(f'<tr><td>{i + 1}</td><td class="text-left nowrap" data-sort="{t["location"]}"><a href="/{[k for k, v in TR_PATH.items() if v == lg][0]}/team/{slug}">{t["location"]}</a> (5-2)</td>'
                    f'<td>{t["s"] * scale + 0.4:.1f}</td><td>30.1</td><td>1</td><td>2</td></tr>')
    for i in range(24):  # the rest of the league, unmatched in the mock
        rows.append(f'<tr><td>{100 + i}</td><td><a href="/x/team/filler-{i}-team">Filler {i}</a> (1-6)</td><td>-3.0</td><td>0</td><td>9</td><td>9</td></tr>')
    return ('<html><body><table class="tr-table datatable scrollable"><thead><tr><th>Rank</th><th>Team</th><th>Rating</th><th>Hi</th><th>Low</th><th>Last</th></tr></thead><tbody>'
            + ''.join(rows) + '</tbody></table></body></html>')


NFLV_CODE = {'LAR': 'LA', 'WSH': 'WAS'}


def nflverse_csv():
    """nflverse's team stats, one row per team per game: offense EPA from passing and rushing."""
    head = ['season', 'week', 'team', 'season_type', 'opponent_team', 'completions', 'attempts', 'passing_yards', 'sacks_suffered', 'passing_epa', 'carries', 'rushing_yards', 'rushing_epa']
    lines = [','.join(head)]
    teams = [(NFLV_CODE.get(t['abbr'], t['abbr']), t['s']) for t in NFL.values()] + [(f'Z{i}', 0.0) for i in range(16)]
    for wk in range(1, 9):
        order = teams[wk % len(teams):] + teams[:wk % len(teams)]
        for i in range(0, len(order) - 1, 2):
            (a, sa), (b, sb) = order[i], order[i + 1]
            for (t, st), (o, so) in (((a, sa), (b, sb)), ((b, sb), (a, sa))):
                epa = (0.01 + 0.012 * st - 0.012 * so) * 62
                lines.append(','.join(str(x) for x in [2026, wk, t, 'REG', o, 21, 33, 230, 2, round(epa * 0.6, 3), 27, 115, round(epa * 0.4, 3)]))
    return '\n'.join(lines) + '\n'


def nba_teamstats():
    """ESPN's NBA team box-score averages (offense and the opponents' offense)."""
    names = ['avgPoints', 'avgFieldGoalsMade', 'avgFieldGoalsAttempted', 'avgOffensiveRebounds', 'avgTurnovers', 'avgFreeThrowsAttempted']
    teams = []
    pool = [(t['id'], t['abbr'], t['s']) for t in NBA.values()] + [(str(800 + i), f'N{i}', 0.0) for i in range(18)]
    for tid, ab, s in pool:
        own = [114.0 + 1.2 * s, 42.0, 88.0, 11.0, 14.0, 22.0]
        opp = [114.0 - 1.2 * s, 41.0, 88.0, 11.0, 14.0, 22.0]
        teams.append({'team': {'id': str(tid), 'abbreviation': ab},
                      'categories': [{'name': 'general', 'displayName': 'Own General', 'values': [20]},
                                     {'name': 'offensive', 'displayName': 'Own Offensive', 'values': own},
                                     {'name': 'offensive', 'displayName': 'Opponent Offensive', 'values': opp}]})
    return {'categories': [{'name': 'general', 'names': ['gamesPlayed']}, {'name': 'offensive', 'names': names}], 'teams': teams}


def send_text(handler, body, ctype):
    b = body.encode()
    handler.send_response(200)
    handler.send_header('content-type', ctype)
    handler.send_header('content-length', str(len(b)))
    handler.end_headers()
    handler.wfile.write(b)


INJ = {
    'nfl': {'1': [('Michael Penix Jr.', 'QB', 'Out', 'Knee')], '20': [('Garrett Wilson', 'WR', 'Questionable', 'Ankle')], '21': [('Lane Johnson', 'OT', 'Doubtful', 'Foot')], '9': [('Romeo Doubs', 'WR', 'Out', 'Hamstring')]},
    'nba': {'4': [('Coby White', 'G', 'Out', 'Calf')], '13': [('Deandre Ayton', 'C', 'Questionable', 'Back')], '7': [('Aaron Gordon', 'F', 'Day-To-Day', 'Hamstring')]},
    'nhl': {'21': [('Auston Matthews', 'C', 'Day-To-Day', 'Upper body')], '6': [('Zach Hyman', 'RW', 'Out', 'Wrist')]},
}


def aid(name):
    """A stable ESPN-style athlete id for a mock player."""
    return str(9000000 + zlib.crc32(name.encode()) % 900000)


def injuries(lg):
    out = []
    for t in LEAGUE[lg]['teams'].values():
        items = INJ.get(lg, {}).get(t['id'], [])
        out.append({'id': t['id'], 'displayName': t['display'], 'injuries': [
            {'id': '1' + aid(nm), 'status': st, 'athlete': {'displayName': nm, 'links': [{'href': f'https://www.espn.com/{lg}/player/_/id/{aid(nm)}/x'}], 'position': {'abbreviation': pos}, 'team': {'abbreviation': t['abbr']}},
             'shortComment': f'{nm} is {st.lower()}.', 'details': {'type': ty, 'returnDate': ''}}
            for nm, pos, st, ty in items]})
    return {'timestamp': iso(NOW), 'status': 'success', 'injuries': out}


# 4.1: the numbers behind injured players (ESPN athlete stats), college rosters, Covers' college
# injury report and nflverse snap counts.
SEASON_END = TODAY.year + 1 if TODAY.month >= 8 else TODAY.year
# name -> (league, position, line). Basketball lines: GP, MIN, PTS; hockey: GP, PTS, TOI.
PLAYERS = {
    'Coby White': ('nba', 'G', (6, 34.0, 22.0)), 'Deandre Ayton': ('nba', 'C', (6, 30.0, 15.0)), 'Aaron Gordon': ('nba', 'F', (6, 28.0, 12.0)),
    'Auston Matthews': ('nhl', 'C', (15, 21, '21:10')), 'Zach Hyman': ('nhl', 'RW', (15, 12, '18:05')),
    'Caleb Foster': ('ncaab', 'G', (1, 33.0, 19.0)), 'Darryn Peterson': ('ncaab', 'G', (1, 31.0, 16.0)),
}
COVERS = {
    'ncaab': {'Duke Blue Devils': [('Caleb Foster', 'G', 'Out - Ankle ( Sun, Dec 6)')], 'Kansas Jayhawks': [('Darryn Peterson', 'G', 'Questionable - Hamstring ( Sat, Dec 5)')],
              'Coastal Carolina Chanticleers': []},
    'ncaaf': {'Ohio State Buckeyes': [('Julian Sayin', 'QB', 'Out - Shoulder ( Sun, Dec 6)'), ('Backup Lineman', 'OL', 'Questionable - Ankle ( Sun, Dec 6)')]},
}


def athlete_stats(path, ath):
    name = next((n for n in PLAYERS if aid(n) == ath), None)
    if not name:
        return None
    lg, pos, line = PLAYERS[name]
    if lg == 'nhl':
        gp, pts, toi = line
        cat = {'C': 'center', 'RW': 'right-wing', 'LW': 'left-wing', 'D': 'defense'}[pos]
        return {'categories': [{'name': cat, 'labels': ['GP', 'G', 'A', 'PTS', '+/-', 'PIM', 'SOG', 'SPCT', 'PPG', 'PPA', 'SHG', 'SHA', 'GWG', 'TOI/G', 'PROD'],
                                'statistics': [{'season': {'year': SEASON_END}, 'stats': [str(gp), str(pts // 2), str(pts - pts // 2), str(pts), '3', '4', '40', '12.0', '2', '3', '0', '0', '1', toi, '15:00']}]}]}
    gp, mn, pts = line
    fga = round(pts / 2.2, 1)
    return {'categories': [{'name': 'averages', 'labels': ['GP', 'GS', 'MIN', 'FG', 'FG%', '3PT', '3P%', 'FT', 'FT%', 'OR', 'DR', 'REB', 'AST', 'BLK', 'STL', 'PF', 'TO', 'PTS'],
                            'statistics': [{'season': {'year': SEASON_END}, 'stats': [str(gp), str(gp), str(mn), f'{round(fga * 0.48, 1)}-{fga}', '48', '1-3', '33', '4-5', '80', '1.2', '4.5', '5.7', '4.1', '0.5', '1.1', '2.2', '2.0', str(pts)]}]}]}


# 5.3: Sleeper's season stats (totals). Coby White and Zach Hyman differ from
# their ESPN lines on purpose, so the page shows which source it used; Deandre Ayton isn't in Sleeper's
# file, so his numbers still come from ESPN.
SLEEPER = {
    'nba': [('Coby White', 'CHI', 'PG', {'gp': 6, 'gs': 6, 'min': 216, 'pts': 156, 'fgm': 58.8, 'fga': 120, 'ftm': 30, 'fta': 36, 'oreb': 6, 'dreb': 24, 'ast': 30, 'stl': 6, 'blk': 3, 'pf': 12, 'to': 12}, 'Out'),
            ('Aaron Gordon', 'DEN', 'PF', {'gp': 6, 'gs': 6, 'min': 168, 'pts': 72, 'fgm': 27, 'fga': 54, 'ftm': 15, 'fta': 20, 'oreb': 9, 'dreb': 27, 'ast': 18, 'stl': 4, 'blk': 3, 'pf': 12, 'to': 8}, 'Questionable')],
    'nhl': [('Zach Hyman', 'EDM', 'RW', {'gp': 15, 'gs': 15, 'goals': 8, 'assists': 6, 'points': 14, 'minutes_on_ice': 275}, 'Out')],
    'nfl': [('sl1', 'Kirk Cousins', 'ATL', 'QB', 3, ''), ('sl2', 'Bijan Robinson', 'ATL', 'RB', 15, ''), ('sl3', 'Romeo Doubs', 'GB', 'WR', 8, 'Out'), ('sl4', 'Nobody Special', 'MIA', 'WR', 2, '')],
}


def sleeper_stats(sport):
    rows = []
    if sport == 'nfl':
        for pid, nm, team, pos, gp, inj in SLEEPER['nfl']:
            first, last = nm.split(' ', 1)
            rows.append({'player_id': pid, 'team': team, 'sport': 'nfl', 'stats': {'gp': gp}, 'player': {'first_name': first, 'last_name': last, 'position': pos, 'team': team, 'injury_status': inj or None}})
        return rows
    for i, (nm, team, pos, st, inj) in enumerate(SLEEPER.get(sport, [])):
        first, last = nm.split(' ', 1)
        rows.append({'player_id': f'{sport}{i}', 'team': team, 'sport': sport, 'stats': st, 'player': {'first_name': first, 'last_name': last, 'position': pos, 'team': team, 'injury_status': inj}})
    rows.append({'player_id': 'zero', 'team': 'BOS', 'sport': sport, 'stats': {'gp': 0}, 'player': {'first_name': 'Never', 'last_name': 'Played', 'position': 'C', 'team': 'BOS'}})
    rows.append({'player_id': 'team', 'team': 'CHI', 'sport': sport, 'stats': {'gp': 6, 'pts': 700, 'min': 1440}, 'player': {'first_name': 'Chicago', 'last_name': 'Bulls', 'position': 'TEAM', 'team': 'CHI'}})
    return rows


def roster(path, team_id):
    lg = PATH2LG.get(path)
    if lg != 'ncaab':
        return {'athletes': []}
    t = next((x for x in NCAAB.values() if x['id'] == team_id), None)
    if not t:
        return None
    names = [n for team, rows in COVERS['ncaab'].items() if team == t['display'] for n, _, _ in rows] + [f'{t["location"]} Reserve {i}' for i in range(3)]
    return {'team': {'id': team_id}, 'athletes': [{'id': aid(n), 'displayName': n, 'position': {'abbreviation': 'G'}} for n in names]}


def covers_html(lg):
    blocks = []
    for team, rows in COVERS[lg].items():
        body = ''.join(f'<tr><td><a href="/sport/x/players/1/{n.lower().replace(" ", "-")}" class="player-link">{n.split()[0][0]}. {n.split()[-1]}</a></td><td>{pos}</td><td><b>{st.split(" (")[0]}</b><br>({st.split(" (")[1]}</td><td></td></tr>' for n, pos, st in rows) \
            or '<tr><td colspan="4">No injuries to report.</td></tr>'
        school, mascot = team.rsplit(' ', 1) if ' ' in team else (team, '')
        blocks.append(f'<div class="col-xs-12 covers-CoversSeasonInjuries-blockContainer"><div class="row"><div class="covers-CoversSeasonInjuries-teamNameColumn"><span>{school}</span><span>{mascot}</span></div>'
                      f'<div class="covers-CoversSeasonInjuries-injuryCountColumn">({len(rows)})</div></div><div class="collapse in"><div class="row"><div class="col-xs-12">'
                      f'<table class="table covers-CoversSeasonInjuries-table"><thead><tr><th>Player</th><th>POS</th><th>Status</th><th></th></tr></thead><tbody>{body}</tbody></table></div></div></div></div>')
    return f'<html><body><h1>Injuries</h1>{"".join(blocks)}</body></html>'


# 6.3: Covers' bowl tracker: a heading a team ("Navy opt-outs, injuries & transfers") and a table under it.
BOWLS = {
    'Navy': [('Blake Horvath, QB', 'Injured', '700', 'Out (2,100 passing yards, 20 TDs)'), ('Some Backer, LB', 'Opt-out (NFL Draft)', '650', '90 tackles'), ('Old Hurt, CB', 'Injured', '210', "Hasn't played since Week 5 (12 tackles)"),
             ('Late Hurt, EDGE', 'Injured', '700', 'Injured in regular-season finale (30 tackles)'), ('Never Played, WR', 'Transfer portal', '0', "Hasn't played this season"), ('The Coach, OC', 'Hired by Furman (HC)', 'N/A', 'RB coach will call plays')],
    'Notre Dame': [('Half Gone, CB/RS', 'Suspended', '700', 'Suspended for first half (20 tackles)'), ('Leaving Soon, TE', 'Transfer portal', '350', '90 receiving yards')],
}


def bowls_html():
    out = []
    for team, rows in BOWLS.items():
        body = ''.join(f'<tr><td>{a}</td><td>{b}</td><td>{c}</td><td>{d}</td></tr>' for a, b, c, d in rows)
        out.append(f'<h3><b><img alt="{team}"> </b>{team} opt-outs, injuries &amp; transfers</h3><div style="overflow-x: auto"><table><thead><tr><th>Player/coach</th><th>Status</th><th>Snaps played</th><th>Notes</th></tr></thead><tbody>{body}</tbody></table></div>')
    return f'<html><body><h1>Bowl tracker</h1><h3>Some Bowl: Navy vs. Notre Dame</h3>{"".join(out)}</body></html>'


def snaps_csv():
    """nflverse snap counts: eight weeks for every mock team; the injured starters play every snap,
    except Romeo Doubs, who has sat out the last three games (his injury should count for less)."""
    head = ['game_id', 'pfr_game_id', 'season', 'game_type', 'week', 'player', 'pfr_player_id', 'position', 'team', 'opponent', 'offense_snaps', 'offense_pct', 'defense_snaps', 'defense_pct', 'st_snaps', 'st_pct']
    lines = [','.join(head)]
    starters = {('ATL', 'Michael Penix Jr.'): ('QB', 1.0, 0), ('NYJ', 'Garrett Wilson'): ('WR', 0.9, 0), ('PHI', 'Lane Johnson'): ('T', 0.98, 0), ('GB', 'Romeo Doubs'): ('WR', 0.8, 0)}
    for wk in range(1, 9):
        for t in NFL.values():
            team = NFLV_CODE.get(t['abbr'], t['abbr'])
            gid = f'2026_{wk:02d}_{team}'
            rows = [(n, pos, o, d) for (ab, n), (pos, o, d) in starters.items() if ab == t['abbr'] and not (n == 'Romeo Doubs' and wk >= 6)] + [(f'{t["abbr"]} Player {i}', 'LB', 0, 0.7) for i in range(22)]
            for n, pos, o, d in rows:
                lines.append(','.join(str(x) for x in [gid, gid, 2026, 'REG', wk, f'"{n}"', 'x', pos, team, 'OPP', round(o * 65), o, round(d * 65), d, 5, 0.2]))
    return '\n'.join(lines) + '\n'


def summary(lg, ev_id):
    g = next((x for x in GAMES if x['id'] == ev_id), None)
    if not g:
        return None
    L = LEAGUE[lg]
    a, h = L['teams'][g['away']], L['teams'][g['home']]
    out = {'boxscore': {}, 'format': {}, 'gameInfo': {'venue': {'fullName': g['venue']}}}
    if g['wx']:
        out['gameInfo']['weather'] = {**g['wx'], 'link': {'href': 'http://www.accuweather.com/'}}
    if lg != 'nhl':
        sd = {'nfl': 13.0, 'ncaaf': 15.5, 'nba': 12.0, 'ncaab': 10.5}[lg]
        p = 0.5 * (1 + math.erf(margin_of(g) / sd / math.sqrt(2)))
        out['predictor'] = {'header': 'Matchup Predictor', 'homeTeam': {'id': h['id'], 'gameProjection': f'{p * 100:.1f}', 'teamChanceLoss': f'{(1 - p) * 100:.1f}'},
                            'awayTeam': {'id': a['id'], 'gameProjection': f'{(1 - p) * 100:.1f}', 'teamChanceLoss': f'{p * 100:.1f}'}}
    lf = []
    base = {'nfl': 23, 'ncaaf': 29, 'nba': 114, 'ncaab': 72, 'nhl': 3}[lg]
    for t in (h, a):
        rnd = random.Random(int(t['id']) * 7)
        evs = []
        for i in range(5 if lg != 'ncaab' else 1):
            f = max(0, round(base + t['s'] * 0.6 + rnd.uniform(-8, 8) * (base / 25)))
            ag = max(0, round(base - t['s'] * 0.4 + rnd.uniform(-8, 8) * (base / 25)))
            if f == ag:
                f += 1
            home = i % 2 == 0
            opp = rnd.choice([x for x in L['teams'].values() if x['id'] != t['id']])
            evs.append({'id': str(500 + i), 'atVs': 'vs' if home else '@', 'gameDate': iso(NOW - timedelta(days=7 * (i + 1))),
                        'homeTeamId': t['id'] if home else opp['id'], 'awayTeamId': opp['id'] if home else t['id'],
                        'homeTeamScore': str(f if home else ag), 'awayTeamScore': str(ag if home else f),
                        'gameResult': 'W' if f > ag else 'L', 'opponent': {'id': opp['id'], 'abbreviation': opp['abbr'], 'displayName': opp['display']}})
        lf.append({'team': {'id': t['id'], 'abbreviation': t['abbr'], 'displayName': t['display']}, 'events': evs})
    out['lastFiveGames'] = lf
    if lg in INJ:
        out['injuries'] = [{'team': {'id': t['id'], 'abbreviation': t['abbr']}, 'injuries': [
            {'status': st, 'athlete': {'displayName': nm, 'position': {'abbreviation': pos}}, 'type': {'description': st}, 'details': {'type': ty}}
            for nm, pos, st, ty in INJ[lg].get(t['id'], [])]} for t in (h, a)]
    return out


BOOKS = ['DraftKings', 'FanDuel', 'BetMGM', 'Caesars', 'BetRivers', 'ESPN BET']


def ml_from_prob(p):
    p = min(0.985, max(0.015, p))
    return -round(100 * p / (1 - p) / 5) * 5 if p >= 0.5 else round(100 * (1 - p) / p / 5) * 5


def odds(lg):
    L = LEAGUE[lg]
    out = []
    sd = {'nfl': 13.0, 'ncaaf': 15.5, 'nba': 12.0, 'ncaab': 10.5, 'nhl': 2.35}[lg]
    for g in GAMES:
        if g['lg'] != lg or g['state'] == 'post':
            continue
        a, h = L['teams'][g['away']], L['teams'][g['home']]
        m = margin_of(g) + g['offset']
        tot = total_of(g) + g['tot_off']
        hn = g['odds_name'].get(g['home'], h['display'])
        an = g['odds_name'].get(g['away'], a['display'])
        books = []
        for i, bk in enumerate(BOOKS):
            r = random.Random(int(g['id']) * 31 + i)
            mm = m + r.choice([0, 0, 0, 0.5, -0.5])
            p = 0.5 * (1 + math.erf(mm / sd / math.sqrt(2)))
            vig = 0.022
            ph, pa = p + vig, (1 - p) + vig
            if lg == 'nhl':
                pt = -1.5 if mm > 0 else 1.5
                sp_h, sp_a = (r.choice([150, 160, 145, 155]) if pt < 0 else r.choice([-180, -190, -175])), (r.choice([-180, -175, -190]) if pt < 0 else r.choice([150, 155, 160]))
                tp = round((tot - 0.5) * 2) / 2
                tp = math.floor(tp) + 0.5
            else:
                pt = -round(mm * 2) / 2
                sp_h, sp_a = r.choice([-110, -108, -112, -105, -115]), r.choice([-110, -112, -108, -115, -105])
                tp = round((tot + r.choice([0, 0, 0.5, -0.5])) * 2) / 2
            book = {'key': bk.lower().replace(' ', ''), 'title': bk, 'last_update': iso(NOW), 'markets': [
                {'key': 'h2h', 'last_update': iso(NOW), 'outcomes': [{'name': hn, 'price': ml_from_prob(ph)}, {'name': an, 'price': ml_from_prob(pa)}]},
                {'key': 'spreads', 'last_update': iso(NOW), 'outcomes': [{'name': hn, 'price': sp_h, 'point': pt}, {'name': an, 'price': sp_a, 'point': -pt}]},
                {'key': 'totals', 'last_update': iso(NOW), 'outcomes': [{'name': 'Over', 'price': r.choice([-110, -108, -112]), 'point': tp}, {'name': 'Under', 'price': r.choice([-110, -112, -108]), 'point': tp}]},
            ]}
            books.append(book)
        ev = {'id': 'o' + g['id'], 'sport_key': L['odds'], 'sport_title': lg.upper(), 'commence_time': g['when'].astimezone(UTC).strftime('%Y-%m-%dT%H:%M:%SZ'),
              'home_team': hn, 'away_team': an, 'bookmakers': books}
        if g['swap']:  # neutral-site game listed the other way round
            ev['home_team'], ev['away_team'] = an, hn
            for b in books:
                for mk in b['markets']:
                    pass
        out.append(ev)
    return out


def claude_reply(body):
    try:
        req = json.loads(body)
        text = req['messages'][0]['content']
        packet = json.loads(text.split('\n', 1)[1].split('\n\nReply with only', 1)[0])
    except Exception as e:  # noqa
        packet = {}
    CALLS['claude'].append(packet)
    pick = (packet.get('pick') or {})
    m = packet.get('model') or {}
    home, away = packet.get('home', {}), packet.get('away', {})
    wp = m.get('winPct') or {}
    fav = max(wp, key=wp.get) if wp else home.get('abbr', 'HOME')
    means = pick.get('means') or f'{fav} wins'
    head = (means[0].upper() + means[1:])[:80] if pick else f'{fav} looks like the better team'
    srcs = m.get('sources') or []
    summ = (f"{fav} wins {wp.get(fav, 50)}% of the time in {m.get('name', 'the model')}, projected {m.get('projectedScore') or 'close'}. "
            f"Why: {pick.get('reason') or pick.get('pattern') or 'no reason'}.")
    # 5.4.2: like the real model, it writes a weather line for any outdoor game and runs long on one
    # "What to watch" item; the worker keeps the weather line only when the weather matters and cuts the
    # long item at the end of its first sentence.
    long_item = ('Both lines are banged up, so the team that wins up front should control this one from the start. '
                 'Watch the first two drives: if the quarterback is running for his life early, the whole plan changes for the second half.')
    out = {'headline': head, 'summary': summ,
           'factors': [long_item] + ([f"{s.get('source')}: {s.get('margin')}" for s in srcs[:2]] or [f"ESPN predictor: {packet.get('espnPredictor') or 'n/a'}"]),
           'weather': 'Wind and rain keep the scoring down.' if isinstance(packet.get('weather'), dict) else '',
           'risk': 'A late scratch on the stronger team would flip it.'}
    # 6.5.3: like Sonnet 5.6, a (hidden) thought first, then the answer as JSON in a text block
    body = json.dumps(out)
    cut = CALLS.get('claude_mode') == 'cut' and req.get('max_tokens', 0) < 8000
    return {'id': 'msg_mock', 'type': 'message', 'role': 'assistant', 'model': req.get('model') if isinstance(req, dict) else 'x',
            'content': [{'type': 'thinking', 'thinking': '', 'signature': 'mock'}] + ([] if cut else [{'type': 'text', 'text': body}]),
            'stop_reason': 'max_tokens' if cut else 'end_turn', 'usage': {'input_tokens': len(body), 'output_tokens': 300}}


def claude_refuses(req):
    """What Claude turns down with a 400: an empty balance; a forced tool call, sampling knobs or thinking turned
    off (every model since 5.5); a schema with an open object."""
    if CALLS.get('claude_mode') == 'broke':
        return 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.'
    if (req.get('tool_choice') or {}).get('type') in ('any', 'tool'):
        return 'tool_choice: forced tool use is not supported on this model.'
    if any(k in req for k in ('temperature', 'top_p', 'top_k')) or (req.get('thinking') or {}).get('type') in ('enabled', 'disabled', 'between_tools'):
        return 'not supported on this model.'
    oc = req.get('output_config')
    if oc and CALLS.get('claude_mode') == 'noshape':
        return 'output_config: not supported on this model.'
    f = (oc or {}).get('format')
    if f and (f.get('type') != 'json_schema' or f['schema'].get('additionalProperties') is not False or sorted(f['schema']['required']) != sorted(f['schema']['properties'])):
        return 'output_config.format.schema: additionalProperties must be false.'
    return None


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, obj, status=200, headers=None):
        b = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header('content-type', 'application/json')
        self.send_header('access-control-allow-origin', '*')
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.send_header('content-length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        p = u.path
        m = re.match(r'^/apis/common/v3/sports/(.+)/athletes/(\d+)/stats$', p)
        if m:
            a = athlete_stats(m.group(1), m.group(2))
            return self.send(a) if a else self.send({'error': 'nf'}, 404)
        m = re.match(r'^/apis/site/v2/sports/(.+)/teams/(\d+)/roster$', p)
        if m:
            r = roster(m.group(1), m.group(2))
            return self.send(r) if r is not None else self.send({'error': 'nf'}, 404)
        if p == '/ncaaf/bowl-game-opt-out-tracker':
            return send_text(self, bowls_html(), 'text/html; charset=utf-8')
        m = re.match(r'^/sport/(basketball/ncaab|football/ncaaf)/injuries$', p)
        if m:
            return send_text(self, covers_html('ncaab' if 'ncaab' in m.group(1) else 'ncaaf'), 'text/html; charset=utf-8')
        m = re.match(r'^/stats/(nba|nhl|nfl)/(20\d\d)$', p)  # 5.3: Sleeper
        if m:
            rows = sleeper_stats(m.group(1))
            if m.group(1) == 'nba' and int(m.group(2)) < SEASON_END - 1:  # last season's file has seconds played and no minutes
                rows = [{**r, 'stats': {**{k: v for k, v in r['stats'].items() if k != 'min'}, 'sp': r['stats'].get('min', 0) * 60}} for r in rows]
            return self.send(rows)
        m = re.match(r'^/stats/(nba|nhl|nfl)/(20\d\d)/(\d+)$', p)  # 6.0: a week of game logs
        if m:
            wk = int(m.group(3))
            CALLS.setdefault('weeks', []).append(f'{m.group(1)} {m.group(2)} {wk}')
            return self.send(sleeper_nba_week(wk) if m.group(1) == 'nba' else sleeper_qb_week(wk) if m.group(1) == 'nfl' else [])
        if re.match(r'^/snap_counts/snap_counts_20\d\d\.csv$', p):
            return send_text(self, snaps_csv(), 'text/csv')
        if p == '/api/torvik/ratings/archive':  # cbbdata: a stand-in for its Parquet file
            if q.get('key') != 'mock-cbb-key-123': return self.send({'error': 'key'}, 401)
            data = b'PAR1' + json.dumps({'year': q.get('year')}).encode() + b'PAR1'
            self.send_response(200); self.send_header('content-type', 'application/octet-stream'); self.send_header('content-length', str(len(data))); self.end_headers(); self.wfile.write(data); return
        if p == '/v1/forecast':  # Open-Meteo: windy at Soldier Field (15 mph), calm everywhere else
            d0 = datetime.strptime(q.get('start_date', '2026-01-01'), '%Y-%m-%d')
            hours = [(d0 + timedelta(hours=i)).strftime('%Y-%m-%dT%H:00') for i in range(48)]
            CALLS.setdefault('wind', []).append(f"{q.get('latitude')},{q.get('longitude')}")
            mph = 15.0 if abs(float(q.get('latitude', 0)) - 41.862) < 0.01 or q.get('latitude') == '41.66' else 5.0
            return self.send({'timezone': 'GMT', 'hourly_units': {'wind_speed_10m': 'mp/h'},
                              'hourly': {'time': hours, 'wind_speed_10m': [mph] * 48, 'wind_gusts_10m': [round(mph * 1.6, 1)] * 48}})
        m = re.match(r'^/apis/site/v2/sports/(.+)/(scoreboard|injuries|summary)$', p)
        if m:
            lg = PATH2LG.get(m.group(1))
            if not lg:
                return self.send({'error': 'nf'}, 404)
            if m.group(2) == 'scoreboard':
                if q.get('week') and lg == 'nfl':
                    return self.send(nfl_week(int(q['week']), q.get('seasontype', '2')))
                return self.send(scoreboard(lg, q.get('dates', '')))
            if m.group(2) == 'injuries':
                return self.send(injuries(lg))
            s = summary(lg, q.get('event', ''))
            return self.send(s) if s else self.send({'error': 'nf'}, 404)
        m = re.match(r'^/apis/v2/sports/(.+)/standings$', p)
        if m:
            lg = PATH2LG.get(m.group(1))
            return self.send(standings(lg, q.get('season')))
        m = re.match(r'^/apis/common/v3/sports/basketball/mens-college-basketball/statistics/byteam$', p)
        if m:
            return self.send(teamstats(int(q.get('page', '1'))))
        if p == '/apis/common/v3/sports/basketball/nba/statistics/byteam':
            return self.send(nba_teamstats())
        m = re.match(r'^/predictor/([a-z-]+)/(?:upcoming/(\d+))?$', p)
        if m and m.group(1) in DR_SLUG:
            return send_text(self, dratings_html(DR_SLUG[m.group(1)], int(m.group(2) or 1)), 'text/html; charset=utf-8')
        m = re.match(r'^/([a-z-]+)/ranking/predictive-by-other$', p)
        if m and m.group(1) in TR_PATH:
            return send_text(self, teamrankings_html(TR_PATH[m.group(1)]), 'text/html; charset=utf-8')
        if re.match(r'^/stats_team/stats_team_week_20\d\d\.csv$', p):
            return send_text(self, nflverse_csv(), 'text/csv')
        m = re.match(r'^/apis/fitt/v3/sports/(.+)/powerindex$', p)
        if m:
            return self.send(powerindex(PATH2LG.get(m.group(1))))
        if re.match(r'^/20\d\d_team_results\.json$', p):
            return self.send(torvik_rows())
        m = re.match(r'^/(20\d\d)_super_sked\.json$', p)
        if m:
            return self.send(super_sked(int(m.group(1))))
        if re.match(r'^/moneypuck/playerData/seasonSummary/20\d\d/regular/teams\.csv$', p):
            b = moneypuck_csv().encode()
            self.send_response(200)
            self.send_header('content-type', 'text/csv')
            self.send_header('content-length', str(len(b)))
            self.end_headers()
            self.wfile.write(b)
            return
        m = re.match(r'^/v4/sports/([a-z_]+)/odds/?$', p)
        if m:
            if q.get('apiKey') != 'test-odds-key':
                return self.send({'message': 'API key is invalid', 'error_code': 'INVALID_KEY'}, 401)
            CALLS['odds'] += 1
            return self.send(odds(ODDS2LG[m.group(1)]), headers={'x-requests-remaining': str(19850 - CALLS['odds'] * 3), 'x-requests-used': str(150 + CALLS['odds'] * 3), 'x-requests-last': '3'})
        if p == '/__claude':  # how Claude behaves from here on: ok, noshape, cut or broke; returns (and forgets) what it was asked
            asks = CALLS.pop('asks', []); CALLS['claude_mode'] = q.get('mode', 'ok')
            return self.send(asks)
        if p == '/__calls':
            return self.send({'claude': len(CALLS['claude']), 'odds': CALLS['odds'], 'wind': sorted(set(CALLS.get('wind', []))), 'weeks': len(set(CALLS.get('weeks', []))), 'lastPacket': CALLS['claude'][-1] if CALLS['claude'] else None})
        self.send({'error': 'not found', 'path': p}, 404)

    def do_POST(self):
        n = int(self.headers.get('content-length') or 0)
        body = self.rfile.read(n).decode()
        if self.path in ('/api/auth/register', '/api/auth/login'):  # cbbdata: one account, mock/secret
            try: b = json.loads(body or '{}')
            except Exception: b = {}
            ok = b.get('username') == 'jamesmock' and b.get('password') == 'secret123'
            if self.path.endswith('register'):
                return self.send({'message': 'created'}, 201 if b.get('email') and b.get('confirm_password') == b.get('password') else 400)
            return self.send(['mock-cbb-key-123'] if ok else {'error': 'bad'}, 200 if ok else 401)
        if self.path == '/v1/messages':
            if self.headers.get('x-api-key') != 'test-claude-key':
                return self.send({'type': 'error', 'error': {'type': 'authentication_error', 'message': 'invalid x-api-key'}}, 401)
            try: req = json.loads(body)
            except Exception: req = {}
            no = claude_refuses(req)
            CALLS.setdefault('asks', []).append({'model': req.get('model'), 'max_tokens': req.get('max_tokens'), 'oc': req.get('output_config'), 'text': req.get('messages', [{}])[0].get('content', ''), 'refused': no})
            if no: return self.send({'type': 'error', 'error': {'type': 'invalid_request_error', 'message': no}}, 400)
            return self.send(claude_reply(body))
        self.send({'error': 'nf'}, 404)


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 9911
    print(f'mock upstream on {port}; today={TODAY} games={len(GAMES)}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
