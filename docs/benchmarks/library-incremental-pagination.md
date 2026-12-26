# Library pagination: keep the cards the player has already loaded

**Decision:** append the next page of puzzle cards instead of rebuilding the application shell. The library still rebuilds for a changed search, filter, navigation, background save, or a changed pack/favorites snapshot. The last partial page still removes the pager. No workflow, public deployment, budget ceiling, or dependency changed.

## What changed on the same user action?

The official collection on base `491604fcb0e2784ad19abf1be23a8d1456c27f8e` contains 612 puzzles. A player enters **Library → Browse all puzzles**, then chooses **Show more puzzles** 25 times (24 initially visible). Every baseline click replaced the shell and all previously visible cards, including their SVG subtrees. The candidate creates only the 588 newly shown cards over the full path.

| Local Chromium measurement | Base | Candidate |
| --- | ---: | ---: |
| Median, sum of synchronous click + forced layout over all 25 appends | 16,843.7 ms | 1,584.1 ms |
| Median first append | 108.9 ms | 31.8 ms |
| Median final append | 985.6 ms | 26.9 ms |
| Previously visible cards still represented by the same DOM node across 25 appends | 0 / 7,800 | 7,800 / 7,800 |
| Correct first-new-card focus, all five traces | 125 / 125 | 125 / 125 |

The total was 90.6% lower (10.6×) **for this measured path**, not the whole app. Fresh disposable browser contexts, service workers blocked during timing, 1100×900 CSS pixels, reduced motion, Chromium 151.0.7922.34. Base and candidate alternated first/second across five pairs on a shared VM; wall-clock rankings are not a hardware-independent guarantee. The statistic includes DOM updates, focus and synchronous layout but not all subsequent paints, decoding, networking or time spent deciding what to click.

| Pair | First build sampled | Base total (ms) | Candidate total (ms) |
| ---: | --- | ---: | ---: |
| 1 | Base | 17928.6 | 1584.1 |
| 2 | Candidate | 19358.7 | 2354.8 |
| 3 | Base | 16277.4 | 1414.0 |
| 4 | Candidate | 16842.9 | 1501.8 |
| 5 | Base | 16843.7 | 2126.8 |

## Validation and reproduction

* The original built app failed the mounted-node assertion while keeping its visible results correct. Candidate traces retained the mounted shell and every previous card; all 612 puzzle IDs and accessible labels matched the base in order. Keyboard activation opened the first newly visible puzzle. A real IndexedDB pack update and BroadcastChannel notification between renders also produced the refreshed count and searchable imported puzzle.
* The existing keyboard suite passed 79 checks at 390px and 1440px, including the new mounted-card check, first-new-card focus/viewport, background-save focus restoration and opening the chosen puzzle. These are emulated viewports, not a phone, Safari or a screen-reader acceptance run.
* App source tested: Git blob `cd903e9c51b3c190a8a0bd6c1467af623b8a14f5`. Base/candidate local build receipts: precached shell excluding official content **1,444,264 → 1,444,200 bytes**; initial JavaScript gzip **134,000 → 134,117 bytes**. Existing numeric ceilings were not moved. Updated the generated catalogue's fingerprints for this source. No CI timing or memory-saving claim.
* All 10 focused asset-source, browser-wiring, update-freeze and focus-harness tests passed. The original DOM accessors were retained after the first full run exposed source-level focus/update contracts. Corrected five-pair timings and all 79 browser checks above were rerun after that fix. The clean local `npm run verify` subsequently passed: Prettier, web + Android preview builds, all 2,775 Node tests (zero failures/skips/cancellations; 338.0 s for the Node test phase), and both Quiet Wing scripts (581,856 engine assertions and 123 adapter-contract assertions). No hosted workflows, APK/device install or live deployment were requested or used.

Build the two revisions in separate clean worktrees with the repository's locked dependencies (`npm ci`, `npm run build`). From this candidate:

```sh
# Supply a compatible Chromium executable with CHROMIUM_PATH if not using Playwright's browser.
python tests/browser_library_paging.py /path/to/base/dist /path/to/candidate/dist --pairs 5 --require-retained
```

For keyboard coverage, serve the built candidate locally and set `ALIBI_URL` when running `python tests/browser_library_focus.py`. The expensive paired benchmark is deliberately manual; the added identity guard runs inside the existing keyboard pass.
