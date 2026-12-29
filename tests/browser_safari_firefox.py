"""Alibi in the engines behind Safari and Firefox. Every other browser script here runs in Chromium.

Each part covers something that differed there, or that only a real server stopping can show:

* a narrow phone: no page is wider than the screen, and the settings button keeps its margin;
* the plots of Pocket Borough are square, or its board stands taller than the window that it is fitted to;
* a tap that opens or closes a dialog draws no ring round a heading or a whole page, and the keyboard
  still draws one round a button;
* one puzzle of all thirteen families is solved by its own controls;
* a first visit: neither a puzzle nor a game is drawn again under a finger when the offline copy is ready;
* with the server gone, a reload still opens a puzzle, the library and the Games Room.

Playwright's WebKit is Safari's engine on Linux, not Safari on an iPhone, and its fonts are Linux fonts.

    npm run build
    python -m playwright install webkit firefox
    PYTHONUTF8=1 py -3 tests/browser_safari_firefox.py          # starts its own server
    ALIBI_ENGINES=webkit py -3 tests/browser_safari_firefox.py  # one of webkit, firefox, chromium
"""
import os
import socket
import subprocess
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

from browser_looks import moves

ROOT = Path(__file__).resolve().parents[1]
ENGINES = os.environ.get('ALIBI_ENGINES', 'webkit firefox').split()
PAGES = 'home library library/sudoku casebooks journal settings workshop about club salon salon/archive play/sudoku-01'.split()
FAMILIES = 'scene sudoku nonogram binary futoshiki dossier witness lightup tents aquarium network trail bridges'.split()

WIDE = """() => {
  const settings = document.querySelector('.topbar [data-page="settings"]').getBoundingClientRect(),
    { scrollWidth, clientWidth } = document.documentElement, status = document.querySelector('.device-status');
  // The longest of its lines, for a browser that cannot keep saves.
  status.lastChild.data = 'This session only';
  return { page: scrollWidth - clientWidth, margin: clientWidth - settings.right,
    long: clientWidth - document.querySelector('.topbar [data-page="settings"]').getBoundingClientRect().right };
}"""
FOCUS = """() => {
  let on = document.activeElement;
  while (on.shadowRoot?.activeElement) on = on.shadowRoot.activeElement;
  const s = getComputedStyle(on);
  return { on: on.tagName.toLowerCase(), ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 };
}"""


def check(value, label):
    assert value, label
    print('PASS', label, flush=True)


def serve():
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    server = subprocess.Popen(
        ['node', 'tools/serve.cjs'], cwd=ROOT, env={**os.environ, 'PORT': str(port)},
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    for _ in range(100):
        try:
            with socket.create_connection(('127.0.0.1', port), timeout=0.2):
                return server, f'http://127.0.0.1:{port}'
        except OSError:
            time.sleep(0.05)
    server.kill()
    raise RuntimeError('the server did not start')


def until(page, script, arg=None, timeout=20000):
    """Playwright's own wait builds a function from text, which Alibi's security policy forbids in WebKit."""
    end = time.time() + timeout / 1000
    while not page.evaluate(script, arg):
        assert time.time() < end, f'waited too long for {script}'
        page.wait_for_timeout(50)


class Visit:
    """A fresh browser context whose page errors are collected."""

    def __init__(self, browser, url, errors, width=375, height=667, offline=False):
        # Only the offline parts let the service worker in, which draws some pages once more when it is ready.
        self.context = browser.new_context(
            viewport={'width': width, 'height': height}, has_touch=width < 900, reduced_motion='reduce',
            service_workers='allow' if offline else 'block',
        )
        if not offline:
            self.context.route(lambda address: not address.startswith(url), lambda route: route.abort())
        self.url, self.page = url, self.context.new_page()
        self.page.set_default_timeout(15000)
        self.page.on('pageerror', lambda error: errors.append(str(error)))

    def go(self, route):
        self.page.goto(f'{self.url}/#/{route}')
        until(self.page, "(route) => window.AlibiDiagnostics && location.hash === '#/' + route && document.querySelector('#main')", route)
        until(self.page, "() => document.querySelector('#main :is(h1, h2, .board-card, .club-boardpanel)')")
        return self.page

    def close(self):
        self.context.close()


def dismiss(page):
    page.wait_for_timeout(250)
    if page.locator('#dialog[open]').count():
        page.locator('#dialog .dialog-close').click()
        page.locator('#dialog').wait_for(state='hidden')


def narrow(name, browser, url, errors):
    for width in (320, 361, 375, 390):
        visit = Visit(browser, url, errors, width)
        for route in PAGES if width == 375 else PAGES[:3]:
            page = visit.go(route)
            page.wait_for_timeout(200)
            found = page.evaluate(WIDE)
            check(found['page'] <= 1 and min(found['margin'], found['long']) >= 8, f'{name} {width} px, {route}: the page and its top bar fit {found}')
        page = visit.go('library')
        page.locator('[data-action="browse-all"]').first.click()
        page.locator('.filter-top select').first.wait_for()
        found = page.evaluate(WIDE)
        check(found['page'] <= 1, f'{name} {width} px: the filters of the whole collection fit {found}')
        visit.close()


def square_plots(name, browser, url, errors):
    for width, height in ((390, 763), (667, 375), (1366, 650)):
        page = browser.new_page(viewport={'width': width, 'height': height})
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url + '/#/salon/borough')
        page.locator('.borough-cell').first.wait_for()
        off = page.locator('.borough-cell').evaluate_all('(all) => Math.max(...all.map((e) => Math.abs(e.offsetHeight - e.offsetWidth)))')
        check(off <= 1, f'{name} {width}x{height}: every plot of the borough is square ({off} px off)')
        page.close()


