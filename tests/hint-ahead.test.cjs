'use strict';
// What Hint says once no single square is forced any more.
const test = require('node:test'),
  assert = require('node:assert/strict');
require('../src/core.js');
const C = require('../src/engines.js'),
  I = require('../src/insights.js');
const { load } = require('../tools/official-catalogue.cjs');
const official = new Map(
  load(require('node:path').resolve(__dirname, '..'), false).puzzles.map((p) => [p.id, p]),
);
const hidden = (p) =>
  new Proxy(p, {
    get(target, key) {
      if (key === 'solution') throw Error('Solution consulted');
      return target[key];
    },
  });
// Follows Hint from the fresh board to the first step of the wanted rule.
function until(id, rule) {
  const p = hidden(official.get(id)),
    s = C.registry[official.get(id).type].initial(p);
  for (let k = 0; k < 400; k++) {
    const before = structuredClone(s),
      h = I.hint(p, s);
    assert.deepEqual(s, before, 'Hint leaves the board alone');
    assert.ok(h, `${id} reaches "${rule}"`);
    if (h.rule === rule) return { p, s, h, answer: official.get(id).solution };
    s.cells[h.cells[0]] = h.value;
  }
}

test('two choices for a number: the wrong one is followed to the rule it breaks', () => {
  for (const id of ['sudoku-06', 'vault-futoshiki-06', 'curated-trail-11']) {
    const { p, s, h, answer } = until(id, 'Try it and see');
    assert.equal(I.deduction(p, s), null, 'no direct step was left');
    assert.equal(h.value, answer[h.cells[0]]);
    assert.match(h.message, /can only|Only .* can reach/);
    assert.match(h.message, /Suppose .*That breaks a rule: .* So [A-Z]\d+ is \d+\.$/);
  }
});

test('squares with two states say in words what is supposed', () => {
  for (const [id, words] of [
    ['vault-binary-05', /^Suppose [A-Z]\d+ is a (sun|moon)\..* So [A-Z]\d+ is a (sun|moon)\.$/],
    ['lightup-04', /^Suppose [A-Z]\d+ has (a|no) lantern\..* So [A-Z]\d+ has (a|no) lantern\.$/],
    ['interlock-tents-10', /^Suppose [A-Z]\d+ has (a|no) tent\..* So [A-Z]\d+ has (a|no) tent\.$/],
    [
      'master-study-nonogram-01',
      /^Suppose [A-Z]\d+ is (empty|filled)\..* So [A-Z]\d+ is (empty|filled)\.$/,
    ],
  ]) {
    const { h, answer } = until(id, 'Try it and see');
    assert.match(h.message, words);
    assert.equal(h.value, Math.max(answer[h.cells[0]], 0));
  }
});

test('a fruitless Sun and Moon search tries each symbol at each square only once', (t) => {
  // On an empty board a single mark forces nothing. Count trial deadline checks, not elapsed time.
  const p = { type: 'binary', size: 4, givens: Array(16).fill(-1) },
    s = { cells: p.givens.slice() },
    clock = t.mock.method(performance, 'now', () => 0);
  assert.equal(I.hint(p, s, 2500), null);
  assert.equal(clock.mock.callCount(), 2 * s.cells.length);
});

