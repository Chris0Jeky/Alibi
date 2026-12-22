# The lamplit table, crime scenes first

The owner picked the Lamplit table on 2026-12-22. Crime scenes now open on it: a lit paper plan, the people in a tray, a slip of the clues that matter now, one way back and one large way on. The other twelve families play as before.

## How it is built

- `src/table.js` and `src/table.css` are one optional hashed file (13,740 bytes gzip), fetched when a scene opens. If it is missing or takes over four seconds, the ordinary scene page opens instead. The standalone file always uses the ordinary page.
- The file draws and reads input only. Every move goes through the reducer actions `src/app.js` already had, so saves, undo, hints, pauses and rehearsals are the same. No save format, storage identifier or puzzle changed.
- Every colour, material and light is a `--tb-*` token in the first block of `src/table.css`. Rules, drawing and input are separate sections of `src/table.js`.

## Choices made, and how to reverse them

- Lamplight is the default whatever the app theme. Daylight, unlit squares and plain light are in the "..." menu. They are kept in this browser under a new `alibi:table:v1` key, which is not in backups.
- The light turns plain on devices reporting 2 GB of memory or less, and after two lamp moves drawn at under 30 frames a second. With reduced motion there is no lamp and nothing moves.
- Offline, the ordinary scene page opens until the table has been seen once online. Then it joins the release's cache. This keeps the first download at its size.
- A clue shows "fits" or "does not fit" as soon as its people are placed. The final question takes one tap on a suspect, with no separate confirm.
- Printing uses the ordinary page.
- To go back to the ordinary page for everyone, set `table: null` in the configuration `tools/build.cjs` writes.

## How this carries to other families

- As it is: the table, lamp, title bar, tools, slip, question and ending. None of them knows about crime scenes.
- Alibi files and Witness statements next: they already have people and clues, so the tray and slip fit. Their boards are tables of marks and need their own drawing.
- Grid families (Sudoku, Binary, Futoshiki, Trail, Picture Logic, Lantern, Tents): the paper and light fit, the tray holds digits or symbols, and lighting open squares must stay off by default because there it solves the puzzle.
- Bridges, Aquarium and Network draw their own boards. They would take the room and tools only.
- Larger grids need the zoom they have today, so "the whole plan always on screen" cannot hold for 15 by 15 on a phone.

## Limits

- Simulated viewports in Chromium only. No physical phone, screen reader, Android build or deployed origin was checked.
- The slow-frame fallback was tested by slowing frames down, not on a slow phone.

[Owner decisions and manual checks](../../HUMAN_TODO.md)
