"""MANUAL-ONLY: compare complete library pagination on paired local builds.

The existing CI browser_library_focus suite guards mounted-card identity without
repeating five expensive baseline/candidate benchmark pairs on every push.
"""
import argparse
import functools
import json
import os
import threading
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

from official_fixture import CONTENT, OFFICIAL_COUNT


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(dist):
    assert (dist / 'index.html').is_file(), dist
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=dist))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f'http://127.0.0.1:{server.server_port}'
    finally:
        server.shutdown()
        server.server_close()


CLICK = """() => {
    const grid=document.querySelector('.puzzle-grid'), before=[...grid.children];
    const button=document.querySelector('#library-show-more'), shell=document.querySelector('.shell');
    button.focus({preventScroll:true});
    const start=performance.now();
    button.click();
    const after=document.querySelector('.puzzle-grid'), added=after.children[before.length];
    after.getBoundingClientRect();
    const duration=performance.now()-start;
    return {duration, old:before.length, count:after.children.length,
        retained:before.filter((n,i)=>n===after.children[i]).length,
        sameShell:shell===document.querySelector('.shell'),
        focused:added?.querySelector('[data-action=open]')===document.activeElement};
}"""


def trace(browser, origin, width):
    context = browser.new_context(viewport={'width': width, 'height': 900}, reduced_motion='reduce',
                                  service_workers='block')
    try:
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(origin + '/#/library', wait_until='domcontentloaded')
        page.locator('#library-browse-all').click()
        assert page.locator('.puzzle-card').count() == 24
        rows = []
        while page.locator('#library-show-more').count():
            page.evaluate("()=>new Promise(requestAnimationFrame)")
            row = page.evaluate(CLICK)
            assert row['focused'] and row['count'] == min(row['old'] + 24, OFFICIAL_COUNT), row
            rows.append(row)
        keys = page.locator('.puzzle-card [data-action=open]').evaluate_all(
            '(xs)=>xs.map(x=>[x.dataset.id,x.getAttribute("aria-label")])')
        assert len(keys) == len({k for k,_ in keys}) == OFFICIAL_COUNT and not errors, errors
        # A matched keyboard filter and an actual first-new-card action must still work.
        page.locator('#library-search').fill('sudoku')
        assert 0 < page.locator('.puzzle-card').count() <= 24
        page.locator('#library-search').fill('')
        page.locator('#library-show-more').focus()
        page.keyboard.press('Enter')
        selected = page.evaluate('document.activeElement.dataset.id')
        assert selected == keys[24][0]
        page.keyboard.press('Enter')
        page.wait_for_function('(key)=>globalThis.AlibiDiagnostics?.getCurrent()?.key===key', arg=selected)
        assert not errors, errors
        return rows, keys
    finally:
        context.close()



def check_collection_refresh(browser, origin):
    """An imported pack changes membership while the existing page remains on screen."""
    fixture = json.loads((CONTENT / 'workshop' / 'afterlight-pictures.json').read_text())
    context = browser.new_context(service_workers='block')
    try:
        page = context.new_page()
        page.goto(origin + '/#/library')
        page.locator('#library-browse-all').click()
        page.evaluate("""async (pack) => {
            const store = await new AlibiStorage.Store().init();
            if (store.mode !== 'indexeddb') throw Error('IndexedDB required');
            await store.put('packs', pack.id, pack);
            const channel = new BroadcastChannel('alibi-saves');
            channel.postMessage({type: 'pack-added', id: pack.id});
            channel.close();
        }""", fixture)
        page.wait_for_function('() => AlibiDiagnostics.getCounts().customPacks === 1')
        page.locator('#library-show-more').click()
        expected = OFFICIAL_COUNT + len(fixture['puzzles'])
        assert f'{expected} puzzles' in page.locator('#library-filter-status').inner_text()
        page.locator('#library-search').fill(fixture['puzzles'][0]['title'])
        keys = page.locator('.puzzle-card [data-action=open]').evaluate_all(
            '(xs) => xs.map(x => x.dataset.id)')
        first = fixture['puzzles'][0]
        assert f"{first['id']}@{first['revision']}" in keys, keys
    finally:
        context.close()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('baseline', type=Path)
    p.add_argument('candidate', type=Path)
    p.add_argument('--pairs', type=int, default=5)
    p.add_argument('--width', type=int, default=1100)
    p.add_argument('--require-retained', action='store_true')
    args=p.parse_args()
    assert args.pairs > 0
    output={'width':args.width, 'pairs':[], 'statistic':'sum of synchronous click and forced layout times, ms'}
    expected=None
    with serve(args.baseline) as base, serve(args.candidate) as candidate, sync_playwright() as pw:
        executable = os.environ.get('CHROMIUM_PATH') or (
            '/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
        browser=pw.chromium.launch(executable_path=executable, headless=True, args=['--no-sandbox'])
        output['chromium']=browser.version
        try:
            for origin in (base, candidate):
                check_collection_refresh(browser, origin)
            for pair in range(args.pairs):
                group={}
                order=['baseline','candidate'] if pair%2==0 else ['candidate','baseline']
                for name in order:
                    rows,keys=trace(browser, base if name=='baseline' else candidate, args.width)
                    if expected is None: expected=keys
                    assert keys==expected
                    if name=='candidate' and args.require_retained:
                        assert all(r['retained']==r['old'] and r['sameShell'] for r in rows), 'previously visible cards or shell replaced'
                    group[name]=dict(sumMs=round(sum(r['duration'] for r in rows),2),
                        firstClickMs=round(rows[0]['duration'],2),lastClickMs=round(rows[-1]['duration'],2),
                        retained=sum(r['retained'] for r in rows),possible=sum(r['old'] for r in rows),
                        pages=len(rows),focused=sum(r['focused'] for r in rows))
                output['pairs'].append(group)
        finally: browser.close()
    print(json.dumps(output,indent=2))


if __name__=='__main__':
    main()
