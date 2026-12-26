"""The words of every page against the pixels really behind them, in Paper and in Evening.

`browser_looks.py` measures the puzzle screens; this walks the pages around them on a phone, in each of the
three looks. The games room has a room of its own and is walked once. In Evening one
rule gave every quiet button light words, also the ones with a light ground, and the marks of the Games Room
were drawn for paper. Simulated viewport, not a physical device.

    npm start                      # serves dist/ on http://127.0.0.1:8797
    PYTHONUTF8=1 py -3 tests/browser_page_contrast.py
"""
import base64

from playwright.sync_api import sync_playwright

from browser_looks import COLLECT, LOOKS, TEXT, URL

LOOKED = (
    'home library library/bridges casebooks casebooks/last-light-at-bellweather '
    'story/bellweather-witness-01?book=last-light-at-bellweather journal settings workshop about changelog privacy club login'
).split()
PAGES = LOOKED + 'lab salon salon/duel salon/tictactoe salon/regiongardens salon/blockcabinet salon/borough salon/archive'.split()
# Daylight is a setting of Lamplit, which turns its dark room into a light one.
LOOK = '''(look) => {
  document.documentElement.dataset.look = look === 'daylight' ? 'lamp' : look;
  document.documentElement.classList.toggle('tb-daylight', look === 'daylight');
}'''
# Marks that say nothing: the colon of the wordmark, the seal and number of an edition, the serial of a
# cover, and drawn squares of a board.
DRAWN = ('.wordmark i', '.hero-seal', '.hero-topline b', 'svg text', '.empty-plot', '.goal-plate', '.crate-top')
STYLE = ('#toasts, .mobile-nav { display: none !important } * { transition: none !important; animation: none !important }'
         ' html.probe #app * { color: transparent !important; -webkit-text-fill-color: transparent !important }')


# With the pointer on them: buttons whose words are too close to the ground they get.
HOVERED = r"""() => {
  const light = (c) => c.slice(0, 3).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0),
    parts = (css) => { const m = css.match(/[\d.]+/g).map(Number); return m.length < 4 ? [...m, 1] : m; },
    // Over a picture there is no one ground to compare with.
    ground = (el) => { for (; el; el = el.parentElement) { const s = getComputedStyle(el), c = parts(s.backgroundColor); if (c[3] > 0.5) return c; if (s.backgroundImage !== 'none') return null; } return null; };
  return [...document.querySelectorAll('#app .btn:not(:disabled)')].filter((el) => el.checkVisibility()).flatMap((el) => {
    const under = ground(el);
    if (!under) return [];
    const [hi, lo] = [light(parts(getComputedStyle(el).color)), light(under)].sort((a, b) => b - a), ratio = (hi + 0.05) / (lo + 0.05);
    return ratio < 4.5 ? [`${ratio.toFixed(2)} ${el.innerText.trim().slice(0, 30)}`] : [];
  });
}"""


