# An old opt-out counts before the counter starts

Issue #401, the remainder of #399.

## What was wrong

A player who had said no under the old statistics embed has that answer copied into the Pulseboard
SDK's own record before the SDK loads. When the browser refuses that write (storage full or locked),
the host could only repeat the answer through `Pulseboard.consent.set` once the page was ready. By
then the SDK had started: it had asked the collector for the visitor's region, shown its notice and
queued a landing `page.view`, on every visit.

## What changed (27 December, replacing the first repair of 26 December)

`src/pulseboard-host.js` runs before the SDK. It now writes a record of the size of an answer, reads it
back and removes it. When that fails (storage full, blocked, or a browser that ignores writes) the SDK
does not start on this page: no region request, no notice, no count. The old answer stays where it is
for the next visit. The SDK returns by itself when `window.Pulseboard` already carries a version, so the
host puts `{ version: 'off' }` there. The SDK stays pinned byte for byte.

The first repair set `navigator.globalPrivacyControl` on the page and took it away again once the SDK held
the answer. A review found that a browser may fix that property, and then the region request went out. It
also left out an answer given in today's notice that could not be stored, and a page shown again from the
browser's memory. The check covers the first of these when storage is already broken as the page opens. It
did not cover a page shown again from memory, and with 118 to 141 characters free it passed and a later "no"
was lost. Both were repaired on 28 December (`2026-12-28-issue-1053-opt-out-leftovers.md`).

## Evidence

- `tests/pulseboard-host.test.cjs` runs the real pinned SDK behind the real host: five answers (both old
  notices, today's stored and not stored, today's after an earlier yes) by three states of storage by
  five browser signals, through a whole visit, with nothing sent. Three of its tests fail without the change.
- `tests/browser_observatory.py` repeats four of them in Chromium with a local stand-in for the collector.

## Limits

- A player whose storage is full or blocked sees no sharing switches and is not counted, whatever they
  would have chosen.
- Clearing the site's data removes the answer too. The open page keeps it, but the next visit is a new
  visitor's: the notice shows again and the ordinary defaults apply. The same holds for an answer that could
  not be stored when room was made before the next visit.
- When storage fills up after a page opened, an answer given then holds on that page only.
- Not tried in Firefox or Safari.
