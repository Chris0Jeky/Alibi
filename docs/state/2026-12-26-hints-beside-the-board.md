# A hint stays beside the board, one step at a time

Branch `feat/hint-steps`, on top of `feat/players-batch` and `feat/signal-hints`.

A hint opened in the middle of the screen, over the board that it spoke about: a player read "D5 is a moon", closed
it, and looked for D5. The longest reasons, in crime scenes, ran to 2,272 letters in one piece.

- **Show the step** now docks the sheet at the bottom of a phone, or at the lower right of a wide or sideways screen,
  without the blur. The page scrolls only when something would be covered.
- The squares that the step speaks of are marked on the board: a solid edge where something goes or is supposed to go,
  a dotted edge for the others. The marks go when the sheet closes. They are no notes and save nothing.
- A wrong entry ("Revisit") is named the same way, beside the board.
- A reason of 320 letters or more, in three or more parts, comes a step at a time, with **Back**, **Next step** and
  "6 of 25". Inside a supposition the sheet repeats what is being supposed and keeps that square marked.
- On a small phone the words scroll before a button or a square is covered.

`parts` and `walk` live in `src/insights.js`, which loads only when Hint is pressed. `parts` changes no word of a reason.
An aquarium keeps the marks that it had, on its tank and its numbers.

## Verified

- `tests/hint-steps.test.cjs`: the parts of every long crime scene, trail, aquarium and signal reason read together are the
  reason, word for word.
- `tests/browser_hint_steps.py`, in Chromium on GitHub's runners, at 390×763, 360×640, 844×390 and 1280×800: ten
  boards, every step. The marks are the squares that the text names, none is covered, the buttons stay in reach, and
  the focus lands on a button that carries the text for a screen reader.

## Not verified

- A real phone, Safari, a screen reader.

## The last step of an Alibi file

Trying the pull request showed two small things. Hint asked "Who carried the missing object?" where the page's own words
name the object, and it still offered "Reveal one step" with nothing left to reveal. The page and Hint now ask the same
question, with the object in it ("Who carried the black logbook?"), and Hint offers a reveal only while there is one.
