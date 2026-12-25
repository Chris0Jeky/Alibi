# Every page can be read in Evening

Branch `fix/evening-words`, after [a bow of its own](2026-12-25-a-bow-of-its-own.md) (#1026). `browser_looks.py`
measures the text of the puzzle screens; nothing measured the pages around them.

## What was wrong, and is not any more

In Evening:

- "Pause harbour" in the living atlas was light on light (1.1 to 1). So was every chosen quiet button, like the
  strength of the keeper in Lantern Duel (2 to 1). One rule for quiet buttons outranked the buttons that have
  a ground of their own; it now has the weight of a class.
- The letters of the beds in Lantern Gardens (1.3 to 1), the X and O beside the players' names, the painting's title
  link and note, and the numbers of the workshop's steps.

In Paper, a little under 4.5 to 1: the painting's note, the O, the bed letters, the points on a Pocket Borough
square, "After hours / preview" and the handwriting on the desk's note.

## Test

`tests/browser_page_contrast.py`, a new step of `check.yml`: 19 pages at 390 px in both appearances, the text
against the pixels behind it. It names what is drawn and says nothing (the colon of the wordmark, a cover's
serial, an empty plot). On the previous source it reports 10 pages in Evening and 7 in Paper.

## Not verified

A physical phone, Safari, Firefox. Dialogs, the castle, the Quiet Wing and the labs are not walked. At 1366 px one
small heading over the news measures 4.4 to 1. The white initials on the tan and rose people tokens stay a palette
choice for the owner.
