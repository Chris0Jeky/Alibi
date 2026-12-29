# Bridges, Tents and Lanterns: engine cleanup

Three targeted changes reduce repeated work without changing published content, IDs,
save formats or UI controls:

- **Bridges:** find each island's nearest right/bottom neighbour in one scan and build
  incident-edge lists as edges are emitted. Regression coverage pins edge order and
  incident indexes on an unsorted definition; these indexes matter to existing saves.
- **Tents:** build occupied-cell membership once and probe the four cardinal neighbours
  while matching trees. The matching still allows reassignment; a duplicate tent on
  one square cannot satisfy two trees.
- **Lanterns:** scan visibility rays once per placed lantern when recording facing
  lanterns; visit a numbered wall's neighbours once to count bulbs and empty squares.
  Regression coverage pins the original conflict order, not just the set of cells.

## Evidence

Compared with parent baseline `66af313`, each engine produced the same result on
600 deterministic synthetic inputs (1,800 comparisons altogether). Local medians
of 11 interleaved batches after warmup, in milliseconds per 600 inputs:

| Engine operation | Baseline | Candidate |
| --- | ---: | ---: |
| Bridges graph construction | 38.43 | 8.82 |
| Tents matching | 72.44 | 10.04 |
| Lantern conflict calculation | 64.59 | 52.83 |

These are synthetic function timings on one shared Linux VM, not whole-device
rendering or UI latency measurements. On the final runtime code, `npm run verify`
passed (formatting, web/Android asset builds, 2,854 Node tests and both Quiet Wing
checks). `node tools/validate-pack.cjs examples/twelve-families.json` also passed.
Three browser smokes on the built app completed the first Bridges, Tents and
Lanterns puzzles through their real lesson and board controls in headless Chromium;
no page errors were recorded. No hosted deployment, native Android installation,
physical device, or human difficulty/playtesting is claimed. Existing
[owner decisions](../../HUMAN_TODO.md) remain unchanged.
