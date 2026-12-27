# Candidate: bounded-memory release packaging

The static builder used to retain every uncompressed member, every deflated member and then a concatenation of the full archive. It also walked the output directory twice more to count files and bytes. The candidate reads and deflates one member at a time, keeps only the central-directory records between members, and uses the count and raw-byte total from the bytes actually packaged. No cross-build cache, reused attestations, changed compression setting or reduced gate. Names, sort order, CRC, fixed metadata and DEFLATE level 9 are unchanged.

An ordinary read/write error leaves an existing archive intact: write within a unique sibling staging directory, close the descriptor, then publish by same-filesystem rename. This is not crash durability: a killed process may leave a staging directory (ignored by Git since the review below), and one exceptionally large individual file still requires its input and compressed buffers. Native CRC is used if available; earlier supported Node 22 versions retain the table implementation.

## Paired release-packing evidence

**Base:** `491604fcb0e2784ad19abf1be23a8d1456c27f8e`. Linux, Node 24.24.0. The input was the same immutable `dist/` built from a clean checkout of that base: **324 files, 34,091,936 uncompressed bytes**. Each sample starts a fresh Node process; old and new alternate in order B–C, C–B, B–C, C–B, B–C. Data were already local. Sampling starts before directory traversal; file hashing to compare the results happens after timing and RSS capture. Peak RSS is the Node process high-water mark, not just JavaScript heap allocation.

| Packing step only; median of five | Base | Candidate | Change |
| --- | ---: | ---: | ---: |
| Peak resident memory | 175,048 KiB | 111,748 KiB | −36.2% |
| Wall time | 1,285 ms | 1,101 ms | −14.3% |
| Process CPU time | 1,264 ms | 1,093 ms | −13.5% |
| Output length | 30,736,677 bytes | 30,736,677 bytes | identical |

All ten outputs matched the clean base's real build artifact byte-for-byte by SHA-256: `5f936da7a11de4b907e195d83541bf24dc09629076c8727820cfce1511b23ab7`. Independent Python ZIP decoding checked every member against its source bytes, not just the headers. Individual wall-time ranges were 1,174–1,815 ms and 921–1,347 ms; these are local observations, not end-to-end CI speed or hosted billing claims.

## Reproduce

From a **clean checkout of this candidate**, with a separate sibling directory available for the base:

```sh
git worktree add --detach ../alibi-pack-before 491604fcb0e2784ad19abf1be23a8d1456c27f8e
(cd ../alibi-pack-before && npm ci && npm run build)
npm ci
node --test tests/improve-build.test.cjs
for src in ../alibi-pack-before . . ../alibi-pack-before ../alibi-pack-before . . ../alibi-pack-before ../alibi-pack-before .; do
  node tools/bench-build-archive.cjs "$src" ../alibi-pack-before/dist
done
npm run verify
```

Use one fixed input directory for the pack-only parity test: independent builds at different source commits legitimately embed different identities. The benchmark removes its temporary archive after emitting one JSON line. No binary artifacts belong on the branch.

## Validation and remaining gates

- 18/18 targeted build/ZIP/redirect tests passed. Four new cases cover a one-shot iterator, actual uncompressed UTF-8 byte counts, CRC parity on the fallback, cleanup and preservation of existing output on read/write faults. On the old writer the iterator incorrectly encoded zero members instead of three.
- Whole-project local `npm run verify` passed on the committed candidate source before adding this note: repo-wide formatting, web and Android browser-preview builds, artifact identity preflight, **2,779/2,779 Node tests** (zero failed or skipped), plus **581,856** Quiet Wing engine assertions and **123** storage/adapter assertions. Independent ZIP decoding also compared all **324** files of the candidate's own freshly produced archive with the files in its own `dist/` and reconciled both counts to its build receipt.
- No browser/UI, physical handset, Windows filesystem, physical power-loss, hosted runner, deployment or release validation is claimed. Review normal project gates and existing [owner decisions](../../HUMAN_TODO.md) before adoption. Nothing here changes workflow triggers, permissions or application behavior.

## Review on 27 December

Merged onto main `d50f1de9` together with the [bounded payload check](2026-12-27-bounded-payload-verification.md)
and the [stable names for the malformed-reply tests](2026-12-26-issue-1021-stable-workshop-test-names.md).
Measured again on another Linux machine with Node 22.24.0, new processes in alternating order:

| Median | main | combined |
| --- | ---: | ---: |
| Packing `dist/`, peak memory (5 pairs) | 170,624 KiB | 88,464 KiB |
| Packing `dist/`, time | 1,019 ms | 816 ms |
| Payload digest of `dist/`, peak memory (7 pairs) | 85,188 KiB | 52,424 KiB |
| Payload digest of `dist/`, time | 51 ms | 36 ms |
| Whole web build, peak memory (3 pairs) | 269,144 KiB | 218,836 KiB |
| Whole web build, time | 18.5 s | 17.8 s |

Archive and digest were the same bytes on both sides.

A review of the change found one weak spot, now closed: a folder that could not be cleaned up made
a finished build fail and hid the first error. Clean-up is now best effort. A virus scanner on
Windows can hold a fresh file for a moment, so the final rename is tried again for up to a second.
Neither was tried on Windows.
