# Library integration: stored packs, paging and cross-tab changes

Two previously independent candidates, [stored-pack reads](https://github.com/Chris0Jeky/Alibi/commit/6760e02a08a80508fe145f1ad00d52ea8656306d) and [incremental paging](https://github.com/Chris0Jeky/Alibi/commit/2b426818c35acb265643f08bf8e535ac7b0a2ebc), were composed on newer main `f3729bcd4c2b194f619828e5b6c2fa8395a9e3a1`. Neither prior generated catalogue was selected over the other: the source fingerprints describe the combined app. The source and tests here have tree `357abd9e89963f580e128186cc9c8ff94aa29ad3`; the local commit and GitHub source receipt have different commit metadata but **identical trees** (see [raw measurements](2026-12-26-library-cross-tab-r9-samples.json)).

## Defect reproduced

On unchanged main the reader typed “Lantern proof” into an empty Library search. A second tab imported 58 valid matching puzzles through the Workshop's real file input. The import succeeded, but the reader still showed **0 puzzles** with no pager to refresh it. No injected event, patched storage API or page reload was used to produce the failure.

After the fix the open filtered grid refreshes on the actual pack notification. A missing focused puzzle now returns focus to the result count. Normal Show more clicks still append cards in place. The two-tab test imports 58 puzzles, opens the second page, adds 12 under an earlier storage key, opens the next page, removes the focused pack, reinstalls 30 revised puzzles under that key, and removes the other pack. It checks the entire visible ordered key sequence (including revisions), uniqueness, search retention, pager presence, focus after insert/removal, and actual keyboard activation of the replacement. The source fixture is the repository's own binary example, renamed; no user vault or production origin was accessed.

## Measurements on both clean builds

Fresh disposable Linux Chromium 151.0.7922.34 profiles; service workers blocked **only for the paired timings**. Shared VM with competing work. The independent series below are not additive; neither measures whole-app speed or GitHub CI minutes.

| Median local measurement | Current main | Combined |
| --- | ---: | ---: |
| Startup pack processing, 0 custom puzzles (ms) | 0.1 | 0.1 |
| Pack refresh processing, 0 custom puzzles (ms) | 0.2 | 0.4 |
| Startup pack processing, 150 custom puzzles (ms) | 18.3 | 12.7 |
| Pack refresh processing, 150 custom puzzles (ms) | 17.6 | 5.4 |
| Startup pack processing, 2,388 custom puzzles (ms) | 322.4 | 105.1 |
| Pack refresh processing, 2,388 custom puzzles (ms) | 140.9 | 87.8 |
| 25 clicks, synchronous click + forced layout (ms) | 21,472.8 | 2,534.0 |
| First click (ms) | 111.8 | 59.4 |
| Last click (ms) | 1,460.8 | 27.3 |
| Retained prior card nodes over 25 clicks | 0 / 7,800 | 7,800 / 7,800 |
| Precached shell excluding official data (bytes) | 1,444,263 | 1,444,258 |
| Initial JavaScript gzip (bytes) | 134,002 | 134,147 |

The reader samples five alternating pairs per size following a discarded warm-up. Startup timing begins at the IndexedDB success callback, not navigation, and ends at the next store read. Refresh ends at the existing settings-view change notification. The paging comparison alternates three complete 25-click pairs over 612 official puzzles at 1100×900. It compares ordered IDs and accessible labels across builds and verifies first-new-card focus at all 75 clicks per build. The raw JSON contains each sample; it is not a hosted or handset benchmark.

## Qualification and reproduction

* `npm run verify`: formatting, web and Android browser-preview artifact builds; **2,778 Node tests passed** with no skips/cancellations; Quiet Wing 581,856 engine assertions and 123 adapter assertions. The precache and JavaScript budgets were not raised. The first composed implementation missed the shell ceiling by 7 bytes; its redundant refresh branch/copy were shortened, and the complete gate was repeated.
* `tests/browser_library_focus.py`: 80 checks, including the true two-tab witness above. Existing keyboard and viewport cases ran at 390 and 1440 CSS pixels; the new two-tab case runs once at 390.
* `tests/browser_pack_followups.py`: two-tab replacement, corrupt-row recovery, validation failure and restored capacity passed. Actual `browser_origin.py` scenarios: offline **23**, backup/restore **32**, cross-tab **19**, and durability **19** checks. These are selected scenarios, not the entire origin matrix.
* No APK install, real phone, Safari, assistive-technology, production or hosted CI result is claimed. No schema/version migration, shared save, public pack publication, release decision or deployment change.

Use Node 22+ and the locked dependencies (`npm ci`) in two clean checkouts of the pinned source revisions. Run `npm run verify` in the candidate and `npm run build` in the base. From the candidate, point `CHROMIUM_PATH` at compatible test Chromium or install Playwright Chromium. With the candidate served on loopback (`npm start`), run:

```sh
python tests/browser_library_focus.py
python tests/browser_pack_followups.py
for name in offline backup_restore cross_tab durability; do ALIBI_ONLY=$name python tests/browser_origin.py; done
python tools/bench-stored-pack-catalogue.py ../alibi-base/dist dist --pairs 5 --sizes 0 150 2388
python tests/browser_library_paging.py ../alibi-base/dist dist --pairs 3 --require-retained
```

Owner choices in [HUMAN_TODO.md](../../HUMAN_TODO.md) are unchanged. This is a candidate, not a merge recommendation based on field telemetry.

## Review on 27 December

Merged onto main `d50f1de9` (the asset fingerprints were regenerated) and measured again on another
machine, Linux, Chromium 151.0.7922.34, main and this change alternating:

| Median | main | this change |
| --- | ---: | ---: |
| Show more, all 25 clicks to the last of 612 puzzles (3 pairs) | 8,397.7 ms | 685.0 ms |
| First click | 64.9 ms | 24.8 ms |
| Last click | 529.0 ms | 15.7 ms |
| Reading 2,388 own puzzles at startup (5 pairs) | 130.0 ms | 39.2 ms |
| Reading them again after a change in another tab | 62.3 ms | 20.2 ms |

- The two-tab test fails on main ("0 puzzles" after a 58-puzzle import in the other tab) and passes here.
- The ID-counting test fails on main with 367,200 reads and passes here.
- After a favorite and three pages at 390 and 1280 px, the page has the same markup and the same
  full-page picture as main, pixel for pixel.
- The first hosted run failed `browser_favorite_focus.py`: the fallback for a card that leaves the
  list also caught its favorite button, whose focus goes to the page by an earlier decision. Only
  the card's own opening button now falls back to the result count.
- `browser_library_focus.py`, `browser_pack_followups.py` and the offline (23), backup and restore
  (32), cross-tab (19) and durability (19) checks of `browser_origin.py` pass on the merged build.
- Not tried: a phone, Safari on a device, a screen reader.
