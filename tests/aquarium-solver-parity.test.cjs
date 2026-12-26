'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
require('../src/core.js');
const C = require('../src/engines.js');
const root = path.resolve(__dirname, '..');

// Deliberately reconstruct the whole partial board for each candidate. This is
// an independent reference for the previous traversal, not the incremental
// row/column update implementation. Preserve its tick/limit order exactly.
function reference(p, limit = 2, maxNodes = 250000) {
  const n = p.size;
  const rows = Array.from({ length: Math.max(...p.tanks) + 1 }, (_, tank) => {
    const unique = new Set();
    p.tanks.forEach((owner, i) => {
      if (owner === tank) unique.add(Math.floor(i / n));
    });
    return [...unique].sort((a, b) => b - a);
  });
  const depth = p.tanks.map((t, i) => rows[t].indexOf(Math.floor(i / n)) + 1);
  const levels = rows.map(() => 0);
  let nodes = 0;
  const solutions = [];
  function counts(lastTank) {
    const r = Array(n).fill(0),
      c = Array(n).fill(0);
    for (let i = 0; i < n * n; i++) {
      const tank = p.tanks[i];
      if (tank <= lastTank && depth[i] <= levels[tank]) {
        r[Math.floor(i / n)]++;
        c[i % n]++;
      }
    }
    return [r, c];
  }
  function visit(k) {
    if (++nodes > maxNodes)
      throw Error('Solver budget exceeded. Add more clues or simplify this puzzle.');
    if (solutions.length >= limit) return;
    if (k === rows.length) {
      const [r, c] = counts(k - 1);
      if (r.every((v, i) => v === p.rowTargets[i]) && c.every((v, i) => v === p.colTargets[i]))
        solutions.push(levels.slice());
      return;
    }
    for (let v = 0; v <= rows[k].length; v++) {
      levels[k] = v;
      const [r, c] = counts(k);
      if (r.some((v, i) => v > p.rowTargets[i]) || c.some((v, i) => v > p.colTargets[i])) continue;
      visit(k + 1);
    }
  }
  visit(0);
  return { solutions, nodes };
}

function outcome(run) {
  try {
    return { value: run() };
  } catch (e) {
    return { error: e.message, name: e.name };
  }
}

function compare(p, limit, maxNodes, state = null) {
  assert.deepEqual(
    outcome(() => C.solve(p, state, limit, maxNodes)),
    outcome(() => reference(p, limit, maxNodes)),
    `${p.id || p.tanks.join(',')}, limit ${limit}, budget ${maxNodes}`,
  );
}
function* partitions(prefix, count) {
  if (prefix.length === count) {
    yield prefix;
    return;
  }
  for (let n = 0; n <= Math.max(-1, ...prefix) + 1; n++) {
    yield* partitions([...prefix, n], count);
  }
}
function* targets(n, prefix = []) {
  if (prefix.length === n * 2) {
    yield [prefix.slice(0, n), prefix.slice(n)];
    return;
  }
  for (let v = 0; v <= n; v++) yield* targets(n, [...prefix, v]);
}

test('Aquarium solver matches full-partial-board reference over exhaustive tiny tank layouts and line targets', () => {
  let checked = 0;
  const layouts = [
    ...[...partitions([], 4)].map((tanks) => [2, tanks]),
    [3, Array(9).fill(0)],
    [3, [0, 0, 0, 1, 1, 1, 2, 2, 2]],
    [3, [0, 1, 2, 0, 1, 2, 0, 1, 2]],
    [3, [0, 0, 1, 0, 1, 1, 2, 2, 2]],
  ];
  for (const [size, tanks] of layouts) {
    for (const [rowTargets, colTargets] of targets(size)) {
      const p = { type: 'aquarium', size, tanks, rowTargets, colTargets };
      compare(p, 2, 250000);
      compare(p, 1, 250000);
      checked += 2;
    }
  }
  assert.equal(checked, 2 * (15 * 3 ** 4 + 4 * 4 ** 6));
});

test('every current Aquarium and the pinned retired revision preserve exact solver results and budget outcomes', () => {
  const all = require('../tools/official-catalogue.cjs')
    .load(root, false)
    .puzzles.filter((p) => p.type === 'aquarium');
  const retired = require('./fixtures/expert-aquarium-01-v1.json');
  all.push(retired);
  assert.ok(all.length >= 45);
  for (const p of all) {
    assert.equal(C.validateDefinition(p).type, 'aquarium');
    compare(p, 2, 250000);
    compare(p, 1, 250000, { levels: p.solution.map(() => 0) });
    for (const budget of [0, 1, 2]) compare(p, 2, budget);
  }
  const deep = all.find((p) => p.id === 'expert-aquarium-01' && p.revision === 2);
  assert.ok(deep);
  const { nodes } = reference(deep);
  compare(deep, 2, nodes);
  compare(deep, 2, nodes - 1);
});

test('malformed direct Aquarium calls preserve the legacy fallback outcomes', () => {
  const p = {
    type: 'aquarium',
    size: 2,
    tanks: [0, 0, 1, 1],
    rowTargets: [1, 1],
    colTargets: [1, 1],
  };
  for (const tanks of [
    [0, -1, 1, 1],
    [0, 1.5, 1, 1],
  ])
    assert.throws(() => C.solve({ ...p, tanks }), TypeError);
  assert.deepEqual(C.solve({ ...p, tanks: [0, 0, 1] }), { solutions: [], nodes: 4 });
  assert.deepEqual(C.solve({ ...p, tanks: [0, 0, 1, 1, 1] }), { solutions: [], nodes: 3 });
  assert.deepEqual(C.solve({ ...p, tanks: [0, 0, 2, 2] }), { solutions: [], nodes: 4 });
});

test('Aquarium malformed definition rejection and solver-state nonmutation remain independent of pruning', () => {
  const p = require('../content/catalog.json').puzzles.find((p) => p.type === 'aquarium');
  const bad = structuredClone(p);
  bad.tanks[0] = -1;
  assert.throws(() => C.validateDefinition(bad), /Invalid aquarium/);
  const invalid = { ...p, rowTargets: p.rowTargets.slice(1) };
  assert.throws(() => C.validateDefinition(invalid), /Invalid aquarium/);
  const state = { levels: p.solution.map(() => 0) };
  const before = structuredClone(state);
  compare(p, 2, 250000, state);
  assert.deepEqual(state, before);
});
