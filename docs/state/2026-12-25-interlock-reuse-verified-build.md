# Interlock controls: reuse the verified web origin

## Changed

At 5203bb4a2dfaeff60b40712ebe4d90c07d919fab, the exact-head Interlock controls workflow ran the full `npm run verify`, which executes `build:android`. That builder explicitly makes the web build first, and `npm test` checks both payload identities before suites. After the full gate and Python selection tests, Interlock ran `npm run build:web` again on the same checkout.

Replace only the later redundant build with the existing `node tools/check-test-build.cjs` guard, after selection tests and browser installation, before serving `dist`. It fails closed if the source is dirty or differs from its build receipt, either artifact or receipt is missing/mismatched, or either payload digest changes. No changes to path filters, event triggers, checked-out SHA, Node test inventory, Android payload/size verification, Python selection tests, browser installation, all Interlock studies, or uploaded evidence. We do not borrow an artifact from another run or from the synthetic merge instead of the required exact head.

## Evidence

Read-only inspection of three successful hosted Interlock jobs on source PRs shows the time in the *extra* build command (timestamp of `> node tools/build.cjs` to emitted `uploadZipBytes`):

| PR | Workflow run / job | Seconds |
|---|---|---:|
| #993 | 50691558249 / 156419792540 | 28.418 |
| #996 | 50861824908 / 156985600451 | 19.815 |
| #1001 | 51087317617 / 157748062645 | 23.130 |

Median 23.13 s. On the cloud VM, a separately locally verified current clean web/Android payload passed the same digest/receipt preflight in .330 s wall (.172 user/.155 system). This comparison is descriptive across machines, not an estimate of realized GitHub savings; the only proposed change is removing one unnecessary build invocation.

`node --test tests/interlock-build-reuse.test.cjs tests/test-build-preflight.test.cjs`: 10/10 local tests pass. The new workflow contract first failed on unchanged workflow (missing pre-serve preflight and extra build), then passed. Existing guard tests reject missing, modified, stale, uncommitted, mismatched and malformed payloads, and confirm valid receipts pass without modifying files. Source integrity and unchanged full verification, selection, Chromium setup and actual browser commands are pinned in the new contract. No hosted job was dispatched.

## Not verified / residual risk

The edited workflow has not run on GitHub-hosted Ubuntu, and this workflow-only isolated change did not re-play the full 60-puzzle browser journey locally. Required main verification remains untouched; the first hosted exact-head run must pass the existing full verification, new preflight, selection and browser steps with matching artifacts. If any intermediate test changes emitted bytes, fail rather than rebuilding over that evidence. No output was deployed and no physical-device evidence is claimed. Existing owner decisions in `HUMAN_TODO.md` and the separate Playwright setup experiment (#944) remain unchanged.

## Larger follow-up (not part of this patch)

Three broad-path workflows (Afterlight, Lattice, Interlock) each independently ran the same full 2,761-test verify command on #1001's exact head before distinct browser journeys. Successful verify command durations were approximately 267, 368 and 244 seconds. Investigate a *non-required shadow* exact-head preparation/verification stage shared by three distinct specialist jobs with immutable run-attempt/source/payload-bound artifacts and the same per-suite evidence. Do not remove or rename required checks, change gate scope, use untrusted cross-run artifacts, or substitute synthetic-merge evidence for exact-head. Only compare time and parity after the shadow duplicates all currently required checks. No such consolidation is proposed here.
