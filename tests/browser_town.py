"""The town: the front page with one window per puzzle, and its addresses.

At two portrait phones, a phone on its side and a desktop: the first screen holds the heading and the
way into tonight's case, the red window can be seen, and every published puzzle can be reached from the
addresses, a long case's address showing the case. Also: a solved record turns a light on, the
one-tap case counts as the floor-plan lesson, a first solve says which light came on and a second does
not, the three looks draw the same page, and tonight's case survives a reload. Simulated viewports in
Chromium, not a device.

    npm start
    PYTHONUTF8=1 py -3 tests/browser_town.py
"""
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from official_fixture import official_puzzles

ROOT = Path(__file__).resolve().parents[1]
URL = os.environ.get('ALIBI_URL', 'http://127.0.0.1:8797').rstrip('/')
OUT = Path(os.environ.get('ALIBI_RESULTS', str(ROOT / 'test-results' / 'town')))
OUT.mkdir(parents=True, exist_ok=True)
VIEWPORTS = ((390, 664), (390, 844), (844, 390), (1280, 800))
LOOKS = ('lamp', 'desk', 'book')
PUBLISHED = sorted(p['id'] for p in official_puzzles())
BRIAR = next(b for b in json.loads((ROOT / 'content/casebooks.json').read_text(encoding='utf-8'))
             if b['id'] == 'briar-house')
# Windows of the houses that open an address. The castle is scenery; a train case has three windows and the
# lighthouse has a lamp, so this count is at least one per puzzle. The houses' own labels give the exact total.
HOUSE_WINDOWS = '.tw-front a.t-house[href^="#/town/"] .t-win'
errors, failures = [], []

FRONT = """() => {
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
  // Uncovered: the middle and the four corners, a little inside the rounding, hit the element itself.
  // The words let clicks through to the houses, so they take hits only while they are measured.
  const uncovered = (el) => { if (!el) return false; const r = el.getBoundingClientRect(), i = 7;
    const through = el.style.pointerEvents; el.style.pointerEvents = 'auto';
    const whole = [[r.x + r.width / 2, r.y + r.height / 2], [r.x + i, r.y + i], [r.right - i, r.y + i], [r.x + i, r.bottom - i], [r.right - i, r.bottom - i]]
      .every(([x, y]) => { const hit = document.elementFromPoint(x, y); return !!hit && (el === hit || el.contains(hit)); });
    el.style.pointerEvents = through; return whole; };
  const h1 = document.querySelector('.tw-front h1'), go = document.querySelector('.tw-go'), nav = document.querySelector('.mobile-nav');
  return {
    scroll: scrollY, width: innerWidth, height: innerHeight, page: document.documentElement.scrollWidth,
    h1: box(h1), h1Text: h1?.textContent.trim(), h1Uncovered: uncovered(h1),
    go: box(go), goUncovered: uncovered(go),
    nav: nav && getComputedStyle(nav).display !== 'none' ? box(nav) : null,
    say: box(document.querySelector('.tw-say')), card: box(document.querySelector('.tw-card')),
    hot: [...document.querySelectorAll('.tw-front .t-hot')].map(box),
  };
}"""


def check(value, label):
    if value:
        print('PASS', label, flush=True)
    else:
        failures.append(label)
        print('FAIL', label, flush=True)


def new_page(browser, width, height, look=None, reduced=True):
    phone = min(width, height) < 600
    context = browser.new_context(
        viewport={'width': width, 'height': height},
        has_touch=phone,
        is_mobile=phone,
        service_workers='block',
        reduced_motion='reduce' if reduced else 'no-preference',
    )
    if look:
        context.add_init_script(f"localStorage.setItem('alibi:look:v1', '{look}')")
    page = context.new_page()
    page.set_default_timeout(20000)
    page.on('pageerror', lambda error: errors.append(f'{width}x{height} {page.url}: {error}'))
    return context, page


def open_front(page):
    page.goto(URL + '/#/home')
    page.wait_for_selector('.tw-front .tw-go')
    # The town is moved under the words and the card on the frame after it is drawn.
    page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
    page.wait_for_timeout(150)


def overflow(page):
    return page.evaluate('() => document.documentElement.scrollWidth - innerWidth')


