# The looks on the pages of the Android preview

Branch `feat/looks-android-pages`, on top of #1028. The preview app now has the looks where the site has
them; the exception in `dressed()` is gone.

## Why the emulator crashed

With the looks on ordinary pages, the emulator of `Verify Android native host` died in most runs. It was
booted cold again and again on two runners with patched copies of the same app:

| App                                       | `-gpu swiftshader`                  | `-gpu swangle`  |
| ----------------------------------------- | ----------------------------------- | --------------- |
| `main`, looks around puzzles only         | 0 crashes in 12 (one never started) | not tried       |
| looks on every page                       | 5 crashes in 11                     | 0 crashes in 11 |
| looks on every page, no light behind them | 2 crashes in 10                     | not tried       |

- The program that dies is `qemu-system-x86_64-headless` on the runner, not the app or its web view. An
  app inside a phone cannot do that to the phone's own drawing hardware.
- Four memory dumps from four boots stop at the same place: the same offset in code that the software
  renderer writes while it runs, with the same values in the registers that hold sizes.
- Earlier runs took one style after another out of the looks. No single one ended the crash.

So the smoke test now asks the emulator for ANGLE on the same software renderer (`swangle`). It checks
all that it checked before. The run prints the driver it got.

## Not verified

- Which instruction in the renderer is wrong, and in which emulator version it is mended.
- A physical phone. Nothing here says how fast the looks draw on a cheap one.
