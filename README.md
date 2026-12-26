# Alibi

<p align="center"><img src="docs/assets/alibi-loop.svg" alt="Alibi workflow, animated" width="100%"></p>

Alibi is a static, device-local puzzle cabinet: thirteen logic families, illustrated casebooks, and a workshop that does not need an account.

[![Verify puzzle cabinet](https://github.com/Chris0Jeky/Alibi/actions/workflows/check.yml/badge.svg)](https://github.com/Chris0Jeky/Alibi/actions/workflows/check.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-339933)](package.json)
[![License: PolyForm Strict 1.0.0](https://img.shields.io/badge/license-PolyForm%20Strict%201.0.0-blue)](LICENSE.md)

[Play the primary site](https://alibi-after-hours-preview.commit-atlas.workers.dev/) ·
[Sites fallback](https://alibi-puzzle-club.jeky-tck.chatgpt.site/) ·
[Latest release](https://github.com/Chris0Jeky/Alibi/releases/latest) ·
[Project map](docs/PROJECT-MAP.md) ·
[Roadmap](ROADMAP.md) ·
[Author a puzzle](docs/AUTHORING.md)

Source package **0.16.0**. Check the [release record](docs/RELEASE-0.16.0.md) and [project state](docs/STATE.md) for source/build evidence, publication status, and same-origin save/update receipts. Commits after a publication receipt are not automatically deployed. The Sites address is the retiring fallback; see [Status](#status-and-roadmap). A Capacitor Android preview exists in the tree. There is no Play Store release and no completed physical-device acceptance.

![The last light at Bellweather](src/artwork/bellweather.webp)

## What it is

Alibi started as a compact puzzle club and grew into one static site you can install. The solvers, the catalogue, and the saves stay in the browser. Progress is an IndexedDB record on that origin, pinned to the puzzle revision you actually opened, so a later content edit does not silently rewrite a game in progress.

It is built as three layers that share that contract:

1. **The cabinet.** Versioned logic puzzles and six illustrated casebooks, with lessons, notes, undo and redo, reasoning hints, a reopenable conclusion, favorites, and a JSON backup you control.
2. **The house.** The Games Room, Quiet Wing, Wrenmere, eight atmospheric rooms, companions, and optional media that load beside the core instead of inflating it.
3. **The workshop.** Local authoring and validation. A pack you install on your own device is not a public publication.

The point is a calm place to deduce something, leave, and come back to the same board. Offline. Without an account.

## Features

Counts below are the trusted registry in `content/official-packs.json`: 34 packs, 620 puzzles. Ten packs listed in its `deferred` list (209 puzzles: the Vault packs, advanced Crime Scene variations, Interlock routes and gardens, Expert Families, Master/Grandmaster studies and Sunrise Studies) load after startup from a precached file; the other 411 are in the initial bundle. `build-info.json` `deferredPuzzles` reports the current split, and [docs/content/DELIVERY.md](docs/content/DELIVERY.md) shows how to defer a pack. `content/catalog.json` is the original 116. `content/legacy.json` holds 40 compatibility fixtures and is not extra playable catalogue. Casebook chapters point at catalogue ids; they are not second copies.

### Thirteen families

Player names come from `src/presentation.js`. Engines live in `src/core.js` (crime scenes, Sudoku, picture logic, Sun & moon, Futoshiki), `src/engines.js` (alibi files, witness statements, lanterns, tents, aquariums, signal paths, number trails), and `src/bridges.js` (tidal bridges).

| Family | Id | Puzzles |
| --- | --- | ---: |
| Tidal bridges | `bridges` | 44 |
| Crime scenes | `scene` | 44 |
| Alibi files | `dossier` | 30 |
| Witness statements | `witness` | 33 |
| Picture logic | `nonogram` | 41 |
| Lanterns | `lightup` | 53 |
| Tents & trees | `tents` | 44 |
| Aquariums | `aquarium` | 44 |
| Signal paths | `network` | 44 |
| Number trails | `trail` | 45 |
| Sudoku | `sudoku` | 49 |
| Sun & moon | `binary` | 85 |
| Futoshiki | `futoshiki` | 64 |
| **Total** | | **620** |

The 42 Sunrise Studies add thirty Sun & Moon boards across 6×6 and 8×8 grids and twelve 7×7 Futoshiki boards. They are deferred with the other optional official study packs. Difficulty labels are provisional until player ratings and solve data say otherwise ([calibration](docs/CALIBRATION.md)); the Sunrise set has not been human-playtested. Hints in `src/insights.js` reason from the clues and the current board. They do not read `solution`. An explicit reveal is a separate, labeled action.

### Casebooks

`content/casebooks.json` has six books:

- *The Last Light at Bellweather* — six continuous records.
- *The unfinished invitation* — eight continuous records.
- *The Briar House papers*, *The midnight departure*, and *Secrets under glass* — anthologies of existing puzzles, four chapters each.
- **The thirteenth stroke:** one continuous case in eight chapters, on the night before a town clock's hundredth birthday.

### Games Room

`src/club.js` offers six tables plus the living atlas: Lantern Duel, Tic-Tac-Toe, Lantern Gardens, Block Cabinet, Pocket Borough, and Archive Heist (nine rooms, then 24 Expert and Master vaults). Pocket Borough can open today’s town from the device date (`DAY-` plus the UTC date). Draw Dominoes and Mahjong Solitaire stay in `src/club-engines.js` for saved games; they are not on the offered-game list. Cascade Cabinet (`src/block-cabinet/cascade.mjs`) is a separate lab mode with its own replay rules, not a replacement for Block Cabinet saves. Club progress uses IndexedDB database `alibi-afterhours-v1`.

### Quiet Wing, rooms, and workshop

Quiet Wing (`src/activities.js`, `src/quiet-wing/`) is optional and loaded when you enter it: a realm builder, four companions (cat, fox, owl, dragon), gardens, and 95 release-owned challenges in `content/challenges/`. Those challenges are not part of the 612. The Curation Cabinet’s existing editorial layer contains 208 puzzles; Sunrise Studies remain a separate official pack, not a second app.

`content/theatre.json` defines eight atmospheric rooms and four short films. Room sound and films are extras; the puzzles still run without them. See [theatrical edition](docs/THEATRICAL-EDITION.md) and [asset delivery](docs/ASSET-DELIVERY.md).

The workshop validates a definition, checks uniqueness where that family’s contract allows it, and can export or install a local pack. Imports are JSON, checked in a bounded worker (3 MB and 150 puzzles per pack). Local install is not publication.

### Eclipse Lab

[Eclipse Lab](docs/ECLIPSE-LAB.md) adds four experiments and 32 separate levels at `#/quiet/eclipse`: Constellation, Eclipse, Harbour and Switchback. Try linked implications, overlapping window totals and run changes with keyboard controls, an undoable linked-group fill and a clue lens. Hints use constraints rather than stored answers. Ratings and feedback save locally; an explicit link opens a prefilled GitHub issue for the player to review and submit. The Lab has its own backup and optional offline asset, outside the 612-puzzle official count.

### Timeline Desk (experimental)

Timeline Desk at `#/quiet/timeline` has fifteen original levels: place events in hourly slots from plain-language clues, including an uncertain witness clock. It uses a native grid with keyboard marks, undo, and hints that name the clue behind a certain cell. It is a separate lazy asset with its own local save; see [the state note](docs/state/2026-11-09-timeline-desk-lab.md).

### Saves and offline

Cabinet saves use IndexedDB database `alibi-device`, version 1 (`src/storage.js`): revision-pinned continuations, notes, undo and redo, favorites, recovery, and JSON backup. The service worker (`sw.js`, emitted by the build) caches application files. Optional room and media packs stay off the critical path. Two origins do not share storage. Before changing site, browser, or device, use the [save transfer checklist](docs/DEPLOYMENT.md#before-changing-site-browser-or-device). The combined backup covers the Cabinet, Club, Quiet Wing and Castle; challenge replays, Eclipse Lab, Timeline Desk and Cascade Cabinet are separate.

## Architecture

<p align="center"><img src="docs/assets/architecture.svg" alt="Alibi architecture" width="100%"></p>

```mermaid
flowchart TD
  subgraph engines [Pure rules]
    Core["src/core.js"]
    Extra["src/engines.js"]
    Bridges["src/bridges.js"]
    ClubEngines["src/club-engines.js"]
    Insights["src/insights.js"]
  end
  Registry["content/official-packs.json"] --> Build["tools/build.cjs"]
  engines --> Build
  App["src/app.js player, lessons, workshop"] --> Build
  Club["src/club.js Games Room"] --> Build
  Quiet["src/quiet-wing via src/activities.js"] --> Build
  Theatre["src/theatre.js and content/theatre.json"] --> Build
  Build --> Dist["dist static files and sw.js"]
  Dist --> Primary["Cloudflare Worker alibi-after-hours-preview"]
  Dist --> Sites["Sites fallback, retirement still open"]
  Primary --> Browser["Browser or installed PWA"]
  Sites --> Browser
  Browser --> Device[("IndexedDB alibi-device v1")]
  Browser --> ClubDb[("IndexedDB alibi-afterhours-v1")]
  Browser --> Backup["Player JSON backup"]
  Browser -.->|"explicit Send, survey, or rating"| Pulse["Pulseboard on the primary origin only"]
  Rooms["optional-online private rooms"] -.->|"not enabled by the static deploy"| Browser
```

| Region | What it owns |
| --- | --- |
| `src/core.js`, `src/engines.js`, `src/bridges.js` | Puzzle rules, validation, bounded solvers |
| `src/insights.js` | Clue-based hints and completed-record explanations |
| `src/storage.js` | Cabinet saves, revisions, conflict detection, restore |
| `src/app.js`, `src/presentation.js` | Routes, player, lessons, workshop, family copy |
| `src/club.js`, `src/club-engines.js`, `src/atlas.js` | Games Room, legacy tables, harbour atlas |
| `src/block-cabinet/` | Block Cabinet surface and the Cascade lab |
| `src/activities.js`, `src/quiet-wing/`, `src/challenges.js` | Optional wing and the 95 challenges |
| `src/theatre.js`, `src/asset-delivery.js` | Rooms, sound/film presentation, optional images |
| `src/voices.js`, `src/voices-queue.js` | Feedback, survey, and ratings queue |
| `tools/` | Build, localhost server, pack validation, release prep |
| `tests/`, `.github/workflows/` | Node contracts and browser acceptance |
| `wrangler.jsonc`, `.openai/hosting.json` | Primary Worker and the Sites project |
| `optional-online/` | Separate private-room Worker; off unless you run it |

[AGENTS.md](AGENTS.md) is the agent entry. [STATE.md](docs/STATE.md) is the live handoff. [CONTRIBUTING.md](CONTRIBUTING.md) is the human one.

## Quickstart

Node.js 22 or newer (`package.json` `engines`). The shipped game has no runtime dependencies. esbuild, Wrangler, Prettier, Sharp, and Capacitor are devDependencies.

```sh
npm ci
npm run build
npm start
```

Open `http://127.0.0.1:8797`. The server binds to loopback and serves `dist/`; rebuild after editing source. Android tooling and the full suite are not needed just to preview the web build.

For repository verification, run `npm run verify` from a clean checkout. It checks formatting without rewriting files, builds the Android web payload, then runs the Node suites. `npm test` checks clean source and matching build receipts; a stale build or dirty checkout is not release evidence.

Check one authoring example without the full suite:

```sh
node tools/validate-pack.cjs examples/twelve-families.json
```

That file is a teaching pack for the original families, not extra catalogue.

Optional browser acceptance uses Python and Playwright:

```sh
python -m venv .venv
# Activate the environment, then:
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
python tests/browser_ui.py
python tests/browser_origin.py
python tests/browser_update.py
python tests/browser_expedition.py
```

On Windows, use `.venv\Scripts\python.exe` and set `PYTHONUTF8=1`. `tests/browser_ui.py` drives the thirteen families in an isolated document. `tests/browser_origin.py` uses real IndexedDB and service workers in a disposable profile. Neither is a physical phone.

Developer asset gallery, not a public route:

```sh
npm run assets:gallery
```

That serves the source-backed library at `http://127.0.0.1:8790/`.

The main CI workflow is [Verify puzzle cabinet](.github/workflows/check.yml) (Node 22, `npm run verify`, then the browser suites). Other workflows under `.github/workflows/` cover narrower controls. A green run is not physical-device acceptance.

## Tech stack

| Piece | Choice |
| --- | --- |
| Language | JavaScript. Engines are plain functions, no DOM and no network |
| App runtime dependencies | None |
| Build | `tools/build.cjs` emits hashed static files, a service worker, and `build-info.json` |
| Tooling | Node `>=22`, esbuild 0.28.2, Prettier 3.9.6, Sharp 0.35.5, Wrangler 4.146.0 |
| Player storage | IndexedDB `alibi-device` version 1, plus `alibi-afterhours-v1` for the club |
| Hosting | Cloudflare Workers static assets (`wrangler.jsonc`). Sites config remains in `.openai/hosting.json` |
| Android | Capacitor 8.5.2 preview flavors via `npm run build:android`. Not a store artifact |
| Tests | `node --test` and Playwright (`requirements-dev.txt`) |
| Feedback collector | Pinned Pulseboard SDK on the primary origin only (`observatory/`) |

## Status and roadmap

**Shipped in source at 0.16.0.** Thirteen families, 612 registry puzzles, five casebooks, the Games Room, Quiet Wing, the workshop, offline install of the core, the beta/feedback client, optional Desk and Games Room paintings, and navigation/family pictograms, and the experimental Eclipse Lab. Source/build, Cloudflare publication and hosted receipts are tracked in the [0.16.0 release record](docs/RELEASE-0.16.0.md) and [project state](docs/STATE.md).

**Sites.** Owner decision 2026-09-27: retire `https://alibi-puzzle-club.jeky-tck.chatgpt.site/` with one deployment that shows a moved notice and an export path. That deployment is still open ([HUMAN_TODO.md](HUMAN_TODO.md) q-9). On 12 October 2026 that origin returned HTTP 200 and its platform identity reported `appVersion` 0.12.0. Current `src/boot.js` shows “Alibi has moved” only when the page is opened on that Sites host, so the notice is not in the 0.12.0 shell. Nothing redirects, and nothing deletes the saves that live there.

**Not claimed.** Production Android, a Play Store listing, cloud sync, accounts, public multiplayer, tamper-resistant scores, a content marketplace, calibrated difficulty across the catalogue, or a licence to reuse the source. The written list is in [ROADMAP.md](ROADMAP.md) under “Not currently claimed”. Physical Android, TalkBack, and the affected-device freeze retest stay in [HUMAN_TODO.md](HUMAN_TODO.md). Two people have played and enjoyed it (owner report, 2026-09-09). That is an early qualitative note, not a device matrix. See [player QA](docs/PLAYER-QA.md).

**Roadmap, last reconciled in that file on 23 September 2026.** It is a plan, not a changelog:

- **A.** Human evidence for pacing, wording, and difficulty, with old revisions kept for existing saves.
- **B.** Per-family solver contracts. Fail closed when a family cannot honestly solve from a partial board.
- **C.** Wrenmere as an optional mobile home, with the classic cabinet kept as the recovery path.
- **D.** Capacitor Android, after signing, transfer, TalkBack, and store gates. Preview APKs are not that release.
- **E.** Accounts, sync, public scores, and payments only if a real player need shows up and the privacy and conflict costs are accepted.

The working title in the app, database, and URLs is Alibi. On 2026-09-27 the owner recorded **Postern** as the product-name direction. That is not a rename and not a trademark clearance ([NOTICE.md](NOTICE.md), [HUMAN_TODO.md](HUMAN_TODO.md) q-3).

## Privacy, licence, and contributing

Progress stays in this browser on this device. There is no mandatory account, advertising system, or payment service. On the primary Cloudflare site a one-line Beta notice (never an overlay) explains usage data sent to Pulseboard: counts, diagnostics, and journeys with official puzzle ids, family, tier, and numbers only. OK accepts. Choose, or the Beta button in Settings and Privacy, changes it. EEA visitors get counts only until OK. GPC or DNT turns collection off. Separately, a player can send feedback, answer a short survey, and rate an official puzzle ([how it works](docs/FEEDBACK-AND-SURVEYS.md)). Nothing in that channel is sent until they press Send, submit, or tap, whatever their Beta choices. Messages carry no identifier. Surveys and ratings carry a random survey key created on the device, resettable in Privacy. Unsent items wait on the device (at most 20, for 30 days). The Sites fallback, the standalone file, and the Android preview send nothing. Hosting and the collector can still see ordinary request data, including IP addresses. Read [security and privacy](docs/SECURITY-AND-PRIVACY.md) before making a stronger claim.

Solutions ship with the app so checking and explicit reveals work offline. Scores are not competitive and not tamper-resistant. Backups are unencrypted. Notes can contain personal information.

Report a suspected secret exposure, unsafe import, or save-loss bug through [SECURITY.md](SECURITY.md). Do not attach a real player database to a public issue.

The source is [PolyForm Strict License 1.0.0](LICENSE.md). You may read it and use the software for noncommercial purposes. You may not distribute it, change it, or make new works based on it. This is source-available, not open source. See [NOTICE.md](NOTICE.md). Bug reports and suggestions are welcome as issues. Code or content contributions need a separate written agreement with the maintainer first; open an issue before a pull request. [CONTRIBUTING.md](CONTRIBUTING.md) has the verification loop.

## Links

- [Project map](docs/PROJECT-MAP.md)
- [Live handoff](docs/STATE.md) and [owner decisions](HUMAN_TODO.md)
- [Roadmap](ROADMAP.md)
- [Authoring](docs/AUTHORING.md)
- [After Hours map](docs/AFTER-HOURS-MAP.md)
- [Quiet Wing](docs/QUIET-WING.md)
- [Theatrical edition](docs/THEATRICAL-EDITION.md)
- [Asset library](docs/ASSET-LIBRARY.md) and [asset delivery](docs/ASSET-DELIVERY.md)
- [Deployment](docs/DEPLOYMENT.md) and [Android / Capacitor](docs/ANDROID.md)
- [0.16.0 release record](docs/RELEASE-0.16.0.md)
- [Player QA](docs/PLAYER-QA.md)
- [Security](SECURITY.md) and [privacy notes](docs/SECURITY-AND-PRIVACY.md)
- [Licence](LICENSE.md) and [notice](NOTICE.md)
- [Contributing](CONTRIBUTING.md)
