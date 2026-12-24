# The crime scene table's look lives in tokens

Branch `feat/table-look-tokens`, from `6d781ca6`. Prepares the table for a second look; adds none.

## Changed

- `src/table.css`: every colour and material that still sat in a rule (the wood, the pressed key, the
  gold button, the clue rules, the disc rim and face, the stamp) is now a `--tb-*` token in the first
  block. A second look starts as a block like `html.tb-daylight`: it names what differs and leaves
  the rules alone.
- Three colours moved a little where two near-equal values became one: the shade behind the clue
  sheet is neutral black, the ink on a pressed key matches the ink on the gold button, the hover in
  the more menu is the gold wash instead of grey.
- `tests/table-tokens.test.cjs`: a rule may name only black and white (shadow and shine), and every
  token used has a value in the first block.
- Table chunk: 45,744 bytes, 16,037 gzip, 347 bytes under its ceiling. Nothing added at startup.
- A tap lost on a first visit, found by the hosted run of `tests/browser_september_feedback.py` and
  repeated here in one run of three. When the offline setup finished, `src/app.js` drew the page
  again up to three times; a drawing between lifting the finger and the click took the square away.
  A puzzle in play is now left alone unless a real update arrives. A first install also no longer
  counts as an update.

## Verified

- `tests/browser_table.py`: all checks pass at 390 and 1280 px and the small sizes.
- Its 14 pictures compared with those from `6d781ca6`: the same, apart from rounding and frames
  caught mid-animation, which differ in the same way between two runs of one build.
- After the fix that suite passed six times out of six. `tests/browser_table.py` keeps a check that
  fails without it.
- The token test fails when a rule gets a hex, `oklch()` or named colour, and when a token is removed
  or left empty.

## Not verified

- A second look itself. Not checked on a physical phone.

## For whoever adds a look

- A token in the first block is resolved there, so it cannot use `--hue`, which each disc sets.
- `--tb-text` and `--tb-glow` serve both the bare table and the glass panels. A look with a light
  table and dark panels must also set those two on `.tb-dock`, `.tb-tray` and `.tb-ask`.
- Review: Codex Terra (`gpt-6.1-terra`, high) found no fault in the styles and two gaps in the test,
  both fixed.