def first_screen(page, width, height):
    tag = f'{width}x{height}'
    open_front(page)
    seen = page.evaluate(FRONT)
    page.screenshot(path=str(OUT / f'front-{tag}.png'))
    check(seen['h1Text'] == 'Every window is a case.', f'{tag}: the front page carries its heading')
    check(seen['page'] <= width, f"{tag}: no horizontal overflow on the front page ({seen['page']})")
    bar = seen['nav']['top'] if seen['nav'] else height
    check((seen['nav'] is not None) == (width <= 760), f'{tag}: the phone bar shows only up to 760 px')
    for name in ('h1', 'go'):
        r = seen[name]
        check(
            seen['scroll'] == 0 and r['top'] >= 0 and r['left'] >= 0 and r['right'] <= width + 0.5
            and r['bottom'] <= bar + 0.5 and seen[name + 'Uncovered'],
            f"{tag}: {name} is whole, uncovered and above the bar without scrolling "
            f"(top {r['top']:.0f}, bottom {r['bottom']:.0f}, limit {bar:.0f})",
        )
    if seen['nav']:
        last = page.locator('.mobile-nav button').last.inner_text().strip()
        check(last == 'More', f'{tag}: the phone bar ends with More ({last!r})')
    check(seen['go']['h'] >= 44, f"{tag}: the way in is at least 44 px tall ({seen['go']['h']:.1f})")
    check(len(seen['hot']) == 1, f"{tag}: one red window in the town ({len(seen['hot'])})")
    if height > width and seen['hot']:
        r = seen['hot'][0]
        centre = r['top'] + r['h'] / 2
        check(
            seen['say']['bottom'] < centre < seen['card']['top'],
            f"{tag}: the red window lies between the words and the card "
            f"(words end {seen['say']['bottom']:.0f}, window {centre:.0f}, card starts {seen['card']['top']:.0f})",
        )
    windows = page.locator(HOUSE_WINDOWS).count()
    check(windows >= len(PUBLISHED), f'{tag}: a window for every puzzle ({windows} for {len(PUBLISHED)})')
    labelled = page.locator('.tw-front a.t-house[href^="#/town/"]').evaluate_all(
        "els => els.reduce((n, a) => n + Number(a.getAttribute('aria-label').match(/of (\\d+) windows/)[1]), 0)"
    )
    check(labelled == len(PUBLISHED), f'{tag}: the houses hold every puzzle ({labelled} of {len(PUBLISHED)})')
    page.locator('.tw-go').click()
    page.wait_for_function("() => location.hash.startsWith('#/play/') && !!AlibiDiagnostics.getCurrent()")
    check(True, f'{tag}: the way in opens a puzzle ({page.evaluate("location.hash")})')


def addresses(page, width, height):
    tag = f'{width}x{height}'
    page.goto(URL + '/#/town')
    page.wait_for_selector('.tw-streets a[href^="#/town/"]')
    check(overflow(page) <= 0, f'{tag}: no horizontal overflow among the addresses')
    doors = page.locator('.tw-streets a[href^="#/town/"]').evaluate_all('els => els.map(a => a.getAttribute("href"))')
    check(len(doors) > 0 and len(doors) == len(set(doors)), f'{tag}: {len(doors)} addresses, each once')
    windows, chapters, wide, empty = [], [], [], []
    for door in doors:
        # The house already on screen is marked, so the wait is for the next one to be drawn.
        page.evaluate("""hash => { document.querySelector('.tw-house')?.setAttribute('data-before', '');
            location.hash = hash; }""", door)
        name = door.rsplit('/', 1)[1]
        page.wait_for_selector('.tw-house:not([data-before])')
        # An ordinary address lists windows; a long case's lists its chapters, then any other windows.
        here = [page.locator(f'.tw-house {part} button[data-action="open"]').evaluate_all(
            'els => els.map(b => b.dataset.id.split("@")[0])') for part in ('.tw-windows', '.chapter-list')]
        if not any(here):
            empty.append(name)
        if overflow(page) > 0:
            wide.append((name, overflow(page)))
        windows += here[0]
        chapters += here[1]
    check(not empty, f'{tag}: every address lists its puzzles {empty}')
    check(not wide, f'{tag}: no address overflows sideways {wide}')
    reached = set(windows) | set(chapters)
    check(
        sorted(reached) == PUBLISHED,
        f'{tag}: every published puzzle can be reached from the addresses ({len(reached)} of {len(PUBLISHED)})',
    )
    check(len(windows) == len(set(windows)), f'{tag}: no puzzle has two windows in the address lists')
    # A case may tell a chapter whose window is in another house; it is then listed in both places.
    print(f'NOTE {tag}: listed by a case and again at another address: {sorted(set(windows) & set(chapters))}', flush=True)


