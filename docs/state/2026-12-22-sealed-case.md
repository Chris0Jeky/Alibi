# A sealed case: send a crime scene to a friend

Branch `feat/sealed-case`, on top of `feat/table-look-tokens` (#1002). Issue #827. The owner approved
sharing on 18 December (agent-hq `alibi-sharing-features-20261030`, option a): title, family,
difficulty and link; no board, no time; nothing sent by itself; primary address only.

## What it does

- **Sending.** A solved scene shows "Send to a friend" beside the way on. The plan lifts off the
  table into an envelope, the flap closes and the wax is pressed. "Send it" opens the device's share
  panel; "Copy the link" is always there.
- **Arriving.** The link opens on a dark table with the sealed envelope. Breaking the seal slides the
  plan out and onto the table, and the slip gives one line of help in place of the lesson dialog.
- **In a chat.** Links go through `/case/`, a static page with a preview picture of the envelope. The
  puzzle is in the fragment, so no server sees which one was sent.
- A friend who has already started or solved that scene goes straight to it. After the seal is broken
  the address loses `?sealed`, so a reload shows the plan.

## Where it is

- `src/envelope.js`, `src/envelope.css`: one optional file, 4.7 KiB gzip, loaded by the table only when
  a case arrives or a scene is solved. Its colours are `--ev-*` tokens. The table keeps a small hook.
- `tools/build.cjs`: `writeSealedCasePage` and `src/sealed-case.jpg` (drawn from the real envelope).
- `src/app.js`: a sealed scene counts its lesson as seen. No save format or identifier changed.
- Bytes left: 186 at startup, 77 in the table file, 8 in the offline shell. No limit was raised.

## Verified

- `tests/browser_table.py` at 390 and 1280 px, as the primary address: arrive, break by tap and by key,
  play to the end, send, what the link and text contain, Escape and focus, an already solved case;
  reduced motion; another address; leaving midway; the envelope file missing or late; offline.
- Pictures looked at for 390x844, 1280x800, 844x390, 320x568 and 320x460.
- Review: Codex Terra (`gpt-6.1-terra`, high) found five points. Fixed, each with a test unless noted:
  a sent link failed offline in an installed app (the service worker now redirects `/case/` home); a
  late envelope could open on the next puzzle; the closing sheet could block leaving in a hidden tab
  (no test); a started case lost its lesson. Declined: "ready offline" can wait for the next move,
  because drawing it sooner is what lost taps (#1002).
- Second lens over this and #1002: Codex Astra (`gpt-6.3-astra`, low), three points, all fixed with a
  test: going from one unopened case to another lost the second envelope; the puzzle clock ran behind
  the envelope; the hidden table answered taps while the envelope was still loading.

## Not verified

- A real phone, a real share panel, and the preview inside a real chat app.
- Only crime scenes can be sent. Other families have no envelope yet.

[Owner decisions and manual checks](../../HUMAN_TODO.md)
