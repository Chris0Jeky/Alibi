# A sixth casebook: The thirteenth stroke

Branch `feat/thirteenth-stroke`. The [case and its chronology](../cases/thirteenth-stroke.md).

- Eight new puzzles in `content/extra/case-thirteenth-stroke.json` (two Witness statements, one each of
  Futoshiki, Crime scene, Picture logic, Number trail, Alibi file and Lanterns) and one entry in `content/casebooks.json`. No
  published puzzle, ID or save changes. The registry has 620 puzzles in 34 packs.
- The cover is the painting of the old street that the site already ships (`quiet-town`).
- The Casebooks page no longer names the two books with chapters; it says how the two kinds differ.
- Bytes: the offline shell had 15 left and needs 165 more for the new IDs in the validation worker. The maskable icon was a
  second copy of the 512 px icon (2,648 bytes), so the manifest names one file for both. The old
  file stays on the server for apps that are already installed. No limit is raised.

## Verified

`tests/case-thirteenth-stroke.test.cjs`: one answer per board, each board but the two witness ones finished
by hints alone, and what a chapter says against what its board shows. `tests/browser_invitation.py` plays the whole
book with real controls at 390 and 1440 px and reloads the ending offline.

## Not verified

No person has read or played it. The difficulty labels and minutes are guesses.
