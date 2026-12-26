"""Scratch: pictures of the combined work on a phone, printed to the log."""
import base64, io, json, os, sys
sys.path.insert(0, 'tests')
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_looks import URL
W, H = json.loads(os.environ['SIZE'])
def emit(name, pg):
    im = Image.open(io.BytesIO(pg.screenshot())).convert('RGB'); b = io.BytesIO(); im.save(b, 'JPEG', quality=70)
    print(f'IMG {name}-{W}x{H} ' + base64.b64encode(b.getvalue()).decode(), flush=True)
with sync_playwright() as pw:
    br = pw.chromium.launch(); cx = br.new_context(viewport={'width': W, 'height': H}, is_mobile=W < 900, has_touch=W < 900, reduced_motion='reduce')
    cx.route(lambda u: not u.startswith(URL), lambda r: r.abort()); pg = cx.new_page(); pg.set_default_timeout(9000)
    pg.on('pageerror', lambda e: print('ERR', e, flush=True))
    def go(r, name):
        pg.evaluate('(r)=>{location.hash="#/"+r}', r); pg.wait_for_timeout(1200)
        if pg.locator('dialog[open]').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        if pg.locator('.paused-cover button').count(): pg.locator('.paused-cover button').first.click(); pg.wait_for_timeout(300)
        pg.evaluate("scrollTo({top:0,behavior:'instant'})"); pg.wait_for_timeout(250)
        if name: emit(name, pg)
    pg.goto(URL + '/'); pg.wait_for_timeout(3500)
    for pid in ('curated-scene-05', 'interlock-trail-09', 'interlock-aquarium-06', 'interlock-network-11'):
        try:
            go(f'play/{pid}@1', None)
            for k in range(60):
                h = pg.evaluate('async()=>{const c=AlibiDiagnostics.getCurrent();const I=await AlibiCore.loadInsights();const h=I.hint(c.puzzle,c.state,1e15);return h&&{n:I.parts(h.message).length,cell:h.cells[0],value:h.value,person:h.person}}')
                if not h: print('LOW none', pid, k); break
                if h['n'] > 2:
                    pg.locator('[data-action="hint"]:visible, [data-tb="hint"]:visible').first.click(); pg.wait_for_timeout(300); emit(f'{pid}-0', pg)
                    pg.locator('dialog[open] .hint-step summary').click(); pg.wait_for_timeout(300); emit(f'{pid}-1', pg)
                    for m in range(1, min(h['n'], 7)): pg.get_by_role('button', name='Next step').click()
                    pg.wait_for_timeout(300); emit(f'{pid}-2', pg)
                    print('OK', pid, k, h['n'], pg.locator('.hint-at').count(), flush=True); pg.keyboard.press('Escape'); pg.wait_for_timeout(200); emit(f'{pid}-3', pg); break
                if h.get('value') is None: print('LOW stop', pid, k, h); break
                pg.locator(f"#cell-{h['cell']}").click()
                for d in str(h['value']): pg.keyboard.press(d)
                pg.wait_for_timeout(60)
        except Exception as e: print('ERR', pid, str(e)[:500].replace('\n', ' '), flush=True)
    br.close()
