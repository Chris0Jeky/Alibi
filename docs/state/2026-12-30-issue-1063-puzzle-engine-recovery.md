# Issue #1063: restore three offline puzzle-engine improvements

Base: `53948ac`. The five engine and test files were identical on current main and
the archive's original base. This recovery reapplies only the Bridges, Tents
and Lanterns commits from `97b0986`, not its previous evidence note.

- Bridges finds the nearest right/down island and builds incident lists without
  sorting candidates. Saved edge numbers, endpoint order and crossings stay stable.
- Tents probes the four adjacent squares during tree-to-tent matching. It still
  finds augmenting paths and rejects reuse of a shared tent.
- Lanterns calculates facing bulbs once per occupied square and counts numbered
  wall neighbours in one pass. Conflict cell order is unchanged.

## Verification

On Linux, Node 24.24.0, the three focused Node test files passed 70/70.
A separate fixed-seed differential compared 600 new inputs per engine
against `53948ac` (1,800 exact results); it compared complete Bridges graphs,
the Tents Boolean (301 true, 299 false) and ordered Lantern conflict reports.
Neither implementation changed the input fixtures.

| Operation, 600 boards | Main | Recovered |
| --- | ---: | ---: |
| Bridges graph | 30.712 ms | 6.249 ms |
| Tents matching | 5.903 ms | 1.410 ms |
| Lanterns validation | 10.591 ms | 6.926 ms |

These are local synthetic medians from 11 paired runs, alternating order after
warm-up. They are not UI or device timings. The Tents workload included
reordered valid pairings and random or duplicate tent cells.

`npm run verify` passed (Prettier, web/Android build, 2,864 Node tests with
no failures or skips, and both Quiet Wing checks). The 12-family example pack
validated. `npm run check:android` reported no errors in 322 generated files
(web build `69bd74fab27a`, 620 puzzles across 13 families).
The local dependency tree came from an existing Alibi installation with a
byte-identical package lock (offline `npm ci` lacked one cached package);
`npm ls --depth=0 --offline` verified all eight direct dependency versions.
No browser, hosted, native installation or physical-device validation is
claimed by this recovery. No changes to controls, content, saves or release
configuration. [Owner decisions](../../HUMAN_TODO.md) are unchanged.