def rings(name, browser, url, errors):
    visit = Visit(browser, url, errors)
    page = visit.go('library/sudoku')
    page.locator('.card-open').nth(1).tap()
    page.locator('#dialog[open]').wait_for()
    found = page.evaluate(FOCUS)
    check(found == {'on': 'h2', 'ring': False}, f'{name}: a lesson opens on its heading, without a ring {found}')
    page.locator('#dialog .dialog-close').tap()
    page.locator('#dialog').wait_for(state='hidden')
    found = page.evaluate(FOCUS)
    check(not found['ring'], f'{name}: closing it draws no ring round the page {found}')
    page.locator('[data-action="hint"]:visible').first.focus()
    page.keyboard.press('Shift+Tab')
    page.keyboard.press('Tab')
    found = page.evaluate(FOCUS)
    check(found == {'on': 'button', 'ring': True}, f'{name}: the keyboard still draws a ring round a button {found}')
    visit.close()

    visit = Visit(browser, url, errors)
    page = visit.page
    page.goto(url + '/#/quiet/castle')
    until(page, "() => globalThis.AlibiCastle?.diagnostics().mode === 'local'")
    page.wait_for_timeout(300)
    # A first visit is met with the story in a dialog. Closing it hands the focus back to the room.
    page.locator('dialog[open] .close').tap()
    page.wait_for_timeout(300)
    page.locator('#castle-main').evaluate('(main) => main.focus()')
    found = page.evaluate(FOCUS)
    check(found == {'on': 'main', 'ring': False}, f'{name}: a room of the castle has no ring either {found}')
    # A tap need not focus its button before the inspector opens, particularly in WebKit.
    page.goto(url + '/#/quiet/castle/case/escape/printmaker-cabinet')
    for selector, label in [
        ('[data-do="escape-object"][data-value="press"]', 'Rehearsal press'),
        ('[data-do="escape-restart"]', 'Restart room'),
    ]:
        opener = page.locator('#castle-main ' + selector)
        opener.tap()
        page.locator('#castle-dialog[open] .close').tap()
        page.locator('#castle-dialog').wait_for(state='hidden')
        check(opener.evaluate('el => el.getRootNode().activeElement === el'),
              f'{name}: closing the dialog returns focus to the tapped {label} button')
    visit.close()


def families(name, browser, url, errors):
    for width, height in ((375, 667), (1366, 768)):
        for family in FAMILIES if width < 900 else FAMILIES[::4]:
            visit = Visit(browser, url, errors, width, height)
            page = visit.go(f'play/{family}-01')
            until(page, '() => AlibiDiagnostics.getCurrent()')
            page.wait_for_timeout(400)
            dismiss(page)
            for move in moves(page, page.evaluate('() => AlibiDiagnostics.getCurrent().puzzle')):
                for action, rest in move:
                    page.locator((f'[data-action="{action}"]' if action else '') + rest + ':visible').first.click()
            until(page, '() => AlibiDiagnostics.getCurrent().completedAt')
            check(True, f'{name} {width} px: {family} is solved by its own controls')
            visit.close()


def first_visit(name, browser, url, errors):
    # A page drawn again while a finger rests on a button replaces the button, and the press is lost.
    for route, button in (('salon/archive', '[data-action="club-walk"]'), ('play/sudoku-01', '[data-action="hint"]')):
        visit = Visit(browser, url, errors, offline=True)
        page = visit.page
        page.goto(f'{url}/#/{route}')
        until(page, '(button) => Boolean(window.held = document.querySelector(button))', button)
        before = page.evaluate('() => Boolean(navigator.serviceWorker.controller)')
        until(page, '() => navigator.serviceWorker.controller && AlibiDiagnostics.getStatus().offlineReady', timeout=90000)
        page.wait_for_timeout(1500)
        check(not before, f'{name}: {route} opens before its offline copy is ready')
        check(page.evaluate('() => held.isConnected'), f'{name}: and is not drawn again when the copy arrives')
        visit.close()


def offline(name, browser, errors):
    server, url = serve()
    try:
        visit = Visit(browser, url, errors, offline=True)
        page = visit.go('home')
        until(page, '() => navigator.serviceWorker.controller && AlibiDiagnostics.getStatus().offlineReady', timeout=90000)
        server.terminate()
        server.wait()
        for route, words in (('play/sudoku-01', 'A little order'), ('library', 'The puzzle collection.'), ('salon/archive', 'Archive Heist.')):
            page.goto('about:blank')
            visit.go(route)
            check(words in page.locator('#main').inner_text(), f'{name}: with the server gone, {route} opens')
        visit.go('play/sudoku-01')
        dismiss(page)
        page.locator('[data-action="hint"]:visible').first.click()
        page.locator('#dialog[open] .deduction-title').wait_for()
        check(True, f'{name}: and a hint still reasons')
        visit.close()
    finally:
        server.kill()


def main():
    server, url = serve()
    try:
        with sync_playwright() as pw:
            for name in ENGINES:
                browser, errors = getattr(pw, name).launch(), []
                print(f'{name} {browser.version}', flush=True)
                narrow(name, browser, url, errors)
                square_plots(name, browser, url, errors)
                rings(name, browser, url, errors)
                families(name, browser, url, errors)
                check(not errors, f'{name}: no page errors ' + '; '.join(errors))
                first_visit(name, browser, url, errors)
                # WebKit reports each optional file that the stopped server did not send. The pages opened.
                offline(name, browser, [])
                browser.close()
    finally:
        server.kill()


if __name__ == '__main__':
    main()
