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
- **Try it and see**: "H4 can only be 3 or 6. Suppose H4 is 6. Then C4 is 8, so H7 is 2, so A5 is 2.
  That breaks a rule: 2 has no place left in row 9. So H4 is 3." The shortest trial wins, and squares
  the broken rule does not need are left out. When both choices fail, an earlier entry is wrong and the hint says so.

A Lantern square that nothing can light any more is now a conflict; it was passed over in silence.

## Where it is

- `src/insights.js`: `steps` lists every forced step (`deduction` is its first, unchanged), `narrow`,
  `lookAhead`, and `hint`, which the player and the "one forced step" of After Hours now ask.
  Neither reads the stored answer. The named techniques of a puzzle still count direct steps only.
- `tools/hint-reach.cjs` walks `hint` and also compares each step with the stored answer.

## Bytes

The reasoning file grows by 6 KB in the offline shell, which had 15 bytes left. The After Hours engines were
in that shell twice: as a file, and again inside the validation worker. The site now puts the file it
has in front of the worker. The shell is 18 KB smaller after both changes and no limit is raised.
The standalone file still carries both in one text.

## Verified

- `tests/hint-ahead.test.cjs`, `tests/hint-reach.test.cjs` (every step of all 377 walks agrees with the
  answer), the validator, restore and lifecycle tests.
- Time for one hint on a desktop processor: 99 of 100 under 0.2 s, the slowest 0.7 s.

## Not verified

- A slow phone: the slowest boards may take a few seconds there.
- Whether people find a trial easy to follow. No person has read them yet.

## Left

21 boards still end at the general tip, because one trial does not settle them: 3 Sudoku, 8 Futoshiki, 5 Sun & moon and 5 trails. The
other six families explain steps without placing them, so this measure does not cover them.
