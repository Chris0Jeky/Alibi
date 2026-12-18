# Timeline Desk five-issue batch (2026-12-17)

Worktree: `C:\Users\jekyt\AppData\Local\Temp\opencode\wt-timeline-batch`
Branch: `codex/timeline-batch-20261217`
Base: `02bd42c7` (origin/main, includes #960 Timeline levels 13-15 plus #963/#966).
Owner decisions: [HUMAN_TODO.md](../../HUMAN_TODO.md) (no new owner decision requested).

## Changed

- **#941 — Timeline restore leaves selected clue out of bounds:** on successful restore, clamp the
  selected clue index to the restored pinned definition, reset the selected board cell to 0 (so a
  changed grid shape never keeps an index that now means another event/hour), and clear stale Hint
  or Check `flagged` cells. Tests cover restoring a valid shorter clue definition and restoring a
  shorter grid (4x5) after selecting cell 23 and a hint-flag on cell 11; the restored render has 20
  cells, cell 0 selected, no stale flags, and a recovery copy intact.
- **#946 — Timeline lobby focus visible:** removed `main:focus { outline: none; }` and gave
  `main:focus` the existing `#b87820` 3px focus ring (outline offset 2px), preserving board cell
  focus ring behavior. Browser checks cover the skip-link focus target in light and night themes,
  keyboard cell focus, and a forced-colors/dark context at phone width.
- **#949 — Pending Timeline saves and restores clear:** pending saves now render `aria-busy="true"`
  on `main` and a visible `Saving…` status before awaiting storage; board marks during a pending
  save/restore are refused visibly (`Wait for the pending save or restore to finish.`) rather than
  silently ignored. While a restore is pending, the backup file input is disabled, disabled-styled
  via `.filebutton:has(input:disabled)`, and `change` handling remains blocked by `busy`. Existing
  Web Lock serialization, concurrent-write protection, recovery copy, preview/confirmation flow and
  feedback drafts typed during restore are unchanged/preserved. Browser coverage delays a save
  with a held lock and a restore with delayed worker preparation plus a held lock, asserts pending
  state/disabled input, attempts a second backup file during restore (asserting the disabled input
  or ignored attempt and verifying the first restore's rating/difficulty survive), and verifies the
  recovery semantics.
- **#950 — Timeline cache eviction and Check contradiction coverage:** no product change needed;
  added disposable-browser coverage for versioned `alibi-timeline-pack-*` eviction (new active
  cache plus at most one prior pack), cache failure retention of the active and prior cache with
  offline false, and the Check message when marks leave no consistent schedule.
- **#977 — Unsaved Timeline feedback drafts discoverable:** dirty Timeline feedback drafts now
  render a lobby notice and level/export-block notice naming each affected level/title with a
  direct `#/quiet/timeline/<id>` link; `flushDrafts()` still blocks for any dirty draft and now
  names the blocking level(s) and titles in its error/export message. Added module coverage for
  dirty draft retention across routes, lobby link, export-block link, export refusal and
  `flushDrafts()`. Eclipse Lab files were not touched; its side of #977 remains for the separate
  Eclipse batch/work.
- **Budget trim and safe CSS injection:** `tools/build-timeline.cjs` minifies the imported Timeline
  CSS text with the existing esbuild dependency before bundling (via stdin entry with the
  `./style.css` import replaced), preserving the separate 48 KiB raw asset ceiling without raising
  it. The replacement uses a function replacer so `$&`, `$$`, `$'`, and `` $` `` in CSS-derived text
  cannot corrupt JavaScript. Missing `style.css` or an entry without the `import css from
  './style.css'` occurrence now throws a clear build error instead of silently emitting empty CSS.
  `tests/timeline-build.test.cjs` now asserts exact minified output and a rich fixture with `calc`,
  custom properties, data URI, media query, comments, and dollar sequences in quoted content,
  plus deterministic rebuild equality and both failure cases.
- **Tests touched:** `tests/timeline-restore-player.test.mjs`, `tests/timeline-drafts.test.mjs`
  (new), `tests/timeline-build.test.cjs`, `tests/browser_timeline_lab.py` (plus a test-side load
  wait/retry guard for the known desktop-home navigation detach).

## Verified

- Worktree root, branch and clean base state checked before edits (`02bd42c7`, branch
  `codex/timeline-batch-20261217`).
- `npm run build:web` after final edits:
  - `timelineLabBytes`: **48,012** (ceiling 49,152; **1,140 raw bytes headroom**; main baseline
    48,711 -> 48,012 after the CSS-text minification trim, despite the five-issue source additions)
  - `timelineLabGzipBytes`: **17,704**
  - `javascriptGzipBytes`: **135,637** (startup ceiling 135,680; 43 bytes headroom; baseline
    135,638 -> -1 byte hash/gzip noise; no startup JS source changed)
  - `initialCodeAndContentGzipBytes`: **207,341** (ceiling 225,280)
- `node --test tests/budget.test.cjs tests/timeline-activity.test.cjs
  tests/timeline-build.test.cjs tests/timeline-content.test.mjs tests/timeline-drafts.test.mjs
  tests/timeline-feedback.test.mjs tests/timeline-model.test.mjs
  tests/timeline-restore-player.test.mjs tests/timeline-storage.test.mjs`: **68 passed, 0 failed**.
- `python tests/browser_timeline_lab.py` with system Chrome (`CHROMIUM_PATH`) and
  `PYTHONUTF8=1`: **passed at 390 and 1280 widths twice consecutively**, including lobby/cell focus
  checks, light/night and forced-colors contexts, delayed save, delayed restore with second file
  attempt, Check contradiction message, and cache eviction/failure policy. The known pre-existing
  desktop-home navigation-detach flake was reproduced before adding a test-side load wait/retry
  guard; it remains disclosed below.
- `python -m py_compile tests/browser_timeline_lab.py`: passed.
- Prettier check on all changed JS/MJS/CSS/CJS files: passed.
- `git diff --check`: passed.

## Not verified

- `tests/timeline-delivery.test.cjs` was not run successfully on this dirty, web-only worktree:
  `dist-android/android-assets.json` is absent because `npm run build:android` is deferred until a
  clean tree after commit. Previously it failed with `ENOENT ... dist-android/android-assets.json`.
  After the driver commits/builds Android, run `npm run build:android` and
  `node --test tests/timeline-delivery.test.cjs` to confirm the web/Android asset digest and
  accounting parity for the new 48,012-byte asset.
- Full `npm run verify` / full repository test suite / real-origin service-worker browser suite.
- Physical phone or hosted-origin verification; browser evidence is headless Chrome at 390 and
  1280 widths with generated screenshots under `test-results/timeline-lab/`.

## Residual risk

- Pending board marks are refused with visible status/message rather than queued; tests pin that
  behavior and the no-out-of-order-write boundary, but a future request to serialize board intents
  would need its own ordering tests.
- The CSS minification build path now fails loudly if `style.css` is missing or the Timeline
  entry no longer contains the expected `import css from './style.css'` statement; any future
  import syntax change requires updating `tools/build-timeline.cjs` and its fixture tests.
- Restore now resets the selected cell and stale flags intentionally rather than preserving an
  index across possibly changed pinned definitions; the shorter clue and shorter grid regressions
  cover both bounds and stale flag cases.
- The pre-existing desktop-home browser navigation detach flake remains environment-sensitive;
  the test-side load wait/retry mitigated it in repeated runs, but it is not a product fix.
- `#977`'s Eclipse Lab equivalent is intentionally out of this batch; Timeline's separate draft
  map/message coverage is self-contained.
