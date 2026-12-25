# Eclipse Lab feedback-draft navigation (#977)

## Scope and root cause

Baseline: `5203bb4a2dfaeff60b40712ebe4d90c07d919fab`. Timeline's half of #977 was handled by #984. Eclipse retained drafts in its existing module-level map across routes, but its lobby/backup surfaces gave no level links and its flush error named only the activity.

- The Eclipse lobby and in-level notebook show an accessible notice identifying the exact dirty experiment(s), with direct links to their existing routes.
- Typing the first change updates the notebook's notice without replacing the current controls; saved or discarded drafts disappear individually. Export/update/restore protections still inspect all drafts and report the dirty experiment names. No changes to draft keys, persistence, restore, conflict handling, content, feedback submission or Timeline.
- Existing build limits retained.

## Evidence

- Browser red at original source: after filling Constellation 2 and returning via All experiments, the new regression timed out because no linked notice existed (real local Chromium, not a fabricated DOM).
- Browser green: `CHROMIUM_PATH=/tmp/chromium PYTHONDONTWRITEBYTECODE=1 python3 tests/browser_eclipse_lab.py` passed existing 320/390/1280 journeys. The new 320/1280 coverage creates two drafts, checks live links and named export/flush blockers, uses keyboard navigation back to preserved text, saves one/discards the other, and inspects the subsequent downloaded local backup. No external feedback was submitted. Inspected both synthetic screenshots for the notice, link affordance and wrapping.
- Changed web build: Eclipse 64,537 bytes (<65,536), up 516; Timeline unchanged 48,012 (<49,152).

- Full `npm run verify` passed on local clean implementation commit `1da616ebd25915ea50e12ce6b65b5c9c432787e8`: Prettier, web/Android static payloads; 2,767/2,767 Node tests, 0 failures/skips/cancellations, Quiet Wing engine and adapter suites (123 adapter assertions). Node suite elapsed 534.757 seconds. Post-suite `node tools/check-test-build.cjs` passed with clean source and both actual payload digests; .183s local wall.
- Repeated the new regression alone at 320/1280 against those exact clean verified generated payloads; both passed. The earlier complete browser run used the same changed code/test bytes before the local commit.

## Not verified / residual risk

The connector-created draft's commit contains source/test bytes identical to the locally tested implementation plus this Markdown handoff. GitHub-hosted exact PR head checks, actual public primary/fallback served origin, physical phone/TalkBack, and native installed application were not exercised; local Android validation was the static payload only. Current drafts remain session-local across mounts as before; this does not make unsaved text survive a full reload or transmit it. Owner choices in HUMAN_TODO.md remain unchanged. No deployment, merge, review request or manual CI dispatch.

