# Eclipse Lab batch — 2026-12-17

Bounded batch on branch `codex/eclipse-batch-20261217` (base `origin/main` `e8b3f83e`,
including PR #963 Mirror Ledger hint-path grouping and PR #966 Castle Escape persistence).
Owner actions and decisions remain in [HUMAN_TODO.md](../../HUMAN_TODO.md); nothing in this
batch needs an owner decision.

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
  - #975: `onKey()` returns immediately when Ctrl, Cmd/Meta or Alt is held (matching Timeline
    Desk), so modified shortcuts reach the browser/OS instead of marking cells. Unmodified
    S/M/B, arrows, Enter/Space cycling and Backspace/Delete are unchanged.
- `src/eclipse-lab/style.css`
  - #938: `main:focus` no longer suppresses the outline. The lobby (and any no-cell focus
    fallback) now shows a 3px inset outline in the existing focus colour, `#e2be7a` in night
    theme, and `Highlight` under forced colors. Cell `:focus-visible` styling is unchanged.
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
    waits until the test releases it. While it is held, the test asserts "Saving…" is shown,
    queues a cell click and a keyboard Moon mark, releases the lock(s), and asserts both edits
    land in order, keyboard focus stays on the marked cell, and two undos walk the stack back
    in order. No fixed time thresholds: releases are polled until each save completes.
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
  Built Eclipse asset: 63,701 bytes (gzip 18,821), under the separate 64 KiB ceiling.
- `node --test tests/eclipse-model.test.mjs tests/eclipse-storage.test.mjs
tests/eclipse-feedback.test.mjs tests/eclipse-content.test.mjs
tests/eclipse-activity.test.cjs` — 39 pass, including the new invalid-budget test.
- `node --test tests/eclipse-build.test.cjs` — 1 pass (optional asset emission/accounting in
  a temp tree).
- `python tests/browser_eclipse_lab.py` with system Chrome (`CHROMIUM_PATH`) — passed at
  320, 390 and 1280px, including all pre-existing journeys (full solves, restore/recovery,
  protected and session contexts, offline reload) and the new #935/#936/#938/#940/#975
  sections.
- Prettier: `npx prettier --check` clean on the changed JS/MJS/CSS; `git diff --check` clean.
  Python test file parses (`ast.parse`). Working tree contains only the four intended
  modified files plus this note; build outputs are gitignored.

## Not verified

- `tests/eclipse-delivery.test.cjs` needs `dist-android/android-assets.json`, and
  `tools/build-android.cjs` refuses a dirty tree by design, so it cannot pass before the
  driver commits. Its web-side assertions (one hashed asset, byte/gzip accounting, 64 KiB
  ceiling, not in the core worker) are covered by the `build:web` output, the budget suite
  and `eclipse-build.test.cjs`; the Android manifest half should be re-run by the driver
  after committing (`npm run build:android` then the delivery test). The android build
  summary already reports the same 63,701-byte Eclipse asset before hitting the clean-tree
  guard.
- The full repository suite (`npm run verify` / `tests/browser_ui.py` /
  `tests/browser_origin.py`) was not run; only the focused Eclipse suites above, per the
  batch constraints.
- No physical phone or screen-reader pass (#938's rendered keyboard check is simulated
  Chromium only, per the issue). Forced-colors is covered by CSS rule only, not by an
  emulated forced-colors browser run.
- Hosted deployment responses were not inspected; evidence is local build + loopback server.

## Residual risk

- #936 serialization: intents are queued in click order and computed at execution time, so
  no out-of-order commits; `route()` now also awaits queued edits before re-rendering a new
  puzzle (bounded by the existing ~2s lock wait in the worst case). Check/Hint/Preview and
  brush changes remain immediate local actions against the pre-save run, as before; only
  save-backed edits (mark, undo/redo, restart, feedback save, restore) are serialized.
  Choosing a backup file while a save is executing still returns silently (pre-existing
  guard), unchanged by this batch.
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
