# CI setup phases stay inside their budget

Starts from Alibi main `2f14090c`. Follow-up to
[2026-12-20-ci-azure-primary-mirror.md](2026-12-20-ci-azure-primary-mirror.md): while the
kernel.org mirror was slow, Chromium setup phases reported "timed out after 480s" with
`elapsed=1167.3s` and `1183.4s`. GNU `timeout` signalled only its own process group, and
`playwright install --with-deps` runs `apt-get` as root under `sudo` (Ubuntu's `use_pty` puts it
in another session), so TERM/KILL never reached it and it held the phase's output pipes.

`tools/ci-setup-phase.cjs` now owns the deadline instead of GNU `timeout`:

- the installer runs in its own session and process group (`detached`);
- every 500 ms the wrapper records descendants from `/proc` by pid and start time, so it can
  still reach processes that left the group or were orphaned, and never signals a reused pid;
- at the deadline it sends SIGTERM to the group and every recorded descendant, then SIGKILL after
  the grace period; descendants that refuse with EPERM (root under sudo) get `sudo -n kill`;
- SIGKILL follows even when the installer exits during the grace period, so descendants that
  ignored SIGTERM do not outlive the phase; the group is signalled only while a tracked member
  still belongs to it, so a reused group id is never hit;
- 2 s after SIGKILL it stops waiting for output pipes and releases the child handle, so the
  phase returns with exit 124 within budget + grace + 2 s, plus at most 2 s for each of the two
  `sudo -n kill` calls if sudo stalls;
- SIGINT/SIGTERM to the wrapper (step cancellation) kills the installer tree first.

Workflow invocations and the usage/diagnostic/redaction behaviour are unchanged.

## Evidence

- Reproducer on WSL Ubuntu (`td-ci-linux`, Node 24): `--timeout-seconds 1 --grace-seconds 1 --
  bash -c "setsid sleep 8 & wait"` took `elapsed=8.2s` before, `1.0s` after, no survivor.
- `node --test tests/ci-setup-phase.test.cjs` on that host: 7/7, three runs (and again after the
  review fixes). The two new
  escape/orphan tests fail against main's helper (4 pass, 2 fail). Windows: 7 skipped (Linux-only).
- Prettier check on both files.
- Review: fresh-context Claude reviewer (3 LOW) and Codex Astra lens (2 high, 3 medium); all
  five distinct findings fixed in one round (unref at drain, SIGKILL after an early close,
  group-id liveness, 2 s sudo bound, zombie-aware test `alive`).

## NOT verified

The `sudo -n kill` path for root descendants was not exercised locally (no host with both Node
and passwordless sudo); hosted runners have passwordless sudo, and the 2 s drain bound holds
regardless. See [HUMAN_TODO.md](../../HUMAN_TODO.md) for owner decisions.
