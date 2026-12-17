# Issue #976: name Timeline Desk in combined-backup guidance

Refs #976. Prepared on `codex/issue-976-backup-copy-20261217` from `origin/main` `02bd42c7`, refreshed onto `e309ed18`.

## Changed

- `src/app.js`: the Settings & saves combined-backup paragraph now reads "Eclipse Lab and
  Timeline Desk have their own backups and feedback exports." instead of naming only Eclipse
  Lab. It states both excluded activities beside the combined export; the existing separate
  lab backup controls remain unchanged.
- `assets-source/library/catalogue.json`: regenerated `src/app.js` byte/hash receipts.
- `tests/backup-guidance.test.cjs`: new dependency-free source regression asserting the new
  guidance, the absence of the old omitted-Timeline wording, and that both labs still expose
  their own backup entry points.
- `docs/state/2026-12-17-issue-976-backup-copy.md`: this handoff.

## Verified

- `node --test tests/backup-guidance.test.cjs` — 2 passed.
- `node --test tests/asset-catalogue.test.cjs tests/backup-guidance.test.cjs tests/budget.test.cjs`
  — 21 passed after `npm run build:web` and catalogue regeneration on the refreshed tree
  (build `e2f5811adeeb`); startup JS 135,655 gzip vs the strict `< 135,680` ceiling (24 bytes
  strict headroom); initial code+content 207,358 vs 225,280.
- Prettier and `git diff --check`.

## Not verified

- Hosted CI, browser rendering at phone/desktop widths and physical-device checks were not run
  locally for this copy-only change.

## Residual risk

- Startup JS gzip headroom is tight (+11 gzip bytes over refreshed main); the wording fits
  the existing ceiling without changing any limit. Pending #939 adds about 10 bytes on main,
  which still fits with roughly 14 strict bytes left, so integration must re-measure and
  preserve the ceiling. Owner decisions remain in [HUMAN_TODO.md](../../HUMAN_TODO.md).
