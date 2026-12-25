"""The words of every page against the pixels really behind them, in Paper and in Evening.

`browser_looks.py` measures the puzzle screens; this walks the pages around them on a phone. In Evening one
rule gave every quiet button light words, also the ones with a light ground, and the marks of the Games Room
were drawn for paper. Simulated viewport, not a physical device.

    npm start                      # serves dist/ on http://127.0.0.1:8797
    PYTHONUTF8=1 py -3 tests/browser_page_contrast.py
"""
import base64

from playwright.sync_api import sync_playwright

from browser_looks import COLLECT, TEXT, URL

PAGES = (
    'home library library/bridges casebooks casebooks/last-light-at-bellweather journal settings workshop about '
    'privacy club lab salon salon/duel salon/tictactoe salon/regiongardens salon/blockcabinet salon/borough salon/archive'
).split()
# Marks that say nothing: the colon of the wordmark, the seal and number of an edition, the serial of a
# cover, and drawn squares of a board.
DRAWN = ('.wordmark i', '.hero-seal', '.hero-topline b', 'svg text', '.empty-plot', '.goal-plate', '.crate-top')
STYLE = ('#toasts, .mobile-nav { display: none !important } * { transition: none !important; animation: none !important }'
         ' html.probe #app * { color: transparent !important; -webkit-text-fill-color: transparent !important }')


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
            seen, low = 0, set()
            for top in range(0, page.evaluate('document.documentElement.scrollHeight'), 780):
                page.evaluate("(top) => scrollTo({ top, behavior: 'instant' })", top)
                page.wait_for_timeout(60)
                page.evaluate(COLLECT, '#app')
                page.evaluate("document.documentElement.classList.add('probe')")
                shot = base64.b64encode(page.screenshot()).decode()
                page.evaluate("document.documentElement.classList.remove('probe')")
                found = page.evaluate(TEXT, shot)
                seen += found['seen']
                low |= set(found['low'])
            assert seen > 12, (theme, route, seen)
            problems += [f'{theme} {route}: {x}' for x in sorted(low)]
            print('LOW ' if low else 'PASS', theme, route, f'{seen} texts measured', *sorted(low), flush=True)
        context.close()
    check(not problems, 'every word on every page can be read ' + '; '.join(problems))
    check(not errors, 'no page errors ' + '; '.join(errors))
    browser.close()
