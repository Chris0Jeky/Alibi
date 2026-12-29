# Escape room hints and worked solutions

In all six experimental Castle rooms, each action now has its own hint button. The
third hint leads back to the action or answer field. For the full answer, open an
object, expand **Worked solution for this room**, then choose **Reveal all steps**.
The warning explains that the answer includes later clues. Returning to the object
keeps the draft and hint stage. No step is played for the player.

On `ea6d4469` the Printmaker's press opened with eight buttons named "Hint 1 of 3".
After the last hint for "Pull a proof", focus moved to Close. At 1280 by 850 the
method started below the visible part of the dialog. Its content height was 1,591 px
before opening hints. On `8ae452c4` it was 943 px. The button names include the
action, and the method and return control stay in view together.

The byte limit on the optional module is 90,112. It was 89,914 bytes. Reusing the
official catalogue codec in `61da832f` brought it to 66,298 bytes. With the new
controls it is 67,640. The delivery test compares the decoded rooms with all six
original files, including action order. No room text, source pin, revision, save
format, cache policy or size limit changed.

## Local checks from the repository root

- `node --test tests/castle-escape-room.test.mjs tests/castle-escape-host.test.mjs tests/castle-escape-save.test.mjs tests/castle-assets.test.cjs tests/escape-content.test.cjs tests/escape-state.test.cjs`
  passed 84 checks before the last spacing adjustment. The new inspector checks
  failed on the old rendering. The existing walk now compares hint and action
  handles across 648 reachable states.
- `npm run build:web` produced `2dbe0e12d375`. The loopback server returned HTTP 200
  and the exact bytes of `rooms.1d9a202acb65.js`.
- With `PORT=18749` on `node tools/serve.cjs` and `ALIBI_URL=http://127.0.0.1:18749/`,
  `python tests/browser_castle_escape.py` passed 30 checks at 320 by 740 and
  844 by 390 in Chromium. The test initially measured the hidden reveal button at
  zero height. It now measures the expanded controls and the return button at the
  same 44 px minimum. Showing and dismissing the solution left the stored notebook
  identical in every room. Completion, reload, offline return and recovery passed.
- I inspected the phone and desktop dialogs. A separate keyboard check kept the
  Printmaker's last hint in view at 844 by 390 in Chromium, WebKit and Firefox.

Hosted checks belong to the PR. No production deployment, physical phone, screen
reader or human playtest. [#469](https://github.com/Chris0Jeky/Alibi/issues/469)
still needs player feedback. [Owner decisions](../../HUMAN_TODO.md) are unchanged.
