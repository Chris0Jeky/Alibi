# Archive Crates: check the path before copying a turn

Player movement and crate pushes use one private grid-step rule. A blocked push returns the original state without serializing a board that would immediately be discarded. A legal move still detaches the entire returned state, keeps the same counters and checks the same goals. No public methods, puzzle layouts, IDs, replay data or player controls changed.

- Two targeted Node tests cover all four boundaries, row wrapping, wall and crate obstruction, successful detachment, completion and invalid directions: `node --test tests/warehouse-steps.test.cjs`.
- Differential check against `73edbac`: 2,016 moves (four directions for each distinct placement of one player, one crate and one wall on a 3×3 board) gave identical values and same-object results.
- A synthetic blocked-push loop serialized the state 1,000 times before and zero times after. This is not a general puzzle or device speedup.
- Full portable gate for this exact source: `npm run verify`. No hosted release, physical-device or production claim. Existing [owner decisions](../../HUMAN_TODO.md) are unchanged.
