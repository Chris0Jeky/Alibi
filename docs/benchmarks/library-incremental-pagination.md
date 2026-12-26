# Library pagination: keep the cards the player has already loaded

**Decision:** append the next page of puzzle cards instead of rebuilding the application shell. The library still rebuilds for a changed search, filter, navigation, background save, or a changed pack/favorites snapshot. The last partial page still removes the pager. No workflow, public deployment, budget ceiling, or dependency changed.

## What changed on the same user action?

The official collection on base `491604fcb0e2784ad19abf1be23a8d1456c27f8e` contains 612 puzzles. A player enters **Library → Browse all puzzles**, then chooses **Show more puzzles** 25 times (24 initially visible). Every baseline click replaced the shell and all previously visible cards, including their SVG subtrees. The candidate creates only the 588 newly shown cards over the full path.

| Local Chromium measurement | Base | Candidate |
| --- | ---: | ---: |
| Median, sum of synchronous click + forced layout over all 25 appends | 16,737.2 ms | 1,273.8 ms |
| Median first append | 171.9 ms | 34.2 ms |
| Median final append | 1,282.5 ms | 29.3 ms |
| Previously visible cards still represented by the same DOM node across 25 appends | 0 / 7,800 | 7,800 / 7,800 |
| Correct first-new-card focus, all five traces | 125 / 125 | 125 / 125 |

The total was 92.4% lower (13.1×) **for this measured path**, not the whole app. Fresh disposable browser contexts, service workers blocked during timing, 1100×900 CSS pixels, reduced motion, Chromium 151.0.7922.34. Base and candidate alternated first/second across five pairs on a shared VM; wall-clock rankings are not a hardware-independent guarantee. The statistic includes DOM updates, focus and synchronous layout but not all subsequent paints, decoding, networking or time spent deciding what to click.

| Pair | First build sampled | Base total (ms) | Candidate total (ms) |
| ---: | --- | ---: | ---: |
| 1 | Base | 16264.9 | 1268.5 |
| 2 | Candidate | 17290.4 | 1273.8 |
| 3 | Base | 16737.2 | 1183.9 |
| 4 | Candidate | 16013.2 | 1402.3 |
| 5 | Base | 22027.7 | 2141.6 |

## Validation and reproduction

* The original built app failed the mounted-node assertion while keeping its visible results correct. Candidate traces retained the mounted shell and every previous card; all 612 puzzle IDs and accessible labels matched the base in order. Keyboard activation opened the first newly visible puzzle. A real IndexedDB pack update and BroadcastChannel notification between renders also produced the refreshed count and searchable imported puzzle.
* The existing keyboard suite passed 79 checks at 390px and 1440px, including the new mounted-card check, first-new-card focus/viewport, background-save focus restoration and opening the chosen puzzle. These are emulated viewports, not a phone, Safari or a screen-reader acceptance run.
* App source tested: Git blob `9f3bee6707c68bf72e7b8c3cca86567b7f1e6092`. Base/candidate local build receipts: precached shell excluding official content **1,444,264 → 1,444,161 bytes**; initial JavaScript gzip **134,000 → 134,057 bytes**. Existing numeric ceilings were not moved. Updated the generated catalogue's fingerprints for this source. No CI timing or memory-saving claim.
* Format, focused asset-source fingerprint and browser-registration tests passed. Full release verification status should be checked separately; the paired benchmark is not a substitute for the complete release gate.

Build the two revisions in separate clean worktrees with the repository's locked dependencies (`npm ci`, `npm run build`). From this candidate:

```sh
# Supply a compatible Chromium executable with CHROMIUM_PATH if not using Playwright's browser.
python tests/browser_library_paging.py /path/to/base/dist /path/to/candidate/dist --pairs 5 --require-retained
```

For keyboard coverage, serve the built candidate locally and set `ALIBI_URL` when running `python tests/browser_library_focus.py`. The expensive paired benchmark is deliberately manual; the added identity guard runs inside the existing keyboard pass.

## Follow-up release gate

The first full Node run passed 2,769 of 2,775 tests. Four source-level focus/update checks assumed the original DOM accessors; those accessors were restored rather than weakening the checks. The remaining two failures required refreshing the existing source fingerprints and marking the paired benchmark as manual. All six now pass in the targeted rerun (10/10 tests total). The measured table above belongs to the named earlier app blob; the follow-up app blob is `cd903e9c51b3c190a8a0bd6c1467af623b8a14f5`. Whole-suite and paired-browser verification of this precise revision is pending.
