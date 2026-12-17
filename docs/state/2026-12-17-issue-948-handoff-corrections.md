# Issue #948 handoff corrections

Refs #948. Docs-only wording corrections in
`codex/issue-948-handoff-corrections-20261217`, based on `origin/main`
`b09584f5`. No source code, puzzle definitions, budgets or behaviour changed.

## Changed

- `docs/state/2026-11-09-timeline-desk-lab.md`: later levels now "vary the
  shared-hour rule" instead of alternating it, and depth-first enumeration is
  described as serving solving and hints, with the win check separate.
- `docs/state/2026-11-09-ux-flow-a11y.md`: the completion card is now
  described as following the board in the `src/app.js` markup for all
  viewports, not as a phone-only CSS `order` change at 650px.

## Verified

Source facts reviewed directly:

- Timeline `distinct` values in `src/timeline-lab/puzzles.mjs` are true for
  levels 1-4 (lines 14, 59, 114, 170), then false (233), true (311),
  false (371), true (445), true (511), false (572), true (659) and
  false (735). Levels 8 and 9 are adjacent and both `distinct: true`, so the
  rule does not strictly alternate.
- In `src/timeline-lab/model.mjs`, `schedules()` (lines 154-171) is the
  depth-first enumeration and `solve` is `schedules(p)` (line 172); `hint()`
  uses `schedules()` (lines 212, 218). By contrast `check()` (lines 173-190)
  validates the placed marks directly against the clue predicates (`holds`)
  and the distinct-hour pairs and returns `complete`, without enumerating
  schedules. `src/timeline-lab/player.mjs` uses `check(...).complete` for
  solved/win (lines 102, 303-306).
- In `src/app.js` line 1364 the `.play-end` completion card ("That
  satisfying aha", Another puzzle / Review the record / Back to collection)
  is emitted immediately after the board card and before the
  `.play-secondary` Restart/How to play row, unconditionally for all
  viewports. In `src/app.css` the 650px block starts at line 3576 and its
  only `order` declaration is `.case-header .case-illustration { order: -1 }`
  (line 3836); `.play-end` there has only margin/padding (lines 3690-3693).
- Docs-only checks: `git diff` inspected (only the two corrected sentences
  plus this note); `git diff --check` run; the relative link to
  `HUMAN_TODO.md` from this directory checked; headings in the changed notes
  unchanged in structure. `npx prettier --check` was run on the changed
  notes (no local `node_modules` in this worktree, so `npx` fetched
  prettier): the UX and new notes pass, and the Timeline note reports only its
  pre-existing budget-table padding, identical at `HEAD` and untouched by
  this change. Markdown is outside the repo `format:check` globs.

## Not verified

No build, test suite or browser run: this is a wording-only change against
reviewed source, with no source, content or configuration edits. Earlier
measurements quoted in the UX note (390x844 positions) are retained from the
original handoff and were not re-measured. No physical-phone or screen-reader
check is claimed.

## Residual risk

Low: wording risk only. Other historical claims in the two notes were not
re-audited beyond the corrected sentences, and the pre-existing Prettier
table formatting in the Timeline note is left as-is to keep the diff minimal.

Owner decisions remain in [HUMAN_TODO.md](../../HUMAN_TODO.md).
