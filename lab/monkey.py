"""Scratch: random play on a phone, looking for errors, lost saves and broken undo."""
import json, os, random, sys, time
from playwright.sync_api import sync_playwright
URL='http://127.0.0.1:8797'; SEED=int(os.environ['SIZE'].split('-')[1]); R=random.Random(SEED)
W,H=[(1280,800),(1366,650),(900,700),(820,1066),(1093,520),(390,763)][SEED%6]
IDS={'sudoku':['sudoku-06','curated-sudoku-01'],'futoshiki':['vault-futoshiki-06','sunrise-futoshiki-01'],'trail':['trail-01','interlock-trail-09'],'binary':['binary-01','sunrise-binary-16'],'nonogram':['nonogram-05','after-hours-hard-nonogram-03'],'lightup':['lightup-01','lightup-03'],'tents':['tents-01'],'aquarium':['aquarium-02','interlock-aquarium-06'],'network':['network-01','interlock-network-11'],'bridges':['bridges-01','interlock-bridges-02'],'scene':['scene-04','curated-scene-05'],'dossier':['dossier-01','stroke-dossier-parcels'],'witness':['witness-01','stroke-witness-last']}
def say(*a): print('LOW',*a,flush=True)
t0=time.time()
with sync_playwright() as pw:
    br=pw.chromium.launch();cx=br.new_context(viewport={'width':W,'height':H},is_mobile=W<800,has_touch=W<800,reduced_motion='reduce')
    cx.route(lambda u:not u.startswith(URL),lambda r:r.abort());pg=cx.new_page();pg.set_default_timeout(6000)
    last=[];pg.on('pageerror',lambda e:say('PAGEERROR',str(e)[:300],last[-6:]))
    pg.on('console',lambda m:m.type=='error' and 'net::ERR' not in m.text and 'Failed to load' not in m.text and say('CONSOLE',m.text[:200],last[-4:]))
    pg.goto(URL+'/');pg.wait_for_function('()=>Boolean(window.AlibiDiagnostics)');pg.wait_for_timeout(2500)
    cur=lambda:pg.evaluate('()=>{const c=AlibiDiagnostics.getCurrent();return c&&{id:c.puzzle.id,state:JSON.stringify(c.state),undo:c.undo.length,redo:c.redo.length,done:!!c.completedAt,moves:c.moves}}')
    fams=list(IDS.items());R.shuffle(fams);n=0
    for fam,ids in fams:
        for pid in ids:
            if time.time()-t0>420: break
            try:
                pg.evaluate('(id)=>{location.hash=`#/play/${id}@1`}',pid);pg.wait_for_function('(id)=>AlibiDiagnostics.getCurrent()?.puzzle.id===id',arg=pid);pg.wait_for_timeout(300)
                if pg.locator('dialog[open]').count(): pg.keyboard.press('Escape');pg.wait_for_timeout(150)
                start=cur()
                for k in range(70):
                    c=cur()
                    if not c or c['done']: break
                    sel=R.choices(['board','tool','key','dialogish'],[60,18,17,5])[0]
                    q={'board':'[id^="cell-"]:not([disabled]):visible,[id^="mark-"]:visible,.tb-seat:visible','tool':'.controls button:not([disabled]):visible,.board-card [data-action]:not([data-action=pause]):not([disabled]):visible,.tb-key:not([disabled]):visible','key':'.main-tools button:not([disabled]):visible,.tb-dock button:not([disabled]):visible','dialogish':'[data-action=hint]:visible,[data-tb=hint]:visible,[data-action=check]:visible'}[sel]
                    els=pg.locator(q);m=els.count()
                    if not m: continue
                    e=els.nth(R.randrange(m));last.append(f'{pid}:{sel}:'+(e.get_attribute('id') or e.get_attribute('data-action') or e.inner_text()[:12]))
                    try: e.click(timeout=1200)
                    except Exception as x: say('NOCLICK',last[-1],str(x).split('\n')[0][:80],[l.strip()[:150] for l in str(x).split('\n') if 'intercepts' in l or 'outside' in l][:1])
                    n+=1
                    if R.random()<.15: pg.keyboard.press(R.choice(['1','2','3','ArrowRight','ArrowDown','Enter',' ','x','Backspace']))
                    d=pg.locator('dialog[open]')
                    if d.count():
                        s=d.locator('summary:visible')
                        if s.count() and R.random()<.7: s.first.click();pg.wait_for_timeout(60)
                        for _ in range(R.randrange(3)):
                            b=d.locator('.hint-turn .btn:visible')
                            if b.count(): b.last.click()
                        if pg.locator('.hint-walk').count():
                            v=pg.evaluate("()=>{const r=document.querySelector('dialog[open]').getBoundingClientRect();return [r.top>=0&&r.bottom<=innerHeight+1,[...document.querySelectorAll('dialog[open] .btn')].filter(b=>b.offsetParent).every(b=>b.getBoundingClientRect().bottom<=innerHeight)]}")
                            if v!=[True,True]: say('SHEET',last[-1],v)
                        if pg.locator('dialog[open]').count(): pg.keyboard.press('Escape')
                        pg.wait_for_timeout(60)
                        if pg.locator('dialog[open]').count(): say('STUCKDIALOG',last[-1],pg.locator('dialog[open] h2').first.inner_text()); pg.keyboard.press('Escape')
                    if pg.locator('.hint-at,.hint-if').count(): pg.wait_for_timeout(80); pg.locator('.hint-at,.hint-if').count() and say('MARKSLEFT',last[-1])
                    if pg.evaluate('document.documentElement.scrollWidth>innerWidth+1'): say('WIDE',last[-1])
                    o=pg.evaluate("()=>{const f=document.querySelector('.board-card .board-scroll');if(!f)return 0;const a=f.getBoundingClientRect();return [...document.querySelectorAll('.board-card button')].filter(b=>b.offsetParent&&!f.contains(b)&&!b.closest('.paused-cover')&&getComputedStyle(b.closest('.main-tools')||b).position!=='fixed').filter(b=>{const r=b.getBoundingClientRect();return Math.min(r.right,a.right)-Math.max(r.left,a.left)>1&&Math.min(r.bottom,a.bottom)-Math.max(r.top,a.top)>1}).length}")
                    if o: say('OVERBOARD',last[-1],o)
                    if pg.locator('.paused-cover:visible button').count(): pg.locator('.paused-cover button').first.click()
                    if not pg.evaluate('location.hash').startswith('#/play'): say('LEFT',last[-1],pg.evaluate('location.hash')); break
                a=cur()
                if not a: continue
                pg.wait_for_timeout(700);pg.reload();pg.wait_for_function('()=>Boolean(window.AlibiDiagnostics)');pg.wait_for_function('(id)=>AlibiDiagnostics.getCurrent()?.puzzle.id===id',arg=pid);pg.wait_for_timeout(500);b=cur()
                if a['state']!=b['state']: say('SAVELOST',pid,last[-3:],a['state'][:200],b['state'][:200])
                if pg.locator('dialog[open]').count(): pg.keyboard.press('Escape')
                if pg.locator('.paused-cover:visible button').count(): pg.locator('.paused-cover button').first.click()
                if b['undo'] and not b['done'] and b['undo']<80:
                    for _ in range(b['undo']):
                        u=pg.locator('[data-action=undo]:not([disabled]):visible').first
                        if not u.count(): break
                        u.click()
                    z=cur()
                    x,y=json.loads(z['state']),json.loads(start['state'])
                    if x!=y: say('UNDO',pid,z['undo'],{k:(x.get(k),y.get(k)) for k in y if x.get(k)!=y.get(k)}.__str__()[:300])
                print('OK',pid,b['moves'],b['undo'],b['done'],flush=True)
            except Exception as x: say('EXC',pid,str(x)[:300].replace('\n',' '),last[-3:])
    print('OK clicks',n,flush=True);br.close()
