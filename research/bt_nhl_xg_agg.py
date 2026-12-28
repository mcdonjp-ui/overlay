# Adds up hockey play-by-play into one row a game for bt_nhl_xg.mjs (Dec 28, 2026). Input: sportsdataverse-data's
# nhl_pbp_lite_<season>.parquet files, saved here as pbp_<season>.parquet (the season is the year it ends in).
# Writes xg2.json: expected goals (all and at five on five), goals and shots without empty nets, the shootout
# winner, the two starting goalies, and each goalie's expected goals faced and goals allowed.
#   python3 bt_nhl_xg_agg.py        (needs pyarrow)
import pyarrow.parquet as pq, json, collections
out=[]
for s in (2023,2024,2025,2026):
    t=pq.read_table(f'pbp_{s}.parquet', columns=['game_id','season_type','game_date','home_abbr','away_abbr','event_type','event_team_abbr','xg','empty_net','strength_state','event_goalie_id','period','period_type'])
    d=t.to_pydict(); G={}
    for i in range(len(d['game_id'])):
        if d['season_type'][i]!='R': continue
        k=d['game_id'][i]; g=G.get(k)
        if g is None: g=G[k]={'s':s,'d':str(d['game_date'][i])[:10],'h':d['home_abbr'][i],'a':d['away_abbr'][i],'x':[0.,0.],'x5':[0.,0.],'g':[0,0],'gen':[0,0],'sog':[0,0],'so':[0,0],'ot':0,'gl':{}}
        ev=d['event_type'][i]
        if d['period'][i]==4: g['ot']=1
        if ev not in ('SHOT','GOAL','MISSED_SHOT'): continue
        side=0 if d['event_team_abbr'][i]==d['home_abbr'][i] else 1; goal=ev=='GOAL'
        if d['period_type'][i]=='SO' or d['period'][i]==5:
            if goal: g['so'][side]+=1
            continue
        x=d['xg'][i] or 0.; en=bool(d['empty_net'][i])
        if goal: g['g'][side]+=1
        if en:
            if goal: g['gen'][side]+=1
            continue
        g['x'][side]+=x
        if ev!='MISSED_SHOT': g['sog'][side]+=1
        if d['strength_state'][i]=='5v5': g['x5'][side]+=x
        gid=d['event_goalie_id'][i]
        if gid is not None:
            r=g['gl'].setdefault(str(gid),[1-side,0.,0,0]); r[1]+=x; r[2]+=goal; r[3]+= ev!='MISSED_SHOT'
    L=[]
    for g in sorted(G.values(), key=lambda g:g['d']):
        r=g['g'][0]-g['g'][1]; so=False
        if r==0:
            so=True; r=1 if g['so'][0]>g['so'][1] else -1 if g['so'][1]>g['so'][0] else 0
        st=[None,None]
        for gid,(sd,x,gg,n) in g['gl'].items():
            if st[sd] is None or n>st[sd][1]: st[sd]=(gid,n)
        L.append(dict(s=g['s'],date=g['d'],h=g['h'],a=g['a'],res=r,so=so,x=[round(v,3) for v in g['x']],x5=[round(v,3) for v in g['x5']],g=g['g'],ne=[g['g'][0]-g['gen'][0],g['g'][1]-g['gen'][1]],sog=g['sog'],G=[st[0] and st[0][0],st[1] and st[1][0]],gl={k:[v[0],round(v[1],3),v[2],v[3]] for k,v in g['gl'].items()}))
    out+=L; print(s,len(L),'home wins',round(sum(x['res']>0 for x in L)/len(L),3),'SO',sum(x['so'] for x in L),'undecided',sum(x['res']==0 for x in L), 'SOG',round(sum(sum(x['sog']) for x in L)/2/len(L),1))
json.dump(out,open('xg2.json','w'))
