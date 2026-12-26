# The chosen look covers every page

Branch `feat/looks-every-page`, from `main` at `ea02040c`. Before it, [three looks](2026-12-23-looks.md)
covered the puzzle screens only (#1005).

## Owner decisions behind it

- 25 December 2026, on `alibi-whole-site-look-20261223`: yes, the looks cover every page except the games
  room, the Quiet Wing and the castle.
- 24 December 2026, on #1017: the town is not the front page. It is kept, and may become a look one day.

So this puts the looks on the pages `main` has. It takes nothing of the town, and #1017 and its branches are
left as they are.

## What it does

- The front page, puzzle lists, casebooks, stories, journals, workshop, settings, about, what's new and
  privacy stand in the chosen room: Lamplit, Case desk or Open book, in Paper or Evening. Lamplit is what a
  visitor gets without choosing.
- The look can be chosen in the settings too. The choice is the same one as under a board
  (`alibi:look:v1`); saves and backups know nothing of it.
- The waiting screen has the ground of the look, so the usual page does not flash from light to dark. It does
  not know the appearance or Daylight yet: Open book in Evening, and Lamplit with Daylight, still change once.

## Decisions taken without the owner

- The living atlas (`#/lab`) counts as the games room, whose third room it is. The club journal
  (`#/club`) does not: it is a journal, and has the look.
- The standalone file keeps the ordinary colours, as before.
- The Android preview app has the looks around its puzzles only, as `main` has them today. With the looks on
  its pages the emulator of `Verify Android native host` crashed in most runs (a segmentation fault in its
  software renderer), and once in 14 even without the light behind the pages; `main` never did in 143. The
  cause was not found, and a real phone was not tried. `dressed()` held the exception until
  [the emulator's own fault](2026-12-26-looks-in-the-android-preview.md) was found.

## Where it is

- `dressed()` in `src/app.js` says which pages have the look, and marks the shell with that class.
- `src/looks.css`: the pages lie straight in the room. `.main` takes the room's ink, and the list of sheets
  (panels, cards, fields) takes the colours of paper back. A new kind of card belongs in that list.
- `src/looks.js` is now precached and asked for before the first page is drawn. The first page waits at most
  1.5 seconds for it, later ones do not (in the Android preview the puzzles wait, until it has come), and all keep the ordinary colours if it never comes.

## Limits raised

- The precached shell: 1.32 MiB + 60,160 bytes to + 79,168, because the looks (17.6 KB) join it. #1029 takes 215 bytes
  of that.
- The looks file: 5 to 5.5 KiB gzip.

## Verified

- `tests/browser_page_contrast.py` reads 14 pages at 390 px in the three looks, Paper and Evening, against the
  pixels behind the words (4.5 to 1, large text 3 to 1), with Daylight too in Paper; the first screen with the
  side menu at 1366 px; and the buttons of six pages at 1366 px with the
  pointer on them.
- `tests/browser_looks.py`: the choice in the settings, one ground for all pages in each look, the games room,
  the atlas, the Quiet Wing and the castle unchanged by it, and the pages without the file.
- `tests/browser_boot.py`: the waiting screen and its way out can be read in each look.
- An independent review found eight faults, all fixed.
- Pictures looked at for each page at 390 and 1366 px, also with played puzzles in the journal.

## Not verified

- A physical phone, a screen reader, Safari, Firefox. Dialogs were not walked.

[Owner decisions and manual checks](../../HUMAN_TODO.md)
