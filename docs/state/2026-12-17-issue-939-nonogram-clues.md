# #939 Nonogram clue relationships and completed-line indication

Refs #939. Worktree `wt-939-nonogram`, branch `codex/issue-939-nonogram-clues-20261217`,
base `origin/main` `02bd42c7`. Uncommitted; driver reviews/commits.

## Changed

- `src/app.js` board region only (plus mechanical budget trims, below):
  - `boardCell()` Nonogram branch (line 991): cells carry
    `aria-describedby="nono-r-<row> nono-c-<column>"` via the existing `extra` slot.
    Accessible names are unchanged, so existing exact-name locators survive.
  - `board()` (~1102-1120): row/column clue divs are now
    `<div role="group" id="nono-r-N" / id="nono-c-L" aria-label="Row N clues … (satisfied)">`;
    the satisfied suffix appears only when the line's runs equal its clue. Number
    `<span>` children are `aria-hidden=true`, so screen readers use the group name
    instead of duplicating the numbers, while `.nono-clue span` geometry is preserved.
    Satisfied state is computed once per render by `clueSuffixes(p, s)` (line 1195; the
    met test is a local arrow inside it) using the existing `C.equal(C.runs(...))`
    logic, shared with `readClues()`.
  - `readClues()` (line 1208): the C-key toast now appends ` (satisfied)` per line, e.g.
    `Row 3 clue: 2 1 (satisfied). Column B clue: 4.`
- `src/app.css` (+6 lines only): `.nono-clue.met span { text-decoration-line: line-through; }`
  at line 1426 — a non-colour completed-line indicator that also works under
  forced-colors and in print (the print rule already resets colour/opacity only).
  No legend text added (budget). The other +3 lines are `.lesson-grid.boxed` (budget trim).
- Budget trim rounds in `src/app.js` (behaviour-preserving; the feature alone measured
  +194 gzip bytes against 41 strict bytes of headroom, ceilings unchanged):
  - New `columnLetter(i)` helper replaces all 19 `String.fromCharCode(65 + …)` sites.
  - The 12 inline `border-*:2px solid var(--board-border)` board-cell styles became the
    pre-existing `.cell.left-edge/right-edge/top-edge/bottom-edge` classes (same
    declarations; no new CSS rules or variables).
  - Shortened board-legend/zoomed-note copy slightly (no test pinned the removed words):
    `× Definitely empty` → `× Empty`, `Pencil mode for possibilities` → `Pencil mode`,
    counter nouns dropped (`people/numbers/tents placed` → `placed`,
    `tiles connected` → `connected`, `floor squares lit` → `lit`),
    `tiles with open ends` → `open ends`, `Crossed beams allowed` → `Beams may cross`,
    `One person per row and column` → `One per row/column`,
    `Edge numbers count water` → `Edge numbers = water`,
    zoomed note → `Larger squares. Pan from margins or buttons.`
    Feature wording (`(satisfied)`, aria labels, ids) is untouched.
  - The aquarium lesson demo border moved from inline style to `.lesson-grid.boxed`.
  - Net `src/app.js`: 231,927 → 231,744 bytes (−183). Regenerated
    `assets-source/library/catalogue.json` (only the 13 `src/app.js` byte/hash receipts change).
- Tests: `tests/nonogram-read-clues.test.cjs` (faithful `C.runs/equal` mini-core stub incl.
  `[0]`; satisfied row/column cases; source guards for ids/describedby/`aria-hidden`),
  `tests/browser_keyboard_help.py` (satisfied-aware toast expectation; CDP accessibility-tree
  check that the focused cell’s description contains both clue group labels),
  `tests/browser_large_nonogram.py` (completed row 1: group accessible name contains
  “(satisfied)”, met span computed `text-decoration-line: line-through` vs `none` unmet,
  same under forced-colors emulation, cell `aria-describedby` targets resolve to the two
  clue groups).

