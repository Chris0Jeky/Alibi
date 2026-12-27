# Stored-pack catalogue: faster startup and inter-tab refresh

Local candidate, not a release. Base: `491604fcb0e2784ad19abf1be23a8d1456c27f8e`.
The measured implementation was committed as `5b26fc0591ae9fe369cb20df5b7716c8c26824d9`
(source tree `b818d6f1b078a2ec3597084fc2c6d0b9c85619f7`).

Both paths used to search the already accepted puzzles for every incoming puzzle.
Startup also allocated a fresh flattened catalogue for every search. They now run
the same reader: check the row with the existing validator, check its IDs against
two per-read sets, then accept the entire row or none of it. Storage order is still
the tie-breaker. Rejected rows do not reserve IDs, the starter stays first, and a
subsequent read starts from scratch. The reader never writes to storage. Admission
limits, definition validation, stale-tab behavior, and backup formats are unchanged.

## Local measurement

Chromium 151.0.7922.34 on Linux, clean disposable IndexedDB profiles, service
workers blocked for both builds. Seven paired measurements after one discarded
warm-up, alternating order. Both builds contained the same 612 official puzzles;
fixture packs contained renamed copies of a published binary puzzle.

| Custom puzzles | Startup pack processing, base → candidate (ms) | Refresh processing, base → candidate (ms) |
| ---: | ---: | ---: |
| 0 | 0.1 → 0.1 | 0.3 → 0.3 |
| 150 | 8.4 → 5.6 | 6.7 → 3.4 |
| 2,388 | 193.0 → 55.0 | 112.1 → 30.3 |

These are medians, not whole-page boot or interaction times. Timing begins at the
IndexedDB pack read's success event (before the app accesses the result). Startup
ends at the subsequent runs read; refresh ends at the notification appearing in
the settings UI following a BroadcastChannel message. Counts must match after
every read. Both comparisons improved in 7/7 pairs at 2,388 and 6/7 at 150;
the empty case is at timer resolution. Other local checks shared the machine.
See [all pairs](2026-12-26-stored-pack-catalogue-samples.json).

## Verification and reproduction

- Regression instrumenting the actual refresh: 612 official and 600 custom
  puzzles previously caused **367,200** reads of official IDs. Now it reads
  each official ID once (612). A mixed series checks prior winners, malformed
  rows, collisions late in a pack, reusing every rejected ID, and removal.
- 65 scoped Node tests passed including the asset inventory, pack and startup
  size gates. Existing ceilings are unchanged: the precache shell excluding
  official content moved from 1,444,264 to 1,444,254 bytes, application gzip
  from 134,000 to 133,969 bytes. The asset catalogue's existing app fingerprints
  were regenerated; designs, media and credits were not changed.
- Full local `npm run verify` on the measured source tree passed: formatting, web and
  Android browser-preview builds, all 2,777 Node tests (zero skipped), followed by
  581,856 Quiet Wing engine assertions and 123 adapter assertions on Node 24.24.0.
- The existing real two-tab browser suite passed, including deletion/replacement,
  real import, restore above capacity, preserved focus, corrupt-row export and
  recovery refusal. No user profile, live deployment or handset was involved.

To reproduce, build the base and candidate in separate clean checkouts with
Node 22+ and the lockfile (`npm ci && npm run build`). From the candidate,
with Python Playwright and its Chromium installed (or `CHROMIUM_PATH` set):

```sh
python tools/bench-stored-pack-catalogue.py ../alibi-base/dist dist
node --test tests/pack-admission-ui.test.cjs
python tests/browser_pack_followups.py
npm run verify
```

No cross-refresh cache is retained. The temporary sets use memory proportional to
unique accepted IDs; peak memory was not benchmarked. Disk I/O before the read
callback, native Android and hosted performance remain unmeasured.
