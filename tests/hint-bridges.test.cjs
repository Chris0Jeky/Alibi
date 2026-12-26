'use strict';
// Hint carries a Tidal Bridges board to its last bridge, and says why.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
require('../src/core.js');
const C = require('../src/engines.js');
require('../src/bridges.js');
const I = require('../src/insights.js');
const read = (file) =>
    JSON.parse(fs.readFileSync(path.join(__dirname, '../content', file), 'utf8')),
  boards = read('official-packs.json')
    .packs.flatMap((file) => read(file).puzzles)
    .filter((p) => p.type === 'bridges'),
  E = C.registry.bridges,
  named = (p, g, a, b) => {
    const isle = (name) => p.islands.findIndex((_, i) => C.bridges.coordinate(p, i) === name),
      [x, y] = [isle(a), isle(b)];
    return g.edges.findIndex((e) => (e.a === x && e.b === y) || (e.a === y && e.b === x));
  },
  // Does what the hint says, one hint at a time, until it says no bridge any more.
  walk = (p, s, each = () => {}) => {
    const g = C.bridges.graph(p);
    for (;;) {
      if (E.complete(p, s)) return null;
      const h = I.hint(p, s),
        counted = h?.message.match(/^Island (\w+) .* at least (\d) more must connect to (\w+)\.$/);
      if (counted) s.cells[named(p, g, counted[1], counted[3])] += Number(counted[2]);
      else if (h?.route !== undefined) {
        assert.ok(h.atLeast > s.cells[h.route], 'the hint asks for something new');
        each(h, s, g);
        s.cells[h.route] = h.atLeast;
      } else return h;
      if (s.cells.some((v) => v > 2)) assert.fail(`${p.id}: ${h.message}`);
    }
  };

test('hints alone finish every Tidal Bridges board', () => {
  assert.ok(boards.length > 40);
  let ahead = 0;
  for (const p of boards) {
    const s = E.initial(p),
      end = walk(p, s, (h) => {
        assert.ok(h.atLeast <= p.solution[h.route], `${p.id}: ${h.message}`);
        ahead += 1;
      });
    assert.equal(end, null, `${p.id}: ${end?.message}`);
    assert.deepEqual(s.cells, p.solution, p.id);
  }
  assert.ok(ahead >= 15, String(ahead));
});

test('from a board with some right bridges the hints finish it as well', () => {
  let seed = 5;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (const p of boards)
    for (let k = 0; k < 10; k++) {
      const s = E.initial(p);
      s.cells = p.solution.map((v) => Math.min(v, random(3)));
      assert.equal(walk(p, s), null, p.id);
      assert.deepEqual(s.cells, p.solution, p.id);
    }
});

test('a wrong bridge ends in "Revisit", never in a finished board', () => {
  let shown = 0;
  for (const p of boards)
    p.solution.forEach((v, e) => {
      if (v === 2) return;
      const s = E.initial(p);
      s.cells[e] = v + 1;
      assert.match(walk(p, s)?.rule || 'nothing', /^Revisit/, `${p.id}: route ${e}`);
      shown += 1;
    });
  assert.ok(shown > 300, String(shown));
});

