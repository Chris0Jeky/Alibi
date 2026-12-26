# The thirteenth stroke

One continuous casebook in eight chapters, about 49 minutes by estimate. Nobody dies in it. A town
clock strikes one too many on the night before its hundredth birthday, its keeper is bolted into
the clock room, and the centenary box stands empty.

The case asks three questions that sound like one: who emptied the box, who shut Ada in, and who rang
the thirteenth stroke. The first answer is not the culprit of the other two.

## What each record shows

| Time  | Record                   | Board              | What it proves                                                                                                           | What it leaves open                                      |
| ----- | ------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| 22:40 | `stroke-witness-key`     | Witness statements | Nell took down the tower key.                                                                                            | What she did with it.                                    |
| 23:15 | `stroke-futoshiki-bells` | Futoshiki          | The practice ended on bell 5; its rope hung loose beside the box.                                                        | Who touched the rope.                                    |
| 00:00 | `stroke-scene-midnight`  | Crime scene        | Only Victor was in the clock room with Ada. Nell was not in the tower.                                                   | What he came for.                                        |
| 00:20 | `stroke-nonogram-dust`   | Picture logic      | His mill badge, a swallow, was pressed into the dust of the lid.                                                         | Whether the box still held anything.                     |
| 00:35 | `stroke-trail-frost`     | Number trail       | One person wandered from the tower to the mill gate and carried nothing heavy.                                           | Where the contents went.                                 |
| 01:10 | `stroke-dossier-parcels` | Alibi file         | Nell had the brown paper parcel, and she had gone before midnight. If it came out of the box, the box was empty by then. | Why she took it.                                         |
| 02:00 | `stroke-lightup-street`  | Lanterns           | The street was lit, and the school windows were bright until three: she was copying a book.                              | What the book says.                                      |
| 11:45 | `stroke-witness-last`    | Witness statements | Victor rang the thirteenth stroke, by backing into the tenor rope.                                                       | Nothing: the ending tells what was in the book, and why. |

A record is an artefact of the night wherever the rules allow it. Change ringing is a Latin square, and
"heavier than" is an inequality; a row of footprints is a number trail.

## Facts to keep

- Nell is not among the five people of the floor plan. The sixth record leans on that.
- The other ringers and the photographer are above or below the clock room at midnight, never on the way out:
  Victor came and went unseen. The constable kept them indoors after that, so the frost holds one trail.
- The mill gate is five steps from the tower door. The trail covers the square because Victor could not decide.
- The box has a lid and no lock. Nell needed only the key to the clock room.
- The last bell of the card is not printed on it. The trail ends in a corner of the board.
- The puzzle definitions are published contracts: a change needs a new revision.

`tests/case-thirteenth-stroke.test.cjs` holds the text of each chapter against its board.
`tests/browser_invitation.py` plays both continuous casebooks to their endings.
