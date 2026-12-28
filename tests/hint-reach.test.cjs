'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('node:path');
const { measure } = require('../tools/hint-reach.cjs');
const { load } = require('../tools/official-catalogue.cjs');
const families = measure(load(path.resolve(__dirname, '..'), false).puzzles);

// Fresh official boards on which Hint offers only the generic family tip. Lower a number when
// hints improve; a content or insights change must not raise one (#826). Before the
// 2026-10-30 hint work these were scene 43, dossier 29, witness 31, sudoku 21, futoshiki 27
// and trail 44 (#818, #821, #846).
const SILENT_AT_MOST = {
  scene: 0,
  dossier: 0,
  witness: 0,
  sudoku: 0,
  futoshiki: 0,
  trail: 1,
  lightup: 0,
  nonogram: 0,
  binary: 0,
  tents: 0,
  aquarium: 0,
  network: 0,
  bridges: 0,
};

test('every family is measured', () => {
  assert.deepEqual(Object.keys(families).sort(), Object.keys(SILENT_AT_MOST).sort());
});

for (const [type, most] of Object.entries(SILENT_AT_MOST))
  test(`${type}: at most ${most} fresh boards without a reasoning hint`, () => {
    assert.ok(
      families[type].silent <= most,
      `${families[type].silent} of ${families[type].boards} are silent`,
    );
  });

// Official boards that answer-independent hint steps alone complete (engine completion rule).
// Before Hint could test a choice (2026-12-26) these were 37, 27, 20, 15, 13, 10 and 16: on 239 of
// 377 boards a player who followed every hint still ended at the generic tip.
const SOLVED_AT_LEAST = {
  nonogram: 40,
  tents: 44,
  sudoku: 46,
  lightup: 52,
  trail: 39,
  futoshiki: 55,
  binary: 80,
};

for (const [type, least] of Object.entries(SOLVED_AT_LEAST))
  test(`${type}: hints alone still complete at least ${least} boards`, () => {
    assert.ok(families[type].solvedByHints >= least, String(families[type].solvedByHints));
  });

// Where hints stop on a number or grid board, Hint says that one revealed step usually gets it going.
test('one revealed step is enough on most boards where hints stop, and four on all', () => {
  const stopped = Object.keys(SOLVED_AT_LEAST).flatMap((type) => families[type].reveals);
  assert.ok(stopped.length <= 21, String(stopped.length));
  assert.ok(
    stopped.every((n) => n >= 1 && n <= 4),
    String(stopped),
  );
  assert.ok(stopped.filter((n) => n === 1).length > stopped.length / 2, String(stopped));
});

test('no hint on the way contradicts the answer', () => {
  assert.deepEqual(
    Object.values(families).flatMap((f) => f.wrong),
    [],
  );
});
