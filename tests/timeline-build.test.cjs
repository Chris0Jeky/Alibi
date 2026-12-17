const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const build = require('../tools/build-timeline.cjs');

test('the optional desk emits one self-contained hashed asset with exact separate accounting', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alibi-timeline-build-'));
  try {
    fs.mkdirSync(path.join(root, 'src/timeline-lab'), { recursive: true });
    fs.mkdirSync(path.join(root, 'dist'));
    fs.writeFileSync(path.join(root, 'src/timeline-lab/style.css'), '.desk { color: navy; }');
    fs.writeFileSync(
      path.join(root, 'src/timeline-lab/entry.mjs'),
      'import css from "./style.css"; globalThis.AlibiTimeline = { css };',
    );
    const out = build(root, path.join(root, 'dist'));
    assert.equal(out.config.files.length, 1);
    assert.match(out.config.script, /^\.\/assets\/timeline-lab\.[a-f0-9]{12}\.js$/);
    const bytes = fs.readFileSync(path.join(root, 'dist', out.config.script));
    assert.equal(bytes.length, out.bytes);
    assert.equal(out.standalone.source, bytes.toString());
    const scope = {};
    vm.runInNewContext(bytes.toString(), scope);
    assert.equal(scope.AlibiTimeline.css, '.desk{color:navy}');
    assert.deepEqual(build(root, path.join(root, 'dist')), out);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
test('minified CSS keeps calc, custom properties, data URIs, media queries and dollar text intact', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alibi-timeline-rich-css-'));
  try {
    fs.mkdirSync(path.join(root, 'src/timeline-lab'), { recursive: true });
    fs.mkdirSync(path.join(root, 'dist'));
    const rich = [
      "/* comment with $& $$ $' $` */",
      ':host { --cell: 44px; --t: 5; color: navy; }',
      '.timeline { width: calc(var(--t) * var(--cell) + var(--t)); }',
      `.label::before { content: "$& $$ $' $\`"; quotes: '"' "'"; }`,
      ".icon { background: url(data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'/%3E); }",
      '@media (max-width: 700px) { .timeline { width: calc(var(--t) * var(--cell)); } }',
    ].join('\n');
    fs.writeFileSync(path.join(root, 'src/timeline-lab/style.css'), rich);
    fs.writeFileSync(
      path.join(root, 'src/timeline-lab/entry.mjs'),
      'import css from "./style.css"; globalThis.AlibiTimeline = { css };',
    );
    const out = build(root, path.join(root, 'dist'));
    const bytes = fs.readFileSync(path.join(root, 'dist', out.config.script));
    const scope = {};
    vm.runInNewContext(bytes.toString(), scope);
    assert.equal(
      scope.AlibiTimeline.css,
      ":host{--cell: 44px;--t: 5;color:navy}.timeline{width:calc(var(--t) * var(--cell) + var(--t))}.label:before{content:\"$& $$ $' $`\";quotes:'\"' \"'\"}.icon{background:url(data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'/%3E)}@media(max-width:700px){.timeline{width:calc(var(--t) * var(--cell))}}",
    );
    assert.ok(!scope.AlibiTimeline.css.includes('/*'));
    assert.ok(!scope.AlibiTimeline.css.includes('\n'));
    assert.deepEqual(build(root, path.join(root, 'dist')), out);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
test('missing or unimported Timeline CSS fails clearly instead of emitting empty styles', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alibi-timeline-missing-css-'));
  try {
    const src = path.join(root, 'src/timeline-lab');
    fs.mkdirSync(src, { recursive: true });
    fs.mkdirSync(path.join(root, 'dist'));
    fs.writeFileSync(
      path.join(src, 'entry.mjs'),
      'import css from "./style.css"; globalThis.AlibiTimeline = { css };',
    );
    assert.throws(() => build(root, path.join(root, 'dist')), /stylesheet is missing/);
    fs.writeFileSync(path.join(src, 'style.css'), '.desk { color: navy; }');
    fs.writeFileSync(
      path.join(src, 'entry.mjs'),
      'globalThis.AlibiTimeline = { css: "not imported" };',
    );
    assert.throws(() => build(root, path.join(root, 'dist')), /does not import/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
test('a pack above its own ceiling fails the build instead of shipping', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alibi-timeline-big-'));
  try {
    fs.mkdirSync(path.join(root, 'src/timeline-lab'), { recursive: true });
    fs.mkdirSync(path.join(root, 'dist'));
    fs.writeFileSync(path.join(root, 'src/timeline-lab/style.css'), 'x{}');
    const filler = Array.from(
      { length: 4000 },
      (_, i) => `"${i}-${'abcdef'.repeat((i % 9) + 2)}"`,
    ).join(',');
    fs.writeFileSync(
      path.join(root, 'src/timeline-lab/entry.mjs'),
      `import css from "./style.css"; globalThis.AlibiTimeline = { css, big: [${filler}] };`,
    );
    assert.throws(() => build(root, path.join(root, 'dist')), /48 KiB/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
