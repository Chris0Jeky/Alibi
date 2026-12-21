'use strict';

// Seeded cover art (src/covers.js): every family draws, the same puzzle always draws the same
// cover, different puzzles differ, a drawing is well-formed SVG, and nothing beyond the puzzle id
// is read, so a cover can never show an answer. Run previews keep the static drawing.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');

function load({ covers = true } = {}) {
  const context = {};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, 'src/presentation.js'), 'utf8'), context);
  if (covers) vm.runInContext(fs.readFileSync(path.join(root, 'src/covers.js'), 'utf8'), context);
  return context;
}

test('every family has a seeded cover that is stable per puzzle and varies between puzzles', () => {
  const { AlibiUI, AlibiCovers } = load();
  const families = Object.keys(AlibiUI.data);
  assert.deepEqual([...AlibiCovers.families].sort(), [...families].sort());
  for (const type of families) {
    const a = AlibiCovers(type, 'harbour-lights'),
      again = AlibiCovers(type, 'harbour-lights'),
      b = AlibiCovers(type, 'north-pier');
    assert.match(a, /^<svg viewBox="0 0 320 180"[^>]* class="puzzle-art cv cv-in cv-/, type);
    assert.equal(a, again, `${type} draws the same cover for the same puzzle`);
    assert.notEqual(a, b, `${type} draws different covers for different puzzles`);
    assert.ok(a.length < 12 * 1024, `${type} cover stays light in the DOM (${a.length} bytes)`);
  }
  assert.equal(AlibiCovers('not-a-family', 'x'), '');
});

test('covers read only the puzzle id, so they cannot show a solution', () => {
  const { AlibiUI } = load();
  for (const type of Object.keys(AlibiUI.data)) {
    const read = [];
    const puzzle = new Proxy(
      { id: 'sealed-room' },
      {
        get(target, key) {
          read.push(key);
          if (key !== 'id') throw new Error(`cover read ${String(key)}`);
          return target[key];
        },
      },
    );
    const svg = AlibiUI.art(type, puzzle, 3);
    assert.match(svg, /class="puzzle-art cv /, `${type} uses the seeded cover`);
    assert.deepEqual(read, ['id'], `${type} reads only the id`);
  }
});

test('run previews and the fallback keep the static drawing with or without the chunk', () => {
  const withCovers = load().AlibiUI,
    fallback = load({ covers: false }).AlibiUI;
  const p = { id: 'tiny-star', size: 5 },
    state = {
      cells: Array(25)
        .fill(0)
        .map((_, i) => i % 2),
    };
  assert.equal(withCovers.art('nonogram', p, 1, state), fallback.art('nonogram', p, 1, state));
  assert.match(fallback.art('nonogram', p, 1, state), /data-cover=""/);
  assert.match(fallback.art('bridges', p, 1), /data-cover="bridges\|tiny-star"/);
  assert.match(fallback.art('bridges', null, 4), /data-cover="bridges\|4"/);
});

test('each cover is well-formed SVG with unique ids that a renderer can paint', async () => {
  const { AlibiUI, AlibiCovers } = load();
  for (const type of Object.keys(AlibiUI.data))
    for (const seed of ['harbour-lights', 'glass-garden']) {
      const svg = AlibiCovers(type, seed).replace(
        '<svg ',
        '<svg xmlns="http://www.w3.org/2000/svg" ',
      );
      const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
      assert.equal(new Set(ids).size, ids.length, `${type} ids are unique`);
      for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g))
        assert.ok(ids.includes(ref), `${type} references a defined id: ${ref}`);
      const { width, height } = await sharp(Buffer.from(svg))
        .png()
        .toBuffer({ resolveWithObject: true })
        .then((r) => r.info);
      assert.deepEqual([width, height], [320, 180], `${type} renders`);
    }
});

test('motion waits for a hand and stops for reduced motion', () => {
  const source = fs.readFileSync(path.join(root, 'src/covers.js'), 'utf8');
  assert.match(source, /infinite paused/);
  assert.match(
    source,
    /@media \(prefers-reduced-motion:reduce\)\{\.cv \*,\.cv\{animation:none!important;transition:none!important\}\}/,
  );
  assert.match(
    source,
    /html\[data-reduced='true'\] \.cv,html\[data-reduced='true'\] \.cv \*\{animation:none!important/,
  );
});
