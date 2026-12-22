# Board-first play screen, one way back, one way on

Behaviour only, in the current look. The Lamplit table design the owner picked on 2026-12-22 builds on this order.

## What the audit found (0.16.0, Chromium, 390 by 844 and 1280 by 800, all 13 families)

- Phone: the board started at y 289 or lower, under a heading, an instruction and, in scenes, the people. The Undo, Redo, Hint and Check row sat at y 786 or lower, under the fixed bar at 779. In a scene that row was at 972.
- Desktop: the board started at y 343 to 473 and ended at 811 or lower, so its last row was cut off and no control was visible with it.
- Undo and Hint were drawn twice on a phone. How to play was drawn twice. The way back was drawn twice, and three times once solved.
- Back always opened the family list, whatever shelf, filter or place in it the puzzle came from. In a Castle practice puzzle the arrow went to the collection while the banner went to the Castle.
- Solved boards still offered Hint and Check. The next puzzle was under the bar or below the fold in most families, and completion had four wordings.
- Text of 9 and 10 px (7 px room letters in scenes) remains on the play page. It is left for the new design.

## What changed

- Order for every family: board, people (scenes), the reply or instruction, controls, conclusion.
- One set of tools. A phone docks it at the bottom (Evidence or Guide, My notes, Undo, Redo, Hint, Check); a wider screen keeps it at the bottom of the window while the board is in view. On windows under 860 px tall the board narrows so all of it clears the tools.
- When solved, the same bar holds one large way on, and Hint and Check leave.
- One way back, which names its place; the solved card and the practice and rehearsal banners no longer repeat it. Leaving while a puzzle is still downloading uses it too. It returns to the desk, shelf, journal or workshop the puzzle was opened from, with filters and scroll position kept; a chapter returns to its casebook and Castle practice to its room. A puzzle opened by its address returns to its family list.
- Completion says "Puzzle solved." or "Case closed." everywhere.
- Arrow keys scroll the chosen square clear of the tools.
- A pause also hides the last answer's reply and the final question, and brings Return to the puzzle into view.
- Zen mode on a phone keeps the docked tools.

No save format, storage identifier, puzzle or budget changed.

## Limits

- Simulated viewports only; no physical phone, Android build or deployed origin was checked.
- A shelf filtered by technique fills in after it opens, so its scroll position can land short.
- The browser's own back button still opens a shelf at its top, and its forward button can record a wrong shelf position.

[Owner decisions and manual checks](../../HUMAN_TODO.md)
