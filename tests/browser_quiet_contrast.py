"""The words of the Quiet Wing, the labs, the escape rooms and the film window, in Paper and in Evening.

The Quiet Wing keeps its scenes daylit in Evening, and its words once turned light on them: names of pots,
notices and buttons were there and could not be seen. Every word is measured against the pixels really
behind it. Also here: cards wide enough for their own numbers, and escape-room controls that stand apart.
Simulated viewport, not a physical device.

    npm start                      # serves dist/ on http://127.0.0.1:8797
    PYTHONUTF8=1 py -3 tests/browser_quiet_contrast.py
"""
import base64

from playwright.sync_api import sync_playwright

from browser_looks import TEXT, URL

ROOMS = (
    'realm pets garden classics gallery journal folio challenges '
    'classics/tideglass-morning classics/pairs-meadow classics/hanoi3 classics/river classics/jugs '
    'classics/queens classics/magic classics/knight classics/slide-town '
    'challenges/curated-classic-hanoi-01 challenges/curated-duel-01 challenges/curated-archive-01 '
    'challenges/curated-borough-01 eclipse eclipse/mirror-01 timeline/timeline-01 '
    'castle/case/escape castle/case/escape/tidekeeper-workshop'
).split()

# Every open tree of the page: the document and the shadow roots of its rooms.
TREES = """const trees = [], find = (tree) => { trees.push(tree); for (const el of tree.querySelectorAll('*')) if (el.shadowRoot) find(el.shadowRoot); };
  find(document);
  const up = (el) => el.parentElement || el.getRootNode().host || null;"""
COLLECT = """() => { %s
  const open = trees.flatMap((tree) => [...tree.querySelectorAll('dialog[open]')]).at(-1);
  window.texts = [];
  for (const tree of trees) {
    const walk = document.createTreeWalker(tree === document ? document.body : tree, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode, el = node.parentElement, words = node.data.trim();
      // The colon of the wordmark, drawn words of a picture and the dot of an empty cell say nothing.
      if (!words || !el || el.closest('style, script, option, svg, .live, .sr-only, .logo b, .empty') ||
          (el.closest(':disabled') && !el.closest('.challenge-grid')) ||
          !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      if (open) { let at = el; while (at && at !== open) at = up(at); if (!at) continue; }
      const range = document.createRange(); range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.bottom < 1 || r.top > innerHeight - 1 || !r.width) continue;
      const top = tree.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!top || !(el.contains(top) || top.contains(el))) continue;
      let alpha = 1;
      for (let at = el; at; at = up(at)) alpha *= Number(getComputedStyle(at).opacity);
      const style = getComputedStyle(el);
      window.texts.push({ el: el.tagName.toLowerCase() + '.' + el.className, rect: { x: r.x, y: r.y, w: r.width, h: r.height },
        css: style.color, size: parseFloat(style.fontSize), bold: style.fontWeight >= 600, alpha, words: words.slice(0, 40) });
    }
  }
}""" % TREES
STYLE = """([id, css]) => { %s
  for (const tree of trees) {
    const place = tree === document ? document.head : tree;
    place.querySelector('#' + id)?.remove();
    if (css) { const style = document.createElement('style'); style.id = id; style.textContent = css; place.append(style); }
  }
}""" % TREES
STILL = '*{transition:none!important;animation:none!important}#toast,#toasts,.mobile-nav{display:none!important}'
HIDE = '*{color:transparent!important;-webkit-text-fill-color:transparent!important}'


def check(value, label):
    assert value, label
    print('PASS', label, flush=True)


def measure(page):
    page.evaluate(COLLECT)
    page.evaluate(STYLE, ['probe', HIDE])
    shot = base64.b64encode(page.screenshot()).decode()
    page.evaluate(STYLE, ['probe', ''])
    return page.evaluate(TEXT, shot)


