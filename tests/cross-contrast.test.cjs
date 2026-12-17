'use strict';
// #937: crossed-out puzzle cell marks use var(--muted) and stay at WCAG AA text contrast
// (4.5:1) in light, night, increased-contrast and night+increased-contrast states.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.css'), 'utf8');

function ruleBody(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `src/app.css defines ${selector}`);
  return match[1];
}

function declarations(body) {
  const result = {};
  for (const line of body.split(';')) {
    const index = line.indexOf(':');
    if (index === -1) continue;
    result[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  return result;
}

function tokens(selector) {
  return Object.fromEntries(
    Object.entries(declarations(ruleBody(selector))).filter(([name]) => name.startsWith('--')),
  );
}

function luminance(hex) {
  const value = hex.trim().replace(/^#/, '');
  const digits =
    value.length === 3 ? [...value].map((digit) => digit + digit) : value.match(/[0-9a-f]{2}/gi);
  assert.equal(digits.length, 3, `expected a hex colour, got ${hex}`);
  const [r, g, b] = digits.map((part) => {
    const channel = parseInt(part, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground, background) {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function resolveToken(value, stateTokens) {
  const match = value.match(/^var\((--[^)]+)\)$/);
  assert.ok(match, `expected a token reference, got ${value}`);
  assert.ok(match[1] in stateTokens, `${match[1]} is defined in this state`);
  return stateTokens[match[1]];
}

const base = tokens(':root');
const night = tokens("html[data-theme='night']");
const contrastMode = tokens("html[data-contrast='true']");
const nightContrast = tokens("html[data-theme='night'][data-contrast='true']");

const states = [
  ['light', base],
  ['night', { ...base, ...night }],
  ['contrast', { ...base, ...contrastMode }],
  ['night+contrast', { ...base, ...night, ...contrastMode, ...nightContrast }],
];

test('crossed-out cell marks use the muted token in every rendered form', () => {
  const standard = declarations(ruleBody('.cell .cross'));
  assert.equal(standard.color, 'var(--muted)', '.cell .cross uses var(--muted)');
  assert.equal(standard['font-weight'], '300');
  assert.equal(standard['font-size'], '23px');
  assert.equal(declarations(ruleBody('.nono-cell .cross'))['font-size'], '21px');

  const compactSelector = '.board-scroll.large-grid:not(.zoomed) .nono-cell .cross';
  const compact = declarations(ruleBody(compactSelector));
  assert.equal(compact.color, 'var(--muted)', 'compact Nonogram cross uses var(--muted)');
  assert.equal(compact.position, 'absolute', 'compact cross keeps its inset geometry');
  assert.equal(
    compact['font-size'],
    '0',
    'compact cross keeps its diagonal-line glyph suppression',
  );

  // The diagonal line shape, forced-colors treatment and Nonogram aria semantics stay intact.
  assert.match(
    css,
    /\.board-scroll\.large-grid:not\(\.zoomed\) \.nono-cell \.cross::before,[\s\S]*?background:\s*currentColor;/,
  );
  assert.match(
    css,
    /@media \(forced-colors: active\) \{\s*\.board-scroll\.large-grid:not\(\.zoomed\) \.nono-cell \.cross \{\s*color:\s*CanvasText;\s*forced-color-adjust:\s*none;/,
  );
  const club = fs.readFileSync(path.join(__dirname, '..', 'src', 'club.css'), 'utf8');
  assert.doesNotMatch(
    club,
    /\.derived-mark\s+\.cross[^{}]*\{[^}]*color\s*:/,
    'club.css does not override derived cross colour away from var(--muted)',
  );
  assert.match(
    club,
    /\.derived-mark:after\s*\{[^}]*background:/,
    'derived marks keep the non-colour dot',
  );
  assert.match(
    club,
    /\.logic-cell\.derived-mark\s*\{[^}]*color:\s*#78a295 !important;/,
    'logic-cell derived tint stays',
  );
  const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  assert.match(app, /content = v === 0 \? '<span class="cross">×<\/span>' : '';/);
  assert.match(app, /'crossed out'/);
});

test('crossed-out cell marks meet 4.5:1 contrast in every theme state', () => {
  const selectors = ['.cell .cross', '.board-scroll.large-grid:not(.zoomed) .nono-cell .cross'];
  for (const [label, stateTokens] of states) {
    const background = stateTokens['--cell'];
    assert.ok(background, `${label} defines --cell`);
    for (const selector of selectors) {
      const foreground = resolveToken(declarations(ruleBody(selector)).color, stateTokens);
      const ratio = contrast(foreground, background);
      assert.ok(
        ratio >= 4.5,
        `${label} ${selector}: ${foreground} on ${background} is ${ratio.toFixed(2)}:1, expected >= 4.5:1`,
      );
    }
  }
});