Pending-PR conflict regions (for trivial refresh): `boardCell()` Nonogram branch
(`extra` line 991), `board()` heads/row-loop met computation, `clueSuffixes()` /
`readClues()` (lines 1195-1216, immediately above `controls()` — the #978 `tool()` region
at the top of the file is untouched), `src/app.css` `.nono-clue.met span` at line 1426
(the #974 cross-colour region is untouched).

## Verified

- `npm run build:web` passes. Budget measurements on base `02bd42c7` (ceilings unchanged;
  the JS ceiling test asserts strictly `< 135,680`, so the maximum passing value is
  135,679):
  - Startup JS gzip: baseline 135,638 (41 strict bytes of headroom) → **135,648**
    (**31 strict bytes of headroom**; +10 net vs baseline after all trims). First
    feature-only pass was 135,832; the first trim round reached 135,665 (14 strict),
    and this round’s additional trims (folded `clueMet` into `clueSuffixes`, reused
    edge classes, zoomed-note and counter-label wording) reached 135,648, re-measured
    after catalogue regeneration. Composing pending #976 (+11 bytes, per review)
    would leave ~135,659, i.e. ~20 strict bytes before content-hash noise — tight but
    no longer razor-thin. No ceiling was raised.
  - Precached shell (`contentBytes.shellBytes`): **1,443,112**, below the
    `< 1.32 MiB + 60,160` (1,444,280.32) threshold.
  - CSS asset gzip: 33,930, below the `< 34,464` threshold. Initial code+content gzip
    207,352 of 225,280.
- `node --test tests/budget.test.cjs tests/nonogram-read-clues.test.cjs
  tests/print-sheet.test.cjs tests/asset-catalogue.test.cjs` — **37 pass** (includes the
  unchanged JS/shell ceilings, print-sheet contract, and catalogue receipts), rerun
  after the final trims.
- `node --test tests/nonogram-large.test.cjs tests/core.test.cjs` — **14 pass**, rerun
  after the final trims.
- Browser (Playwright Chromium headless shell, local `dist`/standalone builds), rerun
  after the final trims:
  - `tests/browser_keyboard_help.py` — pass, incl. clue toast, AX-tree clues, and the
    “cell description carries both clues” check at touch and desktop widths.
  - `tests/browser_large_nonogram.py` — pass at 320/360/390/430px for all four 15×15
    puzzles: compact geometry, `assert_clues_not_clipped`, computed column-clue size,
    completed-row satisfied group name, line-through (normal + forced-colors),
    `aria-describedby` integrity, offline save.
  - `tests/browser_expert_nonogram.py` — 33 assertions pass; `tests/browser_print_sheet.py`
    — pass (A4/Letter, fresh/marked, night theme).
  - Ad-hoc computed-style probe: interior `left-edge/right-edge/top-edge/bottom-edge`
    cells render 2px solid borders in Scene and Aquarium (all sides), Sudoku (box
    lines), matching the removed inline styles.
- Prettier `--check` passes on changed JS/CSS/test files; `git diff --check` clean.

## Not verified

- Real assistive technology (NVDA/JAWS/VoiceOver/TalkBack) behaviour, and physical-phone
  touch/TalkBack order — see open owner items in [HUMAN_TODO.md](../../HUMAN_TODO.md)
  (q-2/q-8). Chromium’s accessibility tree was verified; AT announcement of
  `aria-describedby` on every cell (potentially verbose on a 15×15 board) is not.
- Full `npm run verify` / full Node and browser suites (focused suites only, per brief),
  hosted CI, composed-tree (#976/#978/#974) measurement, and any physical-device check.
  `tests/browser_ui.py` was not run; the Scene/Aquarium/Sudoku border change was instead
  probed directly (above).

## Residual risk

- **Blank `[0]` clue surprise (pinned in tests):** a fresh board’s runs are `[0]`, so a
  `[0]` row/column clue reads as satisfied before any move. This matches the existing
  `.met` colouring (which already applied on a fresh board) and core completion semantics;
  it is now also spoken. Flagging in case product copy should call it out.
- `aria-describedby` on every Nonogram cell may be verbose in real screen readers on
  15×15 boards (225 cells each describing two clue groups). Fallback if AT testing finds
  it harmful: keep the clue `role="group"` names + satisfied C-toast, drop the describedby.
- Startup JS gzip strict headroom is 31 bytes standalone (~20 after #976’s +11, before
  hash noise). Integration must re-measure on the composed tree; a further small trim
  may still be needed there. No ceiling was raised here.
- Board-legend copy was shortened in a few places for budget (listed above); wording
  review may prefer restoring any phrase, at the cost of the bytes above.
