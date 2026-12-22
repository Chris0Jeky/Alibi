# Slide back through the moves

The second of two ideas borrowed from the directions not picked: from the Open book, a line you slide along to see the plan as it was, with the pieces travelling.

## How it works

- "Look back through moves" is in the "..." menu once there is a move. A slider takes the place of the people and the tools, so the plan keeps its size on a phone.
- Sliding, or the arrow, Home and End keys, shows each kept move and says what it was. A piece that moved travels to its square. With reduced motion it is simply there.
- Looking changes nothing that is saved. "Back to now" or Escape returns. "Play on from here" is the same as pressing Undo or Redo that many times, so the later moves can still be reached.
- It works on a solved scene and leaves it solved.
- It reads the undo and redo history a save already has, which keeps the last 80 moves. `undo()` in `src/app.js` takes a number of steps; no save format changed.

The table file grows to 15,559 bytes gzip, inside its 16 KiB limit.

## Left out, because a phone has no room

- The Open book's line stays on screen all the time. Here it opens from the menu.
- Its ring of names around a square, which covers the squares beside it, and its clues written as a story, which would need every scene rewritten.

## Limits

- Simulated viewports in Chromium only.

[Owner decisions and manual checks](../../HUMAN_TODO.md)
