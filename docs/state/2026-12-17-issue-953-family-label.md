# Issue #953: refresh finished-family next label after another tab saves

Worktree `wt-953-family-label`, branch `codex/issue-953-family-label-20261217`, base
`origin/main` `e309ed18`. No commit, push or GitHub API use by this worker; review,
commits and the pull request remain the driver's. Owner decisions remain in
[HUMAN_TODO.md](../../HUMAN_TODO.md); nothing here closes an item there.

Updated after independent review (NEEDS CHANGES): the open completion/review
dialog caption now refreshes with the board label, the stale-draft trim
wording was corrected, and the outer startup fallback catch was restored to
`document.getElementById('app')` after the factoring had briefly made it call
the IIFE-local `byId` helper from outside that scope. The dialog lookup now
uses `#dialog[open] [data-action="next"]`.

## Changed

- `src/app.js`:
  - Shared family next-label helper `nextLabel(title?)` (~line 2144, just before
    `nextFamilyPuzzle()`, which it wraps): with a title it returns the board
    wording "Another <singularised family> puzzle", without one the dialog
    wording "Another puzzle"; with no unsolved sibling both return
    "View family list". Used at all three label sites — play-end board
    (`nextLabel(m.title)`, ~line 1369), completion dialog (~line 1749) and
    `reviewRecord` dialog (~line 2090) — so board, completion dialog and
    record dialog cannot disagree.
  - BroadcastChannel `saved` handler (~lines 463–469): after adopting a sibling
    record into `records`/`revs`/`acked`, when `!current || current.completedAt`
    it re-renders (the finished board's play-end label is recomputed from the
    refreshed records) and, in the same block, updates an open
    `#dialog[open] [data-action="next"]` button's text node in place via
    `nextLabel()`. The patch is guarded by `dialogNext && current &&
    !route.book && !current.rehearsal`, so casebook and rehearsal captions
    ("Continue the casebook", "Back to the editor", chapter labels) are left
    unchanged. `#dialog` sits outside `#app`, so the modal and its focus are
    preserved; only the caption text node changes. Unfinished boards still do
    not re-render on sibling saves, and the active puzzle's CAS/conflict paths
    above this block are untouched.
  - Budget compensation, behaviour-preserving code factoring (no copy changes):
    `queryAll`/`byId`/`focusCell` wrappers added to the existing `$` const
    chain (~lines 17–20) and their direct `document.querySelectorAll` /
    `document.getElementById` / cell-focus call sites switched to them
    (~35 sites across render's pre-slice region, hint, library/pack desk,
    draft editor, keydown and loadRoute code); plain `document.querySelector`
    sites switched to the existing `$`; and render's
    `Object.prototype.hasOwnProperty.call(active.dataset, 'value')` became
    `'value' in active.dataset`. Pinned spellings relied on by source guards
    were kept (`document.getElementById('main')`, one
    `document.getElementById('quiet-host')`, and the render-focus slice lines).
  - Two copy trims retained (accurate and test-safe, verified below): play-end
    "Solved without a reveal. Progress is saved." (~line 1369) and completion
    explanation "All constraints fit. Board and notes stay in your journal."
    (~line 1709) — both keep every fragment asserted in tests.
  - Stale-draft notice (~line 425) corrected per review:
    "Draft changed in another tab. Export draft keeps this copy; full backup
    has the saved draft. Reload to save." — "this copy" is the local unsaved
    draft; a full backup carries the device's stored draft. The earlier
    "includes it" wording was wrong and is gone.
- `assets-source/library/catalogue.json`: regenerated with
  `npm run assets:catalogue` after the final `src/app.js` change; only the 13
  `src/app.js` byte/hash receipts changed.
- `tests/browser_origin.py`: `family_label_cross_tab` scenario (in
  `ORIGIN_SCENARIOS` and the runner list, so it runs in the existing
  browser-origin CI shard with no workflow change). Real IndexedDB + two tabs:
  seeds solved records for every nonogram except -01/-02, solves -01 in tab A
  and -02 in tab B through the real board controls, and asserts the board
  label **and** the open completion dialog caption both flip to
  "View family list", focus stays on the dialog next action, the dialog stays
  open, tab A's board is unchanged, and no save conflict is raised; the dialog
  next then lands on the family list. Converse: tab B saves a seeded sibling
  as reopened (the row shape a restore of earlier progress writes) and tab A's
  board flips back; tab A then opens its completed-record dialog, tab B
  completes the sibling again, and the record dialog caption and board label
  flip together to "View family list" with focus still on the dialog action,
  whose click lands on the family list.
