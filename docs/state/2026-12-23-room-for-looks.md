# Room under the size limits

Branch `feat/room-for-looks`, from `9bac1bda`. The two new looks and sealed cases for every family need
bytes, and the limits were full: 185 left at startup, 7 in the offline shell. No limit was raised and
nothing a player sees was removed.

## Changed

- The harbour's drawing (`src/atlas.js`, only used by `#/lab`) is now a precached chunk of its own. It
  loads when that page opens and works offline as before. If it cannot load, the page says so, and
  coming back tries again. The standalone file still carries it.
- 27 class names that no source, content or test file writes any more are gone from the stylesheets:
  the old home page cards, the old play page frame and the old lesson boxes. 5,293 bytes of source.

## Room now

| Limit | Before | Now |
| --- | ---: | ---: |
| Application JavaScript, gzip | 185 | 2,602 |
| Offline shell, bytes | 7 | 3,899 |
| Stylesheet, gzip | 272 | 1,140 |

## Where more could come from

The rules engines are in the offline shell twice, once in the application and once in the import
worker: about 61,000 bytes. Sharing one file would free them, but it changes how the worker starts.
