"""A phone shows the board and the tools of a puzzle together, upright and on its side."""
import json
import os
from playwright.sync_api import sync_playwright

URL = os.environ.get('ALIBI_URL', 'http://127.0.0.1:8797').rstrip('/')
FAMILIES = {
    # The first tools a player needs: number keys, brushes or turns.
    'sudoku-01': '.number-key', 'sudoku-06': '.number-key', 'vault-futoshiki-06': '.number-key',
    'trail-01': '.trail-pad .number-key', 'binary-01': '.controls .tool', 'nonogram-01': '[data-action="brush"]',
    'lightup-01': '.controls .tool', 'tents-01': '.controls .tool', 'aquarium-01': '.controls .tool',
    'network-01': '.controls .tool', 'bridges-01': '.board-card [data-action="erase"]',
}
SIZES = [(390, 763), (844, 390), (667, 375), (640, 360)]
MEASURE = """(tools) => {
  const box = (e) => e.getBoundingClientRect(), frame = document.querySelector('[data-scroll-key]'), board = box(frame);
  const dock = document.querySelector('.main-tools'), fixed = getComputedStyle(dock).position === 'fixed';
  const keys = [...document.querySelectorAll(tools)].map(box);
  return {
    edge: fixed ? box(dock).top : innerHeight, board: [board.top, board.bottom], count: keys.length,
    cut: frame.scrollHeight - frame.clientHeight,
    panels: [...document.querySelectorAll('.main-tools [data-action="quick-panel"]')].filter((b) => b.offsetParent).length,
    keys: Math.max(...keys.map((k) => k.bottom)), beside: Math.min(...keys.map((k) => k.left)) >= board.right,
    dock: fixed ? 0 : Math.min(...[...dock.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => box(b).left)),
    right: board.right, wide: document.documentElement.scrollWidth > innerWidth + 1,
  };
}"""


def check(value, label, found=''):
    assert value, (label, found)
    print('PASS', label, flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--no-sandbox'])
    errors = []
    for width, height in SIZES:
        context = browser.new_context(
            viewport={'width': width, 'height': height}, is_mobile=True, has_touch=True,
            service_workers='block', reduced_motion='reduce',
        )
        context.route(lambda url: not url.startswith(URL), lambda route: route.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL + '/')
        page.wait_for_function('() => Boolean(window.AlibiDiagnostics)')
        for puzzle, tools in FAMILIES.items():
            page.evaluate('(id) => { location.hash = `#/play/${id}@1`; }', puzzle)
            page.wait_for_function('(id) => AlibiDiagnostics.getCurrent()?.puzzle.id === id', arg=puzzle)
            page.locator('[data-scroll-key]').first.wait_for()
            if puzzle != 'sudoku-06':  # A family met for the first time opens its lesson.
                page.locator('dialog[open]').wait_for()
                page.keyboard.press('Escape')
                page.locator('dialog[open]').wait_for(state='detached')
            page.evaluate("() => { document.activeElement?.blur(); scrollTo({ top: 0, behavior: 'instant' }); }")
            found = page.evaluate(MEASURE, tools)
            name = f'{width}x{height}, {puzzle}: '
            check(not found['wide'] and found['count'], name + 'nothing runs off the side', found)
            check(found['board'][1] <= found['edge'] + 1, name + 'the whole board is on the screen', found)
            if width > height:
                check(found['beside'] and found['dock'] >= found['right'], name + 'the tools stand beside the board', found)
            check(found['cut'] <= 1 and found['panels'] == 2, name + 'none of it is cut, and Guide and My notes are there', found)
            check(found['keys'] <= found['edge'] + 1, name + 'the first tools are on the screen with it', found)
        # A message about mistakes leaves the board and its keys where they are.
        page.evaluate('() => { location.hash = "#/play/sudoku-01@1"; }')
        page.wait_for_function('() => AlibiDiagnostics.getCurrent()?.puzzle.id === "sudoku-01"')
        if page.locator('.paused-cover button').count():
            page.locator('.paused-cover button').first.click()
        before = page.locator('.number-key').first.bounding_box()['y'] - page.locator('.board-card').bounding_box()['y']
        page.locator('.main-tools [data-action="check"]').click()
        page.locator('.feedback').wait_for()
        after = page.locator('.number-key').first.bounding_box()['y'] - page.locator('.board-card').bounding_box()['y']
        check(abs(before - after) <= 1, f'{width}x{height}: a message moves no key', [before, after])
        # A paused puzzle stays covered from edge to edge in the new arrangement.
        page.locator('#play-pause').click()
        cover = page.locator('.paused-cover')
        cover.wait_for()
        a, b = cover.bounding_box(), page.locator('.board-card').bounding_box()
        check(all(abs(a[k] - b[k]) <= 3 for k in a), f'{width}x{height}: the pause covers the whole card', json.dumps([a, b]))
        context.close()
    check(not errors, 'no page errors ' + '; '.join(errors))
    browser.close()
