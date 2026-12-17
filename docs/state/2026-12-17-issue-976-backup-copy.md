# Issue #976: name Timeline Desk in combined-backup guidance

Refs #976. Prepared on `codex/issue-976-backup-copy-20261217` from `origin/main` `02bd42c7`.

## Changed

- `src/app.js`: the Settings & saves combined-backup paragraph now reads "Eclipse Lab and
  Timeline Desk have their own backups and feedback exports." instead of naming only Eclipse
  Lab. It states both excluded activities beside the combined export; the existing separate
  lab backup controls remain unchanged.
- `tests/backup-guidance.test.cjs`: new dependency-free source regression asserting the new
  guidance, the absence of the old omitted-Timeline wording, and that both labs still expose
  their own backup entry points.
- `docs/state/2026-12-17-issue-976-backup-copy.md`: this handoff.

## Verified

- `node --test tests/backup-guidance.test.cjs` — 2 passed.
- `node --test tests/budget.test.cjs` — 17 passed after `npm run build:web` (build
  `a808417fbcf2`); startup JS 135,648 gzip vs the unchanged 135,680 ceiling (32 bytes
  headroom); initial code+content 207,351 vs 225,280.
- Prettier and `git diff --check`.

## Not verified

- Hosted CI, browser rendering at phone/desktop widths and physical-device checks were not run
  locally for this copy-only change.

## Residual risk

- Startup JS gzip headroom is tight (+9 gzip bytes measured); the wording fits the existing
  ceiling without changing any limit. Owner decisions remain in
  [HUMAN_TODO.md](../../HUMAN_TODO.md).
