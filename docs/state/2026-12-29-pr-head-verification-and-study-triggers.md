# Keep one full verification of the pull request head

On [#1060](https://github.com/Chris0Jeky/Alibi/pull/1060),
[Interlock](https://github.com/Chris0Jeky/Alibi/actions/runs/52619722646/job/162830850718),
Practice and read-only storage each passed 2,858 Node tests at `e8527d88`.
Interlock now owns that full run for seven specialist workflows. Check Interlock
and the separate required verification of the proposed merge before merging.

- Practice and read-only storage build the web app for their browser checks.
  Storage still tests its source behavior and produces formatting diagnostics.
- Reducer guards run their focused tests with Node alone. Escape rehearsal keeps
  its source, formatting and browser checks on the standalone rehearsal page.
  Both record the checked-out commit. Manual runs retain full verification.
- Afterlight, Lattice, Night and Vault skip isolated changes in the House, Block
  Cabinet, Eclipse, Timeline and four Castle player files. Shared source changes,
  including Castle inputs to the validation worker, still run the study checks.
  A shared change alongside a room edit still selects the relevant jobs.
- Castle now checks room sources, revision pins, authoring and save rules, the
  session and state engines and the codec used to deliver the rooms. The filters
  match on pull requests and main pushes. Standalone preview edits still use the
  rehearsal workflow. This covers the gap in [#942](https://github.com/Chris0Jeky/Alibi/issues/942).

## Evidence

`node --test tests/interlock-build-reuse.test.cjs tests/scene-reducer-guards.test.cjs`
passed 18 tests without an install. The Castle regression failed on the old filters,
then all six workflow tests passed. All ten edited workflows parsed with duplicate
keys rejected. All 74 shell steps passed Bash syntax checks after substituting a
sample commit for the existing inline GitHub expression. No specialist input lacked
a matching Interlock trigger across the 2,541 tracked paths at `ea6d4469` or the
2,542 at `8b50bb04`. The extra path is the handoff for #1060.

I replayed the first-parent diffs of the 100 most recent merges through `ea6d4469`
against both sets of PR path rules. Among the five jobs that ran a full suite,
the count fell from 191 to 91 across 43 affected merges. The four study workflows
selected 240 jobs, down from 274 across nine affected merges. Castle selected 46
instead of 45. The extra run was [#964](https://github.com/Chris0Jeky/Alibi/pull/964),
which changed hints in three rooms. For the seven paths
in #1060 the rules select 12 workflows instead of 16 and one full PR head suite
instead of three. These are simulated selections. They do not measure runner time
or reproduce event delivery.

On [#1061](https://github.com/Chris0Jeky/Alibi/pull/1061), Practice and read-only
storage each took 106 seconds, compared with 255 seconds each on #1060. The two
jobs on #1061 reported the same web payload digest. These are observations from
two PRs with different commits and runners.

No new artifact transfer, permissions, game code, save changes or deployment.
[Owner decisions](../../HUMAN_TODO.md) are unchanged.
