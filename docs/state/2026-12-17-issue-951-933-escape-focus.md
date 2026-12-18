# Escape inspector focus, draft and redraw stability (#951, #933)

Base: `origin/main` `7f8edfca` (includes durable Escape saves from #966). Branch:
`codex/issue-951-933-escape-focus-20261217`. Worktree:
`C:\Users\jekyt\AppData\Local\Temp\opencode\wt-951-escape-focus`.

## Changed

- `src/castle/escape-player.mjs`
  - Review fix (Codex P2 on #985): a rejected action without an answer field keeps its own
    explicit focus target (`{ do: 'escape-act', value: handle }`) so a rebuilt inspector returns
    keyboard focus to the attempted control instead of the dialog's Close button. Rejected
    actions with an answer field still restore focus and selection to that field.
  - A rejected answer now looks up `[data-escape-answer]` in the active Castle dialog when
    `inspecting` is open and the dialog is open, otherwise in the escape room root. It keeps the
    failed draft and restores focus, selection range and direction to the field; list-path wrong
    answers still refocus the list field.
  - The rejected-answer path still redraws both the room list and inspector representations.
    `restoreDrafts()` only assigns a field value when it differs, so synchronising the other
    representation does not reset untouched editing state.
  - `draw()` computes a state key for the main room (`token`, story mode and Escape view) and a
    rendered-inspector signature plus a `data-escape-inspect` marker in the inspector status line.
    Unchanged main markup is not rebuilt; only status and offline text are updated in place.
    An unchanged open inspector is not passed through `show()`, so an unrelated redraw leaves its
    DOM, focus, caret and IME composition alone. A changed inspector body (for example after a
    hint or accepted action) still calls `show()` and updates the marker.
  - When an unrelated redraw does have to rebuild the active answer field, `draw()` restores the
    field's focus and selection if the equivalent field remains. The main room and inspector stay
    separate; an explicit focus target still wins for action/hint/undo redraws.
  - Enter during IME composition (`isComposing` or `keyCode === 229`) no longer submits the
    Escape answer.
- `tests/browser_castle_escape.py`
  - Added `focused_field(page)` helper and extended the existing wrong-answer inspector block at
    both 320x740 and 844x390: dialog-field focus, both-representation draft/status sync, selection
    retention across the rejected-answer rebuild, unchanged gameplay, synthetic composing-Enter
    guard, and field-node retention across a second unchanged inspector redraw. A rejected
    service-gate action without an answer field asserts focus stays on the same `escape-act`
    control across the inspector rebuild and returns to the object when the dialog closes.
- `docs/state/2026-12-17-issue-951-933-escape-focus.md`: this handoff.

### Conflict note for #965

This branch edits only two localized regions in `tests/browser_castle_escape.py`:

- lines 121-127: new `focused_field(page)` helper immediately after `focused(page)`.
- lines 212-245: within the existing wrong-answer inspector block (`# Inspector path...`),
  replacing the single `field` locator line and adding focus/draft/IME/redraw assertions. The
  existing hint, reload, stale-route, recovery and budget assertions are unchanged.

## Verified

- Worktree checked before edits: `git rev-parse --show-toplevel` resolved to
  `C:/Users/jekyt/AppData/Local/Temp/opencode/wt-951-escape-focus`, branch was
  `codex/issue-951-933-escape-focus-20261217`, tree clean at `7f8edfca`.
- `npm.cmd ci` completed.
- `npm.cmd run build:web` passed. Emitted Castle/Escape sizes:
  - Escape module `rooms.58f37e58454a.js`: 90,015 bytes / 90,112 ceiling (unchanged ceiling).
  - Castle script `quiet-castle.b1deeff47bde.js`: 100,992 bytes / 101,120 ceiling (unchanged).
  - Startup `javascriptGzipBytes`: 135,636 / existing budget checked by `tests/budget.test.cjs`.
- `node --test tests/castle-*.test.mjs tests/escape-session.test.cjs tests/castle-assets.test.cjs`:
  99 passed, 0 failed.
- `node --test tests/budget.test.cjs tests/castle-assets.test.cjs tests/escape-content.test.cjs tests/escape-state.test.cjs tests/escape-source-binding.test.cjs`:
  87 passed, 0 failed.
- `tests/browser_castle_escape.py` against `http://127.0.0.1:8874/` (built `dist/`): all 17 checks
  passed at 320x740 and 844x390, including the new assertions and existing stale-route/recovery
  checks. The local Python Playwright expected browser build 1234 while only `chromium-1248` was
  installed, so the test was run through a temporary launcher shim pointing at the existing local
  Chrome executable; the checked-in test file itself has no environment-specific browser path.
- Pre-fix reproduction with the same local Chrome against HEAD `escape-player.mjs`: after a
  rejected inspector answer, focus was a `BUTTON` (the Try answer button), selection was lost, and
  a second identical rejection replaced the field node. The fixed build returns focus to the dialog
  `INPUT`, preserves selection, and keeps the same field node on an unchanged redraw.
- `python -m py_compile tests/browser_castle_escape.py` passed.
- `npm.cmd run format:check` passed; `git diff --check` passed.

## Not verified

- Hosted CI and exact integrated-head `npm run verify` / Android build were not run here.
- Other Castle/Escape browser suites and the standalone anthology browser suites were not rerun;
  only `tests/browser_castle_escape.py` and the focused Node/budget suites above ran.
- Real IME composition (for example Chinese/Japanese input methods) was not exercised; the test
  uses a synthetic `isComposing` keyboard event. Browser engine coverage was Chromium only.
- Physical phones, assistive technology, TalkBack/screen-reader announcements of the focus move,
  and separate visual inspection of the screenshots were not performed. Automated 44px/name
  geometry checks still pass in the browser suite.

## Residual risk

- The Escape module has only 97 bytes of headroom under its 90,112-byte ceiling; further Escape
  player additions need measurement rather than a ceiling increase.
- Unchanged-draw suppression relies on the inspector marker and body equality. If another caller
  replaces the Castle dialog with different markup, the marker is absent and the next Escape draw
  restores the inspector (matching the prior behaviour), but does not preserve an edit made in that
  other dialog.
- Unrelated redraws that genuinely change the Escape view still rebuild the main representation;
  active inspector editing is preserved there because the dialog is separate and only rebuilt when
  its own body changes.

References #951 and #933. Owner/device decisions remain in [HUMAN_TODO.md](../../HUMAN_TODO.md).
