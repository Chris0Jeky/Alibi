"""The lamplit table for crime scenes, through real controls on a real origin.

Covers tap, drag and keys; one-step notes and their undo; marks made on the ordinary page; the
look settings; plain light on slow frames and with reduced motion; the ordinary page when the
optional chunk is missing; offline use once seen; the ending; and the plan staying on screen at
390 and 1280 px. Simulated viewports, not a physical device.

    npm start                      # serves dist/ on http://127.0.0.1:8797
    PYTHONUTF8=1 py -3 tests/browser_table.py
"""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = os.environ.get('ALIBI_URL', 'http://127.0.0.1:8797').rstrip('/')
OUT = Path(os.environ.get('ALIBI_RESULTS', str(ROOT / 'test-results' / 'table')))
OUT.mkdir(parents=True, exist_ok=True)
SCENE = 'scene-01'
CHUNK = '**/assets/table.*.js'
# requestAnimationFrame at 20 frames a second, as a struggling phone would draw.
SLOW = """globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 50);"""
errors = []


def check(value, label):
    assert value, label
    print('PASS', label, flush=True)


def state(page):
    return page.evaluate('AlibiDiagnostics.getCurrent().state')


def wait_state(page, test, arg=None):
    page.wait_for_function(f'(x) => (({test})(AlibiDiagnostics.getCurrent().state, x))', arg=arg)


def open_scene(page, ready='.tb-cell'):
    page.goto(f'{URL}/#/play/{SCENE}')
    page.wait_for_selector(ready)
    page.wait_for_timeout(300)
    if page.locator('dialog[open] [data-action="close-dialog"]').count():
        page.locator('dialog[open] [data-action="close-dialog"]').click()
        page.wait_for_function("!document.querySelector('#dialog').open")
    return page.evaluate('AlibiDiagnostics.getCurrent().puzzle')


