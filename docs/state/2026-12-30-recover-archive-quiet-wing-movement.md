# Recover two offline movement simplifications

Archive Crates uses one in-bounds grid-step rule for both walks and pushes. A blocked push returns the original state without copying a board it would discard. A successful move still returns detached state and preserves counters and goal checks. Quiet Wing's sliding-picture scramble and play share ordered adjacent-cell lists, so the same five seeds have the same opening boards. These are the original source and regression files from 51605a6 and ecc09334, reapplied to source-identical seams on 53948acb. No layouts, puzzle IDs, replay data, save formats, graphics, gestures, network, or deployment files change.

Verification before integration, Node v24.24.0, synthetic fixtures only:

- Four focused tests pass with `node --test tests/warehouse-steps.test.cjs tests/quiet-wing-sliding-edges.test.cjs`.
- 26,016 warehouse steps across 3×3 through 4×4 grids produced identical states, preserved input, and returned the original object in the same 9,304 cases. Observed copies fell from 17,384 to 16,712 in that fixture; 1,000 repeated blocked pushes fell from 1,000 state serializations to zero.
- Five exact sliding opening boards and 3,000 replay attempts, including 548 accepted moves, match current main. Another 126 normal and malformed selections match. For a sample of 2,000 openings, median of 11 interleaved Node trials was 12.181 ms before and 10.730 ms after; this is a synthetic, host-load-sensitive measurement, not user-facing startup.
- The unchanged full `npm run verify` gate requires a clean committed tree; its receipt belongs to the exact candidate PR head. Offline installation encountered an uncached package archive, so the local proof uses an existing dependency tree with byte-identical package lock and verified top-level dependency versions. No fresh dependency-install success, hosted release, Android-device execution, renderer or physical-device claim.

[Owner decisions](../../HUMAN_TODO.md) remain unchanged.
