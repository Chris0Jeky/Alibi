# Issue #947: expose unpressed tool toggles

Refs #947. Prepared in `codex/issue-947-tool-pressed-20261217` from
`b09584f5` (`origin/main`).

## Changed

- `src/app.js`: `tool()` now takes a nullable `pressed` state instead of a false-default
  `active` flag. Boolean `true`/`false` emits `aria-pressed="true"`/`"false"` and keeps the
  `active` class behavior; `null` (the default) emits no `aria-pressed` and no `active` class
  for momentary actions. Updated the four placeholder `false` calls for Clear selection,
  Read clues, Undo and Redo to `null`. Verified every `tool()` call site: cell notes, scene
  marking modes, binary/nonogram/tents/lightup/aquarium/dossier brushes, trail mode and
  auto-cross remain toggles; Erase/Remove selected/Square actions/Person actions/Turn left/
  Turn right/Read clues/Undo/Redo/Hint/Check remain ordinary buttons.
- `tests/tool-pressed-947.test.cjs`: new Node regression test using the real `tool()` and
  `controls()` source in a VM. It checks both pressed states and active classes for every
  toggle family and asserts momentary buttons have no `aria-pressed`.
- `tests/browser_ui.py`: added accessible-role and keyboard checks (Enter/Space) for Cell
  notes, binary symbol brushes and absence of `aria-pressed` on main tools.
- `assets-source/library/catalogue.json`: regenerated with `npm.cmd run assets:catalogue`;
  the diff changes only `src/app.js` size/hash pairs in the 13 lesson entries
  (`231931 -> 231946` bytes, matching sha256).
- This handoff note.

## Verified

- `npm.cmd ci --no-audit --no-fund` (node_modules absent): passed, 137 packages.
- `npx.cmd prettier --write src/app.js tests/tool-pressed-947.test.cjs`:
  `src/app.js (unchanged)`, test formatted.
- `npm.cmd run format:check`: passed (`All matched files use Prettier code style!`). Note the
  format glob does not include Python test files.
- `node --test tests/tool-pressed-947.test.cjs tests/budget.test.cjs tests/asset-catalogue.test.cjs tests/browser-wiring.test.cjs tests/nonogram-read-clues.test.cjs`: 32/32 passed.
- `npm.cmd run build:web` before change: startup `javascriptGzipBytes` 135,642.
- `npm.cmd run build:web` after change: `javascriptGzipBytes` **135,649** (+7 bytes),
  `initialCodeAndContentGzipBytes` 207,354, build `a9431b1eb54f`. Ceiling is
  `127 * 1024 + 5632 = 135,680` bytes, leaving 31 bytes headroom. No ceiling changed.
- `node --test tests/budget.test.cjs`: 17/17 passed (startup JS, shell, content and asset
  ceilings all pass). `node --test tests/asset-catalogue.test.cjs`: passed.
- Focused Chromium check against the built `alibi-deluxe-play.html` using the generated
  standalone file and `get_by_role(..., exact=True, pressed=...)`: passed for Cell notes
  (initial false -> Enter true -> Space false), binary symbols (Cycle true, Space Sun true,
  Enter Moon true, others false) and absence of `aria-pressed` on Undo/Redo/Hint/Check/Erase.

## Not verified

- Physical-device and screen-reader acceptance remain separate as the issue states.
- Full `tests/browser_ui.py` was attempted four times in this host environment with the
  cached Chromium 1248 executable; each run aborted before reaching the new checks at an
  unrelated pre-existing 4x-CPU practise timing assertion (`longest 555/468/523/581 ms`, limit
  `<400 ms`). No test threshold was changed. The new browser assertions were exercised by the
  focused Chromium check above but not by a complete passing `browser_ui.py` run.
- Full `npm test` / hosted verification were not run.

## Residual risk

- New toggles added later that omit the fourth argument default to momentary (`null`) and
  intentionally have no `aria-pressed`; reviewers must pass a boolean for actual toggles.
- Startup JS headroom is only 31 bytes gzip under the unchanged ceiling, so nearby hash/identity
  churn can move the measured bundle by a few bytes.

Owner decisions and release gates remain in [HUMAN_TODO.md](../../HUMAN_TODO.md).
