# Official catalogue decoding: fewer allocations when opening the game

Base: `491604fcb0e2784ad19abf1be23a8d1456c27f8e`. Candidate for review, not a release.

The initial catalogue is synchronous JavaScript; the deferred script later replaces listing entries with playable definitions. Previously, decoding each column-oriented record built a fresh array of key/value pairs and one two-element array per field. The decoder now creates one plain own-property template per run, copies it per record, then fills the columns. Packed puzzle cells are decoded directly from the encoder's ASCII alphabet into a dense numeric array instead of using an iterator callback per cell. The encoder, published puzzle definitions, save model, identifiers and wire format do not change.

## Paired evidence

Both sides were built with `npm run build:web` on Linux with Node 24.24.0 and the same lockfile. The input was the real initial and deferred JavaScript from each build, not a generated catalogue. Each invocation alternated A/B and B/A, with six warm-up pairs and 30 measured pairs. Medians below are for the scripts only. Each combined time is measured as one observation, **not** by adding separate medians.

| Local measurement (ms) | Before | After |
| --- | ---: | ---: |
| Chromium 151.0.7922.34 fresh frame, initial | 7.75 | 6.60 |
| Same frame, deferred apply | 5.50 | 4.30 |
| Chromium combined | 15.40 | 10.75 |
| Node VM, precompiled scripts in a fresh context, initial | 13.150 | 9.184 |
| Same context, deferred apply | 9.427 | 7.137 |
| Node VM combined | 24.371 | 18.609 |

Timing varied with local load. Two other Chromium runs had combined medians of 14.95→9.85 and 12.40→10.05 ms. Three other Node runs gave 36.055→22.690, 30.952→17.263, and 21.059→15.421 ms. No timing threshold is added to CI. These are not navigation, paint, hosted-CI or handset measurements.

| Emitted asset | Raw bytes before → after | Gzip bytes before → after |
| --- | ---: | ---: |
| Initial official data | 267,934 → 268,063 | 58,994 → 59,065 |
| Deferred official data | 94,583 → 94,712 | 24,217 → 24,298 |

The tradeoff is **152 additional gzip bytes** across the two assets. The existing payload budgets pass unchanged.

## Correctness and reproduction

- Identical ordered JSON for all official data globals before and after applying deferred definitions. All 612 puzzles and the 209 deferred keys matched. A local control deliberately replaced the release catalogue global; the comparison rejected it before recording timings.
- 71/71 scoped Node checks passed (codec, emitted content, deferred data, load and route behavior, budget accounting and budget). Added checks exercise full numeric alphabet, independent nested cells, and writable/enumerable/configurable own properties on ordinary objects even for prototype-like JSON keys.
- All 16 existing built-origin deferred-loading scenarios passed in Chromium with disposable IndexedDB, at 390 and 1280 px: navigating away during a held request, real retry after timeout, and resuming a pinned save. Local origin only; service workers blocked as required by this suite. No external page requests.
- To reproduce, build base and candidate in **separate** checkouts. Preserve each checkout's `dist/assets` directory, then run from the candidate:

```sh
node tools/bench-official-startup.cjs ../base/dist/assets dist/assets
python tools/bench-official-browser.py ../base/dist/assets dist/assets
node --test tests/official-data-codec.test.cjs tests/official-content-delivery.test.cjs tests/official-deferred.test.cjs tests/deferred-loading.test.cjs tests/deferred-route.test.cjs tests/budget.test.cjs tests/content-budget-accounting.test.cjs
```

The browser benchmark uses Playwright; pass `--chromium PATH` to select an installed binary. The unmodified app-level harness is `tests/browser_deferred_loading.py` against the candidate's built origin. Browser-frame timings exclude network and document navigation.

Not verified at the time: repository-wide Node suite, other browser engines, physical devices, Android and production or offline service-worker behavior. No change to the decisions in [HUMAN_TODO.md](../../HUMAN_TODO.md).

## Review on 27 December

Merged onto main `d50f1de9` together with the [startup measurement with marked boards](2026-12-27-startup-mark-histories.md).
Measured again on another Linux machine, Node 22.24.0 and Chromium 151.0.7922.34, 30 pairs a run:

| Combined median, ms | main | this change |
| --- | ---: | ---: |
| Chromium, run 1 / run 2 | 8.70 / 9.05 | 6.80 / 7.30 |
| Node VM, run 1 / 2 / 3 | 17.40 / 17.33 / 16.54 | 11.98 / 12.24 / 11.15 |

All 612 puzzles and the 209 deferred keys decode to the same ordered data as main, checked by the
benchmark before it times anything. The two added codec tests also pass on main: they guard the
data, not the speed. The sixteen deferred-loading scenarios pass. The new `marks` profile restored
the expected records and histories in all fifteen trials, and the default profile still produces the
same 100-record fixture, byte for byte. This is about 2 ms of a start on a desktop and probably more on a slow
phone; no phone was measured.
