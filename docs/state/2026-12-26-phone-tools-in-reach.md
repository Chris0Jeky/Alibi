# Board and tools together on a phone

Branch `feat/phone-tools-in-reach`. Layout only: one block of `src/expedition.css`, one browser test, and in `src/app.js` the legend now stands after the frame of the board instead of inside it.

- Upright (650 px and narrower): the keys and brushes come straight after the board. The legend, a message after Check, the instruction and the small notes follow them, so a message moves no key. Before, the instruction stood
  between the board and its keys, and the bottom bar covered them.
- On its side (600 to 1000 px wide, at most 500 px high): the board keeps the whole height at the left, and
  everything else stands beside it. The top bar and the side menu step aside, and with them Settings and the offline badge: the way back leads to them. Guide and My notes are among the tools, because the evidence is below the card here. The page keeps clear of a camera notch. Bridges had this already; its
  rules now serve every board on a grid. Before, about a third of the board was on the screen.
- Crime scenes have a table of their own. Witness statements and Alibi files are for reading, and keep
  their layout.
- Only the order on the screen changes. The order for a keyboard and a screen reader is as before: what
  moves is text, never a button.
- The rules need bytes in the offline shell, which had 15 left. `sharedPrefixes` in `tools/build.cjs` (the same
  commit as in #1032) makes the room; no limit is raised.

## Verified

`tests/browser_phone_tools.py`, eleven puzzles at 390 × 763, 844 × 390, 667 × 375 and 640 × 360: the whole board and its first tools are on the screen together, nothing is cut or runs off the side, Guide and My notes are there, a message moves no key, and the pause covers the card. An independent review found ten faults in the first version, all fixed.

## Not verified

- A physical phone, and Safari. Boards wider than nine squares open enlarged and scroll in their own frame, as before; on its side a phone shows about 7 by 3 squares of a 15 × 15 board at once, and shrunk to fit they are small (about 15 px).
- At 360 × 640 upright, the last row of number keys is still under the bar.

## After the merge of main on 27 December

The legend no longer printed, because the print rules hide what stands beside the board's frame. They let it through
now, and `tests/browser_print_sheet.py` checks it.
