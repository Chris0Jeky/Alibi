# Hint carries a Signal path to its last tile

Branch `feat/signal-hints`, on top of #1035, together with [Tidal Bridges](2026-12-26-hints-for-tidal-bridges.md).

Hint found the tiles that the edges and their neighbours force, and stopped there. On 21 of the 44 boards tiles were
left over, and from then on it said "Revisit a conflict: 4 tiles have at least one open connection", although
nothing on the board was wrong.

`networkAhead` in `src/insights.js` goes on. It supposes a way to turn a tile, follows what that forces, and shows
which tile then has no way left or which tiles are cut off from the source. When one way is left, that is the
hint. It tells only the steps that the end rests on, and of the possible proofs the shortest.

- It reads the tiles and the board, never the stored answer.
- On three boards a proof stands on tiles that were tried before and are turned the right way already. The hint
  names those tiles, but does not play each of them out.
- `src/network-hints.js`, which is in the first download, is unchanged; the new part loads when Hint is pressed.

## Verified

`tests/hint-signals.test.cjs`: hints alone finish all 44 boards; from 880 boards turned at random each hint is right; and
each reason is read sentence by sentence, as a player would. The slowest hint took 10 ms, the middle reason
has about 330 letters and the longest about 900.

An independent review solved 5,700 generated boards and 660 random starts with a solver of its own: no hint was wrong.
It found reasons that left out a step on boards with several solutions, and a general tip that repeated; both are fixed.

## Not verified

- No person has judged whether the reasons are pleasant to read.
