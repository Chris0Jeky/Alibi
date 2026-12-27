# Held Nonogram strokes (#911)

When a player holds a mouse on a square or drags through a second square, the board can update before release without replacing the rest of the page. This is limited to Nonograms with assistance off, at any board size and zoom. It uses the normal board renderer, including clue satisfaction, labels, crosses and the roving tab stop. A held update keeps the scrolled place of a larger board and the focus of a square or pan button. Other puzzle families and assisted, checked or invalidated boards keep the general render path. Release/cancel, history, completion, save, and locked/update rollback are unchanged.

Local Chrome for Testing 151, standalone preview, nonogram-01 revision 1: at the first held-cell update, main d50f1de9 replaced the app once; the candidate replaced it zero times. Across two separately displayed cells the candidate preserved the shell until release, which replaced it once. The full rendered board markup matched the preview on commit. These are DOM work counts, not timings or a claim about physical Android input latency.

Reproduce with Node 22+, installed project dependencies and Python Playwright: `npm run verify`, then `CHROMIUM_PATH=/path/to/chrome python tests/browser_paint_render.py` and `python tests/browser_ui.py` using the same browser. The focused fixture checks one undo entry on cancel, same-frame taps, a focused square, a 15 x 15 board panned to the right, labels, hit testing and a narrow viewport. Standard `tests/browser_origin.py` covers device-local storage using disposable profiles. No production or physical-device test was performed; the owner’s physical touch/TalkBack checks in HUMAN_TODO.md stay open.

The first implementation exceeded the existing offline shell ceiling. The candidate shares the row/column header and pan-control markup instead of raising the budget. The clue test now renders the real board and checks satisfied/unsatisfied, announced row/column identifiers, cell descriptions and hidden decorative numerals rather than searching for literal JavaScript.

## Review on 27 December: the large boards too

The first version left out zoomed boards, and every board above 9 x 9 opens zoomed, so the slowest
boards gained nothing. Measured on this review's machine (Chromium 151, 40 ms between moves, median
work in one held update including layout, three strokes each):

| Board and viewport | main d50f1de9 | first version | now |
| --- | ---: | ---: | ---: |
| 5 x 5, 1280 px, mouse | 6.8 ms | 1.2 ms | 1.4 ms |
| 15 x 15, 1280 px, mouse | 9.7 ms | 9.2 ms | 4.0 ms |
| 5 x 5, 390 px, touch | 7.1 ms | 1.6 ms | 1.5 ms |
| 15 x 15, 390 px, touch | 9.3 ms | 8.5 ms | 4.3 ms |

The page was replaced 11 times during one stroke of 11 squares on the 15 x 15 board before, and not
once now. The headers of both axes share one function, so the emitted board was compared with main
for up to four puzzles of each of the thirteen families, fresh, after one tap and zoomed: identical.
Emulated viewports and touch only; no phone was used.

An independent review then found that on screens up to 393 px wide each touch moved the page up by
25 px: the save label is shorter while it saves, the title loses a line, and the browser's scroll
anchoring followed it only one way. On main the redraw during the hold happened to hide this. The
puzzle page now opts out of scroll anchoring, and `touch_stroke` in `tests/browser_origin.py` keeps
it so. Safari was not tried for this part.
