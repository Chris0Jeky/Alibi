# The Lamplit table is live, and the rating row under it

## What is live

On 2026-12-22 at 14:33 UTC the primary Cloudflare site went from commit `12b1c780` to `95b04ffa`, on the owner's yes to one deploy. It carries #997 to #1000 and everything merged since 9 November.

- Worker version `4d27fa8f-4834-4d02-8241-27349c64b303`. Before it: `d484a05f-2b00-4166-801e-ee4c18eba833`.
- To go back: `npx wrangler rollback d484a05f-2b00-4166-801e-ee4c18eba833 --config wrangler.jsonc`.
- The version label is still 0.16.0. No release record was written, so "What's new" does not mention the table.
- The storage code is byte for byte the same in both, so nothing was migrated.

Checked there afterwards: every served file against the build; a browser profile that started on the old version took "Save & update" and kept a half-played scene, a solved scene and a sudoku; a crime scene played to the end at 390 and 1280 px, stayed solved after a reload and opened offline.

The first probe, seconds after the deploy, still saw the old build and failed. Twenty seconds later it passed. All five hosted workflows passed at `95b04ffa`; the Android host job needed two reruns, once for a WebView that did not answer in ten seconds and once for Maven Central refusing with 429.

## What this change fixes

On a solved scene the "How was it?" buttons were cream on white, a contrast of 1.2 to 1. Only the primary address adds that row, so no local or hosted check had drawn it on the table. The buttons now follow the table's colours in lamplight and daylight.

`tests/browser_table.py` serves the local build under the primary address, as `tests/browser_voices.py` does, and measures the contrast. Without the fix it fails at 1.2.

This fix is not live. It needs a second deploy, which is the owner's to allow.

## Limits

- Simulated viewports in Chromium only.

[Owner decisions and manual checks](../../HUMAN_TODO.md)
