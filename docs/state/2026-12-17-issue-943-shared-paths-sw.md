# Warm shared-paths service-worker wait diagnostics

Refs #943.

## Changed

- Added `tests/origin_sw_diagnostics.py`, a dependency-free sibling module holding the
  service-worker snapshot probe, `classify_sw_snapshot` and `format_sw_snapshot`.
  The probe reports supported/controller state, href, registrations (scope and
  active/installing/waiting states), cache keys, served `sw.js` build match,
  diagnostics status, offline readiness and toast text. Classification separates
  no registration, installing/waiting/activating workers, inactive registration,
  claim gap, scope mismatch, missing shell cache and controlled pages.
- Added `wait_sw_controlled(page, label)` in `tests/browser_origin.py`: waits for
  `AlibiDiagnostics.getStatus().offlineReady === true` with the unchanged
  `SW_TIMEOUT` (45 s), prints the timing and snapshot, reloads once only when the
  snapshot is the diagnosed claim gap (active in-scope worker with a shell cache
  that missed the current document), then requires a controller with the default
  strict wait. Snapshots are printed on either failure.
- Adopted the helper in warm `scenario_shared_paths`, preserving the existing
  `service worker controls the page before controlled navigation` check and check
  count. No product code, timeout constants or assertions changed; the offline and
  update checks remain in place.
- Added `tests/test_browser_origin_sw.py` (table-driven classification, formatter
  fields, probe fields, helper ordering/adoption and timeout guards).
- Bounded the snapshot probe's \sw.js\ fetch and body read (4 s abort plus
  \Promise.race\) so a stalled origin reports \swError = diagnostic timeout\n  instead of hanging diagnostics on the success or failure path.
- Added `tests/browser-origin-sw.test.cjs` so the dependency-free Python test runs under
  the existing `npm test` glob (the cabinet CI job already provisions Python); no workflow
  file was changed.

## Verified

- `python -m py_compile tests/browser_origin.py tests/origin_sw_diagnostics.py tests/test_browser_origin_sw.py` passed.
- `python tests/test_browser_origin_sw.py` passed 6 tests.
- `node --test tests/package.test.cjs` passed 4 tests (browser-origin scenario
  declaration unchanged).
- `git diff --check` passed.

## Not verified

- Real Chromium claim-gap/reload recovery or the isolated `shared_paths` 56-check
  count was not run in this worktree.
- The full real-origin browser suite (734 checks), hosted origin and physical
  devices were not run; those remain driver/CI verification.

## Residual risk

- The classification and single-reload recovery are proven by pure unit tests and
  source-order guards, not by forcing a live activation race. If another browser
  failure shape appears, the snapshot and classification print the state and the
  strict controller wait still fails.

See [HUMAN_TODO.md](../../HUMAN_TODO.md) for owner decisions.
