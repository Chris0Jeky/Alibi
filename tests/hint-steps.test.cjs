'use strict';
// A long reason is parted into steps for the hint sheet, and nothing of it is lost or added.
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
  puzzles = read('official-packs.json').packs.flatMap((file) => read(file).puzzles || []),
  flat = (text) => text.replace(/\s+/g, ' ').trim();

for (const [type, least] of [
  ['scene', 35],
  ['trail', 10],
  ['aquarium', 10],
  ['network', 3],
])
  test(`long ${type} hints come a step at a time, word for word`, () => {
    let long = 0;
    for (const p of puzzles.filter((x) => x.type === type)) {
      const s = C.registry[type].initial(p);
      for (;;) {
        const h = I.hint(p, s, Infinity);
        if (!h || /^Revisit/.test(h.rule)) break;
        const list = I.parts(h.message);
        assert.equal(flat(list.map((x) => x.text).join(' ')), flat(h.message), p.id);
        if (list.length > 1) {
          long += 1;
          for (const { text } of list) assert.ok(text.length < 340, `${p.id}: ${text}`);
        } else if (!/Clues:/.test(h.message))
          // That is a list of clues, not a chain of steps.
          assert.ok(h.message.length < 420, `${p.id}: ${h.message}`);
        if (h.person) s.placements[h.person] = h.cells[0];
        else if (h.value !== undefined && s.cells) s.cells[h.cells[0]] = h.value;
        else break;
      }
    }
    assert.ok(long >= least, String(long));
  });

test('a step inside a supposition says so, and the ones after it do not', () => {
  const list = I.parts(
    [
      'Start with the squares that each person’s own clues leave open.',
      `Ada was in a room with Ben. That rules out ${'A1, '.repeat(60)}A2 for Ada.`,
      'Suppose Ada stands at B2. Row 2 needs Ada. That leaves Ben no square.',
      'Ben was above Ada. That leaves Ben no square. So Ada is not at B2. That leaves Ada C3.',
      'So Ada stands at C3.',
    ].join('\n'),
  );
  assert.deepEqual(
    list.map((x) => x.guess),
    ['', 'Ada stands at B2', 'Ada stands at B2', '', ''],
  );
  assert.match(list[0].text, /^Start with[^\n]*\nAda was/);
});

test('a supposition that opens the reason is named in the steps under it', () => {
  const p = puzzles.find((x) => x.id === 'scene-14'),
    s = C.registry.scene.initial(p);
  s.placements['person-3'] = p.solution['person-3'];
  const list = I.parts(I.hint(p, s, Infinity).message),
    end = list.findIndex((x) => /^So .* is not at /.test(x.text));
  assert.match(list[0].text, /\nSuppose Leon stands at B2\./);
  assert.ok(end > 1);
  list.forEach((x, i) => assert.equal(x.guess, i < end ? 'Leon stands at B2' : '', x.text));
});

test('a short reason stays whole', () => {
  const text = 'Suppose A1 is 2.\nThen B1 is 3.\nThat breaks a rule.\nSo A1 is 1.';
  assert.deepEqual(I.parts(text), [{ text, guess: '' }]);
});