with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--no-sandbox'])
    problems, errors = [], []
    for theme, contrast in (('light', False), ('night', False), ('light', True), ('night', True)):
        context = browser.new_context(
            viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
            service_workers='block', bypass_csp=True, reduced_motion='reduce',
        )
        context.route(lambda url: not url.startswith(URL) or url.endswith('.mp4'), lambda route: route.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL + '/#/settings')
        page.locator('#theme-select').select_option(theme)
        page.wait_for_function('(theme) => document.documentElement.dataset.theme === theme', arg=theme)
        if contrast:
            page.evaluate("document.querySelector('[data-setting=\"contrast\"]').click()")
            page.wait_for_function("() => document.documentElement.dataset.contrast === 'true'")
            theme += ' with stronger contrast'
        for route in ROOMS:
            page.evaluate('(route) => { location.hash = "#/quiet/" + route; }', route)
            # Playwright's locators look into the shadow root that a room is drawn in.
            page.locator('main h1, main h2').locator('visible=true').first.wait_for()
            page.wait_for_function("() => window.AlibiActivities?.diagnostics().active")
            page.wait_for_timeout(500)
            page.evaluate(STYLE, ['still', STILL])
            if route == 'classics/knight':
                for _ in range(4):
                    page.locator('.chess .legal').first.click()
            seen, low = 0, set()
            for top in range(0, page.evaluate('document.documentElement.scrollHeight'), 760):
                page.evaluate("(top) => scrollTo({ top, behavior: 'instant' })", top)
                page.wait_for_timeout(60)
                found = measure(page)
                seen += found['seen']
                low |= set(found['low'])
            assert seen > 12, (theme, route, seen)
            problems += [f'{theme} {route}: {x}' for x in sorted(low)]
            print('LOW ' if low else 'PASS', theme, route, f'{seen} texts measured', *sorted(low), flush=True)
            if route == 'classics/pairs-meadow':
                over = page.locator('.pair-card').evaluate_all(
                    "(cards) => cards.filter((card) => card.lastElementChild.getBoundingClientRect().bottom > card.getBoundingClientRect().bottom).length")
                check(page.locator('.pair-card').count() == 16 and not over, f'{theme}: every pair card holds its own number')
            if route.endswith('tidekeeper-workshop'):
                near = page.locator('.escape-room').evaluate("""(room) => {
                  const all = [...room.querySelectorAll('button, input')].map((el) => [el, el.getBoundingClientRect()]), near = [];
                  for (const [a, p] of all) for (const [b, q] of all) {
                    const x = Math.max(q.left - p.right, p.left - q.right), y = q.top - p.bottom;
                    if (a !== b && x < 0 && y > -p.height && y < 6) near.push(a.textContent + ' / ' + b.textContent);
                    if (a !== b && Math.abs(p.top - q.top) < 4 && q.left >= p.left && q.left - p.right < 6) near.push(a.textContent + ' | ' + b.textContent);
                  }
                  return near;
                }""")
                check(not near, f'{theme}: escape-room controls stand apart ' + '; '.join(near))
                for width in (320, 1366, 390):
                    page.set_viewport_size({'width': width, 'height': 844})
                    out = page.locator('.escape-room .card').evaluate_all(
                        "(cards) => cards.filter((card) => card.scrollWidth > card.clientWidth).length")
                    check(not out, f'{theme}: every escape-room object keeps to its card at {width} px')
                    page.get_by_role('button', name='Gauge bench').click()
                    room = page.locator('#castle-dialog')
                    check(room.evaluate('(d) => d.open && d.scrollWidth <= d.clientWidth'), f'{theme}: the object window fits {width} px')
                    page.keyboard.press('Escape')
        page.goto(URL + '/#/play/lightup-01')
        page.locator('#dialog[open] .dialog-actions button').first.click()
        page.get_by_role('button', name='Square 1 target').click()
        check(page.get_by_role('button', name='Square 1 correct').count() == 1, f'{theme}: the squares of a lesson have names')
        page.evaluate("location.hash = '#/home'")
        page.locator('.theatre-screenings summary').click()
        page.locator('[data-theatre-film]').first.click()
        film = page.locator('dialog.theatre-dialog')
        film.wait_for()
        name = page.get_by_role('dialog', name=film.locator('h2').inner_text())
        check(name.count() == 1, f'{theme}: the film window is called by its title')
        page.evaluate(STYLE, ['still', STILL])
        low = measure(page)['low']
        problems += [f'{theme} film window: {x}' for x in low]
        context.close()
    check(not problems, 'every word in the quiet rooms can be read ' + '; '.join(problems))
    check(not errors, 'no page errors ' + '; '.join(errors))
    browser.close()
