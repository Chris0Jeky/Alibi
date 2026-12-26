"""A phone and a laptop show the board and the tools of a puzzle together."""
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
LAPTOPS = [(1280, 800), (1366, 650), (1920, 950), (1051, 800), (900, 700), (820, 1066), (1280, 609), (1093, 520)]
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
    // Two keys never share a spot, or a click beside a number would give its neighbour.
    clash: keys.some((a, i) => keys.some((b, j) => i < j &&
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5)),
    low: Math.max(...[...dock.querySelectorAll('button')].map((b) => box(b).bottom)),
    right: board.right, wide: document.documentElement.scrollWidth > innerWidth + 1,
  };
}"""

ISLES = """() => {
  const p = AlibiDiagnostics.getCurrent().puzzle, at = new Set(p.islands.map((i) => i.cell)), n = p.size;
  const el = (c) => document.querySelector(`#cell-${c}`), missed = [], gaps = [];
  for (const c of at) for (const [to, ok] of [[c + 1, (c + 1) % n], [c + n, true]]) if (ok && at.has(to)) {
    el(c).scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const a = el(c).getBoundingClientRect(), b = el(to).getBoundingClientRect(), x = to === c + 1 ? 'x' : 'y', side = x === 'x' ? 'right' : 'bottom';
    gaps.push(b[x] - a[side]);
    // A tap just beside it still belongs to the first island.
    const mid = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    mid[x] = a[side] + 1;
    const hit = document.elementFromPoint(mid.x, mid.y);
    if (!el(c).contains(hit)) missed.push([c, to, mid.x, mid.y, hit?.id || hit?.className || String(hit)]);
  }
  return { pairs: gaps.length, gap: Math.min(...gaps), missed,
    fits: [...document.querySelectorAll('.island')].every((e) => [...e.querySelectorAll('strong, small')].every((t) => t.getBoundingClientRect().bottom <= e.getBoundingClientRect().bottom + 1)) };
}"""


def check(value, label, found=''):
    assert value, (label, found)
    print('PASS', label, flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--no-sandbox'])
    errors = []
    for width, height in SIZES + LAPTOPS:
        phone = (width, height) in SIZES
        context = browser.new_context(
            viewport={'width': width, 'height': height}, is_mobile=phone, has_touch=phone,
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
            if width > 501:
                check(found['beside'] and found['dock'] >= found['right'], name + 'the tools stand beside the board', found)
            check(found['cut'] <= 1 and found['panels'] == 2 * phone, name + 'none of it is cut, and Guide and My notes are there once', found)
            check(found['keys'] <= found['edge'] + 1 and not found['clash'], name + 'the first tools are on the screen with it, each in its own spot', found)
            if not phone:
                check(found['low'] <= height + 1, name + 'so are Undo, Hint and Check', found)
        # Islands next to each other leave room for the bridge between them, and a tap finds the nearest.
        page.evaluate('() => { location.hash = "#/play/interlock-bridges-02@1"; }')
        page.wait_for_function('() => AlibiDiagnostics.getCurrent()?.puzzle.id === "interlock-bridges-02"')
        for size in ('normal', 'enlarged'):
            isles = page.evaluate(ISLES)
            check(isles['pairs'] == 11 and isles['gap'] >= 4 and not isles['missed'] and isles['fits'], f'{width}x{height}: neighbouring islands stand apart at {size} size', isles)
            page.locator('#play-zoom').click()
        page.locator('#cell-36').click()
        page.locator('#cell-37').click()
        check(page.locator('.bridge-lines line').count() == 1, f'{width}x{height}: a bridge between two neighbours')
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
        if not phone:
            # The table of an Alibi file is there whole beside each of its clues, with its tools.
            page.evaluate('() => { location.hash = "#/play/bellweather-dossier-02@1"; }')
            page.wait_for_function('() => AlibiDiagnostics.getCurrent()?.puzzle.id === "bellweather-dossier-02"')
            page.locator('.logic-table').wait_for()
            page.locator('dialog[open]').wait_for()
            page.keyboard.press('Escape')
            page.locator('dialog[open]').wait_for(state='detached')
            clues = page.locator('.evidence-list > *')
            check(clues.count() == 9, f'{width}x{height}: nine clues')
            # As it opens: the last row clear of the bar with Undo, Hint and Check, and the clues inside the window.
            found = page.evaluate("""() => { scrollTo({ top: 0, behavior: 'instant' }); const y = (q, side) => document.querySelector(q).getBoundingClientRect()[side];
              return { table: y('.logic-table', 'bottom'), tools: y('.main-tools', 'top'), clues: y('.evidence-column', 'bottom') }; }""")
            check(height < 600 or (found['table'] <= min(found['tools'], height) + 1 and found['clues'] <= height + 1), f'{width}x{height}: an Alibi file opens with its whole table and the edge of its clues', found)
            for i in range(9):
                found = clues.nth(i).evaluate("""(clue) => {
                  scrollTo({ top: 0, behavior: 'instant' });
                  clue.scrollIntoView({ block: 'nearest', behavior: 'instant' });
                  const c = clue.getBoundingClientRect(), t = document.querySelector('.logic-table').getBoundingClientRect();
                  return { clue: [c.top, c.bottom, c.left], table: [t.top, t.bottom, t.right] };
                }""")
                check(found['table'][0] >= -1 and found['table'][1] <= height + 1 and found['clue'][0] >= -1 and found['clue'][1] <= height + 1 and found['clue'][2] >= found['table'][2], f'{width}x{height}: clue {i + 1} beside the whole table', found)
            # Marking a clue or a square draws the page again; the clues stay where they were.
            before = page.evaluate("document.querySelector('.evidence-column').scrollTop")
            clues.nth(8).click()
            page.locator('.logic-cell').nth(5).click()
            page.wait_for_function('() => AlibiDiagnostics.getCurrent().moves > 0')
            after = page.evaluate("document.querySelector('.evidence-column').scrollTop")
            check(before > 0 and abs(before - after) <= 1, f'{width}x{height}: a mark leaves the clues where they were', [before, after])
            page.evaluate('() => { location.hash = "#/play/sudoku-01@1"; }')
            page.wait_for_function('() => AlibiDiagnostics.getCurrent()?.puzzle.id === "sudoku-01"')
            # Enlarging a board gives it more room, and a large picture opens whole.
            page.locator('.board-scroll').wait_for()
            page.locator('#play-zoom').click()
            frame = "() => { const f = document.querySelector('[data-scroll-key]'); return [f.scrollWidth - f.clientWidth, f.clientWidth, f.scrollHeight - f.clientHeight, f.clientHeight]; }"
            found = page.evaluate(frame)
            check(found[0] <= 1 and found[2] <= 1, f'{width}x{height}: an enlarged sudoku is there whole', found)
            page.evaluate('() => { location.hash = "#/play/after-hours-hard-nonogram-03@1"; }')
            page.wait_for_function('() => AlibiDiagnostics.getCurrent()?.puzzle.id === "after-hours-hard-nonogram-03"')
            page.locator('.large-grid').wait_for()
            page.evaluate("() => { document.activeElement?.blur(); scrollTo({ top: 0, behavior: 'instant' }); }")
            whole, cell = page.evaluate(frame), page.locator('.nono-cell').first.bounding_box()
            brush = page.locator('[data-action="brush"]').first.bounding_box()
            check(cell['width'] >= 24 and whole[0] <= 1 and whole[2] <= 1, f'{width}x{height}: a 15 by 15 picture opens whole, its squares 24 pixels or more', [whole, cell])
            check(brush['y'] + brush['height'] <= height, f'{width}x{height}: its brushes are on the screen', brush)
            page.locator('#play-zoom').click()
            found = page.evaluate(frame)
            check(found[1] >= 480 and found[3] >= 520, f'{width}x{height}: enlarged, it has a wide and high frame', found)
        context.close()
    check(not errors, 'no page errors ' + '; '.join(errors))
    browser.close()
