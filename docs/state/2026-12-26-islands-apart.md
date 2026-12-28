# Islands that stand apart

26 December 2026. How Tidal Bridges is drawn. No rule, puzzle or save changes.

Islands were circles of 44 px at every board size. On the 23 boards of 9 by 9 the squares are closer than that: 34 px
apart on a phone 390 px wide, 39 in a window 1280 by 800. Nineteen of those boards have islands in neighbouring
squares, up to eleven pairs. Their circles lay over each other, over their own names, and over the bridge between them.

- **The board** had a margin of half a square more than it needed on each side. Without most of it the squares are
  36 and 42 px, and the faint dots of the sheet now mark them. That holds for all 44 boards.
- **An island** on a 9 by 9 board takes 84% of its square. Two neighbours leave 5 or 6 px on a phone, enough to see one
  bridge or two. Smaller boards keep circles of 44 px.
- **A tap** beside an island counts too, almost up to halfway to the next one.
- **The rings** of a chosen island and of those it can reach stay within 1 and 2 px there, so that the bridge between
  them still shows. They took 5 and 6. A hint's mark leaves the number clear.
- **The small names** (B4) show on 9 by 9 boards when a hint or a check speaks of the island, when it is chosen, and
  when the board is enlarged. A screen reader hears them always.

`tests/browser_phone_tools.py` opens the board with the most neighbours in eleven window sizes, normal and enlarged,
measures the gaps, taps beside an island and lays a bridge between two.

Not checked: Safari, a real phone.