- Node fixture updates accompanying the helper factoring (stubs mirror each
  fixture's existing document doubles; no assertions changed):
  `tests/app-broadcast-revision.test.cjs` (fake dialog-next node + `route`/
  `nextLabel` stubs; new test also asserts the dialog caption flips to
  "View family list"), `tests/completion-hooks.test.cjs` (`nextLabel` stub),
  `tests/dialog-close-focus.test.cjs` (`byId`), `tests/insights-ownership.test.cjs`
  (`nextLabel`), `tests/workshop-rehearse.test.cjs` (`nextLabel`),
  `tests/app-cabinet-export.test.cjs` and `tests/backup-route-race.test.cjs`
  (`byId`), `tests/workshop-history.test.cjs` (`queryAll`),
  `tests/workshop-ownership.test.cjs` (`$`/`queryAll`),
  `tests/workshop-worker-race.test.cjs` (`$` with focus/scrollIntoView,
  `queryAll`), `tests/pack-admission-ui.test.cjs` (`queryAll`).

### Integration against pending work

Behaviour hunks: handler (~463–469) and the `nextLabel` helper + its three
call sites (~1369, ~1749, ~2090, ~2144). Copy hunks: ~425, ~1369, ~1709.
The DOM-factoring trims touch ~35 call sites spread across `src/app.js`
(lines ~17–20 definitions; sites ~1518–4636), each a mechanical
`document.*` → wrapper swap that is independently re-appliable if pending
#939 (other `src/app.js`/`src/app.css` parts) overlaps any of them. No other
source files changed.

## Measured byte budget

Same-toolchain `npm run build:web` measurements this session:

| Tree | `javascriptGzipBytes` |
| --- | --- |
| Base `e309ed18` | 135,644 |
| Helper + dialog patch (before factoring trims) | 135,726 |
| + DOM helper factoring round | 135,657 |
| Final (factoring + `focusCell` + nested patch guard) | **135,634** |

Final delta vs base: **−10 bytes**. Strict ceiling (`tests/budget.test.cjs`):
`< 135,680`, i.e. max 135,679 — headroom **45 bytes** on current main.
Composed projection using the review's measured composed main (135,659 =
base +15 for #976+#939): **~135,649**, 30 bytes under the strict max
(additive +21 gives ~135,655, still 24 under). No ceiling was raised.

## Verified

- Worktree identity first: toplevel, branch `codex/issue-953-family-label-20261217`,
  clean tree at `e309ed18`; `npm ci` run inside the worktree.
- `npm run build:web` — passes; final `javascriptGzipBytes` 135,634 (above).
- `node --test tests/budget.test.cjs tests/asset-catalogue.test.cjs tests/app-broadcast-revision.test.cjs tests/completion-hooks.test.cjs`
  — 33 pass, including the unchanged startup gzip ceiling and catalogue receipts.
- The eight fixture-updated suites together (`app-cabinet-export`,
  `backup-route-race`, `insights-ownership`, `workshop-history`,
  `workshop-ownership`, `workshop-rehearse`, `workshop-worker-race`,
  `pack-admission-ui`) — 194 pass.
- Full Node run (`node --test --test-concurrency=2 tests/*.test.cjs tests/*.test.mjs`):
  **2,692 pass / 25 fail**; every failure is in the android/dist-android files
  and complains only about the missing `dist-android` build or the
  clean-source-tree requirement of this dirty worktree (baseline condition,
  unrelated to this change).
- `npm run assets:catalogue` — only `src/app.js` receipts changed in the catalogue.
- Real-browser two-tab regression (system Chrome via `CHROMIUM_PATH`, local
  `npm start` server, stopped afterwards):
  `ALIBI_ONLY=family_label_cross_tab python tests/browser_origin.py` —
  **41 checks pass in 31.05s**, covering both label directions on the board
  and on both the completion and record dialogs, focus staying on the dialog
  next action, dialog/board preservation, no-conflict, and both destinations.
- `python tests/browser_completion_hooks.py` (system Chrome) — 12 cases pass,
  covering the completion copy trim in the real completion dialog flow.
- `python -m py_compile tests/browser_origin.py`, Prettier check/write on the
  changed JS and test files, and `git diff --check` — all pass.

## Not verified

- Full `npm run verify` (needs a clean tree for the Android payload gate) and
  the remaining browser suites (`browser_ui.py`, `browser_storage_readonly.py`
  — its only play-end sentence assertion is an absence check in the unaffected
  read-only branch — plus the rest of the origin set).
- Hosted CI and any physical device. Local browser evidence is
  disposable-profile Chromium against the local build only.

## Residual risk

- The finished-board re-render fires on any sibling save while a completed
  board is open, not only state-changing ones. It reuses `render()`'s existing
  focus/scroll/selection restoration (exercised here via dialog-action focus
  in both dialogs); other focus targets rely on that pre-existing logic.
- No ordinary UI gesture clears `firstCompletedAt` (restart and undo keep the
  solved achievement), so the browser reopen legs save the restored/re-solved
  row shapes through the real store CAS plus a real `alibi-saves` broadcast
  from tab B, rather than button clicks. The completion legs on both tabs are
  solved through real board controls. The restore flow itself already
  re-renders via the separate `restored` broadcast.
- Casebook and rehearsal dialogs intentionally keep their existing captions
  on cross-tab saves: those labels do not depend on sibling completion (the
  casebook destination is recomputed from chapter state at click time, and
  rehearsal never saves). The dialog patch guard encodes exactly that.
