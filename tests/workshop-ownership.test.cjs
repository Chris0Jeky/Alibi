'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const C = require('../src/core.js');
const initial = C.createSceneDraft({ seed: 7 });
const app = fs.readFileSync(require.resolve('../src/app.js'), 'utf8');
const helpers = app.slice(
  app.indexOf('  async function saveDraft()'),
  app.indexOf('  function clueValues()'),
);
const input = app.slice(
  app.indexOf("  document.addEventListener('input',"),
  app.indexOf("  document.addEventListener('change',"),
);

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function fixture() {
  const worker = deferred(),
    save = deferred(),
    notices = [],
    saves = [],
    persisted = [],
    scrolls = [];
  let holdSave = false,
    onInput;
  const context = {
    C,
    initial: structuredClone(initial),
    FormData: class {
      get(key) {
        return { names: 'A,B,C,D,E', seed: '7', title: 'Case', setting: 'House', story: 'Story' }[
          key
        ];
      }
    },
    inWorker: () => worker.promise,
    store: {
      saveDraft: async (value, rev) => {
        saves.push(structuredClone(value));
        if (holdSave) {
          holdSave = false;
          await save.promise;
        }
        persisted.push(structuredClone(value));
        return { ...value, rev: rev + 1 };
      },
    },
    toast: (message) => notices.push(message),
    render: () => {},
    document: {
      addEventListener: (name, callback) => {
        if (name === 'input') onInput = callback;
      },
      querySelector: () => ({ scrollIntoView: () => scrolls.push('editor'), focus() {} }),
    },
    $: () => ({ scrollIntoView: () => scrolls.push('editor'), focus() {} }),
    queryAll: () => [],
    settings: { reducedMotion: true },
  };
  const api = vm.runInNewContext(
    `(() => {
    let draftSave;
    let draft = initial, draftVerified = false, draftBusy = false, draftComparison = null, draftConflict = null,
      draftUndo = [], draftRedo = [], draftNameEdit = null,
      draftEpoch = 0, draftShowSolution = false, routeSerial = 1, updateRequested = false, restoreBusy = false,
      makerFields = {title:'Case'}, makerEpoch = 0, draftRev = 0, draftStale = null, channel = null, staleDraft = 'Draft changed in another tab.';
    ${helpers}
    ${input}
    return {
      verify: verifyDraft, generate: () => generateDraft({}),
      edit: () => { draft.rooms[0] = 1; dirtyDraft(); },
      navigate: () => routeSerial++, save: saveDraft,
      state: () => ({draft,draftVerified,draftBusy,makerFields}),
    };
  })()`,
    context,
  );
  return {
    ...api,
    worker,
    saveResult: save,
    notices,
    saves,
    persisted,
    scrolls,
    formEdit: () =>
      onInput({
        target: {
          name: 'title',
          value: 'New case',
          closest: (selector) => selector === '#scene-form',
        },
      }),
    holdSave: () => {
      holdSave = true;
    },
  };
}

test('generator input leaves a pending Verify of the unchanged draft running', async () => {
  const f = fixture(),
    pending = f.verify();
  f.formEdit();
  f.worker.resolve({ solutions: [initial.solution] });
  await pending;
  assert.equal(f.state().draftVerified, true);
  assert.equal(f.state().makerFields.title, 'New case');
  assert.equal(f.saves.length, 1);
  assert.deepEqual(f.notices, ['Verified. Exactly one arrangement satisfies these clues.']);
});

for (const operation of ['generate']) {
  for (const outcome of ['success', 'error']) {
    test(`${operation} discards ${outcome} after native generator input`, async () => {
      const f = fixture(),
        original = f.state().draft,
        pending = f[operation]();
      f.formEdit();
      if (outcome === 'success') f.worker.resolve({ rooms: [2] });
      else f.worker.reject(Error('obsolete result'));
      await pending;
      assert.equal(f.state().draft, original);
      assert.equal(f.state().makerFields.title, 'New case');
      assert.equal(f.state().draftBusy, false);
      assert.equal(f.saves.length, 0);
      assert.deepEqual(f.notices, []);
      assert.deepEqual(f.scrolls, []);
    });
  }
}

for (const operation of ['generate', 'verify']) {
  test(`draft save failure is discarded after ${operation} replaces and saves the draft`, async () => {
    const f = fixture(),
      original = f.state().draft,
      replacement = structuredClone(initial);
    f.holdSave();
    f.edit();
    assert.equal(f.saves.length, 1);
    assert.deepEqual(f.saves[0].puzzle.rooms, [1, ...initial.rooms.slice(1)]);
    const pending = f[operation]();
    f.worker.resolve(
      operation === 'generate' ? replacement : { solutions: [replacement.solution] },
    );
    await pending;
    assert.notEqual(f.state().draft, original);
    assert.equal(f.state().draftVerified, true);
    assert.equal(f.saves.length, 2);
    assert.deepEqual(f.persisted, [{ puzzle: f.state().draft }]);

    f.saveResult.reject(Error('obsolete draft save failure'));
    await new Promise(setImmediate);
    assert.deepEqual(
      f.notices,
      operation === 'verify' ? ['Verified. Exactly one arrangement satisfies these clues.'] : [],
    );
    assert.notEqual(f.state().draft, original);
    assert.deepEqual(
      f.state().draft.rooms,
      operation === 'generate' ? initial.rooms : [1, ...initial.rooms.slice(1)],
    );
    assert.equal(f.state().draftVerified, true);
    assert.equal(f.state().draftBusy, false);
    assert.deepEqual(f.persisted, [{ puzzle: f.state().draft }]);
  });
}

for (const change of ['edit', 'navigate', 'current']) {
  test(`draft save failure is owned after ${change}`, async () => {
    const f = fixture();
    f.holdSave();
    const pending = f.save();
    if (change !== 'current') f[change]();
    f.saveResult.reject(Error('save failure'));
    await pending;
    await new Promise(setImmediate);
    assert.deepEqual(f.notices, change === 'current' ? ['save failure'] : []);
  });
}
