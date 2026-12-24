"""The lamplit table for crime scenes, through real controls on a real origin.

Covers tap, drag and keys; one-step notes and their undo; marks made on the ordinary page; the
look settings; plain light on slow frames and with reduced motion; the ordinary page when the
optional chunk is missing; offline use once seen; the ending; and the plan staying on screen at
390 and 1280 px. Simulated viewports, not a physical device.

    npm start                      # serves dist/ on http://127.0.0.1:8797
    PYTHONUTF8=1 py -3 tests/browser_table.py
"""
import mimetypes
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
        page.wait_for_function("() => !document.querySelector('#dialog').open")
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
        check(page.evaluate("getComputedStyle(document.querySelector('.tb-evidence')).transitionDuration") == '0s'
              and page.evaluate("document.getAnimations().filter((a) => a.effect.target.closest('.tb-evidence')).length") == 0,
              f'{size}: and keep still after a move')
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
    page.locator('#tb-menu').click()
    page.locator('#tb-look-back').click()
    page.keyboard.press('Home')
    check(not page.locator('.tb-cell .tb-disc').count(), f'{size}: a solved scene can be looked back over')
    page.keyboard.press('Escape')
    check(
        page.locator('.tb-solved').count() == 1 and page.evaluate('!!AlibiDiagnostics.getCurrent().completedAt'),
        f'{size}: and stays solved',
    )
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
    page.keyboard.press('2')
    seen = []
    for _ in range(4):
        page.locator(f'#cell-{free[2]}').click()
        s = state(page)
        seen.append((free[2] in (s.get('crosses') or []), who in (s.get('candidates') or {}).get(str(free[2]), []), free[2] in s['notes'].get(who, [])))
    check(
        seen == [(False, False, False), (False, True, False), (False, False, True), (False, False, False)],
        f'notes: on a crossed square the cross comes off first {seen}',
    )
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
    check(not page.locator('#tb-room > i').is_visible(), 'light: reduced motion has no lamp')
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
    page.wait_for_function('() => navigator.serviceWorker.controller')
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
    page.keyboard.press('n')
    page.locator('.tb-seat').first.click()
    page.evaluate("dispatchEvent(new Event('beforeprint')), dispatchEvent(new Event('afterprint'))")
    check(
        page.locator('.tb-seat[aria-pressed="true"]').count() == 1
        and page.locator('#tb-notes').get_attribute('aria-pressed') == 'true',
        'print: what was in hand is still in hand',
    )
    page.evaluate("location.hash = '#/home'")
    page.wait_for_function("() => !document.querySelector('.tb')")
    page.evaluate(f"location.hash = '#/play/{SCENE}'")
    page.wait_for_selector('.tb-cell')
    check(not page.locator('.tb-seat[aria-pressed="true"]').count(), 'coming back finds nobody in hand')
    page.emulate_media(media='print')
    page.reload()
    page.wait_for_selector('.scene-cell', state='attached')
    check(not page.locator('.tb').count(), 'print: a scene opened for paper is the ordinary page')
    context.close()


