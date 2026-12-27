# Bound runtime payload verification memory

Alibi’s web and Android build/pre-test checks now read assets in 64 KiB windows rather than allocating the entire file before hashing it. This is an I/O change only: the SHA-256 algorithm, sorted path ordering, normalized names, NUL framing, identity exclusion, symlink checks, and failure semantics are unchanged. Each descriptor closes in a finally block even after a short read or I/O error.

| Local fixture | Elapsed before → after | Process peak RSS before → after |
|---|---:|---:|
| built | 216.2 → 107.7 ms | 75.6 → 43.5 MiB |
| 64MiB | 192.9 → 101.0 ms | 101.8 → 38.3 MiB |

Linux, Node 24.24.0, seven new processes per version, alternating order, same input files. `built` is Alibi's local emitted runtime graph and `64MiB` is one synthetic zero-filled asset. Hashes matched for every paired run. A six-byte single-file control, 5 processes x 200 digests each: 0.273 → 0.443 ms/digest. These are local isolated digest measurements, not whole-build, hosted-CI or physical-device improvements. The new version allocates one fixed 64 KiB scratch buffer even for a tiny graph.

Reproduce: use a clean build of each candidate, run `npm run verify` and `node --test tests/platform-payload-window.test.cjs`. For component timing, call `require('./tools/platform-identity.cjs').payloadDigest(path)` in a fresh Node process; time with `process.hrtime.bigint()` and take `process.resourceUsage().maxRSS` in KiB. Use the same emitted bytes on both revisions. The focused regression compares against an independent canonical transcript, caps read-buffer size, injects short reads, and requires descriptor cleanup on failure. Existing HUMAN_TODO.md Android/TalkBack/offline acceptance is still pending; no hosted run, promotion or deployment was performed.
