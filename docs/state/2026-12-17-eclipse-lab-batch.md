# Eclipse Lab batch — 2026-12-17

Bounded batch on branch `codex/eclipse-batch-20261217`. Originally based on `origin/main`
`e8b3f83e` (including PR #963 Mirror Ledger hint-path grouping and PR #966 Castle Escape
persistence); the first round was committed by the driver as `1f824462` and merged with
`origin/main` `02bd42c7` (PR #960, merge `6491aab3`) before the independent-review fixes
below. Owner actions and decisions remain in [HUMAN_TODO.md](../../HUMAN_TODO.md); nothing
in this batch needs an owner decision.

Issues covered: #935 (feedback persistence copy), #936 (input during a pending save),
#938 (visible lobby focus), #940 (restart and invalid solver-budget coverage),
#975 (modified keyboard shortcuts).

## Changed

- `src/eclipse-lab/player.mjs`
  - #935: feedback copy now follows the actual store status. A new `durable()` check
    (`mode === 'saved'` and not dirty) drives the save announcement
    ("Feedback kept in this session only. Export your lab backup to keep it." outside durable
    mode, including the still-a-draft variant), the feedback panel introduction, and the
    "Saved feedback …" panel sentence. The exportable in-memory draft and the top status
    warning are unchanged.
  - #936: mark, undo/redo, restart, feedback save and backup restore now run through one
    ordered `enqueue()` chain. Each intent is computed from the run left by the previous one,
    so a second action during a delayed Web Lock/storage save is queued instead of silently
    discarded, and cannot be overtaken out of order. While a save is in flight the play
    message shows "Saving…" and `<main>` carries `aria-busy`. `route()` and the exposed
    `flush()` await the chain. Existing session/conflict/export/protected behavior in
    `storage.mjs` is untouched.
  - Review fix (route/queue race): `route()` and `flush()` drain the queue until quiescent
    (`drainTurn()` re-checks after every settle, including across the intervening
    `store.flush()`), and each intent captures the route generation at enqueue time. Switching
    puzzles bumps the generation with no await between drain and bump, so an intent queued
    against the old board either drains against the old puzzle before the switch or is dropped
    by the generation guard — it can never apply an old cell index to the new puzzle.
    `flush()` also drains before checking for a dirty feedback draft, so a queued
    feedback save completes before the draft check.
  - Review fix (feedback snapshot): Save feedback captures the rating, difficulty and note
    present at click time. If the player types while an earlier save is still pending, the
    queued save persists only the captured fields; fields whose current draft value differs
    from the snapshot stay marked as an unsaved draft, with the existing "Earlier feedback
    saved; your newer edits are still a draft." message.
  - Review fix (duplicate restore): Confirm restore now captures the reviewed backup and
    claims it synchronously (`pendingRestore`) before enqueueing, so a second click — even in
    the same task — cannot queue a duplicate. Execution requires `preview === chosen`; a failed
    restore alerts once and keeps the reviewed preview so the player can retry or cancel,
    matching the existing worker test. The restoring status renders synchronously on click
    and is cleared if the queued task is skipped by a route change or dispose.
- `src/eclipse-lab/entry.mjs`
  - Review fix: the global `AlibiEclipse.flush()` delegates to the mounted player's `flush()`
    when one is active, so it drains the same queued-edit chain instead of only the storage
    queue.
  - #975: `onKey()` returns immediately when Ctrl, Cmd/Meta or Alt is held (matching Timeline
    Desk), so modified shortcuts reach the browser/OS instead of marking cells. Unmodified
    S/M/B, arrows, Enter/Space cycling and Backspace/Delete are unchanged.
- `src/eclipse-lab/style.css`
  - #938: `main:focus` no longer suppresses the outline. The lobby (and any no-cell focus
    fallback) now shows a 3px inset outline in the existing focus colour, `#e2be7a` in night
    theme (with an explicit night+forced-colors `Highlight` rule so specificity cannot let the
    night colour win there), and `Highlight` under forced colors. Cell `:focus-visible`
    styling is unchanged.
- `tests/eclipse-model.test.mjs`
  - #940: new test rejects invalid solver budgets (`0`, negative, above 50,000, fractional,
    `NaN`, infinity, non-numeric) and accepts both bounds and the default. No product change:
    `solve()` already rejected these; this was a coverage gap only.