def solved_record(browser):
    context, page = new_page(browser, 390, 844)
    open_front(page)
    before = page.locator(HOUSE_WINDOWS + '.t-on').count()
    check(page.locator('.lights').inner_text().strip() == '0 lit', 'a new town has no lights')
    page.evaluate("""() => new Promise((resolve, reject) => {
      const puzzle = ALIBI_CATALOG.puzzles.find(p => p.id === 'nonogram-01');
      const request = indexedDB.open('alibi-device', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('runs', 'readwrite'), key = puzzle.id + '@' + puzzle.revision,
          at = '2026-09-01T10:00:00.000Z';
        tx.objectStore('runs').put({key, value: {schemaVersion: 1, key, rev: 1, puzzle,
          state: AlibiCore.registry[puzzle.type].initial(puzzle), undo: [], redo: [], moves: 0, hints: 0,
          elapsed: 0, completedAt: null, firstCompletedAt: at, updatedAt: at, note: ''}});
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    })""")
    page.reload()
    page.wait_for_selector('.tw-front .tw-go')
    page.wait_for_function("() => document.querySelector('.lights')?.textContent.trim() === '1 lit'")
    check(True, 'one solved record says "1 lit"')
    after = page.locator(HOUSE_WINDOWS + '.t-on').count()
    check(after == before + 1, f'one solved record turns on one window ({before} to {after})')
    context.close()


def briar_case(browser):
    context, page = new_page(browser, 390, 844)
    page.goto(URL + '/#/town/briar')
    page.wait_for_selector('.tw-house .chapter-list')
    check(page.locator('.tw-house h1').inner_text().strip() == BRIAR['title'] + '.', '#/town/briar is the Briar case')
    chapters = page.locator('.chapter-list button.chapter').count()
    check(chapters == len(BRIAR['chapters']), f'#/town/briar lists every chapter ({chapters})')
    check(page.locator('.tw-opening header .btn').is_visible(), '#/town/briar has the way into the case')
    check(page.locator('.tw-house .tw-windows button').count() > 0, '#/town/briar lists the other windows there')
    check(overflow(page) <= 0, '#/town/briar: no horizontal overflow')
    page.screenshot(path=str(OUT / 'briar.png'), full_page=True)
    context.close()


SEEN = """() => new Promise((resolve, reject) => {
  const request = indexedDB.open('alibi-device');
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result, read = db.transaction('meta').objectStore('meta').get('preferences');
    read.onsuccess = () => { db.close(); resolve(read.result?.value?.seen || []); };
  };
})"""


def one_tap(browser):
    context, page = new_page(browser, 390, 844)
    open_front(page)
    check(page.locator('.tw-try').count() == 1, 'a newcomer is offered the one-tap case')
    check('scene' not in page.evaluate(SEEN), 'the floor-plan lesson is not yet seen')
    page.locator('[data-try="0"]').click()
    check(page.locator('.tw-try.tw-solved').count() == 0, 'a wrong square does not solve the one-tap case')
    page.locator('[data-try="1"]').click()
    check(page.locator('.tw-try.tw-solved h2').inner_text().strip() == 'The nephew did it.', 'one tap solves it')
    # wait_for_function takes a promise for a yes, so the store is read here until it has the answer.
    for _ in range(40):
        kept = 'scene' in page.evaluate(SEEN)
        if kept:
            break
        page.wait_for_timeout(100)
    check(kept, 'the one-tap case marks the floor-plan lesson as seen')
    page.evaluate("location.hash = '#/play/scene-01'")
    page.wait_for_selector('.tb [id^="who-"]')
    page.wait_for_timeout(500)
    check(page.locator('#dialog[open]').count() == 0, 'scene-01 then opens without the lesson')
    context.close()


