'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (name) =>
  fs.readFileSync(path.join(__dirname, '../.github/workflows', name + '.yml'), 'utf8');
const paths = (workflow) =>
  [
    ...workflow
      .split('  pull_request:')[1]
      .split('permissions:')[0]
      .matchAll(/^      - '(.+)'/gm),
  ].map((match) => match[1]);

test('one exact-head verification covers every specialist PR that builds only the web app', () => {
  const full = paths(read('interlock-controls'));
  for (const [name, browser] of [
    ['afterlight-controls', 'browser_afterlight_studies.py'],
    ['lattice-controls', 'browser_lattice_studies.py'],
    ['club-level-import', 'browser_club_level_import.py'],
  ]) {
    const workflow = read(name),
      triggers = paths(workflow);
    assert.ok(triggers.includes('.github/workflows/' + name + '.yml'));
    assert.ok(!triggers.includes('tests/**'), name + ' should ignore unrelated tests');
    if (name !== 'club-level-import')
      assert.ok(triggers.includes('tests/browser_master_grandmaster_controls.py'));
    for (const trigger of triggers)
      assert.ok(
        full.some(
          (p) => p === trigger || (p.endsWith('/**') && trigger.startsWith(p.slice(0, -2))),
        ),
        name + ' has no full verification for ' + trigger,
      );
    assert.match(workflow, /test "\$\(git rev-parse HEAD\)" = "\$EXPECTED_HEAD"/);
    assert.match(
      workflow,
      /VERIFY_SCRIPT: \$\{\{ github.event_name == 'pull_request' && 'build:web' \|\| 'verify' \}\}/,
    );
    assert.match(workflow, /if \[\[ "\$VERIFY_SCRIPT" == verify \]\] && ! command -v ffprobe/);
    const build = workflow.indexOf('npm run "$VERIFY_SCRIPT"');
    assert.ok(build >= 0 && workflow.indexOf('python tests/' + browser) > build);
    assert.doesNotMatch(workflow, /npm (run verify|test)\b/);
  }
});

test('Castle runs for relevant pull requests and main pushes without a second branch run', () => {
  const castle = read('castle');
  assert.match(castle, /\n  push:\s+branches: \[main\]\s+paths:/);
  assert.ok(paths(castle).includes('tests/*castle*'));
});

test('Interlock browser journeys reuse the same verified web payload instead of rebuilding it', () => {
  const workflow = read('interlock-controls');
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
