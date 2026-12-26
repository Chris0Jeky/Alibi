import base64, io, json, os
from PIL import Image
from playwright.sync_api import sync_playwright
URL='http://127.0.0.1:8797'
IDS=['bellweather-dossier-02','interlock-bridges-02','curated-scene-05','dossier-01','bellweather-witness-03','sudoku-06','nonogram-01','after-hours-hard-nonogram-03','binary-01','lightup-01','tents-01','futoshiki-01','trail-01','aquarium-01','network-01','bridges-01','vault-sudoku-04','interlock-aquarium-06']
def emit(n,pg):
    im=Image.open(io.BytesIO(pg.screenshot())).convert('RGB');b=io.BytesIO();im.save(b,'JPEG',quality=70);print(f'IMG {n} '+base64.b64encode(b.getvalue()).decode(),flush=True)
with sync_playwright() as pw:
    br=pw.chromium.launch()
    for W,H in [(1280,609),(1366,657),(1280,800),(900,700)]:
        cx=br.new_context(viewport={'width':W,'height':H},reduced_motion='reduce',service_workers='block');cx.route(lambda u:not u.startswith(URL),lambda r:r.abort());pg=cx.new_page()
        pg.goto(URL+'/');pg.wait_for_function('()=>Boolean(window.AlibiDiagnostics)');pg.wait_for_timeout(1000)
        for i in IDS:
            pg.evaluate("(id)=>{location.hash='#/play/'+id+'@1'}",i)
            try: pg.wait_for_function("(id)=>AlibiDiagnostics.getCurrent()?.puzzle.id===id",arg=i,timeout=6000)
            except Exception: print('OK none',i,flush=True);continue
            pg.wait_for_timeout(500)
            if pg.locator('dialog[open]').count(): pg.keyboard.press('Escape');pg.wait_for_timeout(250)
            pg.evaluate("document.activeElement?.blur();scrollTo({top:0,behavior:'instant'});document.querySelector('#toasts').innerHTML=''");pg.wait_for_timeout(100)
            print('OK',W,H,i,pg.evaluate("""()=>{const v=(s)=>{const l=[...document.querySelectorAll(s)].filter(e=>e.offsetParent&&e.getBoundingClientRect().width).map(e=>e.getBoundingClientRect());return l.length?[Math.round(Math.min(...l.map(r=>r.top))),Math.round(Math.max(...l.map(r=>r.bottom)))]:null};return JSON.stringify({board:v('[id^="cell-"],[id^="mark-"],.statement'),keys:v('.numberpad button,.controls button,.tb-key,.tb-dock button'),tools:v('.main-tools button,[data-action=hint],[data-tb=hint]'),wide:document.documentElement.scrollWidth-innerWidth})}"""),flush=True)
            if i=='bellweather-dossier-02': emit(f'{W}-{H}-open',pg);pg.evaluate("document.querySelector('.evidence-column').scrollTop=330");pg.wait_for_timeout(200)
            if i in('bellweather-dossier-02',): emit(f'{W}-{H}-{i}',pg)
        cx.close()
    br.close()
