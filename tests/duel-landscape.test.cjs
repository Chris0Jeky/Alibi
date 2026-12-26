'use strict';

// Issue #580: phone landscape used to leave the Lantern Duel board below the fold.
// 299e17d8 places the board beside its controls; def02827 keeps a way back.
// Since 26 December 2026 the five board games share one set of rules, on .club-fit.
// This locks that source contract. tests/browser_games_phone.py measures the painted page.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', 'src');
const css = fs.readFileSync(path.join(root, 'club.css'), 'utf8');
const club = fs.readFileSync(path.join(root, 'club.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

const shortLandscape =
  '@media (min-width: 600px) and (max-width: 1000px) and (max-height: 500px) ' +
  'and (orientation: landscape)';
const boardRule =
  /\.club-fit > \.club-boardpanel > :is\(\.duel-grid,[^{]*\{[^}]*grid-column:\s*1;[^}]*width:\s*var\(--room\)/s;

test('Lantern Duel short landscape keeps the board beside its controls', () => {
  const start = club.indexOf('function duelPage');
  const duel = club.slice(start, club.indexOf('function ticTacToePage'));
  assert.match(duel, /<div class="club-playlayout club-fit"><section class="club-boardpanel">/);
  assert.ok(css.includes(shortLandscape), 'reported 667 by 375 and 844 by 390 viewports match');
  assert.match(css, boardRule);
  assert.match(css, /\.club-gameheading:has\(~ \.club-fit\) > div:first-child/);
  assert.match(css, /--room:\s*max\(200px, 100svh - 190px\)/);
  assert.match(css, /--room:\s*max\(200px, 100svh - 148px\)/);
});

test('the #duel-0 hook is the first Lantern Duel cell, not Tic-Tac-Toe', () => {
  const duelStart = club.indexOf('function duelPage');
  const ticStart = club.indexOf('function ticTacToePage');
  const duel = club.slice(duelStart, ticStart);
  const tic = club.slice(ticStart, club.indexOf('function ', ticStart + 10));
  assert.match(duel, /<section class="club-boardpanel">/);
  assert.match(
    duel,
    /<div class="duel-grid"[^>]*>\$\{s\.board\.map\(\(v, i\) => `<button id="duel-\$\{i\}"/,
  );
  assert.match(tic, /id="tictactoe-\$\{i\}"/);
  assert.doesNotMatch(tic, /id="duel-/);
  assert.match(app, /<main id="main" class="main" tabindex="-1">\$\{content\}/);
});
