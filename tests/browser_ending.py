"""How a puzzle ends, through real controls on a real origin.

All twelve kinds are played to the end at 390 and 1280 px: the finished board stays in view beside the
ending, the way on can be reached, and the rating and the envelope are in it once and return to the page
afterwards. Also here: the words are readable in every look, a phone on its side, the smallest phone,
reduced motion, a casebook chapter, and the plain dialog when the optional file is missing. Crime
scenes on the table are in tests/browser_table.py. Simulated viewports, not a physical device.

    npm start                      # serves dist/ on http://127.0.0.1:8797
    PYTHONUTF8=1 py -3 tests/browser_ending.py
"""
import mimetypes
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from browser_looks import moves

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get('ALIBI_RESULTS', str(ROOT / 'test-results' / 'ending')))
OUT.mkdir(parents=True, exist_ok=True)
PRIMARY = 'https://alibi-after-hours-preview.commit-atlas.workers.dev'
KINDS = {
    'sudoku': 'Every number has its place.', 'nonogram': 'The picture is complete.',
    'binary': 'Every line is in balance.', 'futoshiki': 'Every sign holds true.',
    'lightup': 'Every corner is lit.', 'tents': 'Every tent has its tree.',
    'aquarium': 'The water is level.', 'network': 'The signal reaches every tile.',
    'trail': 'One path, first number to last.', 'bridges': 'Every island is connected.',
    'dossier': 'It was ', 'witness': 'It was ',
}
FIN = '#dialog[open] > .fin'
errors = []

# The words of the ending against the panel they lie on. The panel is nearly solid, so its own
# colours decide; the lightest stop of a gradient counts.
CONTRAST = """() => {
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true }),
    colour = (css) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = css; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); },
    light = (c) => c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0),
    under = (el) => { for (; el; el = el.parentElement) { const s = getComputedStyle(el), all = s.backgroundImage.match(/rgba?\\([^)]*\\)/g) || []; if (all.length) return all; if (!/, 0(\\.\\d+)?\\)$/.test(s.backgroundColor)) return [s.backgroundColor]; } },
    low = [];
  let seen = 0;
  const walk = document.createTreeWalker(document.querySelector('.fin'), NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement, words = walk.currentNode.data.trim();
    if (!words || !el.checkVisibility()) continue;
    const ink = light(colour(getComputedStyle(el).color));
    for (const back of under(el)) {
      const b = light(colour(back)), ratio = (Math.max(ink, b) + 0.05) / (Math.min(ink, b) + 0.05);
      seen++;
      if (ratio < 4.5) low.push(ratio.toFixed(2) + ' ' + words + ' on ' + back);
    }
  }
  return { seen, low };
}"""


def check(value, label):
    assert value, label
    print('PASS', label, flush=True)


def at_primary(route):
    # The rating and the envelope belong to the primary address, so this build is served there.
    # Nothing leaves the browser.
    url = route.request.url
    if not url.startswith(PRIMARY + '/'):
        return route.abort()
    name = url.split('#')[0].split('?')[0][len(PRIMARY):].lstrip('/') or 'index.html'
    path = ROOT / 'dist' / name
    if not path.is_file():
        return route.fulfill(status=404, body='')
    route.fulfill(path=str(path), content_type=mimetypes.guess_type(name)[0] or 'application/octet-stream')