def first_solve(browser):
    context, page = new_page(browser, 390, 844)
    open_front(page)
    lit_before = page.locator(HOUSE_WINDOWS + '.t-on').count()
    page.goto(URL + '/#/play/scene-01')
    page.wait_for_selector('.tb [id^="who-"]')
    page.wait_for_selector('#dialog[open] [data-action="lesson-finish"]')
    page.locator('#dialog [data-action="lesson-finish"]').click()
    puzzle = page.evaluate('AlibiDiagnostics.getCurrent().puzzle')
    solution, rooms, victim = puzzle['solution'], puzzle['rooms'], puzzle['victim']
    for person in puzzle['people']:
        page.locator(f"#who-{person['id']}").click()
        page.locator(f"#cell-{solution[person['id']]}").click()
    culprit = next(p['id'] for p in puzzle['people']
                   if p['id'] != victim and rooms[solution[p['id']]] == rooms[solution[victim]])
    page.locator(f'#ask-{culprit}').click()
    page.wait_for_selector('.tb-solved')
    house, name = page.evaluate(
        "() => { const h = AlibiTown.houseOf(AlibiDiagnostics.getCurrent().puzzle); return [h, AlibiTown.name(h)]; }"
    )
    link = page.locator('a.new-light')
    link.wait_for()
    said = link.inner_text()
    check(
        'A light came on at' in said and name.removeprefix('The ') in said and 'See the town' in said,
        f'the first solve says which light came on ({said!r}, {name})',
    )
    page.screenshot(path=str(OUT / 'first-solve.png'))
    link.click()
    page.wait_for_selector('.tw-front .tw-go')
    page.wait_for_function("() => document.querySelector('.lights')?.textContent.trim() === '1 lit'")
    check(page.locator(HOUSE_WINDOWS + '.t-on').count() == lit_before + 1, 'the link leads to a town with one more light')
    lit_there = page.locator(f'.tw-front a.t-house[href="#/town/{house}"] .t-win.t-on').count()
    check(lit_there == 1, f'and the light is at {name} ({lit_there})')
    check(page.locator('.tw-try').count() == 0, 'the one-tap case leaves once something is solved')
    context.close()


def second_solve(browser):
    context, page = new_page(browser, 390, 844)
    page.goto(URL + '/#/play/nonogram-01')
    page.wait_for_selector('#dialog[open] [data-action="lesson-finish"]')
    page.locator('#dialog [data-action="lesson-finish"]').click()
    solution = page.evaluate('AlibiDiagnostics.getCurrent().puzzle.solution')

    def solve():
        for i, value in enumerate(solution):
            if value == 1:
                page.locator(f'[data-action="cell"][data-cell="{i}"]').click()
        page.wait_for_selector('#dialog[open] .success-facts')

    solve()
    check(page.locator('#dialog a.new-light').count() == 1, 'the plain ending of a first solve has the new light')
    page.locator('#dialog [data-action="close-dialog"]').first.click()
    page.locator('[data-action="restart"]').click()
    page.locator('[data-action="restart-confirm"]').click()
    page.wait_for_function('() => !AlibiDiagnostics.getCurrent().completedAt')
    solve()
    check(page.locator('#dialog a.new-light').count() == 0, 'a second solve lights nothing new')
    context.close()


def looks_and_reload(browser):
    drawn = {}
    for look in LOOKS:
        context, page = new_page(browser, 390, 844, look=look)
        open_front(page)
        page.screenshot(path=str(OUT / f'front-{look}.png'))
        drawn[look] = (
            page.locator('.tw-front h1').inner_text(),
            page.locator('.tw-go').get_attribute('data-id'),
            page.locator(HOUSE_WINDOWS).count(),
            page.locator('.tw-front .t-hot').count(),
        )
        check(page.evaluate('() => document.documentElement.dataset.look') == look, f'{look}: the look is applied')
        check(overflow(page) <= 0, f'{look}: no horizontal overflow')
        page.reload()
        page.wait_for_selector('.tw-front .tw-go')
        check(
            page.locator('.tw-go').get_attribute('data-id') == drawn[look][1],
            f'{look}: the same case tonight after a reload',
        )
        context.close()
    check(len(set(drawn.values())) == 1, f'the three looks draw the same front page {drawn}')


with sync_playwright() as pw:
    launch = {'headless': True}
    if os.environ.get('CHROMIUM_PATH'):
        launch['executable_path'] = os.environ['CHROMIUM_PATH']
    browser = pw.chromium.launch(**launch)
    for width, height in VIEWPORTS:
        context, page = new_page(browser, width, height)
        first_screen(page, width, height)
        addresses(page, width, height)
        context.close()
    # With motion allowed the town zooms to the window before the puzzle opens.
    context, page = new_page(browser, 390, 844, reduced=False)
    open_front(page)
    page.locator('.tw-go').click()
    page.wait_for_function("() => location.hash.startsWith('#/play/')")
    check(True, 'the way in opens a puzzle after its zoom')
    context.close()
    solved_record(browser)
    briar_case(browser)
    one_tap(browser)
    first_solve(browser)
    second_solve(browser)
    looks_and_reload(browser)
    browser.close()

check(not errors, f'no page errors {errors}')
if failures:
    raise SystemExit(f'{len(failures)} town check(s) failed:\n' + '\n'.join(failures))
print('PASS town', flush=True)
