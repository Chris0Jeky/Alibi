"""The three looks: Lamplit, Case desk and Open book. The pages around the puzzles are measured in
`browser_page_contrast.py`; the choice that covers them is here.

Every family is opened in each look, with the app's Paper and Evening appearance. The text on screen is
measured against the pixels really behind it, and the colours that carry a meaning are compared as
people with the three kinds of colour blindness see them. Also here: the choice itself, that it is kept,
that it changes no save, and the pages without the optional file. Simulated viewports, not a device.

    npm start
    PYTHONUTF8=1 py -3 tests/browser_looks.py
"""
import base64
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = os.environ.get('ALIBI_URL', 'http://127.0.0.1:8797').rstrip('/')
OUT = Path(os.environ.get('ALIBI_RESULTS', str(ROOT / 'test-results' / 'looks')))
OUT.mkdir(parents=True, exist_ok=True)
LOOKS = ('lamp', 'desk', 'book')
KEY = 'alibi:look:v1'
FAMILIES = 'sudoku nonogram binary futoshiki dossier witness lightup tents aquarium network trail bridges'.split()
# The families whose solved page has words or marks that the half played one has not.
SOLVED = ('scene', 'dossier', 'witness', 'nonogram', 'aquarium', 'bridges')
errors = []

# Text whose colour is too close to the pixels behind it, with the text itself made invisible first.
TEXT = """async (shot) => {
  const image = new Image();
  image.src = 'data:image/png;base64,' + shot;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width; canvas.height = image.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const scale = image.width / innerWidth,
    probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true }),
    colour = (css) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = css; probe.fillRect(0, 0, 1, 1); const d = probe.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; },
    light = (c) => c.slice(0, 3).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0),
    low = [];
  let seen = 0;
  for (const { el, rect, css, size, bold, alpha, words } of window.texts) {
    const x = Math.max(0, rect.x) * scale, y = Math.max(0, rect.y) * scale,
      w = Math.min(rect.w * scale, canvas.width - x), h = Math.min(rect.h * scale, canvas.height - y);
    if (w < 2 || h < 2) continue;
    const data = context.getImageData(x, y, w, h).data, ink = colour(css), ratios = [];
    for (let i = 0; i < data.length; i += 4 * 7) {
      const under = [data[i], data[i + 1], data[i + 2]],
        a = ink[3] * alpha,
        front = under.map((v, k) => ink[k] * a + v * (1 - a)),
        [hi, lo] = [light(front), light(under)].sort((p, q) => q - p);
      ratios.push((hi + 0.05) / (lo + 0.05));
    }
    ratios.sort((p, q) => p - q);
    const ratio = ratios[Math.floor(ratios.length / 2)], need = size >= 24 || (bold && size >= 18.6) ? 3 : 4.5;
    seen++;
    if (ratio < need) low.push(`${ratio.toFixed(2)} ${words} <${el}>`);
  }
  return { seen, low };
}"""
COLLECT = """(where) => {
  window.texts = [];
  const walk = document.createTreeWalker(document.querySelector(where), NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode, el = node.parentElement, words = node.data.trim();
    if (!words || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest(':disabled, [aria-disabled=true], .sr-only, [data-pulseboard-slot]')) continue;
    // The keyboard notes of a touch screen are there for a screen reader, clipped to nothing.
    if (el.closest('.kb') && getComputedStyle(el.closest('.kb')).clipPath !== 'none') continue;
    const range = document.createRange(); range.selectNodeContents(node);
    const r = range.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (r.bottom < 1 || r.top > innerHeight - 1 || !r.width) continue;
    const top = document.elementFromPoint(x, y);
    if (!top || !(el.contains(top) || top.contains(el))) continue;
    let alpha = 1;
    for (let up = el; up; up = up.parentElement) alpha *= Number(getComputedStyle(up).opacity);
    const style = getComputedStyle(el);
    window.texts.push({ el: el.tagName.toLowerCase() + '.' + String(el.className?.baseVal ?? el.className).split(' ').join('.'), rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      css: el.namespaceURI.endsWith('svg') ? style.fill : style.color, size: parseFloat(style.fontSize), bold: style.fontWeight >= 600, alpha, words: words.slice(0, 40) });
  }
}"""
HIDE = '#toast,.toast,.toasts{display:none!important}*{transition:none!important;animation:none!important}html.probe .playing *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-decoration-color:transparent!important}html.probe .playing svg text{fill:transparent!important}'


