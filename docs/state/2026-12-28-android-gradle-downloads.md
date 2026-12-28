# The Android check keeps what Gradle downloads

**Why.** `Verify Android native host` failed on main twice for no fault of Alibi's: runs 51843240868
(25 December) and 52174079523 (27 December, green on its second try). Each time
`repo.maven.apache.org` answered 429 "Too Many Requests" in the Gradle step. Every run asked it for every
library again.

**What.** The workflow restores `~/.gradle/wrapper/dists` and `~/.gradle/caches/modules-2` before the Gradle
step. A build on main that passed the step saves them, when the lock files, the verification metadata or the
wrapper properties have changed since the last save. Pull requests only read them.

**What stays as strict as it was.** `--dependency-verification=strict` compares each restored library with
`android/gradle/verification-metadata.xml`, as it does a downloaded one. Tried on Gradle 8.14.3 in a small
project: a restored folder builds offline, and one changed byte in a restored jar stops the build. No
compiled output is kept.

**Known.**

- The first run on main after this still downloads everything, and so does the first one after GitHub drops
  a cache that nobody read for a week.
- `tools/android-native-scope.cjs` decides as before when the native build runs at all.

**Also tried on main at `73edbacb`, with no change needed.** The three looks on 25 pages in Paper and
Evening, all eight chapters of "The thirteenth stroke", the phone layout, and hints followed as far as they
go on eight families, in Chromium 151, Firefox 153 and WebKit 26.5: the same steps in each, none wrong. With the processor slowed four to six times
the slowest Sudoku hints hold the page for 1.3 to 2.6 seconds; #1041 is the open change for that.
Simulated windows, not a physical phone.
