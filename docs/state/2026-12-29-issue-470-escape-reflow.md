# Keep escape-room text and focus in reach

The Castle escape rooms now wrap oversized titles, object buttons and dialog
headings. When the inspector has too little space beside Close, the heading moves
below it. Closing the inspector or cancelling a restart returns focus to the
button that opened it, including after a WebKit tap.

## Reproduction

At 320 px on `8b50bb04`, doubling the computed font sizes pushed Counterweight Loft
90 px beyond its page and the Rehearsal press 33 px beyond its dialog. Maintenance
hatch extended 37 px beyond its card. The same checks now fit. These are text-size
simulations with a fixed viewport.

In WebKit a tap or mouse click on the press left the main page focused when
Castle recorded the opener. Closing the window returned focus to the page. The
keyboard already worked. The new tap tests failed for the press and for cancelling
a restart. Both now pass. Opening a worked answer inside an existing dialog keeps
the original return target.

## Checks

- `npm run build:web` at `570a5485` produced `c8586021fef8`. The local server
  returned HTTP 200 and all 67,979 bytes of `rooms.e716a6efda5f.js` matched the
  build. The room limit is 90,112 bytes. The main Castle script was unchanged.
- The Castle asset, room and host Node tests passed 16 checks. The seven asset
  and host checks passed again after the focus fix.
- `python tests/browser_castle_escape.py` passed 30 checks on the built app at
  320 by 740 and 844 by 390. The same Chromium runs check both 44 px target
  dimensions and doubled text in the list, rooms, inspectors and worked answers.
  Five portrait walkthroughs used touch, forced colors and reduced motion. The
  landscape walkthroughs used mouse input. Tidekeeper retained its keyboard,
  draft, save and recovery checks.
- The `rings` part of `tests/browser_safari_firefox.py` passed six checks each in
  WebKit and Firefox. In a separate WebKit probe the press regained focus after
  a tap, mouse click, keyboard activation and a tap after explicit focus.
- Inspected the press at 320 and 1280 px. A separate 320 px check in Chromium,
  Firefox and WebKit measured 264 elements across Counterweight Loft and
  Printmaker's Cabinet. All measured fonts doubled and none overflowed by more
  than one CSS pixel. Long words can wrap across lines.

These are headless browser results for [#470](https://github.com/Chris0Jeky/Alibi/issues/470).
Physical-device, screen-reader and TalkBack acceptance remain open. No deployment
or change to puzzles, saves or owner choices. [Owner decisions](../../HUMAN_TODO.md).
