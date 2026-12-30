'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { classicInitial, classicMove } = require('../src/quiet-wing/engine.js');

test('all sliding-picture replay seeds retain their exact opening permutation', () => {
  for (const [name, tiles] of Object.entries({
    town: '146703852',
    wave: '074561328',
    portrait: '724503168',
    bedroom: '123864057',
    sunday: '158436270',
  }))
    assert.equal(classicInitial('slide-' + name).tiles.join(''), tiles);
});

test('only an orthogonal neighbour can slide; other cells and malformed actions leave the source unchanged', () => {
  for (let blank = 0; blank < 9; blank++) {
    const tiles = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    [tiles[0], tiles[blank]] = [tiles[blank], tiles[0]];
    const initial = { id: 'slide-town', tiles, moves: 5 };
    const snapshot = structuredClone(initial);
    for (const cell of [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0.5, '1', null]) {
      const moved = classicMove(initial, { cell });
      const orthogonal =
        Number.isInteger(cell) &&
        cell >= 0 &&
        cell < 9 &&
        Math.abs((cell % 3) - (blank % 3)) +
          Math.abs(Math.floor(cell / 3) - Math.floor(blank / 3)) ===
          1;
      if (!orthogonal)
        assert.deepEqual(moved, { error: 'Only tiles next to the empty space can slide.' });
      else {
        const expected = [...tiles];
        [expected[blank], expected[cell]] = [expected[cell], expected[blank]];
        assert.deepEqual(moved.state, { ...initial, tiles: expected, moves: 6 });
      }
      assert.deepEqual(initial, snapshot);
    }
  }
});
