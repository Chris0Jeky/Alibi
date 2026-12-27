# Hints that carry a player to the end

Branch `feat/hints-to-the-end`. A hint names a step the clues force. When nothing was forced by one
rule alone, a stuck player got the family's general tip, and the only way on was to have a square revealed.

## What changed for a player

Following every hint from a fresh board, without a reveal, now finishes 356 of the 377 official
number and grid puzzles. On `main` it was 138.

| Family | Boards | Before | Now |
| --- | --- | --- | --- |
| Sudoku | 49 | 20 | 46 |
| Picture logic | 40 | 37 | 40 |
| Sun & moon | 85 | 16 | 80 |
| Futoshiki | 63 | 10 | 55 |
| Lanterns | 52 | 15 | 52 |
| Tents & trees | 44 | 27 | 44 |
| Number trails | 44 | 13 | 39 |

A fresh board with nothing but the general tip: 1 instead of 21 (17 trails, 2 Futoshiki, 2 Lanterns).

Two new kinds of hint, after the direct ones:

- **Narrow the choices** (Sudoku, Futoshiki): a number that fits only where two lines cross, or two
  squares that share two numbers, and what that leaves.
- **Try it and see**: "E7 can only be 1 or 4. Suppose E7 is 4. Then C4 is 4. That breaks a rule: 4 has
  no place left in column B. So E7 is 1." Of the trials that settle a square first, the shortest is
  shown, without the squares its broken rule does not need. When every choice fails, an earlier entry
  is wrong, and the hint says so instead of naming a number.

A Lantern square that nothing can light any more is now a conflict; it was passed over in silence.

## Where it is

- `src/insights.js`: `steps` lists every forced step (`deduction` is its first, unchanged), `narrow`,
  `lookAhead`, and `hint`, which the player and the "one forced step" of After Hours now ask.
  Neither reads the stored answer. The named techniques of a puzzle still count direct steps only.
- `tools/hint-reach.cjs` walks `hint` and also compares each step with the stored answer.

## Bytes

The reasoning file grows from 17.0 to 23.3 KB (7,170 to 9,612 bytes gzip). Its own limit is raised from 7.25 to 9.5 KiB
gzip; it loads only when Hint is pressed. The offline shell had 15 bytes left and is now about 17 KB
under the same limit: it held the After Hours engines twice, as a file and again inside the validation
worker, and the site now puts the file it has in front of the worker. The standalone file still
carries both in one text.

## Verified

- `tests/hint-ahead.test.cjs`, `tests/hint-reach.test.cjs` (every step of all 377 walks agrees with the
  answer), the validator, restore and lifecycle tests.
- A second reader compared about 12,000 boards with the solver, wrong entries and several solutions
  included, before the last wording changes: no false step. `deduction` matched `main` on 122,000 boards.
- Time for one hint on a desktop processor, over 233,000 part-filled boards: 0.36 s at worst. The player
  gets the general tip if a trial takes over 2.5 s.

## Not verified

- A real phone, where the slowest boards may take a second or two.
- Whether people find a trial easy to follow. No person has read them yet.

## Left

21 boards still end at the general tip, because one trial does not settle them: 3 Sudoku, 8 Futoshiki, 5 Sun & moon and 5 trails. The
other six families explain steps without placing them, so this measure does not cover them.
