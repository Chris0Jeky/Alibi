'use strict';
// The story of a continuous casebook rests on its puzzles: what a chapter says was found has to be
// what its board shows, and each board has to have one answer that a player can reason out.
const test = require('node:test'),
  assert = require('node:assert/strict');
require('../src/core.js');
const C = require('../src/engines.js'),
  I = require('../src/insights.js');
require('../src/assist.js');
const pack = require('../content/extra/case-thirteenth-stroke.json'),
  book = require('../content/casebooks.json').find((b) => b.id === 'the-thirteenth-stroke'),
  puzzle = (id) => pack.puzzles.find((p) => p.id === 'stroke-' + id),
  found = (id) => book.chapters.find((c) => c.id === 'stroke-' + id).revelation;

test('eight chapters in the order of the night, each with one answer', () => {
  assert.equal(book.format, 'continuous');
  assert.deepEqual(
    book.chapters.map((c) => c.id),
    pack.puzzles.map((p) => p.id),
  );
  for (const p of pack.puzzles) {
    const { solutions } = C.solveDefinition(p, 2, 1e6);
    assert.equal(solutions.length, 1, p.id);
  }
  const times = book.chapters.map((c) => {
    const [hour, minute] = c.time.split(':').map(Number);
    return ((hour + 12) % 24) * 60 + minute; // counted from noon, so midnight falls in the middle
  });
  assert.deepEqual(
    times,
    [...times].sort((a, b) => a - b),
  );
  const cast = book.cast.map((c) => c.name.split(' ')[0]);
  for (const p of pack.puzzles)
    for (const person of p.people || []) assert.ok(cast.includes(person.name || person), p.id);
});

test('every board can be finished from its hints alone', () => {
  for (const p of pack.puzzles) {
    if (p.type === 'witness') continue; // its hint teaches the test and leaves the choice open
    const s = C.registry[p.type].initial(p);
    for (let h; (h = I.deduction(p, s));) {
      assert.doesNotMatch(h.rule, /^Revisit/, `${p.id}: ${h.message}`);
      if (h.mark) s.marks[h.mark.cell] = h.mark.value;
      else if (h.person) s.placements[h.person] = h.cells[0];
      else if (h.value !== undefined) s.cells[h.cells[0]] = h.value;
      else break;
    }
    if (p.type === 'scene') assert.deepEqual(s.placements, p.solution);
    else if (p.type === 'dossier') assert.deepEqual(C.extras.dossierAssignments(p, s), p.solution);
    else assert.ok(C.registry[p.type].complete(p, s), p.id);
  }
});

test('what a chapter reveals is what its board shows', () => {
  const truths = (p) =>
    p.people.map(
      (_, who) =>
        p.statements.filter((s) =>
          s.kind === 'is'
            ? s.suspects[0] === who
            : s.kind === 'not'
              ? s.suspects[0] !== who
              : s.suspects.includes(who),
        ).length,
    );
  for (const [id, name, count] of [
    ['witness-key', 'Nell', 'two of the four'],
    ['witness-last', 'Victor', 'three of the six'],
  ]) {
    const p = puzzle(id);
    assert.deepEqual(
      p.people.filter((_, i) => truths(p)[i] === p.trueCount),
      [name],
    );
    assert.match(found(id), new RegExp(`^${name} .*exactly ${count} accounts true`));
  }

  const bells = puzzle('futoshiki-bells');
  assert.equal(bells.solution.at(-1), 5);
  assert.equal(bells.givens.at(-1), 0, 'the last bell is for the player to find');
  assert.match(found('futoshiki-bells'), /last change ends on bell 5/);

  const scene = puzzle('scene-midnight'),
    room = scene.rooms[scene.solution.ada];
  assert.equal(scene.roomNames[room], 'Clock room');
  assert.deepEqual(
    Object.keys(scene.solution).filter((id) => scene.rooms[scene.solution[id]] === room),
    ['ada', 'victor'],
  );
  assert.ok(!scene.people.some((p) => p.name === 'Nell'));
  assert.equal(
    scene.objects.some((o) => o.name === 'iron box' && scene.rooms[o.cell] === room),
    true,
  );

  assert.match(found('scene-midnight'), /^Victor Lorne is the only person .*clock room with Ada/);
  assert.ok(!scene.roomNames.some((name) => /stair/i.test(name)), 'nobody stands on the way out');

  const mark = puzzle('nonogram-dust');
  assert.equal(
    mark.solution.join('').match(/.{10}/g).join('\n').replaceAll('0', '.').replaceAll('1', '#'),
    [
      '..........',
      '##........',
      '.###...##.',
      '..####.###',
      '...######.',
      '....####..',
      '....###...',
      '..####....',
      '###..#....',
      '.....##...',
    ].join('\n'),
    'a swallow with a forked tail',
  );

  const steps = puzzle('trail-frost').solution;
  assert.equal(steps[0], 1);
  assert.equal(steps[30], 36, 'the last print is in a corner, at the mill gate');
  assert.match(found('trail-frost'), /five steps from the tower door/);
  assert.match(found('trail-frost'), /over the whole square/);

  const parcels = puzzle('dossier-parcels'),
    who = parcels.solution.slice(4).indexOf(parcels.targetItem);
  assert.equal(parcels.categories[1].values[parcels.targetItem], 'brown paper parcel');
  assert.equal(parcels.people[who], 'Nell');
  // Each person ends up where their work is, with something that is theirs to carry.
  assert.deepEqual(
    parcels.people.map((name, i) => [
      name,
      parcels.categories[0].values[parcels.solution[i]],
      parcels.categories[1].values[parcels.solution[4 + i]],
    ]),
    [
      ['Nell', 'schoolroom', 'brown paper parcel'],
      ['Bram', 'inn', 'handbells'],
      ['Posy', 'workshop', 'storm lantern'],
      ['Hugh', 'bakery', 'camera'],
    ],
  );
  assert.equal(parcels.categories[0].values[parcels.solution[who]], 'schoolroom');
  assert.match(
    found('dossier-parcels'),
    /^Nell Ashby was in the schoolroom with the brown paper parcel/,
  );

  assert.equal(puzzle('lightup-street').solution.filter((v) => v === 1).length, 10);
  assert.match(found('lightup-street'), /^Ten lamps/);
});
