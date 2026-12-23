# Sealed envelopes for every puzzle family

Branch `feat/sealed-every-puzzle`, from `main` at 9bac1bda (#1003). It extends
[the sealed case](2026-12-22-sealed-case.md) from crime scenes to the other twelve families.

## What it does

- A solved puzzle on the ordinary play page offers "Send to a friend" beside "Review the record",
  with the same limits as a scene: official puzzles, the primary address, never a rehearsal.
- A `?sealed` link to a puzzle with no moves shows the envelope first. The page behind is unseen,
  takes no tap or key and its clock waits. The lesson for a new family follows the broken seal.
- The paper is the board as it first lies. Nothing the player marked is on it.
- Alibi files and witness statements are called a case, the rest a puzzle.
- The preview text of `/case/` no longer mentions placing people, since it cannot know the family.

## Where it is

- `src/app.js` holds the one loader of the envelope file and hands the table the same function. The
  URL is `envelope` in the app config, null in the standalone file.
- `src/envelope.js` and `src/envelope.css`: the paper, the button and the words.
- `tests/browser_sealed.py`. It is not yet a CI step: `.github/workflows/check.yml` needs one beside
  `tests/browser_table.py`.

## Verified

Locally, Chromium with simulated viewports.

- `tests/browser_sealed.py`: 269 checks. Sudoku, picture logic, Alibi files, witness statements,
  aquariums and bridges arrive, are played to the end and are sent at 390 and 1280 px; the other six
  arrive and open at 390. Night with stronger contrast, 844x390 and 320x568.
- `tests/browser_table.py`: 193 checks, unchanged.
- `tests/browser_restart.py` and `tests/browser_voices.py` pass. `tests/browser_completion_hooks.py`
  passes its 12 cases through a local runner that ignores a Windows error when deleting the
  temporary browser profile.
- Pictures looked at, including a 15 by 15 picture logic board.
- `npm run build:android` succeeds.

## Not verified

- A real phone, a real share panel and the preview inside a chat app.
- `tests/browser_ui.py` as written fails here on its timing check for the sudoku Practise walk
  (451 to 887 ms against a 400 ms limit, processor at 100% from other work). With that one check
  only printed, its other 318 checks pass. `main` was not timed on the same machine.
- Three tests in `tests/android-native-diagnostic-excerpt.test.cjs` fail here because the script
  they start returns no exit status. This change does not touch that code.
- `npm test` as a whole was not run.

## Budgets

The application bundle is 135,995 bytes gzip against a limit of under 135,808, and the precached
shell is 1,445,161 bytes, 881 over. Those two budget checks fail until a separate change frees that
room. The envelope file is 5,111 of 5,120 bytes gzip and the table file 16,180 of 16,384.

## Known limits

- A board over nine squares wide is drawn whole on the paper and opens enlarged on the page.
- Every solved ordinary page asks for the envelope file, also when opened directly from its address.
  The file is not precached, so offline the button may not appear.

[Owner decisions and manual checks](../../HUMAN_TODO.md)
