"""Scratch: a first visit on a phone, picture by picture."""
import base64, io, os, sys
from PIL import Image
from playwright.sync_api import sync_playwright
URL='http://127.0.0.1:8797'
def emit(n,pg):
    im=Image.open(io.BytesIO(pg.screenshot())).convert('RGB');b=io.BytesIO();im.save(b,'JPEG',quality=65);print(f'IMG {n} '+base64.b64encode(b.getvalue()).decode(),flush=True)
with sync_playwright() as pw:
    br=pw.chromium.launch();cx=br.new_context(viewport={'width':390,'height':763},is_mobile=True,has_touch=True)
    cx.route(lambda u:not u.startswith(URL),lambda r:r.abort());pg=cx.new_page();pg.set_default_timeout(8000)
    pg.on('pageerror',lambda e:print('ERR',e,flush=True))
    pg.goto(URL+'/');pg.wait_for_timeout(6000);emit('f00',pg)
    H=pg.evaluate('document.documentElement.scrollHeight');print('OK height',H,flush=True)
    for k in range(0):
        pg.evaluate("(y)=>scrollTo({top:y,behavior:'instant'})",k*690);pg.wait_for_timeout(500);emit(f'f0{k}',pg)
    pg.evaluate("scrollTo({top:0,behavior:'instant'})")
    print('OK buttons',pg.evaluate("[...document.querySelectorAll('#main button,#main a')].filter(e=>e.offsetParent).slice(0,40).map(e=>e.innerText.trim().replace(/\\s+/g,' ').slice(0,40)+' @'+Math.round(e.getBoundingClientRect().top))"),flush=True)
    try:
        b=pg.locator('#main .btn:visible').first;print('OK first',b.inner_text(),flush=True);b.click();pg.wait_for_timeout(1500);emit('g0',pg)
        for k in range(1,7):
            d=pg.locator('dialog[open] .dialog-actions .btn:not(.secondary)')
            if not d.count(): break
            print('OK dlg',k,d.last.inner_text(),flush=True);d.last.click();pg.wait_for_timeout(900);emit(f'g{k}',pg)
        if pg.locator('dialog[open]').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(600)
        emit('i0',pg)
        c=pg.evaluate('()=>{const c=AlibiDiagnostics.getCurrent();return c&&[c.puzzle.id,c.puzzle.type,c.puzzle.size,c.puzzle.solution,c.puzzle.people]}');print('OK puzzle',c,flush=True)
        pg.evaluate("scrollBy({top:600,behavior:'instant'})");pg.wait_for_timeout(300);emit('i1',pg)
        who=c[4][c[3]] if isinstance(c[3],int) else None
        for step in range(5):
            B=pg.locator('[data-action="choose-accuse"]:visible')
            print('OK accuse',B.count(),who,flush=True)
            if who: B.filter(has_text=who).first.click()
            pg.wait_for_timeout(300);pg.locator('[data-action="submit-accuse"]:visible').first.click();pg.wait_for_timeout(1800);emit('j0',pg);break
        for k in range(1,5):
            pg.wait_for_timeout(1500);emit(f'j{k}',pg)
            n=pg.locator('dialog[open] .btn:visible, dialog[open] button:visible');t=[x.strip().replace('\n',' ') for x in n.all_inner_texts()];print('OK end',k,t,flush=True)
            if pg.locator('dialog[open]').count(): pg.keyboard.press('Escape')
            pg.wait_for_timeout(500)
            pg.evaluate("document.querySelector('.play-end,[data-action=next]')?.scrollIntoView({block:'center',behavior:'instant'})");pg.wait_for_timeout(300);emit(f'k{k}',pg)
            m=pg.locator('[data-action="next"]:visible').first
            if not m.count(): break
            print('OK next',m.inner_text(),flush=True);m.click();pg.wait_for_timeout(1500);emit(f'l{k}',pg)
            print('OK now',pg.evaluate('()=>location.hash'),flush=True);break
        pg.evaluate("location.hash='#/home'");pg.wait_for_timeout(1500);emit('m0',pg)
        pg.evaluate("location.hash='#/library'");pg.wait_for_timeout(1500);emit('h0',pg)
        pg.evaluate("location.hash='#/casebooks'");pg.wait_for_timeout(1500);emit('h1',pg)
    except Exception as e: print('ERR',str(e)[:600].replace('\n',' '),flush=True)
    br.close()
