"""Scratch: random play in the games room and other pages, looking for errors and layout faults."""
import base64, io, os, random, time
from PIL import Image
from playwright.sync_api import sync_playwright
URL='http://127.0.0.1:8797'; SEED=int(os.environ['SIZE'].split('-')[1]); R=random.Random(SEED); W,H=[(1280,800),(1366,650),(820,1066),(1024,700)][SEED%4]
def say(*a): print('LOW',*a,flush=True)
def emit(n,pg):
    im=Image.open(io.BytesIO(pg.screenshot())).convert('RGB');b=io.BytesIO();im.save(b,'JPEG',quality=60);print(f'IMG {n}-{W} '+base64.b64encode(b.getvalue()).decode(),flush=True)
P=['salon/duel','salon/tictactoe','salon/regiongardens','salon/blockcabinet','salon/borough','salon/archive','salon/dominoes','salon/mahjong','lab','salon','club','journal','workshop','library','settings','casebooks']
t0=time.time()
with sync_playwright() as pw:
    br=pw.chromium.launch();cx=br.new_context(viewport={'width':W,'height':H},is_mobile=W<800,has_touch=W<800,reduced_motion='reduce',accept_downloads=True)
    cx.route(lambda u:not u.startswith(URL),lambda r:r.abort());pg=cx.new_page();pg.set_default_timeout(5000);last=[]
    pg.on('pageerror',lambda e:say('PAGEERROR',str(e)[:300],last[-5:]))
    pg.on('console',lambda m:m.type=='error' and 'net::ERR' not in m.text and 'Failed to load' not in m.text and say('CONSOLE',m.text[:200],last[-3:]))
    pg.goto(URL+'/');pg.wait_for_function('()=>Boolean(window.AlibiDiagnostics)');pg.wait_for_timeout(3000);n=0
    for p in P:
        if time.time()-t0>330: break
        try:
            pg.evaluate("(p)=>{location.hash='#/'+p}",p);pg.wait_for_timeout(1300);pg.evaluate("scrollTo({top:0,behavior:'instant'})");emit(p.replace('/','_')+'-a',pg)
            for k in range(40 if p.startswith('salon/') else 14):
                q='#main button:not([disabled]):visible:not([data-action=navigate]):not([data-action=open])' if p.startswith('salon/') else '#main button:not([disabled]):visible:not([data-action=navigate]):not([data-action=open]):not([data-action*=export]):not([data-action*=import]):not([data-action*=recovery])'
                els=pg.locator(q);m=els.count()
                if not m: break
                e=els.nth(R.randrange(m));last.append(p+':'+(e.get_attribute('id') or (e.get_attribute('data-action') or '')+':'+(e.get_attribute('data-cell') or e.get_attribute('data-value') or '') ))
                try: e.click(timeout=900);n+=1
                except Exception as x: say('NOCLICK',last[-1],[l.strip()[:140] for l in str(x).split('\n') if 'intercepts' in l][:1])
                pg.wait_for_timeout(40)
                if pg.locator('dialog[open]').count():
                    pg.keyboard.press('Escape');pg.wait_for_timeout(80)
                    if pg.locator('dialog[open]').count(): say('STUCKDIALOG',last[-1]);pg.locator('dialog[open] button').first.click()
                if pg.evaluate('document.documentElement.scrollWidth>innerWidth+1'): say('WIDE',last[-1])
                if p not in pg.evaluate('location.hash'): pg.evaluate("(p)=>{location.hash='#/'+p}",p);pg.wait_for_timeout(400)
            pg.evaluate("scrollTo({top:0,behavior:'instant'})");emit(p.replace('/','_')+'-b',pg);print('OK',p,flush=True)
        except Exception as x: say('EXC',p,str(x)[:250].replace('\n',' '),last[-3:])
    print('OK clicks',n,flush=True);br.close()
