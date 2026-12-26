'use strict';
// Hint carries a Signal path to its last tile, and says why.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
require('../src/core.js');
const C = require('../src/engines.js');
require('../src/network-hints.js');
const I = require('../src/insights.js');
const read = (file) =>
    JSON.parse(fs.readFileSync(path.join(__dirname, '../content', file), 'utf8')),
  signals = read('official-packs.json')
    .packs.flatMap((file) => read(file).puzzles)
    .filter((p) => p.type === 'network'),
  E = C.registry.network,
  SIDES = ['north', 'east', 'south', 'west'],
  turned = (mask, k) => ((mask << k) | (mask >> (4 - k))) & 15,
  walk = (p, s, each) => {
    for (let k = 0; !E.complete(p, s); k++) {
      assert.ok(k <= p.size ** 2, `${p.id}: the walk ends`);
      const h = I.hint(p, s),
        tile = h?.cells[0];
      assert.ok(h?.requiredMask, `${p.id}: ${h?.message}`);
      each(h, tile);
      s.rotations[tile] = [0, 1, 2, 3].find((r) => turned(p.tiles[tile], r) === h.requiredMask);
    }
  };

test('hints alone finish every Signal path', () => {
  assert.ok(signals.length > 40);
  for (const p of signals)
    walk(p, E.initial(p), (h, tile) =>
      assert.equal(
        h.requiredMask,
        turned(p.tiles[tile], p.solution[tile]),
        `${p.id}: ${h.message}`,
      ),
    );
});

test('from a board turned at random the hint is right as well', () => {
  let seed = 11;
  for (const p of signals)
    for (let k = 0; k < 20; k++) {
      const s = E.initial(p);
      s.rotations = s.rotations.map((r, i) =>
        p.locked.includes(i)
          ? r
          : (seed = (seed * 48271) % 2147483647) % 4
            ? p.solution[i]
            : seed % 3,
      );
      if (E.complete(p, s)) continue;
      const h = I.hint(p, s);
      assert.equal(h.requiredMask, turned(p.tiles[h.cells[0]], p.solution[h.cells[0]]), p.id);
    }
});

