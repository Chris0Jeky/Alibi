'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (name) =>
  fs.readFileSync(path.join(__dirname, '../.github/workflows', name + '.yml'), 'utf8');
const paths = (workflow, event = 'pull_request') =>
  [
    ...workflow
      .split('  ' + event + ':')[1]
      .split(/^(?:  )?\w+:/m)[0]
      .matchAll(/^      - '(.+)'/gm),
  ].map((match) => match[1]);

test('Interlock covers every PR input whose specialist relies on its full verification', () => {
  const full = paths(read('interlock-controls'));
  assert.ok(!full.some((p) => p.startsWith('!')), 'shared verification has no exclusions');
  for (const name of [
    'afterlight-controls',
    'lattice-controls',
    'club-level-import',
    'practice-deferred',
    'storage-readonly',
    'escape-rehearsal',
    'reducer-guards',
  ]) {
    const workflow = read(name),
      triggers = paths(workflow);
    assert.ok(triggers.includes('.github/workflows/' + name + '.yml'));
    assert.ok(!triggers.includes('tests/**'), name + ' should ignore unrelated tests');
    for (const trigger of triggers.filter((p) => !p.startsWith('!')))
      assert.ok(
        full.some(
          (p) => p === trigger || (p.endsWith('/**') && trigger.startsWith(p.slice(0, -2))),
        ),
        name + ' has no full verification for ' + trigger,
      );
    assert.match(workflow, /test "\$\(git rev-parse HEAD\)" = "\$EXPECTED_HEAD"/);
  }
});

test('browser jobs build the web app on PRs and verify in full on manual dispatch', () => {
  for (const [name, browser] of [
    ['afterlight-controls', 'browser_afterlight_studies.py'],
    ['lattice-controls', 'browser_lattice_studies.py'],
    ['club-level-import', 'browser_club_level_import.py'],
    ['practice-deferred', 'browser_practice_deferred.py'],
  ]) {
    const workflow = read(name);
    if (name === 'afterlight-controls' || name === 'lattice-controls')
      assert.ok(paths(workflow).includes('tests/browser_master_grandmaster_controls.py'));
    assert.match(
      workflow,
      /VERIFY_SCRIPT: \$\{\{ github.event_name == 'pull_request' && 'build:web' \|\| 'verify' \}\}/,
    );
    if (name !== 'practice-deferred')
      assert.match(workflow, /if \[\[ "\$VERIFY_SCRIPT" == verify \]\] && ! command -v ffprobe/);
    const build = workflow.indexOf('npm run "$VERIFY_SCRIPT"');
    assert.ok(build >= 0 && workflow.indexOf('python tests/' + browser) > build);
    assert.doesNotMatch(workflow, /npm (run verify|test)\b/);
  }
});

test('specialists keep source checks and browser journeys while full reruns are manual', () => {
  for (const [name, focused, browser] of [
    ['storage-readonly', 'tests/storage-readonly.test.cjs', 'browser_storage_readonly.py'],
    ['escape-rehearsal', 'tests/escape-*.test.cjs', 'browser_escape_rooms.py'],
    ['reducer-guards', 'tests/scene-reducer-guards.test.cjs', null],
  ]) {
    const workflow = read(name);
    const steps = workflow
      .split('    steps:')[1]
      .split(/^      - /m)
      .slice(1);
    const full = steps.filter((s) => /npm (?:run verify|test)\b/.test(s));
    assert.equal(full.length, 1, name);
    assert.match(full[0], /if: .*github.event_name == 'workflow_dispatch'/);
    const pr = steps
      .filter((s) => !s.includes("github.event_name == 'workflow_dispatch'"))
      .join('\n');
    assert.doesNotMatch(pr, /npm (?:run (?:verify|format:check)|test)\b/);
    assert.ok(pr.includes('node --test ' + focused), name);
    if (browser) assert.ok(pr.includes('python tests/' + browser), name);
    if (name === 'storage-readonly') {
      assert.match(pr, /github.event_name == 'pull_request' && 'build:web' \|\| 'build:android'/);
      assert.match(pr, /npm run "\$BUILD_SCRIPT"/);
    } else if (name === 'reducer-guards') assert.doesNotMatch(pr, /npm ci/);
    else assert.doesNotMatch(pr, /ffprobe/);
  }
});

test('study controls skip unrelated rooms but keep shared player and import changes', () => {
  const rooms = [
    'src/castle/escape-player.mjs',
    'src/castle/escape-room.mjs',
    'src/castle/case-player.mjs',
    'src/castle/view.mjs',
    'src/block-cabinet/surface.mjs',
    'src/eclipse-lab/entry.mjs',
    'src/house/controller.js',
    'src/timeline-lab/entry.mjs',
  ];
  for (const name of [
    'afterlight-controls',
    'lattice-controls',
    'night-study-controls',
    'vault-study-controls',
  ]) {
    const rules = paths(read(name));
    // These source rules are exact paths or directory trees. The last matching rule wins.
    const selected = (file) => {
      const last = rules.findLast((rule) => {
        const p = rule.replace(/^!/, '');
        return p.endsWith('/**') ? file.startsWith(p.slice(0, -2)) : file === p;
      });
      return !!last && !last.startsWith('!');
    };
    assert.ok(!rooms.some(selected), name);
    for (const shared of [
      'src/app.js',
      'src/validator-worker.js',
      'src/castle/validation-entry.mjs',
      'src/castle/escape-save-validation.mjs',
      'src/castle/backup.mjs',
      'src/core.js',
      'tests/browser_master_grandmaster_controls.py',
    ])
      assert.ok(selected(shared), name + ' should run for ' + shared);
  }
});

test('Castle runs for relevant pull requests and main pushes without a second branch run', () => {
  const castle = read('castle');
  assert.match(castle, /\n  push:\s+branches: \[main\]\s+paths:/);
  const triggers = paths(castle);
  assert.deepEqual(paths(castle, 'push'), triggers);
  for (const input of [
    'tests/*castle*',
    'content/escape-rooms/**',
    'content/escape-room-pins.json',
    'tools/escape-authoring.cjs',
    'tools/escape-save-rules.cjs',
    'tools/escape-session.cjs',
    'tools/escape-state.cjs',
    'tools/official-data-codec.cjs',
  ])
    assert.ok(triggers.includes(input), 'Castle smoke missing for ' + input);
  assert.ok(!triggers.includes('tools/escape-*.cjs'), 'standalone preview stays separate');
  assert.match(castle, /python tests\/browser_castle_escape\.py/);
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