def open_puzzle(browser, kind, width=390, height=844, look='lamp', theme='light', book='', missing=False, **options):
    phone = width < 900
    context = browser.new_context(
        viewport={'width': width, 'height': height}, has_touch=phone, is_mobile=phone,
        service_workers='block', **options
    )
    context.route('**/*', at_primary)
    if missing:
        context.route('**/assets/ending.*.js', lambda route: route.abort())
    context.add_init_script(f"localStorage.setItem('alibi:look:v1', '{look}')")
    page = context.new_page()
    page.set_default_timeout(8000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    if theme != 'light':
        page.goto(PRIMARY + '/#/settings')
        page.locator('#theme-select').select_option(theme)
        page.wait_for_timeout(400)
    page.goto(PRIMARY + (book or f'/#/play/{kind}-01'))
    page.locator('.playing').wait_for()
    # A lesson greets someone new to the family.
    page.locator('#dialog[open] .dialog-close').click()
    page.wait_for_function("() => !document.querySelector('#dialog').open")
    return context, page


def act(page, action, extra=''):
    page.locator(f'#app [data-action="{action}"]{extra}').first.click()


def solve(page):
    p = page.evaluate('AlibiDiagnostics.getCurrent().puzzle')
    for step in moves(page, p):
        for name, extra in step:
            act(page, name, extra)
    page.wait_for_function('() => AlibiDiagnostics.getCurrent().completedAt')
    return p


def box(page, q):
    return page.evaluate('(q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }', q)


def settled(page):
    page.wait_for_function("() => document.querySelector('#dialog #ev-send') && document.querySelector('#dialog #vo-rate')")
    page.wait_for_function("() => document.querySelector('#dialog').getAnimations({ subtree: true }).every((a) => a.playState === 'finished')")


def ends(browser, kind, width, height):
    name = f'{kind} {width}'
    context, page = open_puzzle(browser, kind, width, height)
    p = solve(page)
    page.locator(FIN).wait_for()
    check(page.evaluate("document.activeElement.id") == 'dialog-title', f'{name}: the ending takes the focus')
    settled(page)
    page.screenshot(path=str(OUT / f'{kind}-{width}.png'))
    line = page.locator('.fin-line').inner_text()
    check(line.startswith(KINDS[kind]), f'{name}: it says so in words: {line}')
    if kind == 'witness':
        spoken = page.locator('#app .statement .verdict').all_inner_texts()
        true = ', '.join(str(i + 1) for i, x in enumerate(spoken) if x.upper() == 'TRUE')
        check(len(spoken) == len(p['statements']) and page.locator('.fin-line ~ p').first.inner_text().endswith(f' {true}.'),
              f'{name}: each account says whether it was true, as the reasons do: {true}')
    if kind in ('dossier', 'witness'):
        who = p['people'][p['solution'] if kind == 'witness' else p['solution'][p['size']:].index(p['targetItem'])]
        check(line == f'It was {who}.' and who in page.locator('.fin-line ~ p').inner_text(), f'{name}: with the name, and the reason under it')
    panel = box(page, '.fin')
    check(panel[0] >= 0 and panel[1] >= 0 and panel[2] <= width and panel[3] <= height, f'{name}: the ending fits the window')
    if kind not in ('dossier', 'witness'):
        board = box(page, '#app .grid-shell' if kind != 'bridges' else '#app .board-scroll')
        apart = panel[1] >= board[3] - 1 or panel[0] >= board[2] - 1
        check(board[1] >= 0 and apart, f'{name}: the finished board is in view and not covered')
    check(page.locator('#vo-rate').count() == 1 and page.locator('#ev-send').count() == 1, f'{name}: one rating, one envelope')
    # A rating given here is taken, and the ending stays.
    page.locator('#dialog #vo-rate button').nth(1).click()
    page.wait_for_timeout(300)
    check(page.locator(FIN).count() == 1, f'{name}: rating it does not end the ending')
    page.locator('#ev-send').click()
    page.locator('dialog.ev-send').wait_for()
    page.wait_for_timeout(300)
    page.locator('#ev-close').click()
    page.locator('dialog.ev').wait_for(state='detached')
    check(page.evaluate('document.activeElement.id') == 'ev-send', f'{name}: after the envelope, back to the ending')
    if width > 900:
        # Straight on to another dialog.
        page.locator('.fin [data-action="review-record"]').click()
        page.locator('#dialog[open]:not(:has(.fin))').wait_for()
        check(page.evaluate("document.querySelector('#dialog').style.cssText") == '', f'{name}: the record opens in its own place')
    page.keyboard.press('Escape')
    page.wait_for_function("() => !document.querySelector('#dialog').open")
    page.locator('#app .play-end #vo-rate').wait_for()
    page.locator('#app .play-end #ev-send').wait_for()
    check(page.locator('#vo-rate').count() == 1 and page.locator('#ev-send').count() == 1, f'{name}: closed, the page has both again')
    act(page, 'review-record')
    page.locator('#dialog[open]').wait_for()
    check(page.locator('.fin').count() == 0 and page.evaluate("document.querySelector('#dialog').style.cssText") == '',
          f'{name}: other dialogs are as they were')
    context.close()


def readable(browser):
    for look in ('lamp', 'desk', 'book'):
        for theme in ('light', 'night'):
            context, page = open_puzzle(browser, 'witness', look=look, theme=theme)
            solve(page)
            settled(page)
            found = page.evaluate(CONTRAST)
            check(found['seen'] > 10 and not found['low'], f'{look} {theme}: every word can be read {found["low"]}')
            page.locator('#dialog #vo-rate button').nth(1).click()
            page.locator('#dialog #vo-rate .active').wait_for()
            page.locator('.fin [data-action="review-record"]').hover()
            page.wait_for_timeout(300)
            found = page.evaluate(CONTRAST)
            check(not found['low'], f'{look} {theme}: also a rating given, and under the pointer {found["low"]}')
            page.screenshot(path=str(OUT / f'look-{look}-{theme}.png'))
            context.close()


def bows(browser):
    """What moves when a board is solved, and in which order. Every kind has its own way."""
    for kind in KINDS:
        if kind in ('dossier', 'witness'):
            continue
        context, page = open_puzzle(browser, kind)
        page.evaluate("""() => {
          const own = Element.prototype.animate; window.bow = [];
          Element.prototype.animate = function (...a) {
            const cell = this.closest('[data-cell]');
            if (this.closest('#app')) window.bow.push({ cell: cell ? Number(cell.dataset.cell) : -1, says: parseInt(cell?.textContent, 10) || 0,
              kind: (cell || this).getAttribute('class') || this.tagName, at: a[1].delay, ends: a[1].delay + a[1].duration });
            return own.apply(this, a);
          } }""")
        p = solve(page)
        settled(page)
        bow = page.evaluate('window.bow')
        n, late = p['size'], {}
        for x in bow:
            late.setdefault(x['cell'], x['at'])
        check(bow and max(x['ends'] for x in bow) < 1400, f'{kind}: {len(bow)} parts bow, and are still again in time')
        if kind in ('trail', 'sudoku', 'futoshiki'):
            told = [x['at'] for x in sorted(bow, key=lambda x: x['says'])]
            check(len(bow) == n * n and told == sorted(told) and len(set(told)) == len({x['says'] for x in bow}), f'{kind}: the numbers go one after another')
        elif kind == 'network':
            # As many steps as there are tiles on the way, read from the wires as they are drawn.
            wires = page.evaluate('''() => [...document.querySelectorAll('#app [data-cell]')].map((el) =>
              [...el.querySelectorAll('.pipe')].map((w) => w.getAttribute('d').split('L')[1].split(' ').map(Number)))''')
            far, line = {p['source']: 0}, [p['source']]
            for i in line:
                for x, y in wires[i]:
                    to = i + (x > 99) - (x < 0) + n * ((y > 99) - (y < 0))
                    if to not in far:
                        far[to] = far[i] + 1
                        line.append(to)
            pace = 620 / max(far.values())
            check(len(far) == n * n and all(abs(late[i] - step * pace) < 1 for i, step in far.items()), 'network: the signal goes out from its source along the wires')
        elif kind == 'nonogram':
            middle = min(late, key=lambda i: abs(i // n - (n - 1) / 2) + abs(i % n - (n - 1) / 2))
            check(set(late) == {i for i, v in enumerate(p['solution']) if v == 1} and late[middle] == min(late.values()) < max(late.values()),
                  'nonogram: the picture opens from its middle, and the empty squares keep still')
        elif kind == 'aquarium':
            check(all('wet' in x['kind'] for x in bow) and late[max(late)] < late[min(late)], 'aquarium: the water moves from the bottom up')
        elif kind == 'lightup':
            lamps = {x['cell'] for x in bow if 'lantern' in x['kind']}
            check(lamps and all(late[i] == 0 for i in lamps) and max(late.values()) > 0, 'lightup: the light goes out from the lanterns')
        elif kind == 'tents':
            check(set(late) == set(p['trees']) | {i for i, v in enumerate(p['solution']) if v == 1}, 'tents: the tents and the trees, and not the grass')
        elif kind == 'binary':
            check(len(late) == n * n and len({x['kind'].split()[-1] for x in bow} & {'sun-cell', 'moon-cell'}) == 2, 'binary: suns and moons turn')
        elif kind == 'bridges':
            laid = [x['at'] for x in bow if x['cell'] < 0]
            check(laid and min(laid) == 0 < max(laid) and len(late) == len(p['islands']) + 1, 'bridges: the bridges are laid and the islands rise')
        context.close()


def edges(browser):
    # The evidence is under the board here, so the ending takes the room beside it.
    for puzzle, width, height in (('sudoku-01', 1051, 800), ('sudoku-01', 1093, 520), ('after-hours-hard-nonogram-03', 1280, 800)):
        context, page = open_puzzle(browser, 'sudoku', width, height, book=f'/#/play/{puzzle}')
        solve(page)
        settled(page)
        page.screenshot(path=str(OUT / f'beside-{puzzle}-{width}.png'))
        panel, board = box(page, '.fin'), box(page, '#app .grid-shell')
        check(board[1] >= 0 and panel[0] >= board[2] - 1 and panel[2] <= width and panel[3] <= height, f'{puzzle} {width}x{height}: the finished board is beside the ending, not under it')
        context.close()

    for kind, width, height in (('bridges', 844, 390), ('nonogram', 667, 375), ('sudoku', 640, 360), ('nonogram', 844, 390)):
        context, page = open_puzzle(browser, kind, width, height)
        solve(page)
        settled(page)
        page.screenshot(path=str(OUT / f'side-{kind}-{width}.png'))
        way, panel = box(page, '.fin [data-action="next"]'), box(page, '.fin')
        board = box(page, '#app .bridge-map' if kind == 'bridges' else '#app .grid-shell')
        hidden = max(0, board[2] - panel[0]) / (board[2] - board[0])
        check(way[3] <= height and panel[2] <= width and hidden < (0.35 if width == 640 else 0.05), f'{kind} {width}x{height}, a phone on its side: the way on is in view, and the board beside it ({hidden:.0%} covered)')
        if width < 844:
            context.close()
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_function("() => !document.querySelector('#dialog').classList.contains('fin-side')")
    panel = box(page, '.fin')
    check(panel[0] >= 0 and panel[2] <= 390 and panel[3] <= 844, 'turned upright, the ending moves under the board')
    page.screenshot(path=str(OUT / 'turned.png'))
    context.close()

    # The second is a small phone with the browser's own bars, or half of a split screen.
    for height in (568, 460):
        context, page = open_puzzle(browser, 'dossier', 320, height)
        solve(page)
        settled(page)
        page.screenshot(path=str(OUT / f'small-{height}.png'))
        panel, way = box(page, '.fin'), box(page, '.fin [data-action="next"]')
        check(panel[1] >= 0 and panel[3] <= height and way[3] <= height and panel[2] - panel[0] > 290, f'320x{height}: it fits, and uses the width')
        context.close()

    context, page = open_puzzle(browser, 'sudoku', reduced_motion='reduce')
    page.evaluate("() => { const own = Element.prototype.animate; window.moved = 0; Element.prototype.animate = function (...a) { window.moved++; return own.apply(this, a) } }")
    solve(page)
    page.locator('#dialog #ev-send').wait_for()
    still = page.evaluate("getComputedStyle(document.querySelector('.fin')).animationName + getComputedStyle(document.querySelector('.fin-stamp')).animationName")
    check(page.evaluate('window.moved') == 0 and still == 'nonenone', 'reduced motion: nothing moves')
    first = page.locator('.fin [data-next]').get_attribute('data-next')
    # The new name does not wait for the collector, which never answers here.
    held = []
    page.route(lambda url: not url.startswith(PRIMARY + '/'), lambda route: held.append(route))
    page.locator('.fin #vo-too-easy').click()
    page.wait_for_function("(was) => document.querySelector('.fin [data-next]').dataset.next !== was", arg=first, timeout=2500)
    said = page.locator('.fin [data-next]').get_attribute('data-next')
    check(held, 'the rating is still on its way')
    for route in held:
        route.abort()
    page.locator('.fin [data-action="next"]').click()
    page.wait_for_function("() => !location.hash.includes('sudoku-01') && document.querySelector('.playing') && !AlibiDiagnostics.getCurrent().completedAt")
    came = page.evaluate('AlibiDiagnostics.getCurrent().puzzle')
    check(said == f"{came['title']} · {came['difficulty']}", f'the way on says where it goes, also after a rating: {first}, then {said}')
    check(not page.evaluate("document.querySelector('#dialog').open") and page.locator('#ev-send, #vo-rate').count() == 0,
          'the way on opens another puzzle, and nothing stays behind')
    page.goto(PRIMARY + '/#/play/sudoku-01')
    page.locator('#app .play-end #ev-send').wait_for()
    page.locator('#app .play-end #vo-rate').wait_for()
    check(page.locator('#ev-send, #vo-rate').count() == 2, 'back at the solved one, it can still be rated and sent')
    context.close()

    context, page = open_puzzle(browser, 'sudoku', missing=True)
    solve(page)
    page.locator('#dialog[open]').wait_for()
    check(page.locator('.fin').count() == 0 and page.locator('#dialog h2').inner_text() == 'Puzzle solved.'
          and page.locator('#dialog .success-icon').is_visible(), 'without the file the plain dialog tells it')
    context.close()

    for width, height in ((390, 844), (320, 568)):
        context, page = open_puzzle(browser, 'witness', width, height, book='/#/play/bellweather-witness-03?book=last-light-at-bellweather')
        solve(page)
        page.locator(FIN).wait_for()
        page.wait_for_timeout(1800)
        page.screenshot(path=str(OUT / f'chapter-{width}.png'))
        panel = box(page, '.fin')
        check(page.locator('.fin h2').inner_text() == 'Chapter 1 of 6 complete.' and page.locator('.fin .chapter-reveal p').inner_text() != ''
              and panel[1] >= 0 and panel[3] <= height, f'{width}: a chapter names its place, shows what it reveals, and fits')
        found = page.evaluate(CONTRAST)
        check(not found['low'], f'{width}: what a chapter reveals can be read {found["low"]}')
        check('case closed' not in page.locator('#dialog').inner_text().lower() and box(page, '.fin [data-action="next"]')[3] <= panel[3],
              f'{width}: it does not close the case, and the way on is in view')
        page.locator('.fin [data-action="next"]').click()
        page.wait_for_function("() => location.hash.includes('bellweather-witness-01')")
        context.close()

    # The last step can come from a hint, whose own dialog closes as the ending opens.
    context, page = open_puzzle(browser, 'sudoku')
    steps = moves(page, page.evaluate('AlibiDiagnostics.getCurrent().puzzle'))
    for step in steps[:-1]:
        for name, extra in step:
            act(page, name, extra)
    act(page, 'hint')
    page.locator('#dialog[open] [data-action="reveal-confirm"]').click()
    page.locator('#dialog[open] [data-action="reveal-apply"]').click()
    settled(page)
    panel, board = box(page, '.fin'), box(page, '#app .grid-shell')
    check(page.evaluate('AlibiDiagnostics.getCurrent().hints') == 1 and panel[1] >= board[3] - 1
          and page.evaluate("document.querySelector('#dialog').style.cssText") != '', 'solved by a revealed step, the ending has its place and both its parts')
    context.close()

    # Closed at once, before the page has been drawn again.
    context, page = open_puzzle(browser, 'sudoku')
    steps = moves(page, page.evaluate('AlibiDiagnostics.getCurrent().puzzle'))
    for step in steps[:-1]:
        for name, extra in step:
            act(page, name, extra)
    act(page, *steps[-1][0])
    page.evaluate("""(q) => {
      // Frames wait, so the dialog closes first whatever the speed of this computer.
      const own = window.requestAnimationFrame, held = [];
      window.requestAnimationFrame = (f) => held.push(f);
      document.querySelector('#app [data-action=value]' + q).click();
      document.querySelector('#dialog').close();
      setTimeout(() => { window.requestAnimationFrame = own; held.forEach((f) => own(f)); }, 100);
    }""", steps[-1][1][1])
    page.wait_for_timeout(600)
    check(page.locator('#app .play-end #vo-rate').count() == 1 and page.locator('#app .play-end #ev-send').count() == 1,
          'closed at once, the page keeps the rating and the envelope')
    context.close()

    # What the board does when it is solved keeps every island on its bridges.
    context, page = open_puzzle(browser, 'bridges')
    page.evaluate("""() => {
      const own = Element.prototype.animate; window.slip = [];
      Element.prototype.animate = function (...a) {
        if (!this.matches('.island')) return own.apply(this, a);
        const x = own.apply(this, a), at = () => { const r = this.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
        x.pause(); x.currentTime = 0; const from = at();
        x.currentTime = a[1].delay + a[1].duration / 2; const to = at();
        window.slip.push(Math.hypot(to[0] - from[0], to[1] - from[1])); x.finish(); return x;
      } }""")
    solve(page)
    settled(page)
    slip = page.evaluate('window.slip')
    check(len(slip) == 4 and 3 < max(slip) < 9, f'the islands rise and stay on their lines {[round(x, 1) for x in slip]}')
    context.close()

    # A solved puzzle opened again is a page, not a second ending.
    context, page = open_puzzle(browser, 'sudoku')
    solve(page)
    settled(page)
    page.keyboard.press('Escape')
    page.wait_for_timeout(600)
    page.reload()
    page.locator('.play-end').wait_for()
    page.wait_for_timeout(600)
    check(page.locator('.fin').count() == 0, 'opened again, it does not end a second time')
    context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True)
    try:
        for width, height in ((390, 844), (1280, 800)):
            for kind in KINDS:
                ends(browser, kind, width, height)
        readable(browser)
        bows(browser)
        edges(browser)
        check(not errors, f'no page errors {errors}')
    finally:
        browser.close()
