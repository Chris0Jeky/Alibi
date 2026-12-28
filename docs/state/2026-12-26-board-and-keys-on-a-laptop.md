# Board and keys together on a laptop

26 December 2026. Layout, and how a large picture opens.

In a window 1280 by 800 the board of a grid puzzle stood at 302 to 694 px and its number keys or brushes began at 801,
below the screen. A mouse player scrolled down for every number and back up for the square. At 1366 by 650 the board
also shrank to 290 px.

The rules that put the tools beside the board on a phone on its side now serve windows from 801 px wide and between 501
and 1,100 px high as well. The board stands at the left of its card, up to 560 px wide. Its heading, keys, Undo, Redo,
Hint, Check, legend and advice stand at its right. In taller windows the page is as it was, and so is print.

- **Guide, notes and rules** keep their column from 1,251 px. In narrower windows they go below the card, because three
  columns would squeeze the board and lay the number keys over each other.
- **A picture of more than 9 by 9** also takes that column. It opens whole there, with squares of 31 px at 1280 by 800.
  It used to open enlarged, and showed about half of its columns. Phones and tablets held upright still open it
  enlarged.
- **An enlarged board** takes the column too. Boards up to 9 by 9 are there whole, and a large picture scrolls in its
  own frame.
- **The ending** stands beside the finished board, also where the evidence is below it.
- **The keys of a number trail** take as many columns as fit, and scroll when the window is low.
- **Crime scenes** have a table of their own, and without it they keep their clues beside the board. **Alibi files** and **witness statements** are for reading. All three
  keep their layout.

## Room for it

The style sheet was 8 bytes under its limit. 175 declarations in it could never apply: the very same selector, in the
same media query, sets the same property again further down. They are gone from `app.css`, `cabinet.css`, `club.css` and
`curation.css`. For every selector and property the last value is the same before and after. Two such lines stay,
because tests of the type and corner scales read them.

- Style sheet: 34,136 bytes compressed, 34,784 allowed.
- Offline shell: 1,460,236 bytes, 1,463,288 allowed.

`tests/browser_phone_tools.py` also opens its eleven puzzles, an enlarged sudoku and a 15 by 15 picture in eight laptop
and tablet windows, from 820 by 1066 to 1920 by 950. It fails where two keys share a spot.

Not checked: Safari, a screen reader.
