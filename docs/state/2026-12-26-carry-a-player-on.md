# The front page leads back into a puzzle or a story

Branch `feat/carry-on`, on top of [hints beside the board](2026-12-26-hints-beside-the-board.md).

A first visit on a phone starts well: one button, a short case, a chapter solved. Then the front page lost the thread.
Its first screen had nothing to press but the tabs. A puzzle in progress was 1,000 pixels further down, and the next
chapter of the story was not offered anywhere on the page.

- The first screen now goes on from what was played last, with one button: **Continue your puzzle**, or "The Last Light
  at Bellweather, chapter 2 of 6: Accounts before the squall" and **Read on**. A player with nothing open and no story
  begun is offered one.
- The letter on the desk keeps the open puzzle. Where it stands beside the opening and would say the same, the opening
  stays quiet.
- A chapter in progress opens inside its casebook, so that its end leads to the next chapter. Before, it opened as a
  loose puzzle. This holds for continuous stories; the records of an anthology stay ordinary puzzles.

From playing PR 1036 to its end:

- With both grids of an Alibi file full, Hint gave a general tip. It now says that one thing is left, and asks the
  question. A hint about the second grid opens that grid; before, half of them spoke of a grid out of sight.
- A witness hint tested the same first person every time. It now tests each person in turn, a step at a time, and marks
  the accounts that would be true. It leaves the name to the player.
- Chapter six of The thirteenth stroke put the clockmaker's apprentice in the bakery with the handbells, and the captain
  of the ringers in the inn with a lantern. The labels have changed places: the apprentice is in the workshop with the
  lantern, the ringer has the handbells. The clues keep their logic, so a saved board stays right.

## Verified

- `tests/dossier-witness-insights.test.cjs` on every official Alibi file and witness file.
- `tests/browser_mobile_qa.py` (first screen at 390×760 and 1280×800) and `tests/browser_hint_steps.py`.

## Not verified

- A real phone, Safari, a screen reader.
