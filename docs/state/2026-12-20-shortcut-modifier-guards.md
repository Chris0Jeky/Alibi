# Keep Ctrl, Cmd and Alt shortcuts out of Archive, warehouse and Block Cabinet keys

Found in a code-only QA pass on 2026-12-20. The main board handler in `src/app.js` already says
"Number, arrow, and pencil shortcuts must not swallow Ctrl, Cmd, or Alt", and Eclipse Lab and
Timeline Desk follow it (#975, #983). Three handlers did not:

- Club Archive (`src/club.js`): Ctrl+S walked down, Ctrl+D walked right and Ctrl+A walked left,
  each also blocking the browser's own shortcut. Alt+Left walked left and blocked Back.
- Puzzle-challenge warehouse (`src/challenge-launcher.js`): Ctrl, Cmd or Alt with an arrow made a
  move and blocked the browser shortcut.
- Block Cabinet surface (`src/block-cabinet/surface.mjs`): Ctrl, Cmd or Alt with an arrow moved
  board focus and blocked the browser shortcut.

## Change

Each handler now returns early when Ctrl, Cmd or Alt is held. Ctrl/Cmd+Z still undoes in the
Archive, as plain Z does, matching the main board.

## Evidence

- Verified: `npm run format:check`, `npm run build`, `npm run build:android`, `npm test`.
- Added browser checks in `tests/browser_club.py`, `tests/browser_challenges.py` and
  `tests/browser_block_cabinet.py`: modified keys leave the log or focus unchanged; plain keys
  still act; Ctrl+Z still undoes in the Archive.
- NOT verified locally: the browser scripts. The sandbox could not download Chromium, so these
  checks rely on hosted CI. No phone or Android acceptance is claimed.

## Residual risk

Low. Players who used Alt or Ctrl with an arrow to move in these three surfaces lose that
(unadvertised) path; plain arrows, WASD and on-screen controls are unchanged.
