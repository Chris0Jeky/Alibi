# Long pieces in the Block Cabinet tray

Branch `fix/tall-piece`. In the enhanced Block Cabinet, pieces four and five squares long were larger than
their card. On a phone Five down reached 12 to 17 px over both edges, with its name on the card's border;
on a tablet held upright Five across ran 15 px into the cards beside it. The squares of a long piece are now
drawn smaller in the tray (`--square` in `src/block-cabinet/style.css`); shapes up to three squares keep
their size. The card's padding and gap went from 10 to 6 px. The board and the dragged piece are unchanged.

`tests/browser_block_cabinet.py` draws all shapes in a card at 320, 390, 820, 844 and 1440 px; it fails on
the version before. Verified in Chromium, and that test's shape
checks in Firefox and WebKit. Not verified: a physical phone, Safari itself.
