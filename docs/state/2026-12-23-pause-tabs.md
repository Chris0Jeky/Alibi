# Side tabs during a pause

Branch `fix/pause-tabs`. A side tab (Clues, My notes) used while a puzzle is paused keeps its focus and its
place on the page. Before, the focus jumped to Return to the puzzle in every browser, and in Safari, which
does not focus a tapped button, the page scrolled away from the tab as well.

`tests/browser_core_cabinet.py` fails four of its checks on the version before and passes now, in Chromium
at 390 and 1280 px. Not verified: Safari itself, a phone, a screen reader.
