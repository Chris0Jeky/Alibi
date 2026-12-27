# Hint carries a crime scene to its last person

Branch `feat/scene-hints`, on top of #1031.

Hint could place somebody only while a person had one square left, or a single clue made it so. On 37 of the 43
crime scenes it stopped before the end: it said that a row belongs to somebody, and said the same again at the
next tap, or it gave a general tip.

`sceneAhead` in `src/insights.js` goes on from there. It keeps the squares each person has left, and takes squares
away by the rules a player uses: a clue about two people, a row or column that only one person can take or that
one person needs, two people who need the same two lines, and the victim's room with exactly one suspect. When
nothing follows, it supposes a square and shows who is then left without one. Every square taken away remembers
its step, so the hint tells the steps that the answer rests on, oldest first, and ends in one placement.

- It reads the clues and the board, never the stored answer.
- A broken rule is still named first, with its squares.
- After a wrong placement it ends in "Revisit an earlier placement", never in a finished board.
- The app shows each supposition on a line of its own. A reason of more than 1,200 letters plays out only the
  first supposition and names the others in a sentence each.
- The reasoning file, which loads only when Hint is pressed, grows; its limit is raised in
  `tests/insights-delivery.test.cjs`.

## Verified

- `tests/hint-scenes.test.cjs`: hints alone place everybody in all 43 scenes, and from half-filled boards every
  hint is the right square. One test reads each reason sentence by sentence, as a player would, and asks that it
  follows from the clues, the board and the sentences before it.
- An independent review compared the placements with a search of its own on the 43 scenes, 4,300 partial boards and
  55,000 generated scenes: none was wrong. It also found that half of the first version's reasons skipped steps
  and that a broken rule was hidden; both are fixed.

## Not verified

- No person has judged whether the long reasons are pleasant to read. The middle one has about 470 letters, and the longest about 2,250.
