import base64, io, json, os
from PIL import Image
from playwright.sync_api import sync_playwright
URL='http://127.0.0.1:8797'
def emit(n,pg):
    im=Image.open(io.BytesIO(pg.screenshot())).convert('RGB');b=io.BytesIO();im.save(b,'JPEG',quality=70);print(f'IMG {n} '+base64.b64encode(b.getvalue()).decode(),flush=True)
with sync_playwright() as pw:
    br=pw.chromium.launch()
    for W,H in [(390,763),(844,390),(1280,800),(1366,650),(768,1024)] if 'late' in os.environ['SIZE'] else [(1280,800)]:
        cx=br.new_context(viewport={'width':W,'height':H},is_mobile=W<1000,has_touch=W<1000,reduced_motion='reduce',service_workers='block');cx.route(lambda u:not u.startswith(URL),lambda r:r.abort());pg=cx.new_page()
        pg.on('pageerror',lambda e:print('ERR',e,flush=True));pg.goto(URL+'/');pg.wait_for_function('()=>Boolean(window.AlibiDiagnostics)');pg.wait_for_timeout(1500)
        for g in ['duel','tictactoe','borough','archive','regiongardens']:
            pg.evaluate("(p)=>{location.hash='#/salon/'+p}",g);pg.wait_for_timeout(900);pg.evaluate("document.activeElement?.blur();scrollTo({top:0,behavior:'instant'});document.querySelector('#toasts').innerHTML=''");pg.wait_for_timeout(100);emit(f'{g}-{W}',pg)
            print('OK',W,H,g,pg.evaluate("""()=>{const b=e=>{const r=e?.getBoundingClientRect();return r&&[Math.round(r.top),Math.round(r.bottom),Math.round(r.left),Math.round(r.right)]},q=s=>document.querySelector(s);const n=q('.mobile-nav');return JSON.stringify({nav:n&&getComputedStyle(n).display!='none'?b(n)[0]:innerHeight,board:b(q('.club-boardpanel > :is(.duel-grid,.borough-grid,.archive-grid,.region-board)')),keys:b(q('.build-confirm,.direction-pad,.club-turn-status,#garden-status')),tools:b(q('.club-playtools')),wide:document.documentElement.scrollWidth-innerWidth})}"""),flush=True)
        cx.close()
    br.close()
