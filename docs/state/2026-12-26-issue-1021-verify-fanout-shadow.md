# Would sharing the specialist verification pass pay for itself?

**Decision:** take this offline experiment to a manually authorized, non-required hosted shadow only after a reviewer agrees on output normalization. Do not retire or skip a required job. The shared pass looks worth testing; this patch does not implement it in CI.

**Evidence source:** main `433605be3b9ab1344b1ef2966b24d0d0f35ad530`, tree `3f11d1f0dd4e7b410534d83e5b9de8ae1b8338e4`. Code and read-only experiments only; no workflow edits, deployment, credential or app change. Related: [#1021](https://github.com/Chris0Jeky/Alibi/issues/1021). The previously proposed Interlock-only rebuild reuse in [#1020](https://github.com/Chris0Jeky/Alibi/pull/1020) is a different step: don't add these estimates.

## Selection: real inputs, modeled jobs

Seven workflow files execute `npm run verify`. We read the actual positive PR path globs, pin the seven complete definitions, and refuse any unreviewed definition/new workflow rather than modeling it as a skip. Only four are candidates: Afterlight, Interlock, Lattice **and Numbered Game Import**. Escape rehearsal, practice-deferred, reducer guards and all other CI remain unchanged.

| Input | Results |
| --- | --- |
| [PR #1001](https://github.com/Chris0Jeky/Alibi/pull/1001), four real changed paths | Replay selects the same four observed families; no other verify workflow matched. |
| Most recent 32 first-parent main deltas, replayed against these seven current definitions | 31 selected four shareable families; 1 selected none. All 32 modeled. 124 → 31 hypothetical full verify invocations; no change to the 124 separate family checks. |
| Each of seven workflows' own YAML file as the only change | Exactly its own family selected in each case. Escape/practice/reducer still never share the preparation here. |

[Every delta and its selected families](verify-fanout-1021/history.json). A first-parent merge diff is not necessarily the set of paths GitHub used for its original PR; this is workload replay, not proof of 93 redundant hosted invocations. No forecasts about future changes. Supply both sides of renames, decline incomplete or >300-path fixtures, and don't use this helper to suppress jobs. It approximates only the pinned path grammar on ordinary PR file lists, not all events, GitHub diff limits or branch protection.

## Cost: count transport as well as preparation

The same historical PR head (`b553ed2da6df743ef5a94480ffa0d8d9fd7a9523`) produced these four full verification segments, each with the same 2,761-test inventory:

| Interlock | Afterlight | Lattice | Numbered Game Import | Aggregate |
| ---: | ---: | ---: | ---: | ---: |
| [243.5 s](https://github.com/Chris0Jeky/Alibi/actions/runs/51087317617/job/157748062645) | [266.7 s](https://github.com/Chris0Jeky/Alibi/actions/runs/51087317659/job/157748049005) | [368.3 s](https://github.com/Chris0Jeky/Alibi/actions/runs/51087317768/job/157748059102) | [353.1 s](https://github.com/Chris0Jeky/Alibi/actions/runs/51087317784/job/157748028275) | **1,231.6 runner-seconds (20.53 runner-minutes)** |

[Local measurement, different head](verify-fanout-1021/transport.json): a clean current-main build yielded 649 files, 104,851,812 uncompressed bytes and a 94,555,254-byte gzip archive of the same five roots as the cabinet workflow. Pack + digest took 4.90 s. Four separate fresh exact-head worktrees copied, checked, extracted and validated every byte and passed the repository's own `tools/check-test-build.cjs`: 2.33, 3.22, 2.47 and 3.00 s. **15.91 s summed local work**, 8.12 s theoretical perfectly parallel local path, not a measured parallel or network run. Same-machine temporary storage, shared filesystem/page cache, undedicated VM, one sample, preinstalled Node 24 rather than hosted Node 22. Source checkout time excluded on both sides. Gzip metadata may differ on another invocation; the content manifest captures exact file paths/sizes/digests.

One upload + four downloads = **472,776,270 bytes** before transport framing. [Illustrative 100 Mb/s case](verify-fanout-1021/scenario.json): 37.82 aggregate transfer-seconds, **not** measured Actions throughput. If future shared verification fell within the four old observations and local costs transferred, the room for *all other* costs would be 810–934 aggregate seconds at that assumed bandwidth. The conservative component-only break-even is ~4.46 Mb/s before setup/queue/contention. Revisit if artifact sizes, fees, concurrent runner bandwidth or workloads change. The preparation barrier can *increase* wall-clock time even when the aggregate shrinks. No measured hosted speedup or billing/credit savings.

## Evidence contract and remaining gate

In one future manually invoked DAG, the trusted orchestrator should choose the expected **PR head**, base, tree, repo, run ID and attempt before starting work. The standard cabinet workflow checks out a PR merge SHA; its artifact is **not interchangeable**. Keep all compatible environment pins (OS, Node, dependencies, ffmpeg, scripts) and keep the suite complete. Only consume the preparation artifact ID/digest directly emitted by a successful dependency in the **same run and attempt**; never accept an arbitrary URL, cross-workflow cache or contributor-supplied self-certification. Audit checkout/verify ordering and restore safely into disposable clean checkouts. The experiment packages only locally created files; it does not implement a remote artifact receiver.

Within this model every selected family needs its own source checks, plus each distinct browser run. Interlock also has its selection tests and independent web rebuild. The Numbered Game Import family requires both importer **and backup-worker** runs. A final completion witness for every selected family and the outer run is also mandatory. Missing, duplicate, neutral, failed, canceled, timed-out and foreign evidence are differentiable from success; unmapped families stay on their old jobs. The model compares each family/step's positive count and normalized output hash with an independently supplied legacy control, including *each* original full-verify control. These fixture fields are not authenticated credentials. Reviewer must define how to strip known volatile fields without erasing failures; authenticate a future real DAG with `needs` and exact same-attempt receipts, not JSON passed by an untrusted job. No modeled result should report a green GitHub check.

Before adoption, run the historical + shared topologies on comparable later PRs (broad changes, one family, no family, rename, failed prepare/consumer, cancel, rerun), with independent browser outputs, counts and failures compared. Measure p50/p95 wall time and summed billed/job seconds, including fresh provisioning, artifact waiting, storage and transfer. Start in shadow, require no false greens and no coverage loss, and roll back to always-independent jobs if any evidence conflicts. No new owner decision has been made in [HUMAN_TODO](../../HUMAN_TODO.md).

## Reproduce on disposable source

From the Alibi root, Python 3.12+:

```sh
python tools/experiments/verify_fanout/test_shadow.py -v
python tools/experiments/verify_fanout/shadow.py --pr1001
python tools/experiments/verify_fanout/shadow.py tests/browser_practice_deferred.py
python tools/experiments/verify_fanout/history.py 433605be3b9ab1344b1ef2966b24d0d0f35ad530 --limit 32
```

For byte/transport measurements, use a **separate clean checkout** of the base with at least 33 first-parent commits for the history replay. Use the repository's normal `npm ci` and `npm run verify` there. A dirty tree is deliberately rejected by the Android build; never suppress that check.

```sh
python tools/experiments/verify_fanout/transport.py /path/to/clean/built/Alibi > /tmp/alibi-transport.json
python tools/experiments/verify_fanout/cost.py /tmp/alibi-transport.json --mbps 100
```

The normalized receipt adapter is `python tools/experiments/verify_fanout/admission.py receipts.json`. For the complete offline input schema, see `test_end_to_end_offline_receipt_shape` in `test_shadow.py`. It passes a four-family synthetic positive control and rejects cancelled runs and unsuccessful/foreign controls. Sixteen targeted test methods passed. Actual specialist browser suites and comparisons on matched legacy vs shared DAGs were not executed; this environment lacked the pinned Chromium binary (the optional Playwright download returned HTTP 403). The real byte/identity checks above did run, and are separate from synthetic fixture admissions.

The transport benchmark requires Git, Node, GNU tar, and scratch space for the compressed build and one disposable checkout/restore at a time. It contacts no external host. Real family browser comparisons and hosted scheduling, quotas and deployment are outside the experiment.
