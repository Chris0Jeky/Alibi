# Castle practice: retain unique catalogue validation and eliminate repeated fixture solving

## Scope

Five cases in `tests/castle-practice.test.cjs` use the same current official catalogue as a fixture for practice/UI semantics (stable starter mappings, exact completion identity, room detail, unavailable reads, deferred-definition recovery). Each separately called `load(process.cwd())`, whose default `checkUnique=true` performs deterministic full 612-puzzle validation. There is no change of catalogue inputs between those calls.

Cache one fully validated catalogue in the test-file process (explicit `load(process.cwd(), true)`), then call `structuredClone` for every consumer. The source catalogue is not exposed directly to any test or adapter. Add a fixture isolation regression that mutates a nested puzzle object and the puzzle array in one copy, asserts no effect in another copy, and reads a fresh third copy. No existing assertions, cases, solver or uniqueness checks of the official-catalogue suite, production game code, published definitions, build validation, CI or package dependencies have been removed or changed. The cache is scoped only to this constant-data test fixture; no disk or cross-run caching.

## Evidence

Read-only timing from successful hosted #1001 Interlock run 51087317617 / job 157748062645: the 5 fixture-consuming tests took 20.682, 20.456, 20.807, 19.494 and 19.969 seconds, totaling 101.409 seconds in that run.

A concurrent but clean-source full verification of the separate Eclipse fix (same Castle practice file unmodified) on the cloud VM logged 54.235, 49.459, 60.762, 58.467 and 58.734 seconds, totaling 281.657 seconds for these five cases. On the same VM, in a separate worktree of exact main 5203bb4a with the pinned dependencies installed, `node --test tests/castle-practice.test.cjs` passed **7/7** (all 6 earlier tests plus isolation regression), wall 51.630 s, user 52.092 s, system .452 s. The isolation regression includes the one full validation load and took 51.362 s; each subsequent existing test completed in 2–20 ms. The observed local file-level reduction is about 230 seconds versus the five original full-verify case durations; runner load/concurrency differed, so this is not a controlled benchmark or a guarantee of that saving on GitHub. Four deterministic full-catalogue validations per execution of this test file are removed. Full catalogue validity is still a prerequisite to the fixture, and the existing full source/build catalogue validation and dedicated catalogue tests remain.

An initial optimized test run in the fresh worktree lacked the pinned esbuild dependency for the existing deferred-listing test. After `npm ci --ignore-scripts`, the complete rerun above passed. The initial environment failure is not counted as a passing suite.

## NOT verified / residual risk

This isolated test-only proposal has not rerun the entire `npm run verify` on this changed head or any hosted workflow. Targeted 7/7, unchanged assertions, formatting and the earlier full gate on the related but separate code checkout are distinct evidence. The existing required CI remains the integration gate. No hosted workflow dispatched or review requested; no physical phone/production/deployment change. Owner decisions in `HUMAN_TODO.md` remain unchanged.
