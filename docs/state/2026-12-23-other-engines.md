# The looks, endings and envelopes in Firefox and WebKit

Branch `fix/other-engines`, after #1010. Until now these were only tried in Chromium.

## Two faults, both only in Firefox, both fixed

- Crime scenes in a wide window: after every move the column of clues vanished for a quarter of a
  second and the focus in it was lost. Firefox first styles the new page as for a phone, where the
  clues are a hidden drawer, and then ran the drawer's transition. The wide layout has none now. For
  the same reason all slips tilted anew after every move; the tilt is no longer part of what is animated.
- Squares that break a rule: the stripes were drawn as a veil over the whole square, so a filled and
  an empty square looked almost the same. The stripes are now a small tile, not a repeating gradient.

## Known and left

In WebKit a click on a clue with the mouse does not move the keyboard focus to it. That is how Safari
treats every button.

## How it was tried

`tests/other_engine.py` runs an existing browser test in another engine. It is run by hand and is not
a step of the hosted checks.

| Test | Firefox | WebKit |
| --- | --- | --- |
| `browser_ending.py` | 266 passed | 266 passed |
| `browser_sealed.py` | 272 passed | 272 passed, see below |
| `browser_table.py` | 194 passed | 190 passed, 1 failed as above |
| `browser_looks.py` | 26 passed | 22 passed |

Playwright's Firefox 1586 and WebKit 2359 on Windows, simulated viewports. WebKit cannot load a page
offline under Playwright, so `offline` and `first_visit` (table) and `without_the_file` (looks) were
left out there. The last two also hold checks that need no offline: that finishing the offline setup
leaves the table alone was not tried in WebKit.

`browser_sealed.py` passed in full once in WebKit and stopped early twice, both times on the smallest
phone. A trace of the same steps showed one press and release on different squares while the page was
still scrolling, with no redraw between them: Playwright presses before WebKit has finished the
scroll. Tapping a board without scrolling, 80 ms a tap, lost none of 128 taps in each engine.

## Not verified

Safari and Firefox themselves, an iPhone, a screen reader, offline play in WebKit, and the other pages
of the site in either engine.
