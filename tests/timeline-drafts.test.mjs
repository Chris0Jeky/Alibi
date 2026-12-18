import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, flushDrafts } from '../src/timeline-lab/player.mjs';
import { createStore, parseBackup, prepareRestore } from '../src/timeline-lab/storage.mjs';
import { PUZZLES } from '../src/timeline-lab/puzzles.mjs';

test('unsaved Timeline feedback drafts name their level in the lobby, export block and flush', async (t) => {
  const data = new Map();
  const store = createStore({
    prepareRestore,
    validateBackup: (backup, revision) => parseBackup(backup, revision),
    storage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
    },
    locks: { request: (_key, _options, callback) => callback() },
  });
  const events = new Map();
  const root = {
    activeElement: null,
    host: { dataset: {} },
    innerHTML: '',
    querySelector: () => null,
    addEventListener: (event, handler) => events.set(event, handler),
    removeEventListener: (event) => events.delete(event),
  };
  const previousLocation = globalThis.location;
  const previousAlert = globalThis.alert;
  const alerts = [];
  globalThis.location = { hash: '#/quiet/timeline/' + PUZZLES[1].id };
  globalThis.alert = (message) => alerts.push(message);
  const app = mount({ root, css: '', store });
  const click = (selector, dataset) =>
    events.get('click')({
      target: { closest: (query) => (query === selector ? { dataset } : null) },
    });
  t.after(async () => {
    globalThis.location.hash = '#/quiet/timeline/' + PUZZLES[1].id;
    await app.route();
    await click('[data-action]', { action: 'discard-feedback' });
    app.dispose();
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
    if (previousAlert === undefined) delete globalThis.alert;
    else globalThis.alert = previousAlert;
  });
  await app.route();
  const puzzle = PUZZLES[1];
  events.get('input')({
    target: {
      value: 'Draft note kept across routes',
      matches: (selector) => selector === '[data-feedback]',
    },
  });
  assert.throws(flushDrafts, (error) => {
    assert.match(error.message, /draft/i);
    assert.match(error.message, new RegExp(`Level 2.*${puzzle.title}`));
    return true;
  });

  await click('[data-action]', { action: 'export' });
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], new RegExp(`Level 2.*${puzzle.title}`));
  assert.match(
    root.innerHTML,
    /class="message"[^>]*>Save or discard your Timeline Desk feedback draft before updating \(Level 2/,
  );

  globalThis.location.hash = '#/quiet/timeline';
  await app.route();
  assert.match(
    root.innerHTML,
    new RegExp(
      `<section class="lobby"><p class="notice"[^>]*>Unsaved feedback draft: <a href="#/quiet/timeline/${puzzle.id}">Level 2 · ${puzzle.title}</a>`,
    ),
  );

  globalThis.location.hash = '#/quiet/timeline/' + PUZZLES[0].id;
  await app.route();
  assert.match(
    root.innerHTML,
    new RegExp(
      `<section class="backup">.*<a href="#/quiet/timeline/${puzzle.id}">Level 2 · ${puzzle.title}</a>`,
    ),
  );
  assert.throws(flushDrafts, /Level 2/);
});
