'use strict';
// Hint carries a crime scene from the empty floor plan to its last person, and says why.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
require('../src/core.js');
const C = require('../src/engines.js'),
  I = require('../src/insights.js');
require('../src/assist.js');
const read = (file) =>
    JSON.parse(fs.readFileSync(path.join(__dirname, '../content', file), 'utf8')),
  scenes = read('official-packs.json')
    .packs.flatMap((file) => read(file).puzzles)
    .filter((p) => p.type === 'scene'),
  walk = (p, s, each = () => {}) => {
    for (;;) {
      const h = I.hint(p, s);
      if (!h || !h.person) return h;
      each(h);
      s.placements[h.person] = h.cells[0];
    }
  };

test('hints alone place everybody in every crime scene', () => {
  assert.ok(scenes.length > 40);
  for (const p of scenes) {
    const s = C.registry.scene.initial(p),
      last = walk(p, s, (h) => {
        assert.equal(h.cells[0], p.solution[h.person], `${p.id}: ${h.message}`);
        const name = p.people.find((x) => x.id === h.person).name;
        assert.ok(h.message.includes(C.at(h.cells[0], p.size)) && h.message.includes(name), p.id);
      });
    assert.deepEqual(s.placements, p.solution, p.id);
    assert.equal(last.rule, 'Time to accuse', p.id);
  }
});

test('a hint after some right placements is right as well', () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (const p of scenes)
    for (let k = 0; k < 12; k++) {
      const s = C.registry.scene.initial(p);
      for (const person of p.people) if (random(2)) s.placements[person.id] = p.solution[person.id];
      const h = I.hint(p, s);
      if (h.person) assert.equal(h.cells[0], p.solution[h.person], `${p.id}: ${h.message}`);
      else assert.equal(Object.keys(s.placements).length, p.people.length, p.id);
    }
});

test('a wrong placement ends in "Revisit", never in a finished board', () => {
  let shown = 0;
  for (const p of scenes)
    for (const person of p.people)
      for (let c = 0; c < p.size ** 2; c += 3) {
        const s = C.registry.scene.initial(p);
        if (c === p.solution[person.id]) continue;
        s.placements[person.id] = c;
        const h = walk(p, s);
        assert.match(h?.rule || 'nothing', /^Revisit/, `${p.id}: ${person.name} at ${c}`);
        shown += 1;
      }
  assert.ok(shown > 1000);
});

test('the reasons rest on clues and the board, not on the stored answer', () => {
  for (const p of scenes.slice(0, 12)) {
    const { solution, ...open } = p,
      s = C.registry.scene.initial(p);
    assert.deepEqual(I.hint(open, s), I.hint(p, s), p.id);
  }
});

test('a broken rule is named first, as before', () => {
  let shown = 0;
  for (const p of scenes)
    for (let c = 0; c < p.size ** 2; c++) {
      const [a, b] = p.people,
        s = C.registry.scene.initial(p);
      s.placements[a.id] = c;
      s.placements[b.id] = (c + 1) % p.size ** 2;
      if (!C.registry.scene.validate(p, s).length) continue;
      assert.deepEqual(I.hint(p, s), I.deduction(p, s), p.id);
      shown += 1;
    }
  assert.ok(shown > 500);
});