// Reads a reason as a player does: it knows the bridges on the board, the counts and the crossings,
// and then only what the sentences say.
function follow(p, s, g, message) {
  const route = '([A-Z]\\d) to ([A-Z]\\d)',
    isle = (name) => p.islands.findIndex((_, i) => C.bridges.coordinate(p, i) === name);
  let min = s.cells.slice(),
    max = s.cells.map(() => 2),
    outside = null,
    failed = false;
  const mine = (i) => g.incident[i],
    sum = (list, i, but) => mine(i).reduce((n, e) => n + (e === but ? 0 : list[e]), 0),
    patterns = [
      [
        `Suppose ${route} has (no bridge|only 1 bridge)`,
        (a, b, amount) => {
          const e = named(p, g, a, b),
            value = amount === 'no bridge' ? 0 : 1;
          assert.equal(min[e], value, 'one end of what is left');
          outside = [min, max.slice(), e];
          min = min.slice();
          max[e] = value;
        },
      ],
      [
        `([A-Z]\\d) needs (a bridge|2 bridges) on ${route} to reach its (\\d)`,
        (who, amount, a, b, count) => {
          const i = isle(who),
            e = named(p, g, a, b),
            least = amount === 'a bridge' ? 1 : 2;
          assert.equal(p.islands[i].count, Number(count));
          assert.ok(mine(i).includes(e) && Number(count) - sum(max, i, e) >= least);
          min[e] = Math.max(min[e], least);
        },
      ],
      [
        `([A-Z]\\d) has (room for only 1|no room for a) bridge on ${route}`,
        (who, room, a, b) => {
          const i = isle(who),
            e = named(p, g, a, b),
            most = room === 'no room for a' ? 0 : 1;
          assert.ok(mine(i).includes(e) && p.islands[i].count - sum(min, i, e) <= most);
          max[e] = Math.min(max[e], most);
        },
      ],
      [
        `A bridge from ${route} blocks ${route}`,
        (a, b, c, d) => {
          const [e, k] = [named(p, g, a, b), named(p, g, c, d)];
          assert.ok(min[e] && g.crosses[e].includes(k));
          max[k] = 0;
        },
      ],
      [
        `The routes ${route} and ${route} would cross`,
        (a, b, c, d) => {
          const [e, k] = [named(p, g, a, b), named(p, g, c, d)];
          failed = min[e] > 0 && min[k] > 0 && g.crosses[e].includes(k);
        },
      ],
      [
        `([A-Z]\\d) cannot reach its (\\d)`,
        (who) => (failed = sum(max, isle(who)) < p.islands[isle(who)].count),
      ],
      [
        `([A-Z]\\d) gets more than its (\\d)`,
        (who) => (failed = sum(min, isle(who)) > p.islands[isle(who)].count),
      ],
      [
        `(.*) (?:is|are) cut off from the others`,
        (list) => {
          const group = new Set(list.match(/[A-Z]\d/g).map(isle));
          failed =
            group.size < p.islands.length &&
            g.edges.every((e, k) => !max[k] || group.has(e.a) === group.has(e.b));
        },
      ],
      [
        `So ${route} has (at least 1 bridge|2 bridges)`,
        (a, b, amount) => {
          const e = named(p, g, a, b);
          if (outside) {
            assert.ok(failed && outside[2] === e, 'the supposition fails');
            [min, max] = outside;
            min[e] += 1;
          }
          assert.ok(min[e] >= (amount === '2 bridges' ? 2 : 1));
        },
      ],
    ].map(([text, act]) => [new RegExp(`^${text}$`), act]);
  for (const sentence of message.replace(/\.$/, '').split(/\.\s+/)) {
    assert.ok(!failed || sentence.startsWith('So '), 'nothing but the conclusion follows the end');
    const [re, act] = patterns.find(([x]) => x.test(sentence)) || [];
    assert.ok(re, `cannot read: ${sentence}`);
    act(...sentence.match(re).slice(1));
  }
}

test('every sentence of a reason follows from the board and the sentences before it', () => {
  let read = 0;
  for (const p of boards)
    walk(p, E.initial(p), (h, s, g) => {
      try {
        follow(p, s, g, h.message);
      } catch (error) {
        throw new Error(`${p.id}: ${error.message}\n${h.message}`);
      }
      read += 1;
    });
  assert.ok(read >= 15, String(read));
});

test('a reason names the bridge that blocks a route', () => {
  const p = boards.find((x) => x.id === 'curated-bridges-07'),
    s = { ...E.initial(p), cells: [0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 1, 1] },
    h = I.hint(p, s);
  assert.match(h.message, /^A bridge from C1 to C5 blocks A3 to E3\./);
  follow(p, s, C.bridges.graph(p), h.message);
});

test('the reasons do not read the stored answer, and stop in time', () => {
  const p = boards.find((x) => x.id === 'curated-bridges-07'),
    { solution, ...open } = p;
  let shown = 0;
  walk(p, E.initial(p), (h, s) => {
    assert.deepEqual(I.hint(open, s), h);
    if (h.rule === 'Try it and see') assert.equal(I.hint(p, s, 0), null);
    shown += 1;
  });
  assert.ok(shown);
});