def check(value, label):
    assert value, label
    print('PASS', label, flush=True)


def new_page(browser, width=390, height=844, look=None, **options):
    phone = width < 900
    context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=phone, is_mobile=phone, service_workers='block', bypass_csp=True, **options)
    if look:
        context.add_init_script(f"localStorage.getItem('{KEY}') || localStorage.setItem('{KEY}', '{look}')")
    page = context.new_page()
    page.set_default_timeout(15000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    return context, page


def open_puzzle(page, name):
    page.goto(f'{URL}/#/play/{name}')
    page.wait_for_function("(id) => window.AlibiDiagnostics?.getCurrent()?.puzzle.id === id && document.querySelector('.play-head, .tb-cell')", arg=name)
    page.wait_for_timeout(250)
    page.evaluate("document.querySelector('#dialog').open && document.querySelector('#dialog').close()")



def act(page, name, extra=''):
    page.locator((f'[data-action="{name}"]' if name else '') + extra + ':visible').first.click()


def cell(page, index):
    act(page, 'cell', f'[data-cell="{index}"]')


def moves(page, p):
    """The clicks that solve a puzzle, one list entry per move, so a caller can stop halfway."""
    n, solution, given = p.get('size'), p['solution'], p.get('givens')
    kind, out = p['type'], []
    tap = lambda i: out.append([('cell', f'[data-cell="{i}"]')])
    if kind == 'scene':
        for person in p['people']:
            out.append([('', f'#who-{person["id"]}'), ('', f'#cell-{solution[person["id"]]}')])
        room = p['rooms'][solution[p['victim']]]
        out.append([('', '#ask-' + next(w for w, c in solution.items() if w != p['victim'] and p['rooms'][c] == room))])
    elif kind == 'dossier':
        for part in range(2):
            for row in range(n):
                out.append([('dossier-tab', f'[data-value="{part}"]'), ('mark', f'[data-cell="{part * n * n + row * n + solution[part * n + row]}"]')])
        out.append([('choose-accuse', f'[data-id="{solution[n:].index(p["targetItem"])}"]'), ('submit-accuse', '')])
    elif kind == 'witness':
        out.append([('choose-accuse', f'[data-id="{(solution + 1) % n}"]')])
        out.append([('choose-accuse', f'[data-id="{solution}"]'), ('submit-accuse', '')])
    elif kind in ('sudoku', 'futoshiki'):
        out += [[('cell', f'[data-cell="{i}"]'), ('value', f'[data-value="{v}"]')] for i, v in enumerate(solution) if not given[i]]
    elif kind == 'binary':
        out += [[('symbol', f'[data-value="{v}"]'), ('cell', f'[data-cell="{i}"]')] for i, v in enumerate(solution) if given[i] == -1]
    elif kind in ('nonogram', 'lightup', 'tents'):
        [tap(i) for i, v in enumerate(solution) if v == 1]
    elif kind == 'aquarium':
        for tank, level in enumerate(solution):
            if level:
                row = sorted({i // n for i, t in enumerate(p['tanks']) if t == tank}, reverse=True)[level - 1]
                tap(next(i for i, t in enumerate(p['tanks']) if t == tank and i // n == row))
    elif kind == 'network':
        [tap(i) for i, turns in enumerate(solution) for _ in range(turns)]
    elif kind == 'trail':
        out += [[('trail-value', f'[data-value="{v}"]'), ('cell', f'[data-cell="{i}"]')] for i, v in enumerate(solution) if not given[i]]
    elif kind == 'bridges':
        for edge, count in zip(page.evaluate('(p) => AlibiCore.bridges.graph(p).edges', p), solution):
            for _ in range(count):
                out.append([('cell', f'[data-cell="{p["islands"][edge[end]]["cell"]}"]') for end in ('a', 'b')])
    return out


def play(page, part=1):
    """Play a share of the solution through the controls."""
    p = page.evaluate('AlibiDiagnostics.getCurrent().puzzle')
    steps = moves(page, p)
    for step in steps[: max(1, round(len(steps) * part))]:
        for name, extra in step:
            act(page, name, extra)
    page.wait_for_timeout(200)
    page.evaluate("document.querySelector('#dialog').open && document.querySelector('#dialog').close()")


def low_text(page, whole=True, where='.playing'):
    found, seen, y = [], 0, 0
    while True:
        page.evaluate(COLLECT, where)
        page.evaluate("document.documentElement.classList.add('probe')")
        shot = base64.b64encode(page.screenshot()).decode()
        page.evaluate("document.documentElement.classList.remove('probe')")
        result = page.evaluate(TEXT, shot)
        found += result['low']
        seen += result['seen']
        height, total = page.evaluate('[innerHeight, document.documentElement.scrollHeight]')
        y += height - 160
        if not whole or y >= total - 160:
            return seen, sorted(set(found))
        page.evaluate('(y) => scrollTo({ top: y, behavior: "instant" })', y)


def readable(browser, names, part, width, height, themes=('light', 'night'), contrast=False):
    problems = []
    for name in names:
        context, page = new_page(browser, width, height)
        open_puzzle(page, name)
        play(page, part)
        if part == 1:
            # A finished board rises and settles once, and is lighter while it does.
            page.wait_for_timeout(1200)
        page.add_style_tag(content=HIDE)
        for look in LOOKS:
            for theme in themes:
                page.evaluate(
                    """([look, theme, contrast]) => {
                      Object.assign(document.documentElement.dataset, { look, theme, contrast });
                      scrollTo({ top: 0, behavior: 'instant' });
                    }""",
                    [look, theme, str(contrast).lower()],
                )
                seen, low = low_text(page, not name.startswith('scene'))
                assert seen > 12, (name, look, seen)
                # What the table keeps folded away: its menu, and on a phone its clues.
                for opener in ('#tb-menu', '#tb-clues') if part < 1 else ():
                    if page.locator(opener).count() and page.locator(opener).is_visible():
                        page.locator(opener).click()
                        page.wait_for_timeout(400)
                        low += low_text(page, False)[1]
                        page.keyboard.press('Escape')
                        page.wait_for_timeout(300)
                problems += [f'{name} {look} {theme}: {x}' for x in low]
            page.evaluate("document.documentElement.dataset.theme = 'light'; scrollTo(0, 0)")
            page.screenshot(path=str(OUT / f'{name}-{look}-{width}-{"solved" if part == 1 else "play"}.png'))
        context.close()
    if problems:
        print('\n'.join(problems))
    check(not problems, f'{width}px: {len(names)} puzzles, {"solved" if part == 1 else "half played"}: the text reads in every look')


def shade(page, selector, spread=False):
    """How light the middle of an element is, 0 to 1, as someone who sees no colour gets it.
    Or, for stripes, the contrast between its lightest and darkest parts."""
    shot = base64.b64encode(page.locator(selector).first.screenshot()).decode()
    return page.evaluate(
        """async ([shot, spread]) => {
          const image = new Image();
          image.src = 'data:image/png;base64,' + shot;
          await image.decode();
          const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d');
          c.drawImage(image, 0, 0);
          const d = c.getImageData(image.width * 0.3, image.height * 0.3, image.width * 0.4, image.height * 0.4).data,
            line = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
            all = [];
          for (let i = 0; i < d.length; i += 4) all.push(0.2126 * line(d[i]) + 0.7152 * line(d[i + 1]) + 0.0722 * line(d[i + 2]));
          all.sort((a, b) => a - b);
          return spread ? (all.at(-1) + 0.05) / (all[0] + 0.05) : all[all.length >> 1];
        }""",
        [shot, spread],
    )


def envelope(browser):
    context, page = new_page(browser)
    page.goto(f'{URL}/#/play/scene-02?sealed')
    page.wait_for_selector('#ev-break')
    page.wait_for_timeout(1500)
    page.add_style_tag(content=HIDE.replace('.playing', '.ev'))
    for look in LOOKS:
        for theme in ('light', 'night'):
            page.evaluate('([look, theme]) => Object.assign(document.documentElement.dataset, { look, theme })', [look, theme])
            page.wait_for_timeout(200)
            seen, low = low_text(page, False, '.ev-words')
            assert seen == 4 and not low, (look, theme, seen, low)
    check(True, 'the envelope of a sealed case reads in every look')
    context.close()


def without_colour(browser):
    """What a colour says is also said by light and dark, a line or stripes."""
    context, page = new_page(browser, 1280, 800)
    for name, part, one, other, need in (
        ('scene-01', 0, '.tb-cell.tb-open', '.tb-cell:not(.tb-open)', 1.3),
        ('lightup-01', 0.3, '.light-floor.lit:not(.lantern)', '.light-floor:not(.lit)', 1.2),
        ('aquarium-01', 0.5, '.water-cell.wet:not(.waterline)', '.water-cell:not(.wet)', 1.5),
        ('nonogram-01', 0.5, '.nono-cell.filled', '.nono-cell:not(.filled)', 3),
        ('network-01', 0.5, '.network-cell.live .pipe-center', '.network-cell:not(.live) .pipe-center', 1.5),
    ):
        open_puzzle(page, name)
        play(page, part)
        if name == 'scene-01':
            page.locator('.tb-seat').nth(1).click()
            page.wait_for_timeout(700)
        page.mouse.move(0, 0)
        for look in LOOKS:
            for theme in ('light', 'night'):
                page.evaluate('([look, theme]) => Object.assign(document.documentElement.dataset, { look, theme })', [look, theme])
                page.wait_for_timeout(300)
                hi, lo = sorted((shade(page, one), shade(page, other)), reverse=True)
                ratio = (hi + 0.05) / (lo + 0.05)
                assert ratio >= need, f'{name} {look} {theme}: {one} against {other} is {ratio:.2f}, needs {need}'
    check(True, 'lit, wet, filled, joined and open squares differ in light, not only in colour')

    open_puzzle(page, 'nonogram-01')
    p = page.evaluate('AlibiDiagnostics.getCurrent().puzzle')
    empty = [i for i, v in enumerate(p['solution']) if not v]
    for i in empty[:2]:
        cell(page, i)
    act(page, 'check')
    page.wait_for_selector('.nono-cell.error')
    page.mouse.move(0, 0)
    for look in LOOKS:
        for theme in ('light', 'night'):
            page.evaluate('([look, theme]) => Object.assign(document.documentElement.dataset, { look, theme })', [look, theme])
            page.wait_for_timeout(300)
            filled, empty = '.nono-cell.error.filled:not(.selected)', '.nono-cell.error:not(.filled, .selected)'
            stripes = [round(shade(page, x, True), 2) for x in (filled, empty, '.nono-cell:not(.error, .filled)')]
            assert min(stripes[:2]) >= 1.4 and stripes[2] < 1.05, (look, theme, stripes)
            hi, lo = sorted((shade(page, filled), shade(page, empty)), reverse=True)
            assert (hi + 0.05) / (lo + 0.05) >= 1.5, (look, theme, hi, lo)
    check(True, 'a square that breaks a rule is striped and still shows what was marked in it')
    context.close()


def choosing(browser):
    context, page = new_page(browser)
    open_puzzle(page, 'sudoku-01')
    play(page, 0.3)
    page.wait_for_timeout(700)
    look = lambda: page.evaluate('document.documentElement.dataset.look')
    before = page.evaluate('AlibiDiagnostics.getCurrent()')
    check(look() == 'lamp' and page.locator('#look-lamp').get_attribute('aria-pressed') == 'true', 'Lamplit is what you get without choosing')
    for name in ('book', 'desk'):
        page.locator(f'#look-{name}').click()
        check(look() == name and page.locator('.looks [aria-pressed="true"]').get_attribute('id') == f'look-{name}', f'{name}: one tap under the board changes the look')
    check(page.evaluate('AlibiDiagnostics.getCurrent()') == before, 'choosing a look leaves the puzzle and its save as they were')
    page.evaluate(f"localStorage.setItem('{KEY}', 'gone'), dispatchEvent(new StorageEvent('storage', {{ key: '{KEY}', newValue: 'desk' }}))")
    check(look() == 'lamp', 'a name nobody knows is Lamplit')
    page.locator('#look-desk').click()
    page.reload()
    page.wait_for_selector('.looks')
    check(look() == 'desk', 'the choice is there after a reload')
    check(page.evaluate('AlibiDiagnostics.getCurrent().state') == before['state'], 'and so is the game')

    open_puzzle(page, 'scene-01')
    check(look() == 'desk' and page.locator('.tb').count() == 1, 'the crime scene table has the same look')
    page.locator('#tb-menu').click()
    check(not page.locator('#tb-look-day').is_visible(), 'Daylight belongs to Lamplit')
    page.locator('#look-lamp').click()
    page.locator('#tb-menu').click()
    check(look() == 'lamp' and page.locator('#tb-look-day').is_visible(), 'the look can be chosen in the menu of the table')
    page.locator('#tb-look-day').click()
    page.reload()
    page.wait_for_selector('.tb-cell')
    kept = page.evaluate(f"[localStorage.getItem('{KEY}'), JSON.parse(localStorage.getItem('alibi:table:v1')).day]")
    check(kept == ['lamp', True] and look() == 'lamp', 'the look and the settings of the table are kept apart')

    other = context.new_page()
    open_puzzle(other, 'binary-01')
    other.locator('#look-book').click()
    page.wait_for_function("document.documentElement.dataset.look === 'book'")
    check(True, 'another open tab follows')
    go = lambda name: (
        page.evaluate("(name) => { location.hash = '#/' + name; }", name),
        page.wait_for_function("(name) => location.hash === '#/' + name && !document.querySelector('.playing') && document.querySelector('#main :is(h1, h2), #quiet-host')", arg=name),
        page.wait_for_timeout(300),
    )
    page.add_style_tag(content='*, *::before { transition: none !important; animation: none !important }')
    go('settings')
    page.locator('.setting-row #look-desk').click()
    check(look() == 'desk' and page.locator('.looks [aria-pressed="true"]').get_attribute('id') == 'look-desk', 'the look can be chosen in the settings')
    grounds = {}
    for name in ('home', 'library', 'casebooks', 'journal', 'club', 'workshop', 'settings', 'about'):
        go(name)
        for each in LOOKS:
            page.evaluate('(look) => { document.documentElement.dataset.look = look; }', each)
            grounds.setdefault(each, set()).add(page.evaluate('getComputedStyle(document.documentElement).backgroundColor'))
    check(all(len(x) == 1 for x in grounds.values()) and len(set.union(*grounds.values())) == 3, f'every page around the puzzles stands in the chosen room {grounds}')
    app = context.new_page()
    app.goto(URL + '/#/about')
    app.wait_for_selector('html[data-look] .dressed')
    ground = lambda: app.evaluate("getComputedStyle(document.body, '::before').content")
    check(ground() != 'none', 'the room has its light')
    app.evaluate("""() => new Promise((done) => {
      const script = document.createElement('script');
      script.src = performance.getEntriesByType('resource').find((x) => /\\/looks\\.[a-f0-9]+\\.js$/.test(x.name)).name;
      script.onload = done;
      delete globalThis.AlibiLooks;
      globalThis.ALIBI_BUILD_TARGET = 'android';
      document.head.append(script);
    })""")
    check(ground() == 'none', 'the Android app stands in a plain room')
    app.close()
    styles = """() => [document.documentElement, ...document.querySelectorAll('body, #app *')].map((el) => {
      const c = getComputedStyle(el), b = getComputedStyle(el, '::before');
      return [c.color, c.backgroundColor, c.backgroundImage, c.fontFamily, c.borderColor, c.boxShadow, b.content].join();
    }).join('|')"""
    for name in ('salon', 'salon/duel', 'lab', 'quiet', 'quiet/castle'):
        go(name)
        page.evaluate("document.documentElement.dataset.look = 'book'")
        dressed = page.evaluate(styles)
        page.evaluate('delete document.documentElement.dataset.look')
        check(dressed == page.evaluate(styles), f'{name} keeps its own room')
    page.goto(URL + '/#/library')
    page.reload()
    page.wait_for_selector('.family-card')
    check(look() == 'desk', 'a page opened first has the look')
    context.close()


def paper(browser):
    context, page = new_page(browser, 1280, 800, 'book')
    open_puzzle(page, 'tents-01')
    page.emulate_media(media='print')
    read = """() => [...document.querySelectorAll('.playing, .board-card, .cell, .axis')].map((el) => {
      const c = getComputedStyle(el); return [c.color, c.backgroundColor, c.backgroundImage, c.fontFamily].join();
    }).join('|')"""
    page.add_style_tag(content='*, *::before { transition: none !important }')
    dressed = page.evaluate(read)
    page.evaluate("delete document.documentElement.dataset.look")
    check(dressed == page.evaluate(read), 'print: a look does not reach paper')
    context.close()


def without_the_file(browser):
    context, page = new_page(browser)
    page.route('**/looks.*.js', lambda route: route.abort())
    open_puzzle(page, 'sudoku-01')
    play(page, 1)
    check(page.evaluate('!!AlibiDiagnostics.getCurrent().completedAt') and not page.locator('.looks').count(), 'without its file a puzzle plays on the ordinary page')
    page.evaluate("location.hash = '#/settings'")
    page.wait_for_selector('#theme-select')
    check(not page.locator('.look-row').is_visible(), 'and the settings offer no look')
    context.close()

    context, page = new_page(browser, look='book')
    held = []
    page.route('**/looks.*.js', lambda route: held.append(route))
    open_puzzle(page, 'sudoku-01')
    check(not page.locator('.looks').count(), 'a slow file does not hold the puzzle back')
    took = page.evaluate("""() => new Promise((resolve) => {
      const from = performance.now();
      new MutationObserver((_, o) => document.querySelector('.family-grid') && (o.disconnect(), resolve(performance.now() - from))).observe(document.querySelector('#app'), { childList: true, subtree: true });
      location.hash = '#/library';
    })""")
    check(took < 1200, f'and is waited for only once: the next page came after {took:.0f} ms')
    open_puzzle(page, 'sudoku-01')
    held[0].continue_()
    page.wait_for_selector('.looks')
    check(page.evaluate('document.documentElement.dataset.look') == 'book' and page.locator('.looks').count() == 1, 'and brings its three buttons when it arrives')
    context.close()

    context = browser.new_context(viewport={'width': 390, 'height': 844}, bypass_csp=True)
    page = context.new_page()
    open_puzzle(page, 'sudoku-01')
    page.locator('#look-book').click()
    page.evaluate('navigator.serviceWorker.ready.then(() => 0)')
    page.wait_for_function(
        """async () => {
          for (const name of await caches.keys())
            if ((await (await caches.open(name)).keys()).some((r) => /\\/looks\\.[a-f0-9]+\\.js$/.test(r.url))) return true;
        }"""
    )
    page.wait_for_function('() => navigator.serviceWorker.controller')
    context.set_offline(True)
    page.reload()
    page.wait_for_selector('.looks')
    check(page.evaluate('document.documentElement.dataset.look') == 'book', 'offline: the look is there')
    context.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        every = [f'{f}-01' for f in FAMILIES] + ['scene-01']
        try:
            choosing(browser)
            envelope(browser)
            without_colour(browser)
            paper(browser)
            without_the_file(browser)
            readable(browser, every, 0.5, 390, 844)
            readable(browser, [x for x in every if x.split('-')[0] in SOLVED], 1, 390, 844)
            readable(browser, every, 0.5, 1280, 800, ('light',))
            readable(browser, ['sudoku-01', 'dossier-01', 'scene-01'], 0.5, 390, 844, contrast=True)
            check(not errors, f'no page errors {errors}')
        finally:
            browser.close()
