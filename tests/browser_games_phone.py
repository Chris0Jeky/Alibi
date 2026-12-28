"""A phone, a tablet and a laptop show a game's whole board together with the keys that play it."""
import os
from playwright.sync_api import sync_playwright

URL = os.environ.get('ALIBI_URL', 'http://127.0.0.1:8797').rstrip('/')
# A square of the game, its board, and what a player needs beside it at every turn.
GAMES = {
    'duel': ('#duel-0', '.duel-grid', ['.duel-scores', '.club-turn-status']),
    'tictactoe': ('.tictactoe-cell', '.duel-grid', ['.duel-scores', '.club-turn-status']),
    'borough': ('.borough-cell', '.borough-grid', ['.plan-offers', '.build-confirm']),
    'archive': ('.archive-cell', '.archive-grid', ['.archive-status', '.direction-pad']),
    'regiongardens': ('.region-cell', '.region-board', ['#garden-status']),
}
# Pocket Borough needs 740px for its plans on a phone and 650 on a laptop. In a lower window choosing a plot brings
# "Build" into view.
PHONES = {
    (390, 763): list(GAMES), (412, 800): list(GAMES), (390, 664): ['duel', 'tictactoe', 'archive', 'regiongardens'],
    (844, 390): list(GAMES), (915, 412): list(GAMES), (844, 340): list(GAMES), (667, 375): list(GAMES), (320, 568): [],
    (768, 1024): list(GAMES), (1280, 800): list(GAMES), (1366, 650): list(GAMES), (1280, 609): ['duel', 'tictactoe', 'archive', 'regiongardens'],
}
MEASURE = """([board, keys]) => {
  const panel = document.querySelector('.club-boardpanel'), b = panel.querySelector(':scope > ' + board), nav = document.querySelector('.mobile-nav');
  const all = [b, ...keys.map((key) => panel.querySelector(key))].map((e) => e && e.getBoundingClientRect());
  const squares = [...b.querySelectorAll('button')].map((e) => e.getBoundingClientRect());
  return { shown: all.every((r) => r && r.width > 20 && r.height > 8), top: Math.min(...all.map((r) => r?.top)), bottom: Math.max(...all.map((r) => r?.bottom)),
    edge: nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect().top : innerHeight, count: squares.length,
    square: Math.min(...squares.map((r) => Math.min(r.width, r.height))), board: Math.round(all[0].height),
    cut: b.scrollWidth - b.clientWidth, wide: document.documentElement.scrollWidth - innerWidth };
}"""


FAILED = []


def check(value, label, found=''):
    """Note a failure and go on, so that one run names every phone and game that needs work."""
    print('PASS' if value else 'FAIL', label, '' if value else found, flush=True)
    if not value:
        FAILED.append(label)


def measure(page, game):
    page.evaluate("() => { document.activeElement?.blur(); scrollTo({ top: 0, behavior: 'instant' }); }")
    return page.evaluate(MEASURE, list(GAMES[game][1:]))


def play(page):
    """Take empty squares in turn with the keeper until the table is decided."""
    for _ in range(5):
        free = page.locator('.tictactoe-cell:enabled:not(.tic-x):not(.tic-o)')
        if not free.count():
            return
        before = page.locator('.tic-mark').count()
        free.first.click()
        page.wait_for_function('(n) => document.querySelectorAll(".tic-mark").length > n', arg=before)


with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--no-sandbox'])
    errors = []
    for (width, height), whole in PHONES.items():
        context = browser.new_context(
            viewport={'width': width, 'height': height}, is_mobile=width < 1000, has_touch=width < 1000,
            service_workers='block', reduced_motion='reduce',
        )
        context.route(lambda url: not url.startswith(URL), lambda route: route.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL + '/')
        page.wait_for_function('() => Boolean(window.AlibiDiagnostics)')

        def fits(game, name, smallest=28, fit=True):
            seen = measure(page, game)
            check(seen['shown'], name + ': the board and its keys are there', seen)
            # The narrowest phone keeps 44px garden squares and slides that board by a few pixels.
            slack = 12 if width == 320 and game == 'regiongardens' else 1
            check(seen['cut'] <= slack and seen['wide'] <= 1 and seen['square'] >= smallest, name + ': no square is cut or too small', seen)
            if fit:
                check(seen['top'] >= 0 and seen['bottom'] <= seen['edge'] + 1, name + ': they fit on one screen', seen)
            return seen

        for game, (square, _, _) in GAMES.items():
            page.evaluate('(game) => { location.hash = "#/salon/" + game; }', game)
            page.locator(square).first.wait_for()
            name = f'{width}x{height}, {game}'
            seen = fits(game, name, smallest=24 if game == 'archive' else 28, fit=game in whole)
            if game == 'tictactoe':
                play(page)
                after = fits(game, name + ' with its marks', fit=game in whole)
                check(abs(after['board'] - seen['board']) <= 1, name + ': the marks leave the board its size', (seen, after))
            if game == 'archive':
                # Room 9 is the largest, 9 by 8; room 10 is the first of the tall ones.
                for room, squares in [(8, 72), (9, 49)]:
                    page.locator(f'[data-action="club-archive-level"][data-value="{room}"]').first.evaluate('(e) => e.click()')
                    page.wait_for_function('(n) => document.querySelectorAll(".archive-cell").length === n', arg=squares)
                    fits(game, f'{name}, room {room + 1}', smallest=24, fit=game in whole and (room == 9 or height > 700 or width > 800) and height != 340)
        context.close()
    check(not errors, 'no page errors ' + '; '.join(errors))
    browser.close()
assert not FAILED, FAILED
