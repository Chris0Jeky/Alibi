# Run Castle smoke when escape-room inputs change

Refs #942. Prepared in `codex/issue-942-castle-paths-20261217` from `b09584f5` and
refreshed onto `origin/main` `687e5a03`.

## Changed

- Added `content/escape-rooms/**`, `content/escape-room-pins.json`, `tools/escape-*.cjs` and
  `tools/escape-ui/**` to both the `push.paths` and `pull_request.paths` filters in
  `.github/workflows/castle.yml`. Castle imports room JSON in `src/castle/escape-player.mjs`, runs
  `tools/escape-session.cjs` (which requires `tools/escape-state.cjs`) from
  `src/castle/escape-room.mjs`, and its Node and browser smoke read `content/escape-rooms/**`. The
  `content/escape-room-pins.json` filter also covers the durable Escape save pins introduced by
  merged PR #966.
- Added `tests/castle-workflow.test.cjs`, which parses both path filter lists, classifies
  representative escape-room files as triggering, checks an unrelated file does not match, and
  asserts the Castle workflow still invokes `node --test tests/castle*.test.mjs` and
  `python tests/browser_castle_escape.py`.

## Verified

- `node --test tests/castle-workflow.test.cjs`: 3 passed.
- Red on the previous workflow (`git checkout HEAD -- .github/workflows/castle.yml`, then restored):
  2 path-classification tests failed with
  `content/escape-rooms/example.json must trigger the Castle workflow on push/pull_request`;
  the smoke-retention test passed.
- `npx prettier --check .github/workflows/castle.yml`: passed.
- `npx prettier --check "src/**/*.{js,mjs,css,html}" "tools/**/*.cjs" "tests/**/*.cjs" "optional-online/*.mjs" "tests/**/*.mjs" package.json`:
  passed (the `npm.cmd run format:check` wrapper did not resolve `prettier` on this Windows shell).
- `git diff --check`: passed.
- Refreshed onto `origin/main` `687e5a03`: `node --test tests/castle-workflow.test.cjs` passed
  3 tests again; the workflow, test and handoff diff is unchanged.

## Not verified

- The Castle Node suite and browser smoke were not run locally; CI runs them on Ubuntu. Hosted
  path classification on GitHub Actions has not been observed.

## Residual risk

- `.github/workflows/castle.yml` is a protected workflow file, so escalated review and exact-head
  hosted checks remain pending; the driver owns those gates. Path filters are positive-only and no
  change was made to other workflows. `docs/escape-rooms/anthology-review.json` and escape-only test
  files remain covered by the escape rehearsal workflow rather than Castle.

Owner decisions remain in [HUMAN_TODO.md](../../HUMAN_TODO.md).
