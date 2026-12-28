# Leftovers of the last "do not count me" review

Issue #1053, points 1 to 5. The look, the cases and the hints are unchanged, and the SDK stays pinned.

## Changed

1. The check for room asked for an answer (118 characters) only. The SDK writes its visit marker (29)
   before the player answers, so with 118 to 141 characters free a "Turn all off" was not stored and the
   next visit counted again. The check now asks for both, and a few characters
   more for the key it writes under, so a very tight storage counts nobody. A test with the real pinned script tries every
   free size from 0 to 399; before the change it failed at exactly 118 to 141.
2. A page kept in the browser's memory now checks the stored answer when it returns. If it changed while
   the page was away, the SDK takes all of it; an unchanged one is left alone, so a "no" held only by
   that page stays. Chromium 1248 delivers the missed storage event shortly after `pageshow`, so there
   the SDK already learned of the "no" and nothing was sent after it. The guard is for a browser that
   does not deliver the event; the Node test leaves the event out.
3. The privacy page now says what happens when storage fills up after a page opened.
4. Each tab checks for room under a key of its own.
5. An old "no" beside a damaged newer record is now stored over that record, so nothing is asked.

## Not verified

- A kept page in Firefox or Safari: Playwright could not drive either one through it.
- A physical phone.

## Left in the issue

The points added in its comments (a test-only flake and two in `src/insights.js`).
