# Castle citation feedback

A rejected case check reports one stage-level message for verdicts and source sets. While that
rejection is shown, each Sources group references the existing status element with
`aria-describedby=case-status`, and the verdict selects keep their existing invalid marking; the
association is intentionally stage-level because the UI renders a single message rather than
identifying an individual wrong group. Editing a citation or verdict clears the association and
`aria-invalid` when the status changes to `Draft saved.`.

The browser regression was first run on the branch base with a citation-only rejection at 320
and 1280 pixels. The refreshed test checks all three Sources descriptions and their removal
after edits, and also checks a verdict-only rejection uses the same stage-level association
while keeping the draft. Both rejected checks carry verdicts and non-empty source selections,
so the receipt expectation records two reasoning rejections and no incomplete rejections. The
full case journey covers offline, backup and stale-save checks.
The emitted player was 16,440 bytes (strictly below 16,448). To stay under that unchanged
ceiling, the unrelated receipt and install copy were tightened alongside the feature; this is
budget compensation, not a copy redesign, and leaves 8 bytes of headroom. These are browser
and build checks, not physical-device or screen-reader acceptance. Exact-head Castle CI
verifies the refreshed assertions. See [HUMAN_TODO.md](../../HUMAN_TODO.md).
