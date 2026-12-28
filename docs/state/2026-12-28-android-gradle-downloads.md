# The Android check keeps the libraries that Gradle downloads

**Why.** `Verify Android native host` failed on main twice for no fault of Alibi's: runs 51843240868
(25 December) and 52174079523 (27 December, green on its second try). Each time
`repo.maven.apache.org` answered 429 "Too Many Requests" in the Gradle step. Every run asked it for
every library again.

**What.** The workflow restores `~/.gradle/caches/modules-2` before the first Gradle build. A run on main
that passed every step, the emulator included, saves it when the lock files or the verification metadata
have changed since the last save. Pull requests only read it.

**What stays as strict as it was.** `--dependency-verification=strict` compares each restored library file
with `android/gradle/verification-metadata.xml`, as it does a downloaded one. Tried on Gradle 8.14.3 in a
small project: a restored folder builds offline, and a changed restored jar stops the build. Gradle itself
is still downloaded on every run, because the wrapper reads its checksum only when it unpacks it. No
compiled output is kept.

**Known.**

- Gradle's own notes about the libraries, in the same folder, have no entry in the verification metadata.
  Only a run on main can write what main reads.
- The first run on main after this still downloads everything, and so does the first one after GitHub
  drops a cache that nobody read for a week.
- A new save starts from the old one, so old versions stay in it, and a damaged one would stay too. Raising
  `v1` in both `key` and `restore-keys` starts afresh.
