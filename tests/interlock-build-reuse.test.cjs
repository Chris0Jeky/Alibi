'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('Interlock browser journeys reuse the same verified web payload instead of rebuilding it', () => {
  const workflow = fs.readFileSync(
    path.join(__dirname, '../.github/workflows/interlock-controls.yml'),
    'utf8',
  );
  const fullVerify = workflow.indexOf('npm run verify 2>&1 | tee');
  const selection = workflow.indexOf(
    "python -m unittest discover -s tests -p 'test_*_selection.py' -v",
  );
  const preflight = workflow.indexOf('node tools/check-test-build.cjs');
  const serve = workflow.indexOf('python -m http.server 8797 --directory dist');
  const browser = workflow.indexOf('python tests/browser_interlock_studies.py');
  assert.ok(
    fullVerify >= 0 &&
      fullVerify < selection &&
      selection < preflight &&
      preflight < serve &&
      serve < browser,
    'full source and Android verification, selection tests and exact-payload preflight precede actual browser journeys',
  );
  assert.doesNotMatch(workflow, /npm run build:web/);
  assert.match(workflow, /python -m playwright install --with-deps chromium/);
  assert.match(workflow, /test "\$\(git rev-parse HEAD\)" = "\$EXPECTED_HEAD"/);
});
