# Words stay inside their cards

Branch `fix/text-inside-its-cards`. The first walk through every page in a real browser since the
seeded covers (#996) landed: 27 pages and all thirteen families, at 390 and 1366 to 1440 px.

## What was wrong, and is not any more

- A puzzle, family or Games Room card that is stretched to its neighbour's height centred its content, so
  its picture hung up to 26 px below the top edge. Cards are columns now.
- Text lay against the edge of its panel in the Games Room's "How this works" and room lists, the six
  family cards of the front page and the Zen card on a phone.
- On a phone the family mark and the heart hid most of a cover. The heart looks smaller and is as large
  to press as before (44 px).
- Lantern Gardens had no space around its board and its nine garden buttons touched each other. The
  buttons of About were squeezed into columns of one word.
- Labels went down to 6 px on a phone. Nothing on a page is under 10 px now, except the pencil notes: nine
  of them share a square of 27 to 36 px.
- A solved Tidal bridges board still asked for an island to begin with. "1 Moves made" is "1 Move made".
- The black edge of a museum photograph on the front page is cropped, and the Tidal bridges card there has
  its own seeded cover like the five beside it.

## Tests

- `tests/browser_card_layout.py`, a new step of `check.yml`: measures the above on 18 pages at 320, 390 and
  1366 px. It fails on the previous source on the first two points and the sizes; that the covers are
  easier to see was judged by eye.
- `tests/type-floor.test.cjs`: no stylesheet of the app sets text under 10 px.
- `browser_update.py` asked a page for its state while it was reloading, and `browser_looks.py` measured the
  keyboard notes that a touch screen clips to nothing. Both failed once on unchanged `main`.
  `browser_mobile_qa.py` measured a button while the page was drawn again: 4 of 8 runs failed on `main`.

## Limits and budgets

No ceiling is raised. Startup JavaScript is about 170 bytes gzip smaller than on `main`.

## Not verified

A physical phone, a screen reader, Safari, Firefox. The castle and Eclipse Lab keep their own type sizes.
The white initials on the tan and rose people tokens stay at 4.2 to 4.4 to 1, a palette choice for the owner.
