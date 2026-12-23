# The ending says more, and why tar is pinned

Branch `feat/ending-next`, on top of [the endings](2026-12-23-endings.md) (#1007).

## What is new for a player

- Witness puzzles: once solved, each account on the board says True or False beside the speaker. The
  player's own marks stay as they were.
- The main button of the ending names the puzzle it opens, with its level. It stays "Another puzzle"
  alone when there is no named next one (a casebook chapter, a rehearsal, every puzzle solved).
- Small texts of the ending use the interface font. The old rule named a variable that does not exist.

`witnessBoard()` and `completion()` in `src/app.js` do this; the third argument of `AlibiEnding` is the
next puzzle. No rule, save or puzzle changed.

## The tar pin (#1008)

`package.json` pins `tar` 8.1.9 for the Capacitor command line, which itself asks for an older major
version with known advisories. Only that command line uses it; nothing of it is in the app. Drop the
pin when Capacitor asks for tar 8 itself, or when Capacitor is updated (#990).

## Verified

Locally, Chromium with simulated viewports: `browser_ending.py`, `browser_core_cabinet.py`,
`browser_looks.py`, `browser_sealed.py` and the Node tests. Pictures looked at in several looks and sizes.

## Not verified

A physical phone, a screen reader, Safari, Firefox.

## Waiting for the owner

`alibi-whole-site-look-20261223` in `HUMAN_TODO.md`: should the looks cover the whole site.
