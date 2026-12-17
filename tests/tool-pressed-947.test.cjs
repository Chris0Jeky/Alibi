'use strict';
// #947: toggles expose aria-pressed true/false; momentary tools remain ordinary buttons.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');

function slice(start, end) {
  const i = source.indexOf(start);
  assert.ok(i >= 0, start);
  const j = source.indexOf(end, i + start.length);
  assert.ok(j > i, end);
  return source.slice(i, j);
}

function player() {
  let assistance = 'off';
  const ctx = vm.createContext({
    range: (n) => Array.from({ length: n }, (_, i) => i),
    icon: () => '',
    AlibiClub: { assistance: () => assistance },
    bridgeAnchor: null,
    pencil: false,
    sceneMarkMode: 'cycle',
    brush: 1,
    trailValue: 1,
    selectedCell: 0,
  });
  vm.runInContext(slice('  const tool =', '  const store ='), ctx);
  vm.runInContext(slice('  function controls(', '  function evidence('), ctx);
  return {
    ctx,
    tool: vm.runInContext('tool', ctx),
    controls: (puzzle, state = {}) => ctx.controls(puzzle, state),
    setAssist(value) {
      assistance = value;
    },
  };
}

function toolButtons(html) {
  const buttons = [
    ...html.matchAll(
      /<button class="tool([^"]*)" data-action="([^"]+)" ([^>]*)>([^<]*)<\/button>/g,
    ),
  ].map(([, classes, action, attrs, label]) => ({
    action,
    attrs,
    label,
    active: /\bactive\b/.test(classes),
    pressed: /aria-pressed="(true|false)"/.exec(attrs)?.[1] ?? null,
  }));
  assert.ok(buttons.length > 0, 'controls emit tool buttons');
  return buttons;
}

function find(buttons, label) {
  const button = buttons.find((item) => item.label === label);
  assert.ok(button, `button ${label} is rendered`);
  return button;
}

function assertToggle(buttons, label, pressed) {
  const button = find(buttons, label);
  assert.equal(button.pressed, String(pressed), `${label} exposes aria-pressed=${pressed}`);
  assert.equal(button.active, pressed, `${label} active class matches pressed state`);
}

function assertMomentary(buttons, label, action, attrs = '') {
  const button = find(buttons, label);
  assert.equal(button.action, action, `${label} keeps its action`);
  assert.equal(button.pressed, null, `${label} has no aria-pressed`);
  assert.equal(button.active, false, `${label} is never active`);
  if (attrs) assert.ok(button.attrs.includes(attrs), `${label} keeps ${attrs}`);
}

test('tool helper renders aria-pressed only for boolean toggle states', () => {
  const { tool } = player();
  const off = tool('Cell notes: off', 'pencil', 'pencil', false);
  assert.match(off, /class="tool "/);
  assert.match(off, /aria-pressed="false"/);
  const on = tool('Cell notes: on', 'pencil', 'pencil', true);
  assert.match(on, /class="tool active"/);
  assert.match(on, /aria-pressed="true"/);

  const plain = tool('Undo', 'undo', 'undo');
  assert.doesNotMatch(plain, /aria-pressed|active/);
  const withAttrs = tool('Clear selection', 'erase', 'close', null, 'disabled');
  assert.doesNotMatch(withAttrs, /aria-pressed|active/);
  assert.match(withAttrs, / disabled>/);
});

