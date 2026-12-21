# Seeded procedural cover art for the thirteen puzzle families

Puzzle cards, Club category portraits, casebook covers and lesson cards drew one fixed diagram per
family from `AlibiUI.art` (`src/presentation.js`), so every Bridges card looked the same. The owner
asked for more procedurally generated art, more kinds of it and a more premium feel.

## Change

- `src/covers.js` (new, optional chunk): one engraved, seeded drawing per family. The seed is the
  family and the puzzle id only, so a puzzle always gets the same cover, puzzles differ, and no
  cover can show an answer. Families: Bridges island chart with depth rings, a planked bridge
  network (spanning tree, no crossings) and a compass; Crime scenes floor plan split room by room
  with doors, a lamp-lit room and footsteps; Alibi files pinboard with photos, notes, a map, a
  fingerprint and red thread; Witness statements three engraved cameo profiles; Sudoku banknote
  rosette beside a lattice whose givens come from a shuffled valid grid; Picture logic mirrored
  picture with its own run clues, painted or cross-stitched; Sun & moon day and night on a wave
  with tokens that never run three in a row; Futoshiki chevron field and a board of signs;
  Lanterns walls and lamps placed so that their light really reaches every square, with wall
  numbers that count adjacent lamps; Tents & trees layered ridges, pines and tents; Aquariums
  tanks filled to their own levels with weed, bubbles and a fish; Signal paths a random spanning
  tree from the source; Number trails a Hamiltonian path reshaped by backbite moves over contours.
- A shared plate: ground, a soft light, ruled grain, a vignette, an inner border and a serial.
- Motion only answers a hand: animations are paused until the card is hovered or focused, and
  are removed by `prefers-reduced-motion` and by Alibi's own Reduce motion setting.
- `src/presentation.js`: `art()` uses the chunk when present (except Picture logic run
  previews, which keep the saved marks), stamps `data-cover="family|id"` so the chunk can redraw drawings already on
  screen, and appends the chunk's script after `load`.
- Byte accounting: `coversChunkBytes` joins the optional parts of `uncompressedBytes` in the
  experience, house and workshop accounting tests; `tests/sw.test.cjs` lists it as optional. The
  gallery exporter strips `data-cover` so `assets-source` card exports are unchanged.
- `tools/build.cjs`: emits `assets/covers.<hash>.js`, names it in the config, keeps it out of the
  service-worker precache and `coreOfflineBytes`, reports `coversChunkBytes`/`GzipBytes`. The
  standalone file sets `covers: null` and keeps the static drawings.
- The engraving ideas (relative path traces, rosettes, ruled tone) follow the owner's page-kit
  repository (`kit/art/engrave.js`), rewritten here; nothing third-party was copied.

## Budgets

- Application JS gzip: 135,663 on main after #995 -> 135,775 (+112). The ceiling moves from
  127 KiB + 5,632 to 127 KiB + 5,760 with the measurement recorded in `tests/budget.test.cjs`.
- Precached shell: unchanged apart from the hook (+~300 bytes, inside the existing ceiling).
- New chunk: 22,466 bytes / 9,674 gzip, under new 24 KiB / 10 KiB ceilings. Not precached: offline
  or before it loads, the static drawings show. Each cover is under 12 KiB of SVG.

## Evidence

- Verified: `npm run format:check`, `npm run build`, `npm run build:android`, `npm test`, and the
  new `tests/covers.test.cjs` (all families draw, stable per id, differ between ids, read only
  `id`, run previews unchanged, unique gradient/clip ids, every cover rasterises with sharp).
- Looked at: rendered contact sheets of three seeds per family (sharp/librsvg) before and after.
- NOT verified: the covers inside the running app in a browser, at 390 and 1440 px, in the
  Evening theme or with a hand on the card. The sandbox could not download Chromium. No phone or
  Android acceptance is claimed.

## Residual risk

Low to medium. Visual only; a failed chunk load leaves today's drawings. Many cards on one page
each carry a few KB of SVG (the library shows 24 at a time). The in-place redraw replaces
decorative, `aria-hidden` SVGs only.
