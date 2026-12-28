# #1037 to #1046, brought up to date with main

The ten changes were stacked, and #1046 holds them all. After #1036, #1048 and #1054 reached main it no longer merged.

- **One choice.** #1040 and #1054 each settled what happens where a browser cannot keep a "do not count me". The owner
  kept main's: the SDK does not start there. `src/pulseboard-host.js`, its tests and the privacy page are main's, whole.
  The message of #1040, "This browser could not save that choice", is not in this change.
- **One label change in a merged puzzle.** Chapter six of The thirteenth stroke swaps a room and an object (#1038).
  Clues and solution are the same. The casebook reached main on 27 December, and the last recorded publication is of
  22 December, so no player has had the old words from the site. It stays revision 1.
- The asset list is rebuilt. Everything else merged by itself, and a second reader compared it line by line.
- **Found while playing it.** In WebKit three of the five rows of Pocket Borough were 2 px too tall, so its board ended
  4 to 6 px below a window it is fitted to (667 by 375, 1366 by 650). One line in `src/club.css` cures it, and
  `tests/browser_safari_firefox.py` holds it.
- **A test of main's that met #1043.** On a laptop a large picture now opens whole. `tests/browser_paint_render.py`
  expected it enlarged, so it presses "Enlarge board" there first, and holds how the board opens on both.

Played in Chromium 151, Firefox 153 and WebKit 26.5 with simulated windows. Not on a physical phone or in Safari itself.

**Why it merged through a pull request of its own.** After the update, GitHub's events for #1046 still named main as it
was on 26 December (`f3729bcd`), so the first step of `Verify puzzle cabinet`, which compares that with the merge it is
given, stopped the run. A new pull request with the same commits gets today's main. Merging it closes #1037 to #1046 as
merged, because main then holds their commits.
