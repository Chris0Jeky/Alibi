# Save transfer checklist

**Changed.** Reconciled the README and deployment guide with the current export controls. The combined Settings export covers four main areas and can be partial. Added separate instructions for challenges, Eclipse Lab, Timeline Desk and Cascade Cabinet, plus a reminder to verify restored saves before retiring the old copy. [Owner decisions](../../HUMAN_TODO.md) are unchanged.

**Verified.** Matched the Settings label and read-failure wording, the optional areas and their export labels against source at `f089f65b08ff4733f7ab72e6fc0e7b47ce4f6bc5`. Checked the new local targets and headings and compared the old and new migration guidance. No application source or data changed. Refreshed onto `origin/main` `687e5a03`; the three-file documentation diff and the referenced controls and heading targets are unchanged, and `git diff --check` passes.

**Not verified.** No browser migration, older hosted build, Android transfer, live origin, runtime suite or deployment was exercised. The checklist applies to optional areas available in the old build; it does not claim an older version has all four options or that the destination can restore all formats.
