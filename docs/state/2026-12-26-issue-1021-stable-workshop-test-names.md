# Make the workshop worker's eight malformed-response cases comparable

In four [#1001](https://github.com/Chris0Jeky/Alibi/pull/1001) specialist jobs studied for [#1021](https://github.com/Chris0Jeky/Alibi/issues/1021), all 2,761 tests passed. We compared the indent level, outcome, ordinal and full case label for every TAP record, keeping nested tests and duplicates. **2,760 matched**. One label serialized an entire puzzle with a different generated ID in each job. `createSceneDraft` gives it a timestamp-based suffix; merely sorting records or dropping elapsed times does not resolve the mismatch.

Use fixed, descriptive labels for the eight malformed response fixtures. The response values and all assertions are unchanged, including rejection, clearing verification, keeping the comparison empty and no save writes. The puzzle generator, actual IDs and product code are untouched. This change also avoids printing a full puzzle in a test name. Case-keyed history dashboards should expect new names for these eight cases once, not eight new tests.

**Local control:** two independent processes against baseline `433605be` passed 86/86 each but disagreed on 1 of 86 ordered TAP case records. Two processes after the edit also passed 86/86, kept all 8 malformed cases and agreed on all 86 records. SHA-256 of the ordered unindented `ok N - ...` lines with LF/newline: `74df004904f4ae966d03c965ad5c6504adb9178952a5e03211a3e84d0520c28d` on both. Prettier passes. This is evidence for this file, not a full hosted equivalence or performance claim.

Reproduce from the root, then compare the two case inventories:

```sh
for i in 1 2; do
  node --test --test-reporter=tap tests/workshop-worker-race.test.cjs > "/tmp/workshop-$i.tap" || exit 1
  grep -E '^(not )?ok [0-9]+ - ' "/tmp/workshop-$i.tap" > "/tmp/workshop-$i.cases"
done
diff -u /tmp/workshop-1.cases /tmp/workshop-2.cases
sha256sum /tmp/workshop-1.cases /tmp/workshop-2.cases
```

No required checks, job statuses, saves, CI triggers, deployment or [owner decisions](../../HUMAN_TODO.md) change. This does not justify removing an unmatched assertion or normalizing failures.
