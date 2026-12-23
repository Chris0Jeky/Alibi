"""Sending any puzzle to a friend, through real controls on a real origin.

Every family arrives in its envelope; sudoku, picture logic, Alibi files, witness statements,
aquariums and bridges are also played to the end and sent, at 390 and 1280 px. Also: the page behind
an unopened envelope, reduced motion, a missing or late envelope file, leaving midway and the other
addresses. Crime scenes on the table are in tests/browser_table.py. Simulated viewports, not a
physical device.

    npm start                      # serves dist/ on http://127.0.0.1:8797
    PYTHONUTF8=1 py -3 tests/browser_sealed.py
"""
import mimetypes
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = os.environ.get('ALIBI_URL', 'http://127.0.0.1:8797').rstrip('/')
OUT = Path(os.environ.get('ALIBI_RESULTS', str(ROOT / 'test-results' / 'sealed')))
OUT.mkdir(parents=True, exist_ok=True)
PRIMARY = 'https://alibi-after-hours-preview.commit-atlas.workers.dev'
ENVELOPE = '**/assets/envelope.*.js'
PLAYED = ('sudoku', 'nonogram', 'dossier', 'witness', 'aquarium', 'bridges')
ARRIVING = ('binary', 'futoshiki', 'lightup', 'tents', 'network', 'trail')
PICTURED = ('sudoku', 'dossier', 'aquarium', 'witness')
SIZES = ((390, 844), (1280, 800))
errors = []
puzzles = {}


def check(value, label):
    assert value, label
    print('PASS', label, flush=True)


def at_primary(route):
    # Only the primary address sends puzzles, so serve this build there. Nothing leaves the browser.
    url = route.request.url
    if not url.startswith(PRIMARY + '/'):
        return route.abort()
    name = url.split('#')[0].split('?')[0][len(PRIMARY):].lstrip('/')
    if not name or name.endswith('/'):
        name += 'index.html'
    path = ROOT / 'dist' / name
    if not path.is_file():
        return route.fulfill(status=404, body='')
    route.fulfill(path=str(path), content_type=mimetypes.guess_type(name)[0] or 'application/octet-stream')


