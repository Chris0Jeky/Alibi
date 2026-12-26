# An old opt-out counts before the counter starts

Issue #401, the remainder of #399.

## What was wrong

A player who had said no under the old statistics embed has that answer copied into the Pulseboard
SDK's own record before the SDK loads. When the browser refuses that write (storage full or locked),
the host could only repeat the answer through `Pulseboard.consent.set` once the page was ready. By
then the SDK had started: it had asked the collector for the visitor's region, shown its notice and
queued a landing `page.view`, on every visit.

## What changed

`src/pulseboard-host.js` runs before the SDK. When the write fails it now sets
`navigator.globalPrivacyControl` to `true` on this page. The SDK already reads that signal before
it asks or counts anything and sends nothing under it. Once the page is ready the host gives the SDK the all-off
choice, as before, and then removes the property, so the browser's own setting is back and the
switches in Settings work. The page's own scripts are the only readers; nothing is stored.

The SDK is untouched. It is pinned byte for byte, and neither 3.3.1 nor the waiting 3.3.2 (#1012) has
a hook that a host can set before the start. If one arrives, it can replace these three lines.

## Evidence

- `tests/pulseboard-host.test.cjs` runs the real pinned SDK behind the real host with
  `readyState: 'interactive'`, as a browser does for deferred scripts. Two of its three new tests
  fail without the change; the third guards the browser's own signal. They cover: no request at start, on leaving, or after the flush; a later
  choice to share still counts; a browser's own Global Privacy Control still blocks everything.
- `tests/browser_observatory.py` repeats it in Chromium with a local stand-in for the collector.

## Limits

- A player who then turns Diagnostics on sends no loading times until the next page load, because the
  SDK starts measuring those only once, at its start.
- The answer cannot be stored while the browser refuses, so this repeats on every load, as before.
- Where the browser refuses the property itself, the earlier behaviour remains.
- Not tried in Firefox or Safari, and not against the live collector.
