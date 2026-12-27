"""Words stay inside their cards, and a card's picture starts at its top.

Walks the pages at phone and desktop widths and measures what is drawn: no text lies against the edge of
a rounded panel or card, no picture slides down in a card that is stretched to its neighbour's height, no
text is smaller than 10 px, and nothing makes a page scroll sideways. The Games Room rules, the Quiet
Wing invitation and the family cards of the front page each broke one of these. Simulated viewports.

    npm start                      # serves dist/ on http://127.0.0.1:8797
    PYTHONUTF8=1 py -3 tests/browser_card_layout.py
"""
import os

from playwright.sync_api import sync_playwright

URL = os.environ.get('ALIBI_URL', 'http://127.0.0.1:8797').rstrip('/')
PAGES = (
    'home library library/bridges library/scene casebooks journal settings workshop about club lab salon '
    'salon/duel salon/tictactoe salon/regiongardens salon/blockcabinet salon/borough salon/archive'
).split()
WIDTHS = {320: PAGES[:4] + ['about', 'club', 'salon', 'salon/duel', 'salon/archive'], 375: PAGES[:4] + ['settings'], 390: PAGES, 1366: PAGES}

FAULTS = r"""() => {
  const faults = new Set(),
    seen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('.sr-only, .kb, #toasts, svg'),
    name = (el) => el.tagName.toLowerCase() + '.' + [...el.classList].slice(0, 2).join('.'),
    alpha = (css) => { const parts = css.match(/[\d.]+/g) || []; return parts.length < 4 ? 1 : Number(parts[3]); },
    // A panel is something with an edge that can be seen: a ground, a border or a shadow.
    panel = (s) => s.display !== 'inline' && (s.backgroundImage !== 'none' || alpha(s.backgroundColor) > 0.05 || s.boxShadow !== 'none' ||
      (parseFloat(s.borderLeftWidth) > 0 && s.borderLeftStyle !== 'none' && alpha(s.borderLeftColor) > 0.05));
  let words = 0;
  const walk = document.createTreeWalker(document.querySelector('#app'), NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode, el = node.parentElement;
    if (!node.data.trim() || !seen(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect(), size = parseFloat(getComputedStyle(el).fontSize);
    if (text.width < 2 || text.height < 2) continue;
    words++;
    if (size < 10) faults.add(`${size} px text in ${name(el)}`);
    for (let up = el; up && up.id !== 'app'; up = up.parentElement) {
      const s = getComputedStyle(up);
      if (!panel(s)) continue;
      const box = up.getBoundingClientRect();
      // Small tokens and board squares centre a letter; only a real card has a margin to keep.
      if (box.width < 100 || !(parseFloat(s.borderRadius) > 3)) break;
      const left = text.left - box.left, right = box.right - text.right;
      if ((left < 6 && left > -3) || (right < 1 && right > -3)) faults.add(`${name(el)} lies on the edge of ${name(up)}`);
      break;
    }
  }
  let cards = 0;
  for (const card of document.querySelectorAll('.card-open, .family-card, .club-gamecard, .club-category, .book-card')) {
    if (!seen(card)) continue;
    cards++;
    const s = getComputedStyle(card),
      drop = card.firstElementChild.getBoundingClientRect().top - card.getBoundingClientRect().top - parseFloat(s.paddingTop) - parseFloat(s.borderTopWidth);
    if (drop > 1.5) faults.add(`the picture of ${name(card)} starts ${Math.round(drop)} px down`);
  }
  // A phone's innerWidth grows with a page that is too wide; the width of the root does not.
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) faults.add('the page scrolls sideways');
  return { words, cards, faults: [...faults] };
}"""


def check(value, label):
    assert value, label
    print('PASS', label, flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--no-sandbox'])
    errors, cards = [], 0
    for width, pages in WIDTHS.items():
        context = browser.new_context(
            viewport={'width': width, 'height': 844}, is_mobile=width < 900, has_touch=width < 900,
            service_workers='block', reduced_motion='reduce',
        )
        # The picture of a room may come from elsewhere; the layout does not wait for it.
        context.route(lambda url: not url.startswith(URL), lambda route: route.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL + '/')
        page.wait_for_function('() => Boolean(window.AlibiDiagnostics)')
        for route in pages:
            page.evaluate('(route) => { location.hash = "#/" + route; }', route)
            page.wait_for_function(
                "(route) => location.hash === '#/' + route && document.querySelector('#main :is(h1, h2, .club-boardpanel)')", arg=route
            )
            page.evaluate('() => document.fonts.ready')
            page.wait_for_timeout(350)
            found = page.evaluate(FAULTS)
            assert found['words'] > 10, (width, route, found)
            cards += found['cards']
            check(not found['faults'], f'{width} px, {route}: ' + ('; '.join(found['faults']) or 'words and pictures keep their place'))
        context.close()
    check(cards > 100, f'{cards} cards measured')
    check(not errors, 'no page errors ' + '; '.join(errors))
    browser.close()
