# The Quiet Wing can be read in Evening

Branch `fix/rooms-and-dialogs`. The Quiet Wing, the castle, the two labs and the dialogs were walked in Chromium at
390 and 1366 px, in Paper and Evening: every room, one board of each family, every kind of button once.

## What was wrong, and is not any more

- **Quiet Wing in Evening:** its palette turned light, and the surfaces with a colour of their own did not. Words were
  1.0 to 1.7 against their ground: the buttons over the realm, the names of pots and flowers, the notice under every
  classic, the numbers of the Lo Shu, the banks of the river, "Exit Zen", and every main button. A scene
  (`.world-wrap`, `.pet-stage`, `.garden-stage`, `.classic-board`, `.specimen`, `.folio-stage`) now stays daylit and
  keeps the paper palette for what stands on it; every other surface follows the page. A new token, `--on-green`, is
  the ink of the main button, and `--gold-ink` is gold that is read rather than looked at.
- **Quiet Wing in Paper:** its secondary words were 3.7 to 4 to 1, the notes of unearned stamps 1.7.
- **Boards of the wing:** the visits of the knight were white on pale green (2.5), and the walls of Archive Heist were
  the lightest squares in Evening, while its legend calls them dark. "Stronger contrast" in Evening made pale surfaces
  lighter under light words; it no longer does.
- **Matching pairs:** the board shrank to its content, so on a phone a card was 38 px and its number fell out of it.
- **Escape rooms:** objects and actions stood in one loose row, with bullets beside buttons that touched. Each object
  is a card now. An empty answer line no longer shows as a green bar, and buttons in the castle do not touch.
- **Labs:** the second row of buttons touched the first, and the note under the feedback buttons touched them.
- **Lessons:** the empty squares of a lesson had no name for a screen reader; they are "Square 1 target" and so on.
- **The film window** on the front page had grey words on dark blue (2.4 to 1 in Paper) and no name for a screen reader.
- The greenhouse painting in the garden shows no black edge.

The other dialogs, the castle's own rooms and the labs' text were clean in both appearances.

## Test

`tests/browser_quiet_contrast.py`, a new step of `check.yml`: 26 rooms and boards at 390 px in both appearances,
with and without stronger contrast, every word against the pixels behind it, through the shadow roots; the pair cards; the escape-room controls and
windows down to 320 px; the film window. The previous source fails it.

## Not verified

A physical phone, Safari, Firefox, a screen reader. Drawings with words in them are not measured.