// Reads a reason as a player does: it knows what the edges and the neighbours leave open, and then
// only what the sentences say.
function follow(p, { rotations }, message) {
  const n = p.size,
    all = C.range(n * n),
    cell = (name) => name.charCodeAt(0) - 65 + (Number(name.slice(1)) - 1) * n,
    beside = (i, d) =>
      [
        i >= n ? i - n : -1,
        i % n < n - 1 ? i + 1 : -1,
        i + n < n * n ? i + n : -1,
        i % n ? i - 1 : -1,
      ][d],
    mask = (text) => SIDES.reduce((sum, side, d) => sum + (text.includes(side) ? 1 << d : 0), 0),
    cells = (text) => (text.match(/[A-Z][0-9]/g) || []).map(cell),
    has = (list, d) => list.some((m) => m & (1 << d)),
    lacks = (list, d) => list.some((m) => !(m & (1 << d)));
  let ways = all.map((i) =>
    [0, 1, 2, 3]
      .filter((r) => !p.locked.includes(i) || r === E.initial(p).rotations[i])
      .map((r) => turned(p.tiles[i], r))
      .filter((m) => SIDES.every((_, d) => beside(i, d) >= 0 || !(m & (1 << d)))),
  );
  const reaches = () => {
      const seen = new Set([p.source]);
      for (const i of seen)
        SIDES.forEach((_, d) => {
          const j = beside(i, d);
          if (j >= 0 && has(ways[i], d) && has(ways[j], (d + 2) % 4)) seen.add(j);
        });
      return seen;
    },
    keep = (i, test) => (ways[i] = ways[i].filter(test));
  for (let before = -1, size = 0; size !== before;) {
    before = size;
    for (const i of all)
      SIDES.forEach((_, d) => {
        const j = beside(i, d);
        if (j >= 0) keep(i, (m) => (m & (1 << d) ? has : lacks)(ways[j], (d + 2) % 4));
      });
    size = ways.flat().length;
  }
  for (const line of message.split('\n')) {
    let m = line.match(/^The edges and the neighbours leave ([A-Z]\d) (\d) ways to turn\.$/);
    if (m) assert.equal(new Set(ways[cell(m[1])]).size, Number(m[2]));
    else if ((m = line.match(/^So ([A-Z]\d) connects (.*)\.$/)))
      assert.deepEqual([...new Set(ways[cell(m[1])])], [mask(m[2])]);
    else if ((m = line.match(/^Suppose ([A-Z]\d) connects ([^.]*)\. (.*)\.$/))) {
      const outside = ways,
        tile = cell(m[1]);
      ways = ways.slice();
      assert.ok(ways[tile].includes(mask(m[2])));
      ways[tile] = [mask(m[2])];
      let failed = false;
      for (const said of m[3].split('. ')) {
        assert.ok(!failed, 'nothing follows the end');
        const step = said.match(
          /^([A-Z]\d) (has to|cannot) connect to ([A-Z]\d)(?:, so it connects (.*)|(, and no way to turn it is left))?$/,
        );
        if (step) {
          const [a, b] = [cell(step[1]), cell(step[3])],
            d = [0, 1, 2, 3].find((x) => beside(b, x) === a),
            back = (d + 2) % 4;
          assert.ok(step[2] === 'has to' ? !lacks(ways[b], d) : !has(ways[b], d), said);
          keep(a, (x) => (step[2] === 'has to') === Boolean(x & (1 << back)));
          if (step[4]) assert.deepEqual([...new Set(ways[a])], [mask(step[4])], said);
          if (step[5]) assert.deepEqual(ways[a], [], said);
          failed = Boolean(step[5]);
        } else {
          const only = said.match(/^The source then reaches only (.*)$/),
            seen = reaches();
          if (only)
            assert.ok(
              seen.size < all.length && [...seen].every((i) => cells(only[1]).includes(i)),
              said,
            );
          else {
            assert.match(said, / cut off from the source$/);
            assert.ok(cells(said).length && cells(said).every((i) => !seen.has(i)), said);
          }
          failed = true;
        }
      }
      assert.ok(failed, 'the supposition fails');
      ways = outside;
      keep(tile, (x) => x !== mask(m[2]));
    } else if (
      (m = line.match(/^(.*) (?:is|are) turned the right way already: any other way fails/))
    )
      for (const i of cells(m[1])) {
        const now = turned(p.tiles[i], rotations[i]);
        assert.ok(ways[i].includes(now), line);
        assert.equal(turned(p.tiles[i], p.solution[i]), now, line);
        keep(i, (x) => x === now);
      }
    else if ((m = line.match(/^([A-Z]\d) connects (?:either )?(.*): the other ways fail/))) {
      const left = m[2].split(', or ').map(mask);
      assert.ok(left.includes(turned(p.tiles[cell(m[1])], p.solution[cell(m[1])])), line);
      assert.ok(left.length < new Set(ways[cell(m[1])]).size, line);
      keep(cell(m[1]), (x) => left.includes(x));
    } else {
      m = line.match(
        /^([A-Z]\d) (has to|cannot) connect to ([A-Z]\d), and that leaves one way to turn it\.$/,
      );
      assert.ok(m, line);
      const d = [0, 1, 2, 3].find((x) => beside(cell(m[3]), x) === cell(m[1]));
      assert.ok(m[2] === 'has to' ? !lacks(ways[cell(m[3])], d) : !has(ways[cell(m[3])], d), line);
      keep(cell(m[1]), (x) => (m[2] === 'has to') === Boolean(x & (1 << ((d + 2) % 4))));
    }
  }
}

test('every sentence of a reason follows from the board and the sentences before it', () => {
  let read = 0,
    onEarlier = 0;
  for (const p of signals) {
    const s = E.initial(p);
    walk(p, s, (h) => {
      if (h.rule !== 'Try it and see') return;
      follow(p, s, h.message);
      read += 1;
      onEarlier += / fails? when you try /.test(h.message);
    });
  }
  assert.ok(read > 80, String(read));
  assert.ok(onEarlier > 2, 'some reasons stand on tiles tried before');
});

test('without time to try, and on a board with nothing left to say, the old message stands', () => {
  const p = signals.find((x) => x.id === 'interlock-network-12'),
    s = E.initial(p);
  let tried = 0;
  walk(p, s, (h) => {
    if (h.rule !== 'Try it and see') return;
    assert.deepEqual(I.hint(p, s, 0), I.deduction(p, s));
    tried += 1;
  });
  assert.ok(tried);
});

test('a board where nothing is turned yet gets past the general tip', () => {
  const p = {
    type: 'network',
    size: 4,
    source: 14,
    locked: [],
    tiles: [1, 1, 12, 8, 6, 11, 11, 4, 9, 13, 15, 3, 1, 2, 12, 1],
  };
  assert.equal(I.deduction(p, { rotations: p.tiles.map(() => 0) }).rule, 'Build the network');
  assert.ok(I.hint(p, { rotations: p.tiles.map(() => 0) }).requiredMask);
});

test('the reasons do not read the stored answer', () => {
  for (const p of signals.slice(0, 12)) {
    const { solution, ...open } = p,
      s = E.initial(p);
    walk(p, s, () => assert.deepEqual(I.hint(open, s), I.hint(p, s), p.id));
  }
});
