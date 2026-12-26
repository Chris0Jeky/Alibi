# Each kind of puzzle ends in its own way

Branch `feat/endings-of-their-own`, after [words in their cards](2026-12-25-words-in-their-cards.md) (#1025).
Since #1007 every solved board rose and settled in the same way, square by square.

## What a player sees

Within about 1.3 seconds of solving, once, while the ending comes in:

- Signal paths: the light runs from the source along the wires.
- Tidal bridges: the bridges are laid from the first island on, and the islands rise.
- Lanterns: the lanterns swell and their light goes out from them.
- Aquariums: the water sways, from the bottom up. The dry squares keep still.
- Picture logic: the picture opens from its middle.
- Tents & trees: one tent after another lights up and the trees sway.
- Sun & moon: suns turn a quarter, moons rock.
- Sudoku, Futoshiki, Number trails: the numbers rise one after another.

Reduced motion and Zen still show the finished board at once. Rules, saves and the panel are unchanged.

## Where it is

`bow()` in `src/ending.js`. The wires are read from the drawn tiles, so no rule is repeated there.
`bows()` in `tests/browser_ending.py` checks for every kind what moves, and the order wherever the order
means something: numbers, wires, water, lanterns, picture and bridges.

## Budget

The optional ending file goes from 3,144 to about 3,800 bytes gzip and its own ceiling from 3.5 to 4 KiB. It is
not in startup and not in the precached shell; both are unchanged.

## Verified

Chromium with simulated viewports: the film of each kind at 390 px in Lamplit and of the six largest boards
of the starter catalogue at 1366 px in Case desk, an independent review that solved 183 boards from every
pack (up to 15 × 15) without an error, `browser_ending.py`, the Node suites.

## Not verified

A physical phone, a screen reader, Safari, Firefox.