- `tests/browser_eclipse_lab.py`
  - #935: the no-Web-Locks session section now saves feedback and asserts the session-only
    announcement and panel copy, the absence of "Feedback saved locally.", and that the
    exported backup contains the note. A new two-tab section drives the second tab into
    conflict mode and asserts the same copy there, that its export carries its note, and that
    the first tab's persisted mark survives reload.
  - #936: a new section wraps `navigator.locks.request` in an init script so the first save
    waits until the test releases it. The wrapper strips the store's 2s `AbortSignal` when the
    real request is finally made, so slow polling can never turn the delayed save into a
    session fallback; instead the section proves durable persistence by asserting
    `AlibiEclipse.flush()` resolves (it throws in session mode) and that the edits survive a
    reload under a saved status. While the save is held, the test asserts "Saving…" is shown,
    queues a cell click and a keyboard Moon mark, releases the lock(s), and asserts both edits
    land in order, keyboard focus stays on the marked cell, and two undos walk the stack back
    in order. No fixed time thresholds: releases are polled until each save completes. The
    same section then holds another board save, clicks Save feedback, types a newer note while
    the save waits, and asserts the stored run keeps the click-time note and rating while the
    newer note remains a dirty draft.
  - Review fix (navigation race): a new delayed-lock section starts a mark, changes the hash
    to another puzzle while the save is held, clicks a second old-board cell during the wait,
    releases, and asserts route() finishes on the new puzzle, global flush resolves, both old
    edits are present on the old puzzle, and the same cell index on the new puzzle still has
    its initial value.
  - Review fix (duplicate restore): a new two-tab section previews a backup, changes the
    shelf from the other tab, dispatches Confirm restore twice in one task, and asserts
    exactly one alert, its text in the message line, the restoring status clears, and the
    reviewed preview (Confirm restore) returns so the player can retry or cancel.
  - #938: the lobby skip-link assertions now also check the computed 3px solid outline on
    `<main>` in light theme; a new night-theme section (real settings select) checks the
    night outline colour.
  - #940: a new section exercises the actual Restart control — dismissed confirmation leaves
    the mark untouched, accepted confirmation clears the cell and persists across reload, and
    Undo/Redo then restore/replay the restart.
  - #975: a new section presses Ctrl/Meta/Alt+S, Ctrl/Meta/Alt+M, Ctrl/Alt+Backspace/Delete on
    a focused cell and asserts the cell stays Empty, then proves plain `s`, `m` and Backspace
    still mark; on Mirror Ledger, modified `b` keeps board A focus while plain `b` switches.

## Verified

- Defects reproduced before the fix in a rendered browser (system Chrome, loopback server):
  Ctrl+S placed a Sun; lobby `<main>` computed `outline-style: none`; with a deliberately
  delayed lock the "Saving…" state was absent and a second click plus a keyboard `m` were
  both discarded. After the fix the same script shows a solid 3px lobby outline, Ctrl+S
  leaves the cell Empty, "Saving…" appears, and both queued edits apply in order.
- `npm ci`, then `npm run build:web` (pass) and
  `node --test tests/budget.test.cjs` (17 pass; startup JS gzip ceiling intact).
  Built Eclipse asset after the review fixes: 63,965 bytes, under the separate 64 KiB
  ceiling (first round: 63,701 bytes).
- `node --test tests/eclipse-model.test.mjs tests/eclipse-storage.test.mjs
tests/eclipse-feedback.test.mjs tests/eclipse-content.test.mjs
tests/eclipse-activity.test.cjs tests/eclipse-build.test.cjs tests/budget.test.cjs` —
  57 pass post-merge (including the new invalid-budget test; first round 39 pass for the
  model/storage/feedback/content/activity subset plus the build test separately).
- `python tests/browser_eclipse_lab.py` with system Chrome (`CHROMIUM_PATH`) — passed at
  320, 390 and 1280px. The per-width loop covers the pre-existing journeys (full solves,
  restore/recovery, protected and session contexts, offline reload) and the light-theme
  lobby outline assertion; the standalone sections added for #935 (session/conflict),
  #936 (delayed save, navigation race), #938 (night theme), #940 (restart), #975
  (shortcuts) and the duplicate-restore review fix each run once at 390px. Post-merge
  (`02bd42c7`) re-verification after the review fixes: the delayed, race and
  duplicate-restore sections were also run standalone first (all pass; race: old cells Sun
  on Constellation, initial Empty on Eclipse, flush resolves; duplicate restore: exactly
  one alert), then the full suite passed again.