// Reads a reason as a player does: it knows the squares that furniture, the people on the board and
// each person's own clues leave open, and then only what the sentences say.
function follow(p, placements, message) {
  const n = p.size,
    ids = p.people.map((x) => x.id),
    id = (name) => p.people.find((x) => x.name === name).id,
    names = `(${p.people.map((x) => x.name.replace(/[.]/g, '\\.')).join('|')})`,
    row = (c) => Math.floor(c / n),
    apart = (c, d) => row(c) !== row(d) && c % n !== d % n,
    line = (kind, label) =>
      kind.toLowerCase().startsWith('row')
        ? (c) => row(c) === Number(label) - 1
        : (c) => c % n === label.charCodeAt(0) - 65,
    cells = (text) =>
      (text.match(/[A-Z][0-9]/g) || []).map((x) => x.charCodeAt(0) - 65 + (Number(x[1]) - 1) * n),
    s = { ...C.registry.scene.initial(p), placements },
    pairs = p.clues.filter((x) => x.other);
  let left = Object.fromEntries(
      ids.map((x) => [
        x,
        x in placements
          ? [placements[x]]
          : C.range(n * n).filter((c) => !globalThis.AlibiAssist.reason(p, s, c, null, x)),
      ]),
    ),
    outside = null,
    closed = null;
  const keep = (x, test) => {
      const after = left[x].filter(test),
        fewer = after.length < left[x].length;
      left[x] = after;
      return fewer;
    },
    others = (mine, test) => ids.filter((x) => !mine.includes(x)).forEach((x) => keep(x, test)),
    clue = (cl) => {
      const fits = (c, d) => apart(c, d) && C.scenePair(p, cl, c, d);
      while (
        keep(cl.who, (c) => left[cl.other].some((d) => fits(c, d))) ||
        keep(cl.other, (d) => left[cl.who].some((c) => fits(c, d)))
      );
    },
    victim = () => {
      const room = (c) => p.rooms[c],
        suspects = ids.filter((x) => x !== p.victim),
        sure = (x, r) => left[x].length && left[x].every((d) => room(d) === r);
      for (let again = true; again;) {
        again = keep(
          p.victim,
          (c) =>
            suspects.some((x) => left[x].some((d) => apart(c, d) && room(d) === room(c))) &&
            suspects.filter((x) => sure(x, room(c))).length < 2,
        );
        const rooms = [...new Set(left[p.victim].map(room))];
        if (rooms.length !== 1) continue;
        const here = (c) => room(c) === rooms[0],
          could = suspects.filter((x) => left[x].some(here)),
          mate = suspects.find((x) => sure(x, rooms[0]));
        if (could.length === 1) again = keep(could[0], here) || again;
        if (mate)
          for (const x of suspects) if (x !== mate) again = keep(x, (c) => !here(c)) || again;
      }
    },
    sentences = [
      [/^Start with the squares that each person’s own clues leave open\./, () => {}],
      [
        `^(Row|Column) (\\w) must hold ${names}: nobody else has a square left in it\\.`,
        (kind, label, who) => {
          const here = line(kind, label);
          for (const x of ids) if (x !== id(who)) assert.ok(!left[x].some(here), `${x} could too`);
          keep(id(who), here);
        },
      ],
      [
        `^${names} needs (row|column) (\\w), so nobody else can stand there\\.`,
        (who, kind, label) => {
          const here = line(kind, label);
          assert.ok(left[id(who)].every(here), `${who} could stand elsewhere`);
          others([id(who)], (c) => !here(c));
        },
      ],
      [
        `^${names} and ${names} need (row|column)s (\\w) and (\\w) between them, so nobody else can stand there\\.`,
        (a, b, kind, i, j) => {
          const here = (c) => line(kind, i)(c) || line(kind, j)(c);
          for (const who of [a, b])
            assert.ok(left[id(who)].every(here), `${who} could be elsewhere`);
          others([id(a), id(b)], (c) => !here(c));
        },
      ],
      [`^${names} shared a room with exactly one suspect\\.`, victim],
      [
        `^Suppose ${names} stands at (\\w\\d)\\.`,
        (who, square) => {
          assert.equal(outside, null);
          outside = left;
          left = { ...left, [id(who)]: cells(square) };
          closed = null;
        },
      ],
      [
        `^So ${names} is not at (\\w\\d)\\.`,
        (who, square) => {
          assert.ok(closed, 'the supposition fails');
          left = outside;
          outside = null;
          keep(id(who), (c) => !cells(square).includes(c));
        },
      ],
      [
        `^If ${names} stands at (\\w\\d), somebody is left without a square as well\\.`,
        (who, square) => keep(id(who), (c) => !cells(square).includes(c)),
      ],
      [
        `^That leaves ${names} (no square|(?:only )?[^.]*)\\.`,
        (who, list) => {
          const now = cells(list);
          assert.deepEqual(
            left[id(who)].filter((c) => !now.includes(c)),
            [],
            `nothing said excludes these squares of ${who}`,
          );
          keep(id(who), (c) => now.includes(c));
          closed ||= !now.length;
        },
      ],
      [
        `^That rules out ([^.]*) for ${names}\\.`,
        (list, who) => assert.ok(!left[id(who)].some((c) => cells(list).includes(c)), list),
      ],
      [`^That takes \\d+ squares from ${names}\\.`, () => {}],
      [
        `^So ${names} stands at (\\w\\d)\\.`,
        (who, square) => assert.deepEqual(left[id(who)], cells(square)),
      ],
    ].map(([re, act]) => [new RegExp(re), act]);
  for (let rest = message.trim(); rest;) {
    const cl = pairs.find((x) => rest.startsWith(C.clueText(p, x)));
    let used = cl ? C.clueText(p, cl).length : 0;
    if (cl) clue(cl);
    else
      for (const [re, act] of sentences) {
        const m = rest.match(re);
        if (!m) continue;
        act(...m.slice(1));
        used = m[0].length;
        break;
      }
    assert.ok(used, `cannot read: ${rest.slice(0, 90)}`);
    rest = rest.slice(used).trim();
  }
}

test('every sentence of a reason follows from the clues, the board and the sentences before it', () => {
  let read = 0;
  for (const p of scenes) {
    const s = C.registry.scene.initial(p);
    walk(p, s, (h) => {
      if (!h.message.startsWith('Start with')) return;
      try {
        follow(p, { ...s.placements }, h.message);
      } catch (error) {
        throw new Error(`${p.id}: ${error.message}\n${h.message}`);
      }
      read += 1;
    });
  }
  assert.ok(read > 50, String(read));
});

test('when every square of a person is ruled out, Hint says so and offers none of them', () => {
  for (const [id, person, square] of [
    ['curated-scene-04', 'person-2', 0],
    ['curated-scene-05', 'victim', 12],
    ['curated-scene-05', 'victim', 18],
    // Otis has one square left, but three others have none. The shorter proof places Otis.
    ['curated-scene-13', 'victim', 7],
  ]) {
    const p = scenes.find((x) => x.id === id),
      s = C.registry.scene.initial(p);
    s.placements[person] = square;
    assert.deepEqual(C.registry.scene.validate(p, s), [], 'the mistake breaks no rule yet');
    const h = I.hint(p, s);
    assert.equal(h.rule, 'Revisit a conflict', id);
    assert.equal(h.person, undefined);
    assert.deepEqual(h.cells, []);
    assert.match(h.message, /has no square left/);
  }
});
