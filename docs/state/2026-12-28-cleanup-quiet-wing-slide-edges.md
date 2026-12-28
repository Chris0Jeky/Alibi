# Quiet Wing: a single movement rule for sliding pictures

The seeded scramble and tile selection now consult the same nine small lists of adjacent squares, in their original order. Removing a duplicated edge predicate ensures that a future change to one side cannot quietly disagree with the other. No URLs, saves, asset files, IDs, gestures, accessibility text or public entry points changed.

- `node --test tests/quiet-wing-sliding-edges.test.cjs` checks all five existing seeds against exact pre-change opening boards, all 81 cell pairs, out-of-range and malformed selections, and immutable input states.
- The 44 shuffle steps no longer rebuild the four possible directions or calculate each square's grid geometry on every turn. A synthetic Node sample of 2,000 starts (median of 11 interleaved trials) went from 11.29 ms to 7.85 ms on the test machine. That is not an app startup or phone result.
- Required portable gate: `npm run verify`. Hosted and physical-phone behavior were not exercised. [Owner decisions](../../HUMAN_TODO.md) are untouched.