test('Cell notes, scene modes and symbol/brush toggles expose both pressed states', () => {
  const p = player();

  for (const type of ['sudoku', 'futoshiki']) {
    p.ctx.pencil = false;
    let buttons = toolButtons(p.controls({ type, size: 4 }, { cells: [0, 0, 0, 0] }));
    assertToggle(buttons, 'Cell notes: off', false);
    assertMomentary(buttons, 'Erase', 'erase');
    p.ctx.pencil = true;
    buttons = toolButtons(p.controls({ type, size: 4 }, { cells: [0, 0, 0, 0] }));
    assertToggle(buttons, 'Cell notes: on', true);
    assertMomentary(buttons, 'Erase', 'erase');
  }

  const modes = [
    ['cycle', 'Tap cycle'],
    ['place', 'Place people'],
    ['candidate', 'Letter notes'],
    ['exclude', 'Person exclusions'],
    ['board-cross', 'Board X'],
  ];
  for (const [mode] of modes) {
    p.ctx.sceneMarkMode = mode;
    const buttons = toolButtons(p.controls({ type: 'scene' }));
    for (const [value, label] of modes) assertToggle(buttons, label, value === mode);
    for (const label of ['Remove selected', 'Square actions', 'Person actions'])
      assertMomentary(
        buttons,
        label,
        {
          'Remove selected': 'erase',
          'Square actions': 'scene-cell-menu',
          'Person actions': 'scene-person-menu',
        }[label],
      );
  }

  for (const [active, value] of [
    ['Sun', 0],
    ['Moon', 1],
    ['Cycle', 'cycle'],
    ['Erase', -1],
  ]) {
    p.ctx.brush = value;
    const buttons = toolButtons(p.controls({ type: 'binary' }));
    for (const label of ['Sun', 'Moon', 'Cycle', 'Erase'])
      assertToggle(buttons, label, label === active);
  }
});

test('picture, aquarium, dossier and trail brush controls keep pressed states separate from actions', () => {
  const p = player();
  for (const [type, fill, mark] of [
    ['nonogram', 'Fill', 'Cross'],
    ['tents', 'Tent', 'Grass'],
    ['lightup', 'Lantern', 'Cross'],
  ]) {
    for (const [active, value] of [
      [fill, 1],
      [mark, 0],
      ['Erase', -1],
    ]) {
      p.ctx.brush = value;
      const buttons = toolButtons(p.controls({ type }));
      for (const label of [fill, mark, 'Erase']) assertToggle(buttons, label, label === active);
      if (type !== 'nonogram') assert.equal(buttons.length, 3);
    }
  }

  for (const [assist, tidy] of [
    ['tidy', true],
    ['off', false],
  ]) {
    p.setAssist(assist);
    p.ctx.brush = 1;
    const buttons = toolButtons(p.controls({ type: 'nonogram' }));
    assertToggle(buttons, `Auto-cross completed lines: ${tidy ? 'on' : 'off'}`, tidy);
    assertMomentary(buttons, 'Read clues', 'read-clues', 'aria-keyshortcuts="C"');
  }

  for (const [active, value] of [
    ['Set waterline', 1],
    ['Drain tank', 0],
  ]) {
    p.ctx.brush = value;
    const buttons = toolButtons(p.controls({ type: 'aquarium' }));
    assertToggle(buttons, 'Set waterline', active === 'Set waterline');
    assertToggle(buttons, 'Drain tank', active === 'Drain tank');
    assert.equal(buttons.length, 2);
  }

  for (const [active, value] of [
    ['Yes', 1],
    ['No', 0],
    ['Cycle', 'cycle'],
    ['Erase', -1],
  ]) {
    p.ctx.brush = value;
    const buttons = toolButtons(p.controls({ type: 'dossier' }));
    for (const label of ['Yes', 'No', 'Cycle', 'Erase'])
      assertToggle(buttons, label, label === active);
  }

  for (const [modeOn, value] of [
    [true, 1],
    [false, -1],
  ]) {
    p.ctx.brush = value;
    p.ctx.trailValue = 1;
    const buttons = toolButtons(p.controls({ type: 'trail', size: 2, givens: [] }, { cells: [] }));
    assertToggle(buttons, modeOn ? 'Next: 1' : 'Erasing', modeOn);
    assertToggle(buttons, 'Erase', !modeOn);
    assert.equal(buttons.length, 2);
  }
});

test('momentary tools on network and bridges remain ordinary buttons', () => {
  const p = player();
  let buttons = toolButtons(p.controls({ type: 'network' }));
  assertMomentary(buttons, 'Turn left', 'turn-left');
  assertMomentary(buttons, 'Turn right', 'turn-right');
  assert.equal(buttons.length, 2);

  p.ctx.bridgeAnchor = null;
  buttons = toolButtons(p.controls({ type: 'bridges' }));
  assertMomentary(buttons, 'Clear selection', 'erase', 'disabled');
  p.ctx.bridgeAnchor = 1;
  buttons = toolButtons(p.controls({ type: 'bridges' }));
  assertMomentary(buttons, 'Clear selection', 'erase');
  assert.doesNotMatch(find(buttons, 'Clear selection').attrs, /disabled/);
});
