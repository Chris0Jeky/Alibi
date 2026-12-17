# Issue #937: crossed-out puzzle cell contrast

Refs #937. Prepared in `codex/issue-937-cross-contrast-20261217` from `b09584f5`.

## Changed

- `src/app.css`: `.cell .cross` and
  `.board-scroll.large-grid:not(.zoomed) .nono-cell .cross` now use `color: var(--muted)` instead
  of the hard-coded `#89917e`. Geometry, size/weight, diagonal-line pseudo-elements, accessible
  labels and the forced-colors override are unchanged. No new token or budget ceiling was added.
- `src/club.css`: removed `.derived-mark .cross` from the `#78a295 !important` rule (which
  otherwise overrode both cross rules and measured 2.73:1 light / 4.47:1 night). Derived crosses
  now use the same `var(--muted)` colour and forced-colors handling; the non-colour dot
  (`.derived-mark:after`) and accessible labels still identify derived marks.
  `.logic-cell.derived-mark` keeps its existing tint.
- `tests/cross-contrast.test.cjs`: parses the theme token blocks and cross rules from
  `src/app.css`, asserts both cross forms resolve through `var(--muted)`, keeps the compact
  diagonal/forced-colors machinery in place, checks WCAG text contrast >= 4.5:1 for light,
  night, contrast and night+contrast, and guards that `src/club.css` no longer overrides derived
  cross colour while keeping the derived dot and logic-cell tint.
- `tests/browser_ui.py`: opens a real crossed Nonogram cell through the Cross brush and checks its
  computed foreground/background contrast in the four theme states.
- `docs/state/2026-12-17-issue-937-cross-contrast.md`: this handoff.

## Contrast measurements

The old literal `#89917e` measured 3.15:1 on the light `--cell` `#fbfbf5` and 3.87:1 on the night
`--cell` `#29362b`. With `var(--muted)`:

| State | Foreground | Cell background | Ratio |
| --- | --- | --- | --- |
| Light (`src/app.css` `:root` baseline) | `#67726a` | `#fbfbf5` | 4.82:1 |
| Light (built shell; `expedition.css` `:root` overrides `--muted`) | `#55666a` | `#fbfbf5` | 5.79:1 |
| Night | `#a4b29f` | `#29362b` | 5.70:1 |
| Increased contrast | `#414f43` | `#fbfbf5` | 8.34:1 |
| Night + increased contrast | `#c5d3bd` | `#29362b` | 8.10:1 |

The standard Nonogram cross and compact 15x15 Nonogram cross share the same token and cell
background. The browser check measured the built-shell ratios 5.79, 5.70, 8.34 and 8.10.
Tidy-derived Nonogram/Tents crosses no longer override the colour with `#78a295 !important`
(2.73:1 light / 4.47:1 night); they use the same `var(--muted)` token and keep the derived dot
and accessible label.

## Verified

- `npx prettier --check src/app.css tests/cross-contrast.test.cjs` passed.
- `node --test tests/cross-contrast.test.cjs` passed (2 tests).
- `npm.cmd run build:web` passed.
- `node --test tests/budget.test.cjs` passed (17 tests). Shell bytes 1,444,243 vs ceiling
  1,444,280.32 (37.32 bytes headroom); application JS 135,642 gzip vs ceiling 135,680 (38 bytes
  headroom); initial code+content 207,344 vs 225,280; core offline 1,981,835 vs 2,411,724.8.
  No ceiling changed.
- `CHROMIUM_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe' python tests/browser_ui.py`
  passed 312 browser checks, including the new computed light/night/contrast/night+contrast cross
  assertions. This is a standalone Chromium check, not a hosted-origin or physical-device check.

## Not verified

- Physical-device and assistive-technology checks remain separate, as stated in the issue.
- The isolated `browser_origin.py` suite and hosted deployment were not run for this CSS-only
  change.

## Residual risk

- `--muted` on other cell-state backgrounds was not changed or fixed by this issue. In particular,
  the light-up lit background (`#f4e7b8` light, `#736131` night) measures 4.05:1 light and 2.71:1
  night with the current `--muted` values, and selected/error backgrounds are around 4.1-4.4:1 in
  the light theme. Crossed cells normally render on the `--cell` background; any future requirement
  to make crosses on lit/selected/error cells meet 4.5:1 would need a separate state-specific token
  or rule and budget review.
- Browser validation used installed Chrome via `CHROMIUM_PATH`; Playwright's bundled Chromium was
  not installed in this environment.

Owner decisions remain in [HUMAN_TODO.md](../../HUMAN_TODO.md).
