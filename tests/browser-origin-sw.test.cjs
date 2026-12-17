'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const script = path.join(__dirname, 'test_browser_origin_sw.py');
const root = path.join(__dirname, '..');

test('service-worker wait classifier and ordering guards pass', () => {
  let result = null;
  for (const bin of ['python3', 'python']) {
    const run = spawnSync(bin, [script], { cwd: root, encoding: 'utf8' });
    if (run.error?.code === 'ENOENT') continue;
    result = { bin, ...run };
    break;
  }
  assert.ok(result, 'Python 3 is available to run the dependency-free browser-origin SW test');
  assert.equal(result.status, 0, `${result.bin} failed:\n${result.stdout}\n${result.stderr}`);
});