def check(value, label):
    assert value, label
    print('PASS', label, flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--no-sandbox'])
    problems, errors = [], []
    for theme in ('light', 'night'):
        context = browser.new_context(
            viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
            service_workers='block', bypass_csp=True, reduced_motion='reduce',
        )
        # A room's photograph from elsewhere is replaced by the drawing that ships with the page.
        context.route(lambda url: not url.startswith(URL), lambda route: route.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL + '/#/settings')
        page.locator('#theme-select').select_option(theme)
        page.wait_for_function('(theme) => document.documentElement.dataset.theme === theme', arg=theme)
        page.add_style_tag(content=STYLE)
        for route in PAGES:
            page.evaluate('(route) => { location.hash = "#/" + route; }', route)
            page.wait_for_function(
                "(route) => location.hash === '#/' + route && document.querySelector('#main :is(h1, h2, .club-boardpanel)')", arg=route
            )
            page.wait_for_timeout(450)
            page.evaluate("(drawn) => document.querySelectorAll(drawn).forEach((el) => el.setAttribute('aria-disabled', 'true'))", ', '.join(DRAWN))
            looks = ('lamp',) if route not in LOOKED else (*LOOKS, 'daylight') if theme == 'light' else LOOKS
            assert page.locator('.shell.dressed').count() == (route in LOOKED), route
            seen, low, grounds = 0, set(), set()
            for look in looks:
                page.evaluate(LOOK, look)
                grounds.add(page.evaluate('getComputedStyle(document.documentElement).backgroundColor'))
                for top in range(0, page.evaluate('document.documentElement.scrollHeight'), 780):
                    page.evaluate("(top) => scrollTo({ top, behavior: 'instant' })", top)
                    page.wait_for_timeout(30)
                    page.evaluate(COLLECT, '#app')
                    page.evaluate("document.documentElement.classList.add('probe')")
                    shot = base64.b64encode(page.screenshot()).decode()
                    page.evaluate("document.documentElement.classList.remove('probe')")
                    found = page.evaluate(TEXT, shot)
                    seen += found['seen']
                    low |= {f'{look} {x}' for x in found['low']}
            assert seen > 12 * len(looks), (theme, route, seen)
            check(len(grounds) == len(looks), f'{theme} {route} has a ground for each look')
            problems += [f'{theme} {route}: {x}' for x in sorted(low)]
            print('LOW ' if low else 'PASS', theme, route, f'{seen} texts measured', *sorted(low), flush=True)
        context.close()
    # A chosen button keeps the pointer that chose it.
    for theme in ('light', 'night'):
        context = browser.new_context(viewport={'width': 1366, 'height': 844}, service_workers='block', bypass_csp=True, reduced_motion='reduce')
        context.route(lambda url: not url.startswith(URL), lambda route: route.abort())
        page = context.new_page()
        page.goto(URL + '/#/settings')
        page.locator('#theme-select').select_option(theme)
        page.wait_for_function('(theme) => document.documentElement.dataset.theme === theme', arg=theme)
        page.add_style_tag(content='* { transition: none !important }')
        cdp = context.new_cdp_session(page)
        cdp.send('DOM.enable')
        cdp.send('CSS.enable')
        for route in ('home', 'library/bridges', 'settings', 'workshop', 'about', 'club', 'lab', 'salon/duel', 'salon/regiongardens', 'salon/borough'):
            page.evaluate('(route) => { location.hash = "#/" + route; }', route)
            page.wait_for_timeout(700)
            root = cdp.send('DOM.getDocument', {'depth': 0})['root']['nodeId']
            for node in cdp.send('DOM.querySelectorAll', {'nodeId': root, 'selector': '#app .btn'})['nodeIds']:
                cdp.send('CSS.forcePseudoState', {'nodeId': node, 'forcedPseudoClasses': ['hover']})
            low = []
            for look in LOOKS if route in LOOKED else ('lamp',):
                page.evaluate(LOOK, look)
                low += [f'{look} {x}' for x in page.evaluate(HOVERED)]
            problems += [f'{theme} {route}, under the pointer: {x}' for x in low]
            if route == 'home':
                # The side menu and the top bar are the same on every page.
                page.add_style_tag(content='html.probe #app * { color: transparent !important; -webkit-text-fill-color: transparent !important }')
                page.evaluate("(drawn) => document.querySelectorAll(drawn).forEach((el) => el.setAttribute('aria-disabled', 'true'))", ', '.join(DRAWN))
                for look in (*LOOKS, 'daylight'):
                    page.evaluate(LOOK, look)
                    page.evaluate(COLLECT, '#app')
                    page.evaluate("document.documentElement.classList.add('probe')")
                    shot = base64.b64encode(page.screenshot()).decode()
                    page.evaluate("document.documentElement.classList.remove('probe')")
                    found = page.evaluate(TEXT, shot)
                    assert found['seen'] > 40, (theme, look, found['seen'])
                    problems += [f'{theme} {look} at 1366 px: {x}' for x in found['low']]
                page.evaluate(LOOK, 'lamp')
            print('LOW ' if low else 'PASS', theme, route, 'under the pointer', *low, flush=True)
        context.close()
    check(not problems, 'every word on every page can be read ' + '; '.join(problems))
    check(not errors, 'no page errors ' + '; '.join(errors))
    browser.close()
