'use strict';
// Guards the transitive patch for Dependabot alert #15: uuid below 11.1.1 misses
// a buffer bounds check in v3/v5/v6 when the caller supplies `buf`. The
// vulnerable copy was reached via @capacitor/cli -> xcode. xcode 4 dropped its
// uuid dependency (it calls crypto.randomUUID), so the package.json override
// that pinned uuid for the xcode subtree is gone. These tests fail if the
// vulnerable path comes back.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const xcodePackage = require('xcode/package.json');

test('xcode no longer depends on uuid', () => {
  const deps = { ...xcodePackage.dependencies, ...xcodePackage.optionalDependencies };
  assert.equal(deps.uuid, undefined, `xcode ${xcodePackage.version} depends on uuid again`);
});

test('every installed uuid is at or above 11.1.1', () => {
  const lock = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package-lock.json'), 'utf8'));
  for (const [where, entry] of Object.entries(lock.packages)) {
    if (!/(^|\/)node_modules\/uuid$/.test(where)) continue;
    const [major, minor, patch] = entry.version.split('.').map(Number);
    assert.ok(
      major > 11 || (major === 11 && (minor > 1 || (minor === 1 && patch >= 1))),
      `${where} is ${entry.version}, below the first patched release 11.1.1`,
    );
  }
});

// Compat guard: xcode's project-ID generation must keep working.
test('xcode uuid generation still works', () => {
  const xcode = require('xcode');
  const project = xcode.project('uuid-override-fixture.pbxproj');
  project.hash = { project: { objects: {} } };
  assert.match(project.generateUuid(), /^[0-9A-F]{24}$/);
});
