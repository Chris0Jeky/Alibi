# Smaller Sudoku previews for Practise

The [390 px cabinet check](https://github.com/Chris0Jeky/Alibi/actions/runs/52602718350/job/162773026592)
on `0de94d21` found all 37 Sudoku matches but recorded a 430 ms task with 4x CPU throttling.
The limit stays at 400 ms. The same check on the preceding PR recorded 259 ms.

## What took the time

A local trace of the curated Sudoku part of `tests/browser_ui.py` measured the calls to
`techniques` and `art`, app replacements and Chromium long tasks. The slowest puzzle
walk took 35 ms. The 711 ms task began just before drawing the results and ended at
the replacement with 24 cards. Making the art strings took about 4 ms in total.
The standalone page uses the fallback diagrams, with 126 or 127 SVG elements per card.
The hosted failure had no such trace, so its exact breakdown is unknown.

`886210fa` draws the same board with one background, two paths and one positioned
text element inside the existing frame. Each SVG now has nine elements. The gallery
export shrank from 12,985 to 1,052 bytes. The optional illustrated covers are unchanged.
No puzzle data, hint rules, paging, timing limits or saves changed.

## Checks from the repository root

- `npm run build:web` produced `9d6ee627da54`. The traced 390 px task took 354 ms.
  At 1280 px the longest task took 279 ms. These are individual observations.
- `ALIBI_CURATION_UI=1 ALIBI_UI_WIDTH=390 python tests/browser_ui.py` passed 319 checks
  in Chromium with the original assertion. Sudoku took 365 ms and Picture Logic 304 ms.
- `node --test tests/budget.test.cjs tests/asset-visuals.test.cjs tests/asset-catalogue.test.cjs`
  passed 31 checks. The new element count check failed on the old diagram.
- Across all five variants, Chromium, WebKit and Firefox placed all 162 digits at the
  same centers and baselines as before. The fine lines now draw once per boundary.
  I inspected the loopback library at 390 and 1280 px with the optional covers blocked.
  Each showed 24 fallback cards. The served script matched the built bytes.

This covers one cause of long tasks in [#911](https://github.com/Chris0Jeky/Alibi/issues/911).
Runner timings vary. No physical phone, production deployment or real Safari measurement.
[Owner decisions](../../HUMAN_TODO.md) are unchanged.
