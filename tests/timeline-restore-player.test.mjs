import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, flushDrafts } from '../src/timeline-lab/player.mjs';
import {
  createStore,
  freshRun,
  KEY,
  parseBackup,
  prepareRestore,
} from '../src/timeline-lab/storage.mjs';
import { PUZZLES } from '../src/timeline-lab/puzzles.mjs';

test('a restore waiting for the lock keeps newer drafts and prevents stale board writes', async (t) => {
  const puzzle = PUZZLES[0];
  const id = puzzle.id + '@' + puzzle.revision;
  const save = (run) => ({
    kind: 'alibi-timeline-save',
    schema: 1,
    revision: 1,
    runs: { [id]: run },
  });
  const initial = freshRun(puzzle);
  initial.feedback = 'Prior saved note';
  initial.rating = 2;
  initial.difficulty = 'gentle';
  const imported = freshRun(puzzle);
  imported.marks[0] = 2;
  imported.feedback = 'Imported note';
  imported.rating = 5;
  imported.difficulty = 'tough';
  const storage = new Map([[KEY, JSON.stringify(save(initial))]]);
  let unlock, entered;
  const locked = new Promise((resolve) => {
    entered = resolve;
  });
  const gate = new Promise((resolve) => {
    unlock = resolve;
  });
  let requestCount = 0,
    validations = 0;
  const store = createStore({
    prepareRestore,
    validateBackup(raw, revision) {
      validations++;
      return parseBackup(raw, revision);
    },
    storage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    locks: {
      async request(_key, _options, callback) {
        if (++requestCount === 1) {
          entered();
          await gate;
        }
        return callback();
      },
    },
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
  globalThis.location = { hash: '#/quiet/timeline/' + puzzle.id };
  const app = mount({ root, css: '', store });
  const click = (selector, data) =>
    events.get('click')({
      target: { closest: (query) => (query === selector ? { dataset: data } : null) },
    });
  t.after(async () => {
    unlock();
    await click('[data-action]', { action: 'discard-feedback' });
    app.dispose();
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  });
  await app.route();
  const raw = JSON.stringify({ kind: 'alibi-timeline-backup', schema: 1, save: save(imported) });
  await events.get('change')({
    target: {
      matches: (selector) => selector === '[data-file]',
      files: [{ size: Buffer.byteLength(raw), text: async () => raw }],
    },
  });
  assert.equal(validations, 1);
  assert.equal(requestCount, 0, 'preview never obtains the write lock');
  const restoring = click('[data-action]', { action: 'restore' });
  await locked;
  assert.equal(requestCount, 1, 'restore is waiting inside the storage lock request');
  events.get('input')({
    target: {
      value: 'New note while restore waits',
      matches: (selector) => selector === '[data-feedback]',
    },
  });
  const staleMark = click('[data-cell]', { cell: '1' });
  const staleWrite = assert.rejects(store.saveRun(initial), /restore/i);
  const nextRoot = {
    ...root,
    innerHTML: '',
    addEventListener() {},
    removeEventListener() {},
  };
  const nextMount = mount({ root: nextRoot, css: '', store });
  t.after(() => nextMount.dispose());
  const nextRoute = nextMount.route();
  await Promise.resolve();
  assert.equal(nextRoot.innerHTML, '', 'a remount waits for the pending store restore');
  unlock();
  await Promise.all([restoring, staleMark, staleWrite, nextRoute]);

  assert.equal(requestCount, 1, 'neither stale edit attempted a persistent write');
  assert.equal(validations, 1, 'explicit confirmation uses the worker-validated preview');
  assert.deepEqual(store.getRun(puzzle).marks, imported.marks);
  assert.equal(store.getRun(puzzle).feedback, 'Imported note');
  assert.match(root.innerHTML, /New note while restore waits/);
  assert.match(nextRoot.innerHTML, /value="5" checked/);
  assert.match(nextRoot.innerHTML, /New note while restore waits/);
  assert.throws(flushDrafts, /draft/);
  await click('[data-action]', { action: 'save-feedback' });
  assert.equal(store.getRun(puzzle).feedback, 'New note while restore waits');
  assert.equal(store.getRun(puzzle).rating, 5);
  assert.equal(store.getRun(puzzle).difficulty, 'tough');
  assert.doesNotThrow(flushDrafts);
});

test('restoring a shorter pinned definition reconciles the selected clue and renders', async (t) => {
  const puzzle = PUZZLES[1];
  const shorter = { ...structuredClone(puzzle), clues: puzzle.clues.slice(0, 2) };
  const id = puzzle.id + '@' + puzzle.revision;
  const saved = freshRun(shorter);
  saved.marks[0] = 2;
  const raw = JSON.stringify({
    kind: 'alibi-timeline-backup',
    schema: 1,
    save: {
      kind: 'alibi-timeline-save',
      schema: 1,
      revision: 1,
      runs: { [id]: saved },
    },
  });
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
  globalThis.location = { hash: '#/quiet/timeline/' + puzzle.id };
  const app = mount({ root, css: '', store });
  t.after(() => {
    app.dispose();
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  });
  const click = (selector, data) =>
    events.get('click')({
      target: { closest: (query) => (query === selector ? { dataset: data } : null) },
    });
  await app.route();
  assert.equal(puzzle.clues.length, 5);
  await click('[data-clue]', { clue: '4' });
  assert.match(root.innerHTML, /data-clue="4" aria-pressed="true"/);

  await events.get('change')({
    target: {
      matches: (selector) => selector === '[data-file]',
      files: [{ size: Buffer.byteLength(raw), text: async () => raw }],
    },
  });
  assert.match(root.innerHTML, /Confirm restore/);
  await click('[data-action]', { action: 'restore' });
  assert.equal((root.innerHTML.match(/data-clue="/g) || []).length, 2);
  assert.match(root.innerHTML, /data-clue="1" aria-pressed="true"/);
  assert.doesNotMatch(root.innerHTML, /data-clue="4"/);
  assert.match(root.innerHTML, /Desk backup restored\. A recovery copy was kept\./);
  assert.deepEqual(store.getRun(puzzle).marks, saved.marks);
  assert.ok(store.recoveryData());
});

test('restoring a shorter grid clears stale hint flags and resets the selected cell', async (t) => {
  const active = PUZZLES[1];
  const restored = {
    ...structuredClone(active),
    slots: 5,
    clues: [{ t: 'not', a: 0, s: 1 }],
    solution: [0, 1, 2, 3],
  };
  const id = active.id + '@' + active.revision;
  const saved = freshRun(restored);
  saved.marks[0] = 2;
  const raw = JSON.stringify({
    kind: 'alibi-timeline-backup',
    schema: 1,
    save: {
      kind: 'alibi-timeline-save',
      schema: 1,
      revision: 1,
      runs: { [id]: saved },
    },
  });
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
  globalThis.location = { hash: '#/quiet/timeline/' + active.id };
  const app = mount({ root, css: '', store });
  t.after(() => {
    app.dispose();
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  });
  const click = (selector, dataset) =>
    events.get('click')({
      target: { closest: (query) => (query === selector ? { dataset } : null) },
    });
  await app.route();
  await click('[data-action]', { action: 'hint' });
  assert.match(root.innerHTML, /flag" data-cell="11"/);
  events.get('focusin')({
    target: {
      closest: (query) => (query === '[data-cell]' ? { dataset: { cell: '23' } } : null),
    },
  });

  await events.get('change')({
    target: {
      matches: (selector) => selector === '[data-file]',
      files: [{ size: Buffer.byteLength(raw), text: async () => raw }],
    },
  });
  assert.match(root.innerHTML, /Confirm restore/);
  await click('[data-action]', { action: 'restore' });
  assert.equal((root.innerHTML.match(/data-cell="/g) || []).length, 20);
  assert.match(root.innerHTML, /data-cell="0" tabindex="0"/);
  assert.doesNotMatch(root.innerHTML, /data-cell="23"/);
  assert.doesNotMatch(root.innerHTML, /flag" data-cell=/);
  assert.match(root.innerHTML, /Desk backup restored\. A recovery copy was kept\./);
  assert.equal(store.getRun(active).puzzle.slots, 5);
  assert.ok(store.recoveryData());
});
