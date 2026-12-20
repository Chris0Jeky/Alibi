# Azure archive as primary CI Ubuntu mirror

Starts from Alibi main `9443de04`. Since 2026-12-19 every APT setup phase on main and on #991
ended with exit 124: `mirrors.edge.kernel.org`, the priority-1 mirror from
[2026-11-11-ci-signed-mirror-fallback.md](2026-11-11-ci-signed-mirror-fallback.md), served the
Noble indexes at 31–46 kB/s (36.9 MB in 13–20 min) where the 2026-12-18 control run fetched the
same 36.9 MB at 3.5–5.6 MB/s. A slow mirror never errors, so the 15 s timeout and the priority
fallback to Funet never fired.

`tools/ci-ubuntu-sources.sh` now lists the runner's in-region `azure.archive.ubuntu.com` first,
then kernel.org and Funet as fallbacks. APT still verifies the signed indexes against the Ubuntu
archive keyring, so plain HTTP to the Azure mirror is not an integrity change; it does admit an
in-path replay of older signed indexes (no `Valid-Until`), as the stock runner configuration
already does. No workflow changed.

## Evidence

- Failing: [main run 50425079159](https://github.com/Chris0Jeky/Alibi/actions/runs/50425079159),
  [#991 run 50674583855](https://github.com/Chris0Jeky/Alibi/actions/runs/50674583855).
- Control: [main run 50357987248](https://github.com/Chris0Jeky/Alibi/actions/runs/50357987248)
  (audio phase 26.5 s, Chromium phases 22–42 s, same mirror config).
- Local: `bash -n tools/ci-ubuntu-sources.sh`; `tests/test_ci_ubuntu_sources.py` 4/4 with Git Bash.
- Hosted: the PR's own cabinet and origin browser jobs are the proving run.

## Residual

A future slow (not failing) Azure archive would stall the same way; APT has no low-speed abort.
The setup watchdog also overran its 480 s budget (elapsed up to 1183 s) because `sudo apt-get`
under Playwright outlives the TERM/KILL of the non-root `timeout` process group; tracked
separately. See [HUMAN_TODO.md](../../HUMAN_TODO.md) for owner decisions.
