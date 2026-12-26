# The five games on a laptop screen

26 December 2026.

In a window 800 px high the board of Lantern Duel began at 580 px, Tic-Tac-Toe at 493, Pocket Borough at 411 and
Archive Heist at 430. A banner, a tall heading, the choice of opponent and its strength stood above them, so a player
scrolled to see the whole board and lost the score.

The phone rules in `src/club.css` now also hold for windows from 601 px wide and between 501 and 1,100 px high. `--more`
is what the top of such a page takes beyond a phone's. The heading takes one row, the opponent and its strength come
after the board, and the board gives up height so that the turn line and Undo stay in view at 800 px. Boards keep their
largest sizes. Windows over 1,100 px high are as they were.

The mark in Tic-Tac-Toe follows the size of its board. It followed the width of the window, and on a small board in a
wide window it stretched its row.

At 650 px high Pocket Borough still scrolls for "Build here", and so do the largest Archive Heist rooms for the arrows.

`tests/browser_games_phone.py` also opens the games at 768 by 1024, 1280 by 800 and 1366 by 650.
