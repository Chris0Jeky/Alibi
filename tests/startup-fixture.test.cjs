'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('../tools/startup-fixture.cjs');
const C = globalThis.AlibiCore;

test('startup histories follow distinct reducer edits in undo and redo order', () => {
  for (const run of fixture(100, 40)) {
    const cells = run.puzzle.givens.flatMap((v, i) => (v === 0 ? [i] : []));
    const expected = [C.registry[run.puzzle.type].initial(run.puzzle)];
    for (let i = 0; i < 40; i++) {
      expected.push(
        C.registry[run.puzzle.type].reduce(run.puzzle, expected[i], {
          type: 'set',
          cell: cells[i % cells.length],
          value: (Math.floor(i / cells.length) % run.puzzle.size) + 1,
          pencil: true,
        }),
      );
    }
    assert.deepEqual(run.undo, expected.slice(0, 20));
    assert.deepEqual(run.state, expected[20]);
    assert.deepEqual(run.redo, expected.slice(21).reverse());
    assert.ok(new Set(expected.map(JSON.stringify)).size >= 20, run.key);
  }
});

test('mark histories exercise four families without changing walls, printed clues or trees', () => {
  const runs = fixture(100, 40, 'marks');
  assert.deepEqual([...new Set(runs.map((r) => r.puzzle.type))].sort(), [
    'binary',
    'lightup',
    'nonogram',
    'tents',
  ]);
  for (const run of runs) {
    const p = run.puzzle;
    const states = [...run.undo, run.state, ...run.redo.slice().reverse()];
    assert.deepEqual(states[0], C.registry[p.type].initial(p));
    assert.equal(states.length, 41);
    for (let i = 1; i < states.length; i++) {
      const changed = states[i].cells.flatMap((v, c) => (v !== states[i - 1].cells[c] ? [c] : []));
      assert.equal(changed.length, 1, run.key);
      const c = changed[0];
      if (p.type === 'lightup') assert.equal(p.walls[c], -2);
      if (p.type === 'tents') assert.ok(!p.trees.includes(c));
      if (p.type === 'binary') assert.equal(p.givens[c], -1);
      assert.deepEqual(
        C.registry[p.type].reduce(p, states[i - 1], {
          type: 'set',
          cell: c,
          value: states[i].cells[c],
        }),
        states[i],
      );
    }
  }
  assert.deepEqual(fixture(50, 40, 'marks'), runs.slice(0, 50));
  assert.throws(() => fixture(0, 0, 'typo'));
});