def new_page(browser, width=390, height=844, **options):
    phone = width < 900
    context = browser.new_context(
        viewport={'width': width, 'height': height}, has_touch=phone, is_mobile=phone,
        service_workers='block', **options
    )
    page = context.new_page()
    page.set_default_timeout(8000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    return context, page


def link(kind):
    return f"/#/play/{puzzles[kind]['id']}@{puzzles[kind]['revision']}?sealed"


def current(page, key='state'):
    return page.evaluate(f'AlibiDiagnostics.getCurrent().{key}')


def paper(page):
    return page.locator('.ev-sheet').inner_html()


def act(page, action, extra=''):
    page.locator(f'#app [data-action="{action}"]{extra}').first.click()


def cell(page, i):
    act(page, 'cell', f'[data-cell="{i}"]')


def close_dialog(page):
    if page.locator('#dialog[open]').count():
        page.locator('#dialog [data-action="close-dialog"]').first.click()
        page.wait_for_function("() => !document.querySelector('#dialog').open")


def solve(page, keep=False):
    p = current(page, 'puzzle')
    kind, n, answer = p['type'], p.get('size'), p['solution']
    if kind == 'sudoku':
        for i, value in enumerate(answer):
            if not p['givens'][i]:
                cell(page, i)
                act(page, 'value', f'[data-value="{value}"]')
    elif kind == 'nonogram':
        for i, value in enumerate(answer):
            if value == 1:
                cell(page, i)
    elif kind == 'dossier':
        for category in range(2):
            act(page, 'dossier-tab', f'[data-value="{category}"]')
            for row in range(n):
                act(page, 'mark', f'[data-cell="{category * n * n + row * n + answer[category * n + row]}"]')
        act(page, 'choose-accuse', f'[data-id="{answer[n:].index(p["targetItem"])}"]')
        act(page, 'submit-accuse')
    elif kind == 'witness':
        # A note of the player's own, which must stay out of the envelope.
        act(page, 'mark', '[data-cell="0"]')
        act(page, 'choose-accuse', f'[data-id="{answer}"]')
        act(page, 'submit-accuse')
    elif kind == 'aquarium':
        for tank, level in enumerate(answer):
            if level:
                rows = sorted({i // n for i, t in enumerate(p['tanks']) if t == tank}, reverse=True)
                cell(page, next(i for i, t in enumerate(p['tanks']) if t == tank and i // n == rows[level - 1]))
    elif kind == 'bridges':
        edges = page.evaluate('(p) => AlibiCore.bridges.graph(p).edges', p)
        for edge, value in zip(edges, answer):
            for _ in range(value):
                cell(page, p['islands'][edge['a']]['cell'])
                cell(page, p['islands'][edge['b']]['cell'])
    page.wait_for_function('() => AlibiDiagnostics.getCurrent().completedAt')
    if not keep:
        close_dialog(page)


def arrive(page, kind, base, label):
    page.goto(base + '/case' + link(kind))
    page.locator('#ev-break').wait_for()
    puzzle = current(page, 'puzzle')
    noun = 'case' if kind in ('dossier', 'witness') else 'puzzle'
    check(page.url == base + link(kind), f'{label}: the link page opens the sealed {noun}')
    check(page.locator('#dialog[open]').count() == 0, f'{label}: no lesson in front of the envelope')
    words = page.locator('.ev-words').inner_text()
    size = f"{len(puzzle['statements'])} accounts" if kind == 'witness' else f"{puzzle['size']} × {puzzle['size']}"
    title = page.evaluate('(t) => AlibiUI.data[t].title', kind).lower()
    check(f'A sealed {noun}, for you' in words and puzzle['title'] in words and f' {title}. {size}.' in words,
          f'{label}: it says what has come {words.splitlines()[:3]}')
    check(page.evaluate("document.querySelector('#app').inert && getComputedStyle(document.querySelector('#app')).opacity") == '0',
          f'{label}: the page waits unseen and untouchable')
    check(page.evaluate("""() => {
      const sheet = document.querySelector('.ev-sheet'), r = sheet.getBoundingClientRect();
      return sheet.inert && !!sheet.closest('[aria-hidden=true]') && !sheet.querySelector('[id]') &&
        !!sheet.querySelector('.grid-shell, .bridge-map, .logic-table, .statement-list') && r.width > 100 && r.height > 80;
    }"""), f'{label}: the paper is the board, inert and without ids')
    before = current(page)
    for key in ('1', 'ArrowRight', 'Delete', 'Control+z', 'n'):
        page.keyboard.press(key)
    check(current(page) == before and page.locator('#dialog[open], .paused-cover').count() == 0,
          f'{label}: keys do not reach the board under the envelope')
    return puzzle


def break_seal(page, width, base, kind, label, shot=None):
    if shot:
        page.wait_for_timeout(1100)
        page.screenshot(path=str(OUT / f'{shot}-1-arriving.png'))
    page.locator('#ev-break').click() if width < 900 else page.keyboard.press('Enter')
    if shot:
        page.wait_for_timeout(900)
        page.screenshot(path=str(OUT / f'{shot}-2-half-open.png'))
    page.locator('dialog.ev').wait_for(state='detached')
    check(page.url == base + link(kind).removesuffix('?sealed'), f'{label}: once opened, the address is the plain puzzle')
    check(page.evaluate("!document.querySelector('#app').inert && getComputedStyle(document.querySelector('#app')).opacity") == '1',
          f'{label}: the board is on the page')
    page.locator('#dialog[open] [data-action="lesson-example"]').wait_for()
    check(True, f'{label}: then the lesson for someone new to the family')
    close_dialog(page)
    if shot:
        page.wait_for_timeout(700)
        page.screenshot(path=str(OUT / f'{shot}-3-opened.png'))


def play_and_send(browser, width, height, kind):
    label = f'{kind} {width}'
    shot = f'{kind}-{width}' if kind in PICTURED else None
    context, page = new_page(browser, width, height)
    context.route('**/*', at_primary)
    page.add_init_script('navigator.share = async (data) => { window.shared = data }')
    puzzle = arrive(page, kind, PRIMARY, label)
    page.wait_for_timeout(700)
    arrived = paper(page)
    about = page.locator('.ev-words p').first.inner_text()
    break_seal(page, width, PRIMARY, kind, label, shot)
    solve(page, keep=True)
    # The solved panel covers the page, so it offers the same envelope (first-use, 23 December 2026).
    offered = page.locator('#dialog[open] [data-action="send-friend"]')
    offered.wait_for()
    check(offered.count() == 1, f'{label}: the solved panel offers to send it')
    offered.click()
    page.locator('dialog.ev-send').wait_for()
    check(page.locator('#dialog[open]').count() == 0, f'{label}: and gives way to the envelope')
    page.wait_for_timeout(2100)
    page.keyboard.press('Escape')
    page.locator('dialog.ev').wait_for(state='detached')
    send = page.locator('.play-end #ev-send')
    send.wait_for()
    check(send.inner_text().strip() == 'Send to a friend' and page.locator('#ev-send').count() == 1,
          f'{label}: a solved puzzle can be sent')
    send.scroll_into_view_if_needed()
    if shot:
        page.screenshot(path=str(OUT / f'{shot}-4-solved.png'))
    send.click()
    page.wait_for_timeout(2100)
    if shot:
        page.screenshot(path=str(OUT / f'{shot}-5-send.png'))
    check(paper(page) == arrived, f'{label}: the paper shows the board as it first lay, not the answer')
    page.locator('#ev-share').click()
    sent = page.evaluate('shared')
    noun = 'case' if kind in ('dossier', 'witness') else 'puzzle'
    check(sent['url'] == PRIMARY + '/case' + link(kind) and sent['title'] == puzzle['title']
          and sent['text'] == f"I sealed a {noun} for you: “{puzzle['title']}”. {about}"
          and sorted(sent) == ['text', 'title', 'url'], f'{label}: sharing sends the title and the link {sent["text"]}')
    check('holds only the puzzle' in page.locator('#ev-said').inner_text(), f'{label}: and says what the link holds')
    page.keyboard.press('Escape')
    page.locator('dialog.ev').wait_for(state='detached')
    check(page.evaluate('document.activeElement.id') == 'ev-send', f'{label}: closing goes back to where it was opened')
    page.goto('about:blank')
    page.goto(PRIMARY + link(kind))
    page.wait_for_function('() => window.AlibiDiagnostics?.getCurrent()?.completedAt')
    page.locator('#ev-send').wait_for()
    check(page.locator('dialog.ev').count() == 0, f'{label}: a puzzle already solved opens directly')
    context.close()


def arriving(browser, kind):
    context, page = new_page(browser)
    arrive(page, kind, URL, kind)
    page.wait_for_timeout(1100)
    page.screenshot(path=str(OUT / f'{kind}-390-1-arriving.png'))
    break_seal(page, 390, URL, kind, kind)
    check(page.locator('#app .board-wrap').is_visible() and current(page, 'moves') == 0, f'{kind}: and it opens untouched')
    context.close()


def edges(browser):
    context, page = new_page(browser, reduced_motion='reduce')
    page.goto(URL + link('sudoku'))
    page.locator('#ev-break').click()
    check(page.locator('dialog.ev').count() == 0, 'reduced motion: the seal opens at once')
    close_dialog(page)
    solve(page, keep=True)
    page.locator('#dialog[open] [data-action="review-record"]').wait_for()
    page.wait_for_timeout(500)
    check(page.locator('#ev-send, [data-action="send-friend"]').count() == 0, 'another address offers nothing to send')
    close_dialog(page)

    # From one sealed link to another, then away.
    page.goto(URL + link('binary'))
    page.locator('#ev-break').wait_for()
    page.evaluate('(h) => location.hash = h', link('tents')[1:])
    page.wait_for_function('(id) => AlibiDiagnostics.getCurrent()?.puzzle.id === id', arg=puzzles['tents']['id'])
    page.locator('#ev-break').wait_for()
    check(page.locator('dialog.ev').count() == 1 and page.locator('#ev-title').inner_text() == puzzles['tents']['title'],
          'a second sealed link shows its own envelope')
    page.evaluate("location.hash = '#/library'")
    page.locator('dialog.ev').wait_for(state='detached')
    # The page comes back when the last save is done, which on a busy computer is after the envelope goes.
    page.wait_for_function("() => !document.querySelector('#app').inert && !document.querySelector('#app').style.opacity")
    check(page.url.endswith('#/library'),
          'leaving puts the envelope away and gives the page back')

    # Leaving waits for the last save, and until then the board behind stays out of reach.
    page.goto(URL + link('trail'))
    page.locator('#ev-break').wait_for()
    held = page.evaluate("""async () => {
      const left = new Promise((r) => addEventListener('hashchange', () => r(document.querySelector('#app').inert), { once: true }));
      location.hash = '#/library';
      return left;
    }""")
    page.wait_for_function("() => !document.querySelector('#app').inert")
    check(held, 'leaving does not uncover the board behind the envelope')

    # Escape opens it, and so does a browser that closes the dialog without asking.
    page.goto(URL + link('trail'))
    page.locator('#ev-break').wait_for()
    page.keyboard.press('Escape')
    page.locator('dialog.ev').wait_for(state='detached')
    check(page.evaluate("!document.querySelector('#app').inert"), 'Escape breaks the seal')
    close_dialog(page)
    page.goto(URL + link('futoshiki'))
    page.locator('#ev-break').wait_for()
    page.evaluate("document.querySelector('dialog.ev').close()")
    page.locator('dialog.ev').wait_for(state='detached')
    check(page.evaluate("!document.querySelector('#app').inert && !document.querySelector('#app').style.opacity"), 'an envelope the browser closed leaves the puzzle in view')
    close_dialog(page)

    # A casebook address carries its own query and is left alone.
    page.goto(URL + link('sudoku').removesuffix('?sealed') + '?book=none')
    page.wait_for_selector('.board-wrap')
    page.wait_for_timeout(500)
    check(page.locator('dialog.ev').count() == 0, 'a casebook address has no envelope')
    context.close()

    # Started puzzles open directly, with the lesson still on offer.
    context, page = new_page(browser)
    page.goto(URL + link('binary').removesuffix('?sealed'))
    page.locator('#dialog[open]').wait_for()
    page.evaluate("document.querySelector('#dialog').close()")
    cell(page, current(page, 'puzzle')['givens'].index(-1))
    page.wait_for_function('() => AlibiDiagnostics.getCurrent().moves === 1 && !AlibiDiagnostics.getStatus().pendingSaves')
    page.evaluate("location.hash = '#/library'")
    page.wait_for_function('() => !AlibiDiagnostics.getCurrent()')
    page.goto(URL + link('binary'))
    page.locator('#dialog[open]').wait_for()
    check(page.locator('dialog.ev').count() == 0 and page.evaluate("!document.querySelector('#app').inert"),
          'a started puzzle has no envelope, and its lesson is still offered')
    context.close()

    # A late envelope is not waited for, and the clock does not run meanwhile.
    context, page = new_page(browser)
    page.clock.install()
    waiting = []
    context.route(ENVELOPE, lambda route: waiting.append(route))
    page.goto(URL + link('sudoku'))
    page.wait_for_function("() => document.querySelector('#app')?.inert")
    page.keyboard.press('Escape')
    page.clock.run_for(3000)
    check(page.evaluate("document.querySelector('#app').inert") and current(page, 'elapsed') == 0
          and page.locator('.paused-cover').count() == 0, 'while the envelope loads nothing answers and no time passes')
    page.clock.run_for(2000)
    page.wait_for_function("() => !document.querySelector('#app').inert")
    check(page.locator('#dialog[open]').count() == 1, 'a slow envelope is not waited for')
    waiting[0].abort()
    context.close()

    context, page = new_page(browser)
    page.clock.install()
    page.goto(URL + link('sudoku'))
    page.locator('#ev-break').wait_for()
    page.clock.run_for(40000)
    check(current(page, 'elapsed') == 0, 'time behind the envelope is not counted')
    context.close()

    context, page = new_page(browser)
    context.route(ENVELOPE, lambda route: route.abort())
    page.goto(URL + link('nonogram'))
    page.locator('#dialog[open]').wait_for()
    check(page.evaluate("getComputedStyle(document.querySelector('#app')).opacity") == '1',
          'without the envelope the puzzle opens by itself')
    context.close()


def looks(browser):
    # Night, stronger contrast, a short wide window and the smallest phone, for the eyes.
    for width, height, kind, night in (
        (390, 844, 'nonogram', True), (1280, 800, 'bridges', True), (844, 390, 'sudoku', False),
        (320, 568, 'witness', False), (320, 568, 'dossier', True), (844, 390, 'dossier', False),
    ):
        context, page = new_page(browser, width, height)
        context.route('**/*', at_primary)
        if night:
            # Night with stronger contrast, chosen as a player would.
            page.goto(PRIMARY + '/#/settings')
            page.locator('#theme-select').select_option('night')
            page.locator('[data-setting="contrast"]').check()
            page.wait_for_timeout(500)
            page.goto('about:blank')
        page.goto(PRIMARY + link(kind))
        page.locator('#ev-break').wait_for()
        page.wait_for_timeout(1100)
        name = f'look-{kind}-{width}x{height}{"-night" if night else ""}'
        page.screenshot(path=str(OUT / f'{name}-1-arriving.png'))
        inside = "(q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }"
        check(not night or page.evaluate('document.documentElement.dataset.theme + document.documentElement.dataset.contrast') == 'nighttrue', f'{name}: the chosen theme is on')
        check(page.evaluate(inside, '#ev-break') and page.evaluate(inside, '#ev-title'), f'{name}: the envelope fits')
        page.locator('#ev-break').click()
        page.wait_for_timeout(900)
        page.screenshot(path=str(OUT / f'{name}-2-half-open.png'))
        page.locator('dialog.ev').wait_for(state='detached')
        close_dialog(page)
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / f'{name}-3-opened.png'))
        solve(page)
        page.locator('#ev-send').wait_for()
        page.locator('#ev-send').scroll_into_view_if_needed()
        page.screenshot(path=str(OUT / f'{name}-4-solved.png'))
        page.locator('#ev-send').click()
        page.wait_for_timeout(2100)
        page.screenshot(path=str(OUT / f'{name}-5-send.png'))
        check(page.evaluate(inside, '#ev-copy') and page.evaluate(inside, '#ev-close'), f'{name}: the send dialog fits')
        context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True)
    try:
        context, page = new_page(browser)
        page.goto(URL)
        page.wait_for_function('() => window.AlibiDiagnostics')
        puzzles.update(page.evaluate("""(kinds) => Object.fromEntries(kinds.map((kind) => {
          const p = ALIBI_CATALOG.puzzles.find((q) => q.type === kind);
          return [kind, { id: p.id, revision: p.revision, title: p.title }];
        }))""", list(PLAYED + ARRIVING)))
        context.close()
        for width, height in SIZES:
            for kind in PLAYED:
                play_and_send(browser, width, height, kind)
        for kind in ARRIVING:
            arriving(browser, kind)
        edges(browser)
        looks(browser)
        check(not errors, f'no page errors {errors}')
    finally:
        browser.close()