def clue_squares(browser):
    for width, height in ((390, 844), (1280, 800)):
        context, page = new_page(browser, width, height)
        puzzle = open_scene(page)
        size, phone = f'{width}px clues', width < 900

        def striped():
            d = page.locator('#tb-may').get_attribute('d') or ''
            return {int(x) // 100 + int(y) // 100 * puzzle['size'] for x, y in (m.split('h')[0].split() for m in d.split('M')[1:])}

        def choose(i):
            if phone:
                page.locator('#tb-clues').click()
                page.wait_for_selector('.tb-evidence.tb-up')
            page.locator(f'#tb-clue-{i}').click()

        def expected(i, placements, hand=None):
            # Written out again from the clue kinds, so it does not lean on the code under test.
            clue, n = puzzle['clues'][i], puzzle['size']
            apart = lambda c, d: d // n != c // n and d % n != c % n
            free = [c for c in range(n * n) if c not in {o['cell'] for o in puzzle['objects']}]
            if clue['kind'] == 'edge':
                return {c for c in free if c // n in (0, n - 1) or c % n in (0, n - 1)}
            assert clue['kind'] == 'above', clue
            if clue['other'] in placements:
                other = placements[clue['other']]
                return {c for c in free if c // n < other // n and apart(c, other)}
            if clue['who'] in placements:
                other = placements[clue['who']]
                return {c for c in free if c // n > other // n and apart(c, other)}
            if hand == clue['other']:
                return {c for c in free if any(d // n < c // n and apart(c, d) for d in free)}
            return {c for c in free if any(d // n > c // n and apart(c, d) for d in free)}

        edge = next(i for i, c in enumerate(puzzle['clues']) if c['kind'] == 'edge')
        above = next(i for i, c in enumerate(puzzle['clues']) if c['kind'] == 'above')
        clue, solution = puzzle['clues'][above], puzzle['solution']
        before = state(page)
        choose(edge)
        check(striped() == expected(edge, {}), f'{size}: a chosen clue stripes the squares it allows')
        check(not page.locator('.tb-evidence.tb-up').count() and plan_on_screen(page), f'{size}: the plan is in view')
        check(page.evaluate('document.activeElement.id') == ('tb-said-' if phone else 'tb-clue-') + str(edge), f'{size}: focus stays on the clue')
        check(state(page) == before, f'{size}: looking changes nothing that is saved')
        page.keyboard.press('Escape')
        check(not striped(), f'{size}: Escape puts the clue away')
        choose(above)
        check(striped() == expected(above, {}), f'{size}: a clue about two people counts both')
        page.screenshot(path=str(OUT / f'clue-{width}.png'))
        fits = page.evaluate("[...document.querySelectorAll('.tb-cell')].flatMap((e, i) => e.getAttribute('aria-describedby') === 'tb-fits' ? [i] : [])")
        check(set(fits) == striped(), f'{size}: each striped square says so to a screen reader')
        page.locator(f"#who-{clue['other']}").click()
        check(striped() == expected(above, {}, clue['other']), f'{size}: the stripes follow whoever is in hand')
        page.keyboard.press('n')
        if phone:
            check(page.locator('.tb-slip .feedback').count() == 1 and page.locator(f'#tb-said-{above}').is_visible(), f'{size}: a reply does not hide the chosen clue')
        page.keyboard.press('n')
        page.locator(f"#who-{clue['who']}").click()
        check(striped() and lit(page) == open_squares(puzzle, {}, clue['who']), f'{size}: picking up someone it names keeps the stripes')
        page.locator(f"#cell-{solution[clue['who']]}").click()
        wait_state(page, '(s, w) => s.placements[w] !== undefined', clue['who'])
        check(not striped(), f'{size}: placing them puts the clue away')
        choose(above)
        check(striped() == expected(above, {clue['who']: solution[clue['who']]}), f'{size}: then it speaks about the other one')
        kept = page.evaluate('document.activeElement.id')
        page.keyboard.press('Control+z')
        wait_state(page, '(s, w) => s.placements[w] === undefined', clue['who'])
        check(page.evaluate('document.activeElement.id') == kept and striped() == expected(above, {}), f'{size}: an Undo keeps the clue and the focus')
        stranger = next(p['id'] for p in puzzle['people'] if p['id'] not in (clue['who'], clue['other']))
        page.locator(f'#who-{stranger}').click()
        check(not striped(), f'{size}: picking up anyone else puts the clue away')
        if phone:
            page.locator('#tb-clues').click()
        page.locator(f'#clue-{edge}').click()
        wait_state(page, '(s, i) => s.clueMarks.includes(i)', edge)
        check(not striped(), f'{size}: the number ticks a clue off without choosing it')
        context.close()


def look_back(browser):
    for width, height in ((390, 844), (1280, 800)):
        context, page = new_page(browser, width, height)
        puzzle = open_scene(page)
        size, solution = f'{width}px look back', puzzle['solution']
        a, b = [p['id'] for p in puzzle['people']][:2]
        spare = next(c for c in sorted(open_squares(puzzle, {b: solution[b]}, a)) if c != solution[a])
        page.locator('#tb-menu').click()
        check(page.locator('#tb-look-back').is_disabled(), f'{size}: nothing to look back at on an empty plan')
        page.keyboard.press('Escape')
        for who, cell in ((a, solution[a]), (b, solution[b]), (a, spare)):
            page.locator(f'#who-{who}').click()
            page.locator(f'#cell-{cell}').click()
        now = state(page)
        writes = page.evaluate('AlibiDiagnostics.getCurrent().moves')

        def begin():
            page.locator('#tb-menu').click()
            page.locator('#tb-look-back').click()
            page.wait_for_selector('#tb-past')

        def standing():
            return page.evaluate("[...document.querySelectorAll('.tb-cell')].flatMap((e, i) => e.querySelector('.tb-disc') ? [i] : [])")

        begin()
        check(page.evaluate('document.activeElement.id') == 'tb-past' and page.locator('#tb-past').input_value() == '3', f'{size}: it starts at now, on the slider')
        page.keyboard.press('ArrowLeft')
        gliding = page.evaluate("document.getAnimations().filter((x) => x.effect.target.closest?.('.tb-disc') && x.effect.getKeyframes()[0].translate).length")
        check(standing() == sorted([solution[a], solution[b]]) and gliding == 1, f'{size}: one move back, and the piece travels')
        page.keyboard.press('Home')
        check(standing() == [], f'{size}: back to the empty plan')
        check(state(page) == now and page.evaluate('AlibiDiagnostics.getCurrent().moves') == writes, f'{size}: looking changes nothing that is saved')
        check(plan_on_screen(page), f'{size}: the plan stays whole')
        page.locator('.tb-cell[tabindex="0"]').focus()
        spot = page.evaluate('document.activeElement.id')
        page.keyboard.press('ArrowDown')
        check(page.evaluate('document.activeElement.id') == f"cell-{int(spot[5:]) + puzzle['size']}", f'{size}: arrows still walk the plan')
        if width > 900:
            clue = page.locator('#tb-clue-0')
            check(clue.is_disabled() and page.get_by_role('button', name=clue.inner_text()).count() == 1, f'{size}: the clues can be read and not changed')
        page.locator(f'#cell-{spare}').click()
        page.locator('#tb-past').focus()
        page.keyboard.press('Control+z')
        check(state(page) == now, f'{size}: the board does not answer while looking back')
        page.keyboard.press('Escape')
        check(standing() == sorted([spare, solution[b]]) and page.locator('.tb-dock').is_visible(), f'{size}: Escape comes back to now')
        begin()
        page.keyboard.press('ArrowLeft')
        page.keyboard.press('ArrowLeft')
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT / f'back-{width}.png'))
        page.locator('#tb-from').click()
        wait_state(page, '(s) => Object.keys(s.placements).length === 1')
        check(state(page)['placements'] == {a: solution[a]}, f'{size}: play goes on from the chosen move')
        begin()
        page.keyboard.press('End')
        page.locator('#tb-from').click()
        wait_state(page, '(s) => Object.keys(s.placements).length === 2')
        check(state(page) == now, f'{size}: the later moves are still there to return to')
        page.wait_for_timeout(700)
        page.reload()
        page.wait_for_selector('.tb-cell')
        check(state(page) == now, f'{size}: and that is what is saved')
        context.close()


def look_back_ends(browser):
    context, page = new_page(browser, 1280, 800, service_workers='block')
    late = []
    page.route('**/assets/insights.*.js', lambda route: late.append(route))
    puzzle = open_scene(page)
    who = [p['id'] for p in puzzle['people']]

    def begin(on):
        on.locator('#tb-menu').click()
        on.locator('#tb-look-back').click()
        on.wait_for_selector('#tb-past')
        on.keyboard.press('ArrowLeft')

    page.locator(f'#who-{who[0]}').click()
    page.locator(f"#cell-{puzzle['solution'][who[0]]}").click()
    page.locator('#clue-2').click()
    wait_state(page, '(s) => s.clueMarks.includes(2)')
    page.locator('#clue-2').click()
    wait_state(page, '(s) => !s.clueMarks.includes(2)')
    begin(page)
    check(page.locator('#tb-told').inner_text() == 'Move 2 of 3. Clue 3 ticked off.', 'look back: a tick says which clue')
    page.keyboard.press('ArrowRight')
    check(page.locator('#tb-told').inner_text() == 'Move 3 of 3. Clue 3 no longer ticked off.', 'look back: and so does taking it back')
    page.keyboard.press('Home')
    check(page.locator('#tb-told').inner_text() == 'Move 0 of 3. An empty plan.', 'look back: the empty plan is named')
    page.keyboard.press('Escape')
    page.locator('#tb-hint').click()
    page.wait_for_timeout(300)
    begin(page)
    check(len(late) == 1, 'look back: the hint is still on its way')
    late[0].continue_()
    page.wait_for_timeout(700)
    check(not page.locator('#dialog').evaluate('(d) => d.open') and page.locator('#tb-past').is_visible(), 'look back: a late hint stays away')
    page.keyboard.press('Escape')
    page.locator('#tb-hint').click()
    page.wait_for_selector('#dialog[open]')
    check(True, 'look back: and opens when asked again')
    page.locator('#dialog [data-action="close-dialog"]').first.click()
    page.wait_for_timeout(700)
    # The same scene in a second tab: its move locks this one.
    other = context.new_page()
    other.set_default_timeout(8000)
    other.goto(f'{URL}/#/play/{SCENE}')
    other.wait_for_selector('.tb-cell')
    begin(page)
    other.locator(f'#who-{who[1]}').click()
    other.locator(f"#cell-{puzzle['solution'][who[1]]}").click()
    page.wait_for_selector('#tb-past', state='detached')
    check(page.locator('.tb-dock').is_visible() and page.locator('.tb-disc').first.is_visible(), 'look back: a move in another tab brings this one back to now')
    page.locator('#tb-menu').click()
    check(page.locator('#tb-look-back').is_disabled(), 'look back: closed while the save is locked')
    context.close()
    # More moves than are kept: the first one left is not the start.
    context, page = new_page(browser, 1280, 800)
    open_scene(page)
    for _ in range(81):
        page.locator('#clue-2').click()
    page.locator('#tb-undo').click()
    page.locator('#tb-menu').click()
    page.locator('#tb-look-back').click()
    page.keyboard.press('Home')
    check(page.locator('#tb-told').inner_text() == 'Move 0 of 80. As far back as is kept.', 'look back: a full line does not claim the start')
    # Playing on from there leaves a short line that still has no start.
    page.locator('#tb-from').click()
    page.locator('#clue-1').click()
    page.locator('#tb-menu').click()
    page.locator('#tb-look-back').click()
    page.keyboard.press('Home')
    check(page.locator('#tb-told').inner_text() == 'Move 0 of 1. As far back as is kept.', 'look back: nor does a short line cut from it')
    page.keyboard.press('Escape')
    # Taking a square sends one person back and seats another.
    free = [i for i in range(25) if not page.locator(f'#cell-{i}').get_attribute('aria-disabled')][0]
    for who in ('june', 'miles'):
        page.locator(f'#who-{who}').click()
        page.locator(f'#cell-{free}').click()
    page.locator('#tb-menu').click()
    page.locator('#tb-look-back').click()
    told = page.locator('#tb-told').inner_text()
    check('June back in the tray' in told and 'Miles to' in told, f'look back: a taken square names both people {told}')
    context.close()
    # Two answers in a row leave the same plan, so the words tell them apart.
    context, page = new_page(browser, 1280, 800)
    puzzle = open_scene(page)
    for who, cell in puzzle['solution'].items():
        page.locator(f'#who-{who}').click()
        page.locator(f'#cell-{cell}').click()
    victim = puzzle['rooms'][puzzle['solution'][puzzle['victim']]]
    guilty = next(w for w, c in puzzle['solution'].items() if w != puzzle['victim'] and puzzle['rooms'][c] == victim)
    names = {p['id']: p['name'].split(' ')[0] for p in puzzle['people']}
    wrong = next(w for w in names if w not in (guilty, puzzle['victim']))
    page.locator(f'#ask-{wrong}').click()
    page.wait_for_timeout(300)
    page.locator(f'#ask-{guilty}').click()
    page.wait_for_selector('.tb-stamp')
    page.locator('#tb-menu').click()
    page.locator('#tb-look-back').click()
    page.wait_for_selector('#tb-past')
    last = page.locator('#tb-told').inner_text()
    page.keyboard.press('ArrowLeft')
    check(names[guilty] in last and names[wrong] in page.locator('#tb-told').inner_text(), f'look back: an answer names who was accused {last}')
    page.keyboard.press('Escape')
    check(page.locator('.tb-stamp').is_visible(), 'look back: a solved scene is still solved afterwards')
    context.close()


def held_keys(browser):
    context, page = new_page(browser, 1280, 800)
    puzzle = open_scene(page)
    people = [p['id'] for p in puzzle['people']]
    free = sorted(open_squares(puzzle, {}, people[0]))

    def hold(key, times=4):
        for _ in range(times):  # each further down without an up is a repeat
            page.keyboard.down(key)
        page.keyboard.up(key)

    page.keyboard.press('1')
    page.locator(f'#cell-{free[0]}').focus()
    hold('Enter')
    check(state(page)['placements'] == {people[0]: free[0]}, 'held keys: Enter places once')
    page.keyboard.press('2')
    page.locator(f'#cell-{puzzle["solution"][people[1]]}').focus()
    page.keyboard.press('Enter')
    page.keyboard.down('Control')
    hold('z')
    page.keyboard.up('Control')
    check(list(state(page)['placements']) == [people[0]], 'held keys: Ctrl+Z takes back one move')

    # A restart keeps the same run, so what was in hand must be put down.
    page.keyboard.press('n')
    page.keyboard.press('2')
    page.locator('#tb-menu').click()
    page.locator('[data-action="restart"]').click()
    page.locator('[data-action="restart-confirm"]').click()
    page.wait_for_function("() => !document.querySelector('#dialog').open")
    check(
        page.locator('#tb-notes').get_attribute('aria-pressed') == 'false'
        and not page.locator('.tb-seat[aria-pressed="true"]').count()
        and not lit(page),
        'restart: notes are off and nobody is in hand',
    )
    context.close()


def clue_sheet(browser):
    context, page = new_page(browser)
    puzzle = open_scene(page)
    who = puzzle['people'][0]['id']
    page.locator(f'#who-{who}').click()
    page.locator(f"#cell-{puzzle['solution'][who]}").click()
    before = state(page)
    page.locator('#tb-clues').click()
    page.wait_for_selector('.tb-evidence.tb-up')
    reached = []
    for _ in range(20):
        page.keyboard.press('Shift+Tab')
        reached.append(page.evaluate("!!document.activeElement.closest('.tb-dock, .tb-tray, .tb-sheet, .tb-head')"))
    check(not any(reached), 'clue sheet: nothing under it takes focus')
    page.locator('#play-context-summary').focus()
    page.keyboard.press('Escape')
    check(
        page.evaluate('document.activeElement.id') == 'tb-clues' and not page.locator('.tb-dock').evaluate('(e) => e.inert'),
        'clue sheet: Escape closes it from inside its own disclosure',
    )
    page.keyboard.press('Enter')
    page.locator('#tb-close').focus()
    page.keyboard.press('Control+z')
    page.keyboard.press('2')
    check(state(page) == before, 'clue sheet: nothing under it answers to keys')
    page.set_viewport_size({'width': 1280, 'height': 800})
    page.wait_for_function("() => !document.querySelector('.tb-dock').inert")
    check(True, 'clue sheet: a wider window frees the table')
    context.close()


def small_windows(browser):
    for width, height in ((320, 568), (390, 400), (320, 460), (844, 390), (1280, 500)):
        context, page = new_page(browser, width, height)
        puzzle = open_scene(page)
        solution = puzzle['solution']
        for stage in ('open', 'question'):
            whole = page.evaluate(
                """async () => {
                  const box = document.querySelector('.tb-in'), out = [];
                  for (const y of [0, 9999]) {
                    box.scrollTop = y;
                    await new Promise((r) => setTimeout(r, 80));
                    const r = document.querySelector('.tb-board').getBoundingClientRect();
                    out.push(r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth);
                  }
                  const last = [...box.querySelectorAll('.tb-dock button, .tb-quiet button')].at(-1);
                  const r = last.getBoundingClientRect();
                  out.push(r.bottom <= innerHeight + 1 && last.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)));
                  box.scrollTop = 0;
                  return out;
                }"""
            )
            check(whole == [True] * 3, f'{width}x{height} {stage}: plan always whole, last control reachable {whole}')
            if stage == 'open':
                for who, cell in solution.items():
                    page.locator(f'#who-{who}').click()
                    page.locator(f'#cell-{cell}').click()
                page.wait_for_selector('.tb-suspects')
        page.screenshot(path=str(OUT / f'small-{width}x{height}.png'))
        context.close()


def notice_above(browser):
    for width, height in ((390, 844), (1280, 800)):
        context, page = new_page(browser, width, height)
        open_scene(page)
        # The hosted release puts its Beta notice in the page flow above the app.
        page.evaluate("document.body.insertAdjacentHTML('afterbegin', '<div data-pulseboard-bar style=height:96px>Beta notice</div>')")
        page.wait_for_timeout(200)
        box = page.locator('.tb-dock').bounding_box()
        check(plan_on_screen(page) and box['y'] + box['height'] <= height, f'{width}px: a notice above the app leaves the plan and the tools on screen')
        context.close()
    # So little height is left that the plan scrolls with the rest.
    context, page = new_page(browser, 390, 400)
    open_scene(page)
    page.evaluate("document.body.insertAdjacentHTML('afterbegin', '<div data-pulseboard-bar style=height:96px>Beta notice</div>')")
    page.locator('#tb-clues').click()
    page.wait_for_selector('.tb-evidence.tb-up')
    page.wait_for_timeout(400)
    page.locator('#tb-clue-2').click()
    page.wait_for_timeout(200)
    box = page.locator('.tb-board').bounding_box()
    check(box['y'] >= 95 and box['y'] + box['height'] <= 401, f'a short window under a notice: choosing a clue brings the plan back {box}')
    context.close()
    # One Escape at a time, and the chosen clue stays in the slip beside a message.
    context, page = new_page(browser, 320, 568)
    puzzle = open_scene(page)
    page.evaluate("document.documentElement.dataset.large = 'true'")
    who = puzzle['clues'][2]['who']
    page.locator('#tb-clues').click()
    page.wait_for_selector('.tb-evidence.tb-up')
    page.wait_for_timeout(400)
    page.locator('#tb-clue-2').click()
    page.locator(f'#who-{who}').click()
    page.locator('#tb-notes').click()
    slip, said = page.locator('.tb-slip').bounding_box(), page.locator('#tb-said-2').bounding_box()
    check(slip['y'] <= said['y'] + 1 and said['y'] < slip['y'] + slip['height'] - 20, 'a message leaves the chosen clue in view')
    page.keyboard.press('Escape')
    held = page.locator(f'#who-{who}').get_attribute('aria-pressed')
    check(not page.locator('#tb-said-2[aria-pressed="true"]').count() and held == 'true', 'Escape puts the clue away and keeps the person in hand')
    page.keyboard.press('Escape')
    check(page.locator(f'#who-{who}').get_attribute('aria-pressed') == 'false', 'a second Escape puts the person down')
    context.close()


def first_visit(browser):
    # A first visit finishes its offline setup while someone plays. Drawing the page again then took the
    # square from under a finger between lifting it and the click, and the tap was lost.
    context, page = new_page(browser, 390, 844)
    page.goto(f'{URL}/#/play/{SCENE}')
    page.wait_for_selector('.tb-cell')
    page.evaluate("document.querySelector('.tb').dataset.kept = 'yes'")
    page.wait_for_function('() => navigator.serviceWorker.controller && AlibiDiagnostics.getStatus().offlineReady')
    page.wait_for_timeout(500)
    check(page.evaluate("document.querySelector('.tb').dataset.kept") == 'yes', 'finishing offline setup leaves the table alone')
    # A link a friend sent earlier still opens without a connection, on the plain table if need be.
    page.reload()
    page.wait_for_selector('.tb-cell')
    page.wait_for_timeout(1000)
    context.set_offline(True)
    page.goto('about:blank')
    page.goto(f'{URL}/case/#/play/scene-02@1?sealed')
    page.wait_for_selector('.tb-cell')
    check(page.url.split('?')[0] == f'{URL}/#/play/scene-02@1' and page.evaluate('AlibiDiagnostics.getCurrent().puzzle.id') == 'scene-02', 'a sent case opens offline')
    context.close()


PRIMARY = 'https://alibi-after-hours-preview.commit-atlas.workers.dev'


def at_primary(route):
    # Only the primary address rates and sends puzzles, so serve this build there. Nothing leaves the browser.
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


def solve_scene(page):
    puzzle = page.evaluate('AlibiDiagnostics.getCurrent().puzzle')
    for who, cell in puzzle['solution'].items():
        page.locator(f'#who-{who}').click()
        page.locator(f'#cell-{cell}').click()
    room = puzzle['rooms'][puzzle['solution'][puzzle['victim']]]
    page.locator('#ask-' + next(w for w, c in puzzle['solution'].items() if w != puzzle['victim'] and puzzle['rooms'][c] == room)).click()
    return puzzle


def sealed_case(browser):
    link = f'/#/play/{SCENE}@1?sealed'
    for width, height in ((390, 844), (1280, 800)):
        context, page = new_page(browser, width, height, service_workers='block')
        context.route('**/*', at_primary)
        page.add_init_script('navigator.share = async (data) => { window.shared = data }')
        page.goto(PRIMARY + '/case' + link)
        page.locator('#ev-break').wait_for()
        check(page.url == PRIMARY + link, f'{width}: the link page opens the case')
        check(page.locator('#dialog[open]').count() == 0, f'{width}: no lesson in front of the envelope')
        check(page.evaluate("getComputedStyle(document.querySelector('.tb')).opacity") == '0', f'{width}: the plan stays hidden until the seal is broken')
        page.keyboard.press('1')
        check(page.locator('[data-hold][aria-pressed=true]').count() == 0, f'{width}: keys do not reach the table under the envelope')
        page.wait_for_timeout(700)
        page.screenshot(path=str(OUT / f'sealed-{width}.png'))
        page.locator('#ev-break').click() if width < 900 else page.keyboard.press('Enter')
        page.locator('dialog.ev').wait_for(state='detached')
        check(page.url == PRIMARY + link.removesuffix('?sealed'), f'{width}: once opened, the address is the plain puzzle')
        check('Pick someone up' in page.locator('#tb-slip').inner_text() and plan_on_screen(page), f'{width}: the plan is on the table with a first word of help')
        page.wait_for_timeout(700)
        puzzle = solve_scene(page)
        page.locator('#ev-send').click()
        page.wait_for_timeout(2000)
        page.screenshot(path=str(OUT / f'send-{width}.png'))
        page.locator('#ev-share').click()
        sent = page.evaluate('shared')
        check(sent['url'] == PRIMARY + '/case' + link and puzzle['title'] in sent['text'], f'{width}: sharing sends the title and the link')
        names = [w['name'] for w in puzzle['people']]
        check(sorted(sent) == ['text', 'title', 'url'] and not any(n in sent['text'] for n in names), f'{width}: and nothing about the answer')
        page.keyboard.press('Escape')
        page.locator('dialog.ev').wait_for(state='detached')
        check(page.evaluate('document.activeElement.id') == 'ev-send', f'{width}: closing goes back to where it was opened')
        page.goto(PRIMARY + link)
        page.wait_for_function('() => window.AlibiDiagnostics?.getCurrent()?.completedAt')
        page.wait_for_timeout(300)
        check(page.locator('dialog.ev').count() == 0 and page.locator('.tb-solved').is_visible(), f'{width}: a case already solved opens on its table')
        context.close()

    # Away from the primary address a case opens, and there is nothing to send. Plain light skips the show.
    context, page = new_page(browser, 390, 844, service_workers='block', reduced_motion='reduce')
    page.goto(URL + link)
    page.locator('#ev-break').click()
    check(page.locator('dialog.ev').count() == 0, 'reduced motion: the seal opens at once')
    solve_scene(page)
    page.locator('.tb-solved').wait_for()
    page.wait_for_timeout(300)
    check(page.locator('#ev-send').count() == 0, 'another address offers nothing to send')
    page.goto(URL + '/#/play/scene-03@1?sealed')
    page.locator('#ev-break').wait_for()
    page.evaluate("location.hash = '#/play/scene-02@1?sealed'")
    page.wait_for_function("() => AlibiDiagnostics.getCurrent()?.puzzle.id === 'scene-02'")
    page.locator('#ev-break').wait_for()
    check(page.url.endswith('scene-02@1?sealed'), 'a second case arrives in its own envelope')
    page.evaluate("location.hash = '#/library'")
    page.locator('dialog.ev').wait_for(state='detached')
    check(page.url.endswith('#/library'), 'leaving puts the envelope away')
    context.close()

    # A case left behind while its envelope was still loading does not touch the next puzzle.
    context, page = new_page(browser, 390, 844, service_workers='block')
    waiting = []
    context.route('**/assets/envelope.*.js', lambda route: waiting.append(route))
    page.goto(URL + link)
    page.wait_for_function("() => document.querySelector('.tb')?.inert")
    page.evaluate("location.hash = '#/play/scene-02@1?sealed'")
    page.wait_for_function("() => AlibiDiagnostics.getCurrent()?.puzzle.id === 'scene-02'")
    page.wait_for_timeout(300)
    for route in waiting:
        route.continue_()
    page.locator('#ev-break').first.wait_for()
    page.wait_for_timeout(500)
    check(page.locator('#ev-title').all_inner_texts() == [page.evaluate('AlibiDiagnostics.getCurrent().puzzle.title')], 'only the case in view opens its envelope')
    context.close()

    # A started case keeps its lesson for someone who has not seen it, as before.
    context, page = new_page(browser, 390, 844, service_workers='block')
    page.goto(f'{URL}/#/play/{SCENE}')
    page.locator('#dialog[open]').wait_for()
    page.evaluate("document.querySelector('#dialog').close()")
    page.locator('#who-june').click()
    page.locator('#cell-1').click()
    page.wait_for_function('() => AlibiDiagnostics.getCurrent().moves === 1 && !AlibiDiagnostics.getStatus().pendingSaves')
    page.evaluate("location.hash = '#/library'")
    page.wait_for_function('() => !AlibiDiagnostics.getCurrent()')
    page.goto(URL + link)
    page.locator('#dialog[open]').wait_for()
    check(page.locator('dialog.ev').count() == 0, 'a started case has no envelope, and its lesson is still offered')
    context.close()

    # Nobody can play behind the envelope, so the clock waits and nothing there answers a tap.
    context, page = new_page(browser, 390, 844, service_workers='block')
    page.clock.install()
    waiting = []
    context.route('**/assets/envelope.*.js', lambda route: waiting.append(route))
    page.goto(URL + link)
    page.wait_for_function("() => document.querySelector('.tb')?.inert")
    page.mouse.click(30, 26)
    page.wait_for_timeout(200)
    check(page.url.endswith('?sealed'), 'the hidden table does not answer a tap')
    page.clock.run_for(5000)
    page.wait_for_function("() => !document.querySelector('.tb').inert")
    check('Pick someone up' in page.locator('#tb-slip').inner_text(), 'a slow envelope is not waited for')
    waiting[0].abort()
    context.close()
    context, page = new_page(browser, 390, 844, service_workers='block')
    page.clock.install()
    page.goto(URL + link)
    page.locator('#ev-break').wait_for()
    page.clock.run_for(40000)
    page.evaluate("location.hash = '#/play/scene-02@1'")
    page.wait_for_function("() => AlibiDiagnostics.getCurrent()?.puzzle.id === 'scene-02'")
    page.evaluate(f"location.hash = '#/play/{SCENE}@1'")
    page.wait_for_function(f"() => AlibiDiagnostics.getCurrent()?.puzzle.id === '{SCENE}'")
    check(page.evaluate('AlibiDiagnostics.getCurrent().elapsed') < 5, 'time behind the envelope is not counted')
    context.close()

    # Without its chunk the case is still playable.
    context, page = new_page(browser, 390, 844, service_workers='block')
    context.route('**/assets/envelope.*.js', lambda route: route.abort())
    page.goto(URL + link)
    page.locator('#tb-slip .feedback').wait_for()
    check(page.evaluate("getComputedStyle(document.querySelector('.tb')).opacity") == '1', 'without the envelope the table opens by itself')
    context.close()


def rating_row(browser):
    for width, height, day in ((390, 844, False), (1280, 800, False), (390, 844, True)):
        context, page = new_page(browser, width, height, service_workers='block')
        context.route('**/*', at_primary)
        if day:
            page.add_init_script("localStorage.setItem('alibi:table:v1', '{\"day\":true}')")
        page.goto(f'{PRIMARY}/#/play/{SCENE}')
        page.wait_for_selector('.tb-cell')
        page.wait_for_timeout(500)
        if page.locator('#dialog[open]').count():
            page.locator('#dialog [data-action="close-dialog"]').first.click()
        solve_scene(page)
        page.locator('#vo-rate button').first.wait_for()
        page.locator('#vo-just-right').click()
        page.wait_for_timeout(1200)
        low = page.evaluate("""() => {
          const parse = (v) => (v.match(/[\\d.]+/g) || []).map(Number),
            lum = (c) => c.slice(0, 3).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
              .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0),
            behind = (el) => {
              const layers = [];
              for (; el; el = el.parentElement) layers.push(parse(getComputedStyle(el).backgroundColor));
              return layers.reverse().reduce((under, [r, g, b, a = 1]) =>
                [r, g, b].map((v, i) => v * a + under[i] * (1 - a)), [30, 24, 18]);
            };
          return [...document.querySelectorAll('#vo-rate button, #vo-rate-h')].map((el) => {
            const [a, b] = [lum(parse(getComputedStyle(el).color)), lum(behind(el))].sort((x, y) => y - x);
            return [el.innerText.trim(), Math.round(((a + 0.05) / (b + 0.05)) * 10) / 10, Math.round(el.getBoundingClientRect().height)];
          });
        }""")
        page.screenshot(path=str(OUT / f'rating-{width}{"-day" if day else ""}.png'))
        check(all(ratio >= 4.5 for _, ratio, _ in low) and all(h >= 44 for _, _, h in low[1:]), f'{width}px{" daylight" if day else ""}: the rating row can be read and tapped {low}')
        context.close()


def two_loads(browser):
    context, page = new_page(browser, 1280, 800, service_workers='block')
    waiting = []
    page.route(CHUNK, lambda route: waiting.append(route))
    page.goto(f'{URL}/#/play/{SCENE}')
    page.wait_for_selector('h1[role="status"]')
    check(True, 'a slow table says the puzzle is opening')
    page.wait_for_function("() => document.querySelectorAll('script[src*=\"/table.\"]').length")
    page.evaluate("location.hash = '#/play/scene-02'")
    page.wait_for_timeout(500)
    check(page.evaluate("document.querySelectorAll('script[src*=\"/table.\"]').length") == 1, 'two scenes in a row fetch one table')
    for route in waiting:
        route.continue_()
    page.wait_for_selector('.tb-cell')
    check(page.evaluate('AlibiDiagnostics.getCurrent().puzzle.id') == 'scene-02', 'the newest scene opens')
    context.close()


def unusual_records(browser):
    context, page = new_page(browser, 1280, 800)
    puzzle = open_scene(page)
    result = page.evaluate(
        """(puzzle) => {
          const state = AlibiCore.registry.scene.initial(puzzle),
            view = (run) => AlibiTable.view({
              run: { puzzle, state, undo: [], redo: [], moves: 1, ...run }, conclusion: ['', ''],
              back: '', banner: '', reveal: '', context: '', ending: '', more: '', reply: '', save: '', difficulty: (x) => x,
            });
          const empty = view({ completedAt: '2026-01-01T00:00:00.000Z' });
          puzzle.people[0].name = 'Alex North';
          puzzle.people[1].name = 'Alex <South>';
          const [one, two] = puzzle.people.map((p) => p.id);
          return [
            empty,
            view({ state: { ...state, placements: puzzle.solution } }),
            view({ state: { ...state, candidates: { 0: [one, two] } } }),
          ];
        }""",
        puzzle,
    )
    check(result[0] == '', 'a restored record solved with nobody placed keeps the ordinary page')
    check('<span>Alex North</span>' in result[1] and '<span>Alex &lt;South&gt;</span>' in result[1], 'people who share a first name are named in full')
    check('<span>AN</span><span>A&lt;</span>' in result[2], 'people who share an initial are marked apart')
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
        clue_squares(browser)
        look_back(browser)
        look_back_ends(browser)
        held_keys(browser)
        clue_sheet(browser)
        small_windows(browser)
        notice_above(browser)
        first_visit(browser)
        rating_row(browser)
        sealed_case(browser)
        two_loads(browser)
        unusual_records(browser)
        check(not errors, f'no page errors {errors}')
    finally:
        browser.close()
