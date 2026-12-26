# Alibi in the engines of Safari and Firefox

Branch `fix/narrow-phones-and-safari`. The thirteen families, the pages, the dialogs, the castle, the Quiet Wing and
the labs were walked in WebKit 26.5 and Firefox 153, at 375 and 1366 px, in Paper and Evening. On this Linux machine
Georgia was stood in for by Gelasio, which has the same widths, because the fallback font is much wider.

## What was wrong, and is not any more

- **Every page on a phone from 361 to about 390 px**, in every engine: the line "On this device" in the top bar could not
  break, so the bar was up to 29 px wider than the screen. The page scrolled sideways, or the settings button lay on
  its edge. The line now takes two or three rows where there is no room for one, and below 375 px it is
  left out, as it was up to 360 px. The walks before this one used 390 px.
- **The library with its filters open**, in WebKit: a `select` counts its hidden, longer words as part of the page, which
  was 5 px too wide at 360 px and 18 px at 320 px. `contain: paint` keeps them in.
- **Rings after a tap**, in WebKit: it draws the focus ring round whatever a script focuses. A lesson opened with a ring
  round its heading, and closing it put one round the page. `main` and `h2` have none now, in the castle its `main`.
  They take focus so that a screen reader reads on from there; nothing in them is pressed. The two labs draw their own
  ring on purpose, and keep it.
- **A first visit to the Games Room:** the page was drawn again when the offline copy was ready, about a second and a half
  in. A press under way at that moment was lost: 5 of 250 in Chromium, 7 of 250 in Firefox. A puzzle already waited
  with that (`inspect` in `app.js`); a game does too, and shows "Offline ready" with its next move.

## Test

`tests/browser_safari_firefox.py`, in a workflow of its own (`safari-firefox.yml`), as only Chromium is installed for
the others. It starts its own server and stops it for the offline part. Main fails it in both engines.
`browser_card_layout.py` visits five pages at 375 px too, and compares with the root's own width: on a phone Chromium
lets `innerWidth` grow with a page that is too wide, so its sideways check could not fail before.

## The other browser scripts in these engines

They are written for Chromium, and most of what failed there is the method: `set_offline` also cuts off the service
worker, `context.route` does not reach requests that the worker makes, CDP and PDF are Chromium's alone, and this
headless Firefox has no WebGL. With a server that is really stopped, both engines open puzzles, library and Games Room.

## Not verified

Safari on an iPhone or a Mac, a physical phone, a screen reader. Playwright's WebKit is Safari's engine on Linux.
Safari on an iPhone is known to zoom in on a field whose text is smaller than 16 px, as the library's search is; that
does not show here.