- Driver integration fix (2026-12-17, merged main `bad4a8ab`): the queued restore handler
  initially rendered `Restoring backup…` only inside the queued microtask and cleared the
  reviewed preview on failure, breaking the existing `tests/lab-backup-worker.test.mjs`
  contract (synchronous restoring status, reviewed preview retained after a failed write).
  The handler now renders the restoring state synchronously on click, keeps the preview on
  failure so the player can retry or cancel, and clears the pending visual state if the
  queued task is skipped by a route change or dispose. The batch's two-tab browser section
  now expects Confirm restore to return after the failed restore. After
  `npm run build:web` (startup JS 135,651 gzip) and `npm run build:android`,
  `node --test tests/lab-backup-worker.test.mjs tests/eclipse-delivery.test.cjs
  tests/budget.test.cjs` passed 25/25, and the full Eclipse/delivery/budget subset passed
  65/65 before the final build. Full CI and the updated browser suite run on the pushed
  head.
- Prettier: `npx prettier --check` clean on the changed JS/MJS/CSS; `git diff --check` clean.
  Python test file passes `py_compile`. Working tree contains only the intended Eclipse
  files (`player.mjs`, `entry.mjs`, `style.css`, the two test files) plus this note; build
  outputs are gitignored.

## Not verified

- `tests/eclipse-delivery.test.cjs` needs `dist-android/android-assets.json`, and
  `tools/build-android.cjs` refuses a dirty tree by design, so it cannot pass before the
  driver commits. Its web-side assertions (one hashed asset, byte/gzip accounting, 64 KiB
  ceiling, not in the core worker) are covered by the `build:web` output, the budget suite
  and `eclipse-build.test.cjs`; the Android manifest half should be re-run by the driver
  after committing (`npm run build:android` then the delivery test). The android build
  summary already reports the same Eclipse asset size before hitting the clean-tree guard.
- The full repository suite (`npm run verify` / `tests/browser_ui.py` /
  `tests/browser_origin.py`) was not run; only the focused Eclipse suites above, per the
  batch constraints.
- No physical phone or screen-reader pass (#938's rendered keyboard check is simulated
  Chromium only, per the issue). Forced-colors is covered by CSS rule only, not by an
  emulated forced-colors browser run.
- Hosted deployment responses were not inspected; evidence is local build + loopback server.

## Residual risk

- #936 serialization: intents are queued in click order and computed at execution time, so
  no out-of-order commits; `route()` drains queued edits (including any clicked during the
  drain, on the old board) before switching puzzles, and the generation guard drops anything
  queued after the switch point. A route awaiting a save held by another tab waits at most
  the store's existing ~2s lock timeout before the storage layer falls back to session mode.
  Check/Hint/Preview and brush changes remain immediate local actions against the pre-save
  run, as before; only save-backed edits (mark, undo/redo, restart, feedback save, restore)
  are serialized. Choosing a backup file while a save is executing still returns silently
  (pre-existing guard), unchanged by this batch.
- Dispose edge: `activities.js` `disposeActive()` awaits the player's `flush()` but swallows
  its errors, then disposes. Player `flush()` now drains the queue before the dirty-draft
  check, so queued edits still complete on that path; intents queued after disposal are
  dropped by the disposed/generation guards, and a save already executing at dispose
  continues in the storage queue (the rendered DOM is gone, but the storage write was
  already issued). A dirty feedback draft still blocks update via `flushDrafts()`, as
  before.
- #935: `durable()` keys off store `mode`/`dirty`. A durable write that fails turns the
  store to session mode, so copy degrades to session wording rather than claiming a save —
  the safe direction. After a manual export in session mode the panel still says feedback
  is not stored on this device, which remains accurate (the copy lives in the exported file).
- #938: the lobby focus ring outlines the whole `<main>` inset by 3px. It is intentionally
  visible on every programmatic entry to the lobby; cell focus is unaffected.
- #975: Shift-modified keys (e.g. Shift+S) still mark, matching Timeline Desk and the issue
  scope (Ctrl/Cmd/Alt only).
- No published puzzle IDs/revisions, save schema (`alibi.eclipse.v1`), Mirror Ledger
  grouping, or other activities were touched.