def new_page(browser, width=390, height=844, **options):
    phone = width < 900
    context = browser.new_context(
        viewport={'width': width, 'height': height}, has_touch=phone, is_mobile=phone, **options
    )
    page = context.new_page()
    page.set_default_timeout(8000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    return context, page


def plan_on_screen(page):
    return page.evaluate(
        """() => {
          const r = document.querySelector('.tb-board').getBoundingClientRect();
          return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
            document.documentElement.scrollHeight <= innerHeight;
        }"""
    )


def open_squares(puzzle, placements, who):
    n, things = puzzle['size'], {o['cell'] for o in puzzle['objects']}
    others = [c for w, c in placements.items() if w != who]
    return {
        i
        for i in range(n * n)
        if i not in things and all(i % n != c % n and i // n != c // n for c in others)
    }


def lit(page):
    return set(page.evaluate("[...document.querySelectorAll('.tb-tone')].flatMap((e, i) => e.classList.contains('tb-lit') ? [i] : [])"))


def drag(page, source, target):
    a, b = page.locator(source).bounding_box(), page.locator(target).bounding_box()
    page.mouse.move(a['x'] + a['width'] / 2, a['y'] + a['height'] / 3)
    page.mouse.down()
    page.mouse.move(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2, steps=8)
    page.mouse.up()


def play_through(browser, width, height):
    context, page = new_page(browser, width, height)
    puzzle = open_scene(page)
    solution, people = puzzle['solution'], [p['id'] for p in puzzle['people']]
    size = f'{width}px'
    check(plan_on_screen(page), f'{size}: the whole plan is on screen and the page does not scroll')
    check(page.locator('.tb a, .tb [data-action="back-to-collection"]').count() == 1, f'{size}: one way back')

    # Tap a person, see their open squares, tap a square.
    page.locator(f'#who-{people[0]}').click()
    check(lit(page) == open_squares(puzzle, {}, people[0]), f'{size}: every open square is lit')
    page.locator(f'#cell-{solution[people[0]]}').click()
    wait_state(page, '(s, w) => s.placements[w] !== undefined', people[0])
    check(state(page)['placements'] == {people[0]: solution[people[0]]}, f'{size}: tap then tap places')
    check(not lit(page), f'{size}: the light goes back to the room')
    page.locator(f'#who-{people[1]}').click()
    check(
        lit(page) == open_squares(puzzle, state(page)['placements'], people[1]),
        f'{size}: a placed person closes their row and column',
    )
    page.locator(f'#who-{people[1]}').click()
    check(not lit(page), f'{size}: tapping the same person again puts them down')

    # Drag is an extra way to do the same thing, and one Undo takes it back.
    drag(page, f'#who-{people[1]}', f'#cell-{solution[people[1]]}')
    wait_state(page, '(s, w) => s.placements[w] !== undefined', people[1])
    check(state(page)['placements'][people[1]] == solution[people[1]], f'{size}: drag places')
    page.locator('#tb-undo').click()
    wait_state(page, '(s, w) => s.placements[w] === undefined', people[1])
    check(True, f'{size}: one Undo takes a drag back')

    # Evidence and menu open over the table and give focus back.
    if page.locator('#tb-clues').is_visible():
        page.locator('#tb-clues').click()
        page.wait_for_selector('.tb-evidence.tb-up')
        page.wait_for_timeout(400)
        check(page.locator('.tb-clue').first.is_visible(), f'{size}: the clues open')
        page.keyboard.press('Escape')
        check(page.evaluate("document.activeElement.id") == 'tb-clues', f'{size}: closing the clues returns focus')
    else:
        check(page.locator('.tb-clue').first.is_visible(), f'{size}: the clues stay beside the plan')
    page.locator('#tb-menu').click()
    page.locator('#play-pause').click()
    page.wait_for_selector('.paused-cover')
    check(not page.locator('.tb-board, .tb-evidence').count(), f'{size}: a pause puts the plan and the clues away')
    page.locator('.paused-cover button').click()
    page.wait_for_selector('.tb-board')
    check(plan_on_screen(page), f'{size}: the plan is still whole after a pause')

    # The ending: question, a wrong answer, the right one, one large way on.
    for who in people[1:]:
        page.locator(f'#who-{who}').click()
        page.locator(f'#cell-{solution[who]}').click()
    page.wait_for_selector('.tb-suspects')
    rooms, victim = puzzle['rooms'], puzzle['victim']
    room = rooms[solution[victim]]
    culprit = next(w for w in people if w != victim and rooms[solution[w]] == room)
    wrong = next(w for w in people if w not in (victim, culprit))
    page.locator(f'#ask-{wrong}').click()
    page.wait_for_selector('.tb-ask .feedback')
    check(not page.locator('.tb-solved').count(), f'{size}: a wrong answer keeps the question open')
    check(plan_on_screen(page), f'{size}: the plan stays while the question is asked')
    page.locator(f'#ask-{culprit}').click()
    page.wait_for_selector('.tb-solved')
    page.wait_for_timeout(1000)
    check(page.locator('.tb-next').count() == 1 and not page.locator('dialog[open]').count(), f'{size}: one way on, no dialog')
    check(page.evaluate("document.activeElement.id") == 'tb-next', f'{size}: focus waits on the way on')
    page.screenshot(path=str(OUT / f'solved-{width}.png'))
    page.locator('#tb-next').click()
    page.wait_for_function('(id) => AlibiDiagnostics.getCurrent()?.puzzle.id !== id', arg=SCENE)
    check(page.evaluate('AlibiDiagnostics.getCurrent().puzzle.type') == 'scene', f'{size}: the way on opens another scene')
    context.close()


def keys_and_notes(browser):
    context, page = new_page(browser, 1280, 800)
    puzzle = open_scene(page)
    people = [p['id'] for p in puzzle['people']]
    free = sorted(open_squares(puzzle, {}, people[0]))
    page.locator(f'#cell-{free[0]}').focus()
    page.keyboard.press('1')
    page.keyboard.press('Enter')
    wait_state(page, '(s, w) => s.placements[w] !== undefined', people[0])
    check(state(page)['placements'] == {people[0]: free[0]}, 'keys: a number and Enter place someone')
    page.keyboard.press('ArrowDown')
    check(page.evaluate("document.activeElement.id") == f"cell-{free[0] + puzzle['size']}", 'keys: arrows move over the plan')
    page.keyboard.press('ArrowUp')
    page.keyboard.press('Delete')
    wait_state(page, '(s) => !Object.keys(s.placements).length')
    check(True, 'keys: Delete clears the square')

    # Notes go maybe, not, clear, and each is one step to undo.
    square, who = free[1], people[1]
    page.keyboard.press('n')
    page.keyboard.press('2')
    seen = []
    for _ in range(3):
        page.locator(f'#cell-{square}').click()
        s = state(page)
        seen.append((who in (s.get('candidates') or {}).get(str(square), []), square in s['notes'].get(who, [])))
    check(seen == [(True, False), (False, True), (False, False)], f'notes: maybe, not, clear {seen}')
    page.locator('#tb-undo').click()
    wait_state(page, '(s, x) => (s.notes[x[0]] || []).includes(x[1])', [who, square])
    page.locator('#tb-undo').click()
    wait_state(page, '(s, x) => (s.candidates?.[x[1]] || []).includes(x[0])', [who, square])
    check(not page.locator('.tb-cell s').count(), 'notes: one Undo per step')
    page.keyboard.press('Escape')
    page.locator(f'#cell-{free[2]}').click()
    wait_state(page, '(s, i) => (s.crosses || []).includes(i)', free[2])
    check(page.locator(f'#cell-{free[2]} .tb-cross').count() == 1, 'notes: with nobody in hand a square takes a cross')
    context.close()


def older_marks(browser):
    context, page = new_page(browser, 1280, 800, service_workers='block')
    page.route(CHUNK, lambda route: route.abort())
    puzzle = open_scene(page, '.scene-cell')
    check(not page.locator('.tb').count(), 'without its chunk a scene keeps the ordinary page')
    first = puzzle['people'][0]['id']
    a, b, c = sorted(open_squares(puzzle, {}, first))[:3]
    page.locator('.person-btn').first.click()
    # Repeat taps on the ordinary page: place, maybe, not, cross.
    for square, taps in ((a, 2), (b, 3), (c, 4)):
        for _ in range(taps):
            page.locator(f'[data-action="cell"][data-cell="{square}"]').click()
    before = state(page)
    check(before.get('candidates') and before['notes'].get(first) and before.get('crosses'), 'the ordinary page made all three marks')
    page.wait_for_timeout(700)
    page.unroute(CHUNK)
    page.reload()
    page.wait_for_selector('.tb-cell')
    check(state(page) == before, 'the table opens the same save unchanged')
    names = [page.locator(f'#cell-{i}').get_attribute('aria-label') for i in (a, b, c)]
    check('maybe' in names[0] and 'not' in names[1] and 'cross' in names[2], f'the table shows older marks {names}')
    context.close()


def light(browser):
    context, page = new_page(browser)
    puzzle = open_scene(page)
    who = '#who-' + puzzle['people'][0]['id']
    page.locator('#tb-menu').click()
    page.locator('#tb-look-squares').click()
    if page.locator('#tb-more').is_visible():
        page.keyboard.press('Escape')
    page.locator(who).click()
    check(not lit(page), 'look: open squares can stay unlit')
    page.locator('#tb-menu').click()
    page.locator('#tb-look-day').click()
    page.wait_for_selector('.tb-day')
    page.reload()
    page.wait_for_selector('.tb-day')
    page.locator(who).click()
    check(not lit(page), 'look: both choices last past a reload')
    context.close()

    context, page = new_page(browser)
    page.add_init_script(SLOW)
    puzzle = open_scene(page)
    plain = "document.documentElement.classList.contains('tb-plain')"
    check(not page.evaluate(plain), 'light: full until frames are measured')
    page.locator('#who-' + puzzle['people'][0]['id']).click()
    for person in puzzle['people'][:3]:
        page.locator('#who-' + person['id']).click()
        page.locator(f"#cell-{puzzle['solution'][person['id']]}").click()
        page.wait_for_timeout(700)
    check(page.evaluate(plain), 'light: slow frames turn it plain')
    context.close()

    context, page = new_page(browser, reduced_motion='reduce')
    puzzle = open_scene(page)
    page.locator('#who-' + puzzle['people'][0]['id']).click()
    moving = page.evaluate(
        "document.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 20).length"
    )
    check(moving == 0, 'light: reduced motion moves nothing')
    context.close()


def offline(browser):
    context, page = new_page(browser)
    open_scene(page)
    page.evaluate('navigator.serviceWorker.ready.then(() => 0)')
    page.wait_for_function(
        """async () => {
          for (const name of await caches.keys())
            if ((await (await caches.open(name)).keys()).some((r) => /\\/table\\.[a-f0-9]+\\.js$/.test(r.url))) return true;
        }"""
    )
    page.wait_for_function('navigator.serviceWorker.controller')
    context.set_offline(True)
    page.reload()
    page.wait_for_selector('.tb-cell')
    check(True, 'offline: a table seen once opens again without a network')
    context.close()


def printing(browser):
    context, page = new_page(browser, 1280, 800)
    open_scene(page)
    counts = page.evaluate(
        """() => {
          const count = () => [document.querySelectorAll('.tb').length, document.querySelectorAll('.scene-cell').length];
          dispatchEvent(new Event('beforeprint'));
          const paper = count();
          dispatchEvent(new Event('afterprint'));
          return [paper, count()];
        }"""
    )
    check(counts == [[0, 25], [1, 0]], f'print: paper gets the ordinary page, the table comes back {counts}')
    context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True)
    try:
        play_through(browser, 390, 844)
        play_through(browser, 1280, 800)
        keys_and_notes(browser)
        older_marks(browser)
        light(browser)
        offline(browser)
        printing(browser)
        check(not errors, f'no page errors {errors}')
    finally:
        browser.close()
