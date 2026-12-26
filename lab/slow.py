import base64, io
from PIL import Image
from playwright.sync_api import sync_playwright
URL='http://127.0.0.1:8797'
def emit(n,pg,clip=None):
    im=Image.open(io.BytesIO(pg.screenshot(clip=clip) if clip else pg.screenshot())).convert('RGB');b=io.BytesIO();im.save(b,'JPEG',quality=80);print(f'IMG {n} '+base64.b64encode(b.getvalue()).decode(),flush=True)
with sync_playwright() as pw:
    br=pw.chromium.launch()
    for W,H,night in [(390,763,0),(390,763,1),(1280,800,0),(667,375,0),(320,568,0)]:
        cx=br.new_context(viewport={'width':W,'height':H},device_scale_factor=2,reduced_motion='reduce',service_workers='block');cx.route(lambda u:not u.startswith(URL),lambda r:r.abort());pg=cx.new_page();pg.set_default_timeout(6000)
        pg.goto(URL+'/#/settings');pg.wait_for_function('()=>Boolean(window.AlibiDiagnostics)');pg.wait_for_timeout(800)
        if night: pg.locator('#theme-select').select_option('night');pg.wait_for_timeout(400)
        for i in ('interlock-bridges-02','bridges-06','night-study-bridges-01'):
            try:
                pg.evaluate("(id)=>{location.hash='#/play/'+id+'@1'}",i);pg.wait_for_function("(id)=>AlibiDiagnostics.getCurrent()?.puzzle.id===id",arg=i);pg.wait_for_timeout(500)
                if pg.locator('dialog[open]').count(): pg.keyboard.press('Escape');pg.wait_for_timeout(250)
                if i=='interlock-bridges-02':
                    for c in (36,37,38,37,37,38,40,41,40): pg.locator(f'#cell-{c}').click();pg.wait_for_timeout(60)
                    pg.wait_for_timeout(300);emit(f'b-{W}-{night}-play',pg)
                pg.locator('.main-tools [data-action="hint"]').click();pg.wait_for_timeout(700)
                if pg.locator('#dialog summary').count(): pg.locator('#dialog summary').first.click();pg.wait_for_timeout(600)
                emit(f'b-{W}-{night}-hint-{i}',pg)
                pg.keyboard.press('Escape');pg.wait_for_timeout(200)
            except Exception as e: print('ERR',W,i,str(e)[:900].replace(chr(10),' '),flush=True)
        cx.close()
    br.close()
