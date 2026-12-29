# Hints, offline receipts and leaner PR checks

The three remaining reports in [#1053](https://github.com/Chris0Jeky/Alibi/issues/1053)
have fixes on top of `66af3131`. No puzzle IDs, saved records or release settings changed.

## Player and browser checks

- On `curated-scene-13`, placing the victim at C2 used to produce a hint putting Otis at B3.
  Three people had no possible square. Hint now explains the conflict first, using the
  shortest explanation among equally conclusive results.
- An empty four by four Sun and Moon board took 96 trial checks. It now takes 32, one per
  square and symbol. Only Sudoku, Futoshiki and number trails need wider choices.
- Offline Castle receipt review still requires one receipt request and a matching response
  from the service worker. The current deferred puzzle script can load once on either side.
  Replaying the request list failed both orders before and passed both after. Missing and
  duplicate receipts, other URLs, duplicate deferred loads and a response outside the
  worker still failed.

From the repository root, `node --test tests/hint-scenes.test.cjs` and
`node --test tests/hint-ahead.test.cjs` passed 19 tests after the regressions failed on
the earlier logic. `npm run build:web` at `84c030ff` produced `b34465914184` with 620 puzzles.
Against that build on loopback, `python tests/browser_castle_case.py` passed 34 checks at
320 and 1280 pixels, and `python tests/browser_hint_steps.py` passed in four simulated
windows in headless Chromium. No physical phone or deployment was tested.

## CI

Interlock runs `npm run verify` on the PR head. Afterlight, Lattice and numbered imports
build the web app on the same commit and run their own browser checks. Each builds its
own files. There is no artifact transfer. A manual run still verifies in full. The
required `verify` check on the proposed merge stays separate. Check both results before
merging. When adding a path to a specialist, cover it in Interlock too.

The three browser jobs now select their own tests and shared helpers. Castle runs for
matching PRs and main pushes. Dated Markdown handoffs under `docs/state/` qualify for
the existing link and diff checks. Code or JSON alongside a handoff still selects full CI.

`node --test tests/ci-scope.test.cjs tests/interlock-build-reuse.test.cjs` passed 25 tests.
All five changed workflow files parsed and their 33 shell steps passed Bash syntax checks.
Hosted results belong to the PR. No runner time saving was measured locally.
[Owner decisions](../../HUMAN_TODO.md) are unchanged.
