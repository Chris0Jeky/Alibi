# Hint carries a Tidal Bridges board to its last bridge

Branch `feat/signal-hints`, together with [Signal Paths](2026-12-26-hints-for-signal-paths.md).

Hint counted the routes of one island at a time. On 8 of the 44 boards that ran out before the last bridge, and Hint
gave a general tip.

`bridgesAhead` in `src/insights.js` goes on. It keeps the fewest and the most bridges that every route can still
have, by the counts, the crossings and the one network. When nothing more has to be there, it supposes that a
route gets no more bridges and shows which island then falls short, or which islands are cut off. It tells the
steps that the end rests on, and of the possible proofs the shortest.

## Verified

`tests/hint-bridges.test.cjs`: hints alone finish all 44 boards, also from 440 boards with some right bridges; a wrong
bridge always ends in "Revisit"; and each reason is read sentence by sentence, as a player would. On 7,500
generated boards no hint asked for a bridge that some answer does without, and every board with one answer was
finished. The longest reason has about 510 letters.

## Not verified

- No person has judged whether the reasons are pleasant to read.
