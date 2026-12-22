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

## Verified

- `tests/browser_table.py`: all checks pass at 390 and 1280 px and the small sizes.
- Its 14 pictures compared with those from `6d781ca6`: the same, apart from rounding and frames
  caught mid-animation, which differ in the same way between two runs of one build.
- The token test fails when a colour is put back into a rule.

## Not verified

- A second look itself. Not checked on a physical phone.
