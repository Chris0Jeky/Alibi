# A game's board and its keys on one phone screen

26 December 2026.

Lantern Duel, Tic-Tac-Toe, Pocket Borough, Archive Heist and Lantern Gardens are played on a square board with something
beside it that is needed at every turn: the score and whose turn it is, the plans and "Build this", the four arrows, or
the count of lanterns. On a common phone (390 by 763 inside the browser) that something was below the fold in most of
them, because the heading, its introduction and the choice of opponent came first. A phone on its side showed the
heading and hardly any board.

- Upright, up to 600 px wide: a short heading, then the board, then its keys. The choice of opponent and its strength
  come after the board. The board gives up height where the keys need it.
- On its side, up to 1000 px wide and 500 px high: the board stands on the left at full height and the rest on its
  right. Lantern Duel had this already, with rules of its own; one set of rules now serves all five. The board keeps
  clear of a phone's notch.
- The arrows and "Build here" stay where they are between turns: the line above them keeps room for its longest text.
- The board is sized with `svh`, so it does not jump when a phone's browser hides its address bar.
- Squares have a smallest size: upright 44 px in Lantern Gardens and about 40 px in Lantern Duel and Pocket Borough; on
  its side about 30 px; and about 25 px in Archive Heist, where the arrows do the moving. Where those sizes do not fit,
  the page scrolls.
- Larger screens are as they were.

Where it still scrolls: Pocket Borough needs about 740 px of height upright for its three plans and "Build here".
On a shorter phone, choosing a plot brings that button into view, as before. The largest Archive Heist room scrolls a
little on the smallest screens.

The choice of opponent stays first in the page for the keyboard and a screen reader, and only looks as if it came last.

`tests/browser_games_phone.py` opens the five games at eight phone sizes and checks that the board and each of its keys
are shown, that they are on the screen together, that no square is cut off or too small, and that the page does not
scroll sideways. It fills a Tic-Tac-Toe board and measures again, because a mark used to be able to stretch its row,
and it opens the largest and the tallest Archive Heist rooms.

Not checked: a real phone, Safari, a screen reader.
