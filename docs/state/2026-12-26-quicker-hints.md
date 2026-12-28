# Quicker hints

26 December 2026.

A review timed the slowest hint at half a second on a desktop. On a slow phone that comes near the 2.5 seconds after
which Hint gives up and shows a general tip, and the page stands still meanwhile.

Hint tries choices on copies of the board, so it lists the same rows, columns and candidates many thousand times. Three
of those lists were made in a slow way:

- `range` in `src/core.js` is a plain loop now.
- Sudoku and Futoshiki candidates go through each group once, and no longer through every group for every square.
- A number trail notes where each number stands once, and no longer searches the board for each number.

Every hint on the way through all 576 shipped boards was written out before and after: 16,322 hints, no word, square or
value different.

In a browser slowed six times the slowest board, vault-sudoku-04, went from 2.5 seconds to 1.3, and the others to
between a third and a half of what they took. Not measured on a real phone.

## Where Hint stops

On 21 of the 377 number and grid boards no step and no short supposition settles a square. Hint showed a general tip
there and left the player with it. `tools/hint-reach.cjs` now counts on: with one revealed step Hint finishes 16 of the
21, with two to four the other five. The sheet says so: "Hint can prove nothing more in short steps from here. Reveal
one step, and it usually goes on."
