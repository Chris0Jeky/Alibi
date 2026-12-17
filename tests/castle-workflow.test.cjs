'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/castle.yml'), 'utf8');

// Match the positive path patterns used by this workflow, including directory globs.
function matches(pattern, file) {
  const re = pattern
    .split(/(\*\*|\*)/)
    .map((part) =>
      part === '**' ? '.*' : part === '*' ? '[^/]*' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('');
  return new RegExp(`^${re}$`).test(file);
}

function pathFilters(event) {
  const section = workflow.match(
    new RegExp(`^  ${event}:\\n    paths:\\n((?:      - [^\\n]+\\n)+)`, 'm'),
  );
  assert.ok(section, `Castle workflow must retain ${event} path filters`);
  return [...section[1].matchAll(/^      - ['"]([^'"]+)['"]/gm)].map((match) => match[1]);
}

for (const event of ['push', 'pull_request']) {
  test(`Castle ${event} paths include every escape-room input`, () => {
    const patterns = pathFilters(event);
    for (const file of [
      'content/escape-rooms/example.json',
      'content/escape-rooms/tidekeeper-workshop.json',
      'content/escape-room-pins.json',
      'tools/escape-session.cjs',
      'tools/escape-state.cjs',
      'tools/escape-authoring.cjs',
      'tools/escape-preview.cjs',
      'tools/escape-ui/view.js',
      'tools/escape-ui/style.css',
    ])
      assert.ok(
        patterns.some((pattern) => matches(pattern, file)),
        `${file} must trigger the Castle workflow on ${event}`,
      );
    assert.ok(
      !patterns.some((pattern) => matches(pattern, 'README.md')),
      `unrelated files must not trigger the Castle workflow on ${event}`,
    );
  });
}

test('Castle workflow still runs the escape-room Node and browser smoke', () => {
  for (const command of [
    'node --test tests/castle*.test.mjs',
    'python tests/browser_castle_escape.py',
  ])
    assert.ok(
      workflow
        .split('\n')
        .some((line) => line.trim() === `- run: ${command}` || line.trim() === command),
      `Castle workflow must retain "${command}"`,
    );
});
