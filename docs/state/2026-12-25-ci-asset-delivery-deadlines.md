# Optional artwork: truthful offline-cache and cancellation tests

## What changed

This is a Node test-harness change only. The existing simulated cache kept a live Fetch Response and re-cloned its stream on each lookup. Repeated readers of the same slot could therefore interact with previously branched streams rather than an independent stored body. The cache double now consumes the supplied response once on put and returns a fresh body, status and headers on every match.

The race still has 32 independent tabs writing concurrently followed by 32 **sequential** offline reads. Instead of waiting an arbitrary 30 ms and accepting any number of misses above 23, it waits for every write and identifies the real last writer of each slot. Every survivor must get its own bytes, every displaced tab must get null, and no tab may refetch offline.

The previous 120 ms validation delay never crossed the actual 4,000 ms deadline; immediate route cancellation could also happen before fetch began. The replacements hold validation in flight, tick a virtual clock to 3,999 and 4,000 ms, exercise each hung fallback separately, and wait for a live fetch before cancelling its route.

## Local evidence

Base: main at `5203bb4a2dfaeff60b40712ebe4d90c07d919fab`. Node 24.24.0; three full test-file runs per revision, same VM, no network. Values are TAP durations; not a hosted-workflow or billing estimate.

| Metric | Before | After |
| --- | ---: | ---: |
| Full asset-delivery suite, median | 15,692 ms | 234 ms |
| Three-run range | 15,622–15,699 ms | 207–241 ms |
| 32-tab race, median | 15,117 ms | 42 ms |
| Race coverage | 32 writes / 32 serial reads | 32 writes / 32 serial reads |
| Cases passing | 15/15 | 17/17 |

Four disposable control edits independently discarded cache hits, shifted the request deadline by one millisecond, accepted data verified after cancellation, or disconnected route cancellation from an in-flight fetch. The relevant old case passed each edit; the corresponding new case failed each. No control edit is included in the patch.

Reproduce: `node --test --test-concurrency=1 --test-reporter=tap tests/asset-delivery.test.cjs`. This harness does not measure real browser cache performance; the browser/offline checks remain separate. No runtime, payload, workflow, package or deployment change.
