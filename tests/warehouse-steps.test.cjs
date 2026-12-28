'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { warehouse } = require('../src/club-engines.js');

test('walks and pushes cannot wrap across an open map edge or move through a wall or crate', () => {
  for (const [map, dir] of [
    [['  @', ' $ ', ' . '], 'right'],
    [[' . ', '@$ ', '   '], 'left'],
    [['  .', ' @$', '   '], 'right'],
    [['  .', '$@ ', '   '], 'left'],
    [[' @ ', ' $ ', ' #.'], 'down'],
    [[' @ ', ' $ ', ' $.', ' . '], 'down'],
    [[' $ ', ' @ ', ' . '], 'up'],
  ]) {
    const state = warehouse.fromMap(map);
    const before = structuredClone(state);
    assert.strictEqual(warehouse.move(state, dir), state);
    assert.deepEqual(state, before);
  }
});

test('a successful push keeps the complete output detached from the previous turn', () => {
  const state = warehouse.fromMap(['   ', '@$.', '  #']);
  const next = warehouse.move(state, 'right');
  assert.deepEqual(
    [next.done, next.moves, next.pushes, next.player, next.crates],
    [true, 1, 1, 4, [5]],
  );
  for (const field of ['crates', 'goals', 'walls'])
    assert.notStrictEqual(next[field], state[field]);
  assert.deepEqual(state.crates, [4]);
  assert.strictEqual(warehouse.move(next, 'right'), next);
  assert.throws(() => warehouse.move(next, 'sideways'), /Unknown direction/);
});
