# Bump glob from 14.0.4 to 14.0.7

Dependabot npm_and_yarn group update on
`dependabot/npm_and_yarn/npm_and_yarn-d50848f8cb`, refreshed onto `origin/main`
`687e5a03`.

## Changed

- `package-lock.json` updates only the `node_modules/glob` entry from 14.0.4 to 14.0.7 (version,
  resolved tarball URL and integrity). No `package.json` range changed.
- This includes the 14.0.6 security fix for `ignore` patterns lacking the `braceExpandMax` limit
  (`GHSA-qxr8-q827-836c`) and the 14.0.7 signal-walker retention fix.
- `glob` remains a transitive dev-only dependency through `@capacitor/cli` -> `rimraf`.

## Verified

- `npm.cmd ci` exited 0 and `npm.cmd ls glob` reports `glob@14.0.7` under `rimraf@6.1.4`.
- `npm.cmd run format:check` passed and `git diff --check` passed.
- Clean `npm.cmd run build:web` and `npm.cmd run build:android` runs reported `sourceDirty: false`,
  startup JavaScript gzip about 135.6 KB, comfortably under the strict 135,680-byte ceiling,
  and an Android upload zip of about 30.66 MB; both exited 0. The full Node suite and hosted
  browser suites run in CI.

## Not verified

- Hosted CI exact-head Android build, full Node suites and browser suites (not run locally).
- No runtime, browser, Android or deployment behavior was exercised beyond the dependency install
  and web build.

## Residual risk

- Low: dev-only tooling patch update within `glob` 14.x; the only runtime code path is build and
  asset tooling.
