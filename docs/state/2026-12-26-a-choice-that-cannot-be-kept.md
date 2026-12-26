# A choice that the browser cannot keep

26 December 2026.

Somebody pressed "Turn all off" in the Beta notice while the browser's storage was full. The choice held for that page,
because the SDK kept it in memory. The next visit found no record, asked again and started counting. The live version
does this too. Worse, a "no" after an earlier "yes" left the "yes" in place: its record is three letters shorter, so the
"no" did not fit where the "yes" had been.

`src/pulseboard-host.js` now does four things. The pinned SDK is unchanged.

- When the page opens without a stored choice, it tries whether one would fit. If not, nothing is counted: no request
  leaves the page, not even the one for the region. The switches in Settings still work, for that page.
- After a press on OK, Save or "Turn all off" it checks that the choice was stored. If not, it removes the older record
  and tries again.
- If the choice still cannot be stored, the page says so, and says what follows from it.
- It tries again on every change of page and when the page closes, until the choice is stored. After that, or once
  another tab has stored something newer, the page never writes again, so it cannot undo a later "no".

A "Turn all off" under Global Privacy Control or Do Not Track now replaces an older "yes" too. The SDK stores nothing
there, so the "yes" came back when the signal went away.

What is left: if the storage is full while the visitor says no and is emptied between two visits, the next visit asks
again and counts until it is answered, because nothing remains to show that there was an answer.

`tests/pulseboard-host.test.cjs` runs the real SDK with a storage that has a fixed number of letters. Not checked: a real
browser with full storage, because the SDK is silent in automated browsers.