test('every square a trial names is really forced by the ones before it', () => {
  // Replays the printed proof on the board with an independent exhaustive check of each line rule.
  const { s, h } = until('vault-sudoku-04', 'Try it and see'),
    n = 9,
    cells = s.cells.slice(),
    cell = (name) => name.charCodeAt(0) - 65 + (Number(name.slice(1)) - 1) * n,
    groups = C.groups(official.get('vault-sudoku-04')),
    fits = (i) =>
      [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(
        (v) => !groups.some((g) => g.includes(i) && g.some((j) => cells[j] === v)),
      ),
    forced = (i, v) =>
      fits(i).includes(v) &&
      (fits(i).length === 1 ||
        groups.some(
          (g) => g.includes(i) && g.every((j) => j === i || cells[j] || !fits(j).includes(v)),
        ));
  const [supposed, ...rest] = h.message.split('That breaks a rule')[0].match(/[A-I]\d is \d/g);
  const [name, , value] = supposed.split(' ');
  cells[cell(name)] = Number(value);
  for (const step of rest) {
    const [at, , v] = step.split(' ');
    assert.ok(forced(cell(at), Number(v)), step);
    cells[cell(at)] = Number(v);
  }
  assert.ok(
    cells.some((v, i) => !v && !fits(i).length) ||
      groups.some((g) =>
        [1, 2, 3, 4, 5, 6, 7, 8, 9].some(
          (v) => !g.some((i) => cells[i] === v) && !g.some((i) => !cells[i] && fits(i).includes(v)),
        ),
      ),
    'the supposed number leads to a square or number with no place',
  );
});

test('Sudoku names the squares that narrow a choice before it tries anything', () => {
  const found = ['sudoku-06', 'vault-sudoku-15', 'vault-sudoku-02', 'vault-sudoku-20']
    .map((id) => {
      const p = hidden(official.get(id)),
        s = C.registry.sudoku.initial(p);
      for (let h; (h = I.hint(p, s)); s.cells[h.cells[0]] = h.value)
        if (h.rule === 'Narrow the choices') return { h, answer: official.get(id).solution };
      return null;
    })
    .filter(Boolean);
  assert.ok(found.length);
  for (const { h, answer } of found) {
    assert.equal(h.value, answer[h.cells[0]]);
    assert.match(h.message, /^In .*That leaves only |^[A-I]\d and [A-I]\d are .*That leaves only /);
    // Every sentence names a line that holds the squares it names.
    for (const [, line, squares] of h.message.matchAll(
      /In (row \d|column [A-I])[^.]*? (?:only )?at ([A-I]\d(?:(?:, | and )[A-I]\d)*)/g,
    ))
      for (const square of squares.match(/[A-I]\d/g))
        assert.equal(square.includes(line.at(-1)), true, h.message);
  }
});

test('a wrong entry that breaks nothing yet leads to a correction, never to a finished board', () => {
  // From the last board before a trial, enter the refuted choice and follow Hint: it must end in
  // a correction, never in a finished board.
  const { p, s, h, answer } = until('vault-sudoku-15', 'Try it and see'),
    wrong = Number(/Suppose [A-I]\d is (\d)/.exec(h.message)[1]);
  assert.notEqual(wrong, answer[h.cells[0]]);
  s.cells[h.cells[0]] = wrong;
  let last;
  for (let k = 0; k < 81; k++) {
    last = I.hint(p, s);
    if (!last || /^Revisit/.test(last.rule)) break;
    s.cells[last.cells[0]] = last.value;
  }
  assert.equal(last?.rule, 'Revisit a conflict');
});

test('a board where every choice fails is called wrong, not answered', () => {
  // No rule is broken yet, but D3 can only be 4 or nothing, and 4 leaves C3 without a number.
  const p = official.get('futoshiki-02'),
    s = { cells: [0, 0, 5, 0, 0, 1, 2, 4, 5, 3, 5, 0, 0, 0, 0, 0, 5, 1, 0, 4, 0, 1, 0, 0, 5] };
  assert.equal(I.deduction(p, s), null);
  const h = I.hint(p, s);
  assert.equal(h.rule, 'Revisit a conflict');
  assert.equal(h.value, undefined);
  assert.match(h.message, /Nothing works here, so an earlier entry is wrong\. Suppose .* Suppose /);
});

test('the texts say which wall, line or pair is in the way', () => {
  const say = (id) => until(id, 'Try it and see').h.message;
  assert.match(say('interlock-tents-10'), /needs a tent on every open square it has left\. /);
  assert.match(
    say('night-study-lightup-06'),
    /The wall at [A-Z]\d needs exactly|nothing can light/,
  );
  assert.match(
    say('vault-binary-04'),
    /are the last open squares of their line, and no pair fits\. \w|neither a sun nor a moon\. \w/,
  );
});

test('Hint gives up on a trial when the player has waited long enough', () => {
  const { p, s } = until('sudoku-06', 'Try it and see');
  assert.equal(I.hint(p, s, performance.now() - 1), null);
  assert.ok(I.hint(p, s, performance.now() + 60000));
  // The page asks for that limit.
  const app = require('node:fs').readFileSync(require.resolve('../src/app.js'), 'utf8');
  assert.match(
    app,
    /until = performance\.now\(\) \+ 2500,\s*hint = reasoning\.hint\([^)]*, until\)/,
  );
});

test('a square no lantern can reach any more is a conflict', () => {
  // A 3x3 open board with every square of row 1 and column A crossed out.
  const p = { type: 'lightup', size: 3, walls: Array(9).fill(-2) },
    s = { cells: [0, 0, 0, 0, -1, -1, 0, -1, -1] },
    h = I.deduction(p, s);
  assert.equal(h.rule, 'Revisit a conflict');
  assert.match(h.message, /nothing can light A1/);
});

test('a finished board and the other families keep their own answer', () => {
  const p = official.get('sudoku-01');
  assert.equal(I.hint(p, { cells: p.solution.slice() }), null);
  for (const id of ['witness-01', 'aquarium-01']) {
    const q = official.get(id),
      s = C.registry[q.type].initial(q);
    assert.deepEqual(I.hint(q, s), I.deduction(q, s));
  }
});

test('an aquarium without a forced waterline gets no hint and no trial', () => {
  // It keeps levels, not cells, so there is nothing to look ahead with.
  const p = official.get('aquarium-01'),
    s = { ...C.registry.aquarium.initial(p), levels: [0, 0, 2, 0, 0, 0] };
  assert.equal(C.registry.aquarium.complete(p, s), false);
  assert.equal(I.deduction(p, s), null);
  assert.equal(I.hint(p, s), null);
});
