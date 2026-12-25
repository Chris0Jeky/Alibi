'use strict';

// Labels on the front page had shrunk to 6 px on a phone. Nothing is under 10 px but the pencil notes,
// nine of which share one square of a 9 × 9 board.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const SRC = path.join(__dirname, '..', 'src');
const sheets = [
  ...fs.readdirSync(SRC).filter((name) => name.endsWith('.css')),
  'block-cabinet/style.css',
  'house/style.css',
  'quiet-wing/style.css',
];

test('no stylesheet of the app sets text under 10 px', () => {
  assert.ok(sheets.includes('app.css') && sheets.includes('club.css'));
  for (const name of sheets) {
    const css = fs
      .readFileSync(path.join(SRC, name), 'utf8')
      .replace(/\/\*[\s\S]*?\*\/|\.notes-grid \{[^}]*\}/g, '');
    const sizes = [...css.matchAll(/font(?:-size)?:\s*([^;}]*)/g)].flatMap(([, value]) =>
      [...value.matchAll(/(?:^|\s|clamp\()(\d+(?:\.\d+)?)px/g)]
        .slice(0, 1)
        .map((m) => Number(m[1])),
    );
    assert.deepEqual(
      sizes.filter((size) => size > 0 && size < 10),
      [],
      name,
    );
  }
});
