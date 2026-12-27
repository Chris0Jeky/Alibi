"""Two continuous casebooks completed using real controls; chapter pages and epilogue."""
from pathlib import Path
import json, os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
BOOKS={b['id']:b for b in json.loads((ROOT/'content/casebooks.json').read_text(encoding='utf-8'))}
FILES=[(BOOKS[book],json.loads((ROOT/'content/extra'/f'{pack}.json').read_text(encoding='utf-8'))['puzzles'],shot) for book,pack,shot in
       (('the-unfinished-invitation','case-invitation','invitation'),('the-thirteenth-stroke','case-thirteenth-stroke','stroke'))]
count=0
def check(v,label):
    global count
    assert v,label
    count+=1
    print('PASS',label,flush=True)
with sync_playwright() as pw:
    launch={'headless':True}
    if os.environ.get('CHROMIUM_PATH'):
        launch['executable_path']=os.environ['CHROMIUM_PATH']
    browser=pw.chromium.launch(**launch)
    for book,puzzles,shot in FILES:
        for width in [390,1440]:
            context=browser.new_context(viewport={'width':width,'height':950})
            page=context.new_page()
            errors=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            page.goto(os.environ.get('ALIBI_URL','http://127.0.0.1:8792'))
            page.wait_for_function('()=>navigator.serviceWorker.controller && AlibiDiagnostics.getStatus().offlineReady')
            page.evaluate("location.hash='/casebooks'")
            page.wait_for_selector('.club-note')
            casebook_copy=page.locator('.club-note').inner_text()
            check('one story, best read in order' in casebook_copy and 'any order' in casebook_copy,f'{shot} {width}: chapters and standalone records are told apart')
            page.evaluate("(id)=>location.hash='/casebooks/'+id",book['id'])
            page.wait_for_selector('.chapter')
            check(page.locator('.chapter').count()==8,f'{shot} {width}: eight chapters')
            page.locator('.case-opening [data-action="open"]').click()
            page.wait_for_selector('.story-page')
            check(book['intro'] in page.locator('.story-page').inner_text(),f'{shot} {width}: introduction before puzzle')
            check(page.locator('.case-art').evaluate('(e)=>e.complete && e.naturalWidth>0'),f'{shot} {width}: original cover loads')
            page.screenshot(path=str(ROOT/'test-results'/f'{shot}-opening-{width}.png'),full_page=True)
            for index,p in enumerate(puzzles):
                page.locator('[data-action="story-play"]').click()
                page.wait_for_function('(id)=>AlibiDiagnostics.getCurrent()?.puzzle.id===id',arg=p['id'])
                if page.locator('dialog[open]').count(): page.keyboard.press('Escape')
                if p['type']=='witness':
                    if p['id']=='invitation-witness-plate':
                        page.locator('.evidence-tab[data-value="rules"]').click()
                        guide=page.locator('.evidence-card').inner_text()
                        check('candidate fits the event in the record' in guide,f'{shot} {width}: witness guide is event-neutral')
                        check('missing object' not in guide and 'same theft' not in guide,f'{shot} {width}: witness guide does not impose a theft')
                        page.screenshot(path=str(ROOT/'test-results'/f'invitation-witness-guide-{width}.png'),full_page=True)
                    action=p.get('action','took the missing object')
                    rule=page.locator('.witness-rule').inner_text()
                    statements=page.locator('.statement-list').inner_text()
                    check(f'One person {action}.' in rule,f'{shot} {width}: {p["id"]} uses its authored witness action')
                    check(action in statements and 'took it' not in statements,f'{shot} {width}: {p["id"]} statements use its authored witness action')
                    answer=p['solution']
                elif p['type']=='dossier':
                    if p['id']=='invitation-dossier-stock':
                        summary=page.locator('.logic-summary').inner_text()
                        check('Paper stock unknown' in summary and 'Batch mark unknown' in summary,f'{shot} {width}: dossier summary names its categories')
                        page.screenshot(path=str(ROOT/'test-results'/f'invitation-dossier-summary-{width}.png'),full_page=True)
                    n=p['size']
                    for cat in range(2):
                        page.locator(f'[data-action="dossier-tab"][data-value="{cat}"]').click()
                        for person in range(n):
                            cell=cat*n*n+person*n+p['solution'][cat*n+person]
                            page.locator(f'[data-action="mark"][data-cell="{cell}"]').click()
                    answer=p['solution'][n:].index(p['targetItem'])
                elif p['type']=='scene':
                    for person in p['people']:
                        page.locator(f'#who-{person["id"]}').click()
                        page.locator(f'#cell-{p["solution"][person["id"]]}').click()
                    room=p['rooms'][p['solution'][p['victim']]]
                    answer=next(x['id'] for x in p['people'] if x['id']!=p['victim'] and p['rooms'][p['solution'][x['id']]]==room)
                elif p['type']=='futoshiki':
                    for i,v in enumerate(p['solution']):
                        if not p['givens'][i]:
                            page.locator(f'#cell-{i}').click()
                            page.keyboard.press(str(v))
                elif p['type']=='trail':
                    # The next unused number follows by itself.
                    for i in sorted(range(len(p['solution'])),key=lambda i:p['solution'][i]):
                        if not p['givens'][i]: page.locator(f'#cell-{i}').click()
                else:
                    for i,v in enumerate(p['solution']):
                        if v==1: page.locator(f'#cell-{i}').click()
                # The lamplit table asks and ends in its own panel; every other family uses a dialog.
                ending=page.locator('.tb-solved' if p['type']=='scene' else 'dialog[open]')
                if p['type']=='scene':
                    page.locator(f'#ask-{answer}').click()
                elif p['type'] in ('witness','dossier'):
                    page.locator(f'[data-action="choose-accuse"][data-id="{answer}"]').click()
                    page.locator('[data-action="submit-accuse"]').click()
                    if p['type']=='witness':
                        check(action in page.locator('dialog[open]').inner_text(),f'{shot} {width}: {p["id"]} completion explains its authored action')
                page.wait_for_function('()=>!!AlibiDiagnostics.getCurrent()?.completedAt')
                check(book['chapters'][index]['revelation'] in ending.inner_text(),f'{shot} {width}: chapter {index+1} revelation')
                # The completion dialog carries the revelation; next opens the following chapter (0.14.1 audit M5).
                ending.locator('[data-action="next"]').click()
                page.wait_for_selector('.story-page')
                if index<7:
                    page.wait_for_function('(text)=>document.querySelector(".story-page")?.textContent.includes(text)',arg=book['chapters'][index+1]['brief'])
                    check(book['chapters'][index+1]['brief'] in page.locator('.story-page').inner_text(),f'{shot} {width}: next chapter introduction')
            check('EPILOGUE' in page.locator('.story-page').inner_text(),f'{shot} {width}: epilogue after eight puzzles')
            check(book['ending'] in page.locator('.story-page').inner_text(),f'{shot} {width}: complete ending')
            page.screenshot(path=str(ROOT/'test-results'/f'{shot}-epilogue-{width}.png'),full_page=True)
            page.wait_for_timeout(600)
            context.set_offline(True)
            page.reload()
            page.wait_for_selector('.story-page')
            check('EPILOGUE' in page.locator('.story-page').inner_text(),f'{shot} {width}: epilogue survives offline reload')
            context.set_offline(False)
            page.evaluate("location.hash='/play/witness-01@1'")
            page.wait_for_function("()=>AlibiDiagnostics.getCurrent()?.puzzle.id==='witness-01'")
            if page.locator('dialog[open]').count(): page.keyboard.press('Escape')
            check('One person took the missing object.' in page.locator('.witness-rule').inner_text(),f'{shot} {width}: legacy theft record keeps its authored action')
            check(not errors,f'{shot} {width}: no browser errors')
            context.close()
    browser.close()
print('PASS',count,'casebook browser assertions')
