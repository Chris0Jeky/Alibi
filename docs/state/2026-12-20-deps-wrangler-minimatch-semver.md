# Wrangler 4.176.0 and in-range minimatch/semver/ws refresh

Starts from Alibi main `2f14090c`. `npm audit` on main reported 6 advisories (5 high, 1
moderate). This change fixes all except `tar`:

- `wrangler` 4.146.0 → 4.176.0 (devDependency, exact pin, non-major): clears the high
  `wrangler`/`miniflare`/`ws` chain (`ws` 8.23.1, GHSA-37g9-w4hg-h9qr).
- `minimatch` 11.0.5 → 11.0.19 and `semver` → 7.8.6 within their existing ranges (lockfile only):
  clears GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4, GHSA-hqmv-qgp3-jx75 and GHSA-rfgr-cjwv-66j6.

- The root `undici` override (7.30.1, for Dependabot alert 67, range 7.18.0�7.30.0) is removed:
  Wrangler 4.176.0 and its Miniflare pin `undici` 8.13.1 exactly, which the override forced back
  a major version. 8.13.1 is outside the alert's range and `npm audit` does not flag it.

`tar` 7.5.22 stays: its advisories are fixed only in tar 8, reached through `@capacitor/cli`.
That is the Capacitor upgrade track (Dependabot #987, issue #990), not this change.

## Evidence

- `npm audit` after the change: only `tar` remains.
- Local `wrangler dev --local --config optional-online/wrangler.jsonc` on undici 8.13.1:
  `/api/health` ok, and `tests/browser_rooms.py` passes (the CI rooms step, run by hand).
- `npm run verify` (format, Android build, full Node suites) and `npm run cloudflare:check`
  (Wrangler 4.176.0 dry-run deploy: 325 asset files read, exit 0) on Windows, Node 24.

## Review

Fresh-context dependency review found the undici override downgrade (MEDIUM), fixed here.
An `android-native` failure on the first head was a 10 s Gradle distribution download timeout
from services.gradle.org before any build step; re-run.

## NOT verified

A real Cloudflare deploy with the new Wrangler (owner-run lane). See
[HUMAN_TODO.md](../../HUMAN_TODO.md) for owner decisions.
