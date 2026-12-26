# Clues beside the table of an Alibi file

26 December 2026. Layout only.

An Alibi file has 5 to 9 clues beside a table of 4 by 4. In a window 1280 by 800 the table was 440 px high and stood at
312 to 750, and the clues ran on below the window. A player who scrolled to the later clues had scrolled the table away,
and went back up for every mark.

From 801 px wide, and 501 high, the clues now scroll on their own, and the table stays beside them. Both end above the
window's edge as the page opens, from 600 px high, so nobody has to scroll the page first. The squares take a quarter of
the height that is left, from 44 to 88 px, so that the table and its tools fit together. A clue fades out at either end
of the column while there is more. A mark keeps the place in the clues. Phones keep their own layout, with the clues in a
sheet.

Holding the table still instead was tried first and dropped: its column is taller than a laptop window, so the last
clues still pushed it away and Yes, No and Erase could not be reached in low windows.

`tests/browser_phone_tools.py` brings each of the nine clues of a file into eight laptop and tablet windows, looks for the
whole table beside it, and marks a clue and a square.

Not checked: Safari, a screen reader. The order of the page is as it was.
