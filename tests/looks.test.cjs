'use strict';
// Choosing a look when the browser cannot keep the choice. browser_looks.py covers the pages themselves.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'src/looks.js'), 'utf8');

function open(localStorage) {
  const on = {},
    listen = (type, fn) => (on[type] = fn),
    buttons = ['lamp', 'desk', 'book'].map((lookName) => ({
      dataset: { lookName },
      setAttribute(name, value) {
        this[name] = value;
      },
    })),
    root = { dataset: {}, classList: { toggle() {} } },
    context = {
      document: {
        documentElement: root,
        head: { append() {} },
        createElement: () => ({}),
        querySelector: () => null,
        querySelectorAll: () => buttons,
        addEventListener: listen,
      },
      addEventListener: listen,
    };
  Object.defineProperty(context, 'localStorage', { get: localStorage });
  context.globalThis = context;
  vm.runInContext(source, vm.createContext(context));
  return {
    look: () => root.dataset.look,
    pressed: () => buttons.filter((b) => b['aria-pressed']).map((b) => b.dataset.lookName),
    press: (lookName) => on.click({ target: { closest: () => ({ dataset: { lookName } }) } }),
    storage: (key) => on.storage({ key }),
  };
}
const full = (kept) => () => ({
  getItem: (key) => (key === 'alibi:look:v1' ? kept : null),
  setItem() {
    throw new Error('QuotaExceededError');
  },
});

test('a look can be chosen for the page when the storage is full, and the kept one returns next time', () => {
  const page = open(full('book'));
  assert.equal(page.look(), 'book');
  page.press('desk');
  assert.equal(page.look(), 'desk');
  assert.deepEqual(page.pressed(), ['desk']);
  assert.equal(open(full('book')).look(), 'book');
});

test('a look can be chosen when the storage is closed', () => {
  const page = open(() => {
    throw new Error('SecurityError');
  });
  assert.equal(page.look(), 'lamp', 'the default');
  page.press('book');
  assert.equal(page.look(), 'book');
});

test('an unknown kept look is the default, and only the look key changes the page', () => {
  let kept = 'constructor';
  const page = open(() => ({ getItem: () => kept, setItem() {} }));
  assert.equal(page.look(), 'lamp');
  kept = 'desk';
  page.storage('alibi:other');
  assert.equal(page.look(), 'lamp');
  page.storage('alibi:look:v1');
  assert.equal(page.look(), 'desk');
});
