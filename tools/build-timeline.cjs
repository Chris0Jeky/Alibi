'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

module.exports = function buildTimeline(root, dist) {
  const esbuild = require('esbuild');
  const entry = path.join(root, 'src/timeline-lab/entry.mjs');
  const cssFile = path.join(root, 'src/timeline-lab/style.css');
  if (!fs.existsSync(cssFile)) throw Error('Timeline Desk stylesheet is missing: ' + cssFile);
  const css = esbuild
    .transformSync(fs.readFileSync(cssFile, 'utf8'), {
      loader: 'css',
      minify: true,
    })
    .code.trim();
  const entrySource = fs.readFileSync(entry, 'utf8');
  const cssImport = /import\s+css\s+from\s+['"]\.\/style\.css['"];?/;
  if (!cssImport.test(entrySource))
    throw Error("Timeline Desk entry does not import './style.css'.");
  const contents = entrySource.replace(cssImport, () => `const css=${JSON.stringify(css)};`);
  const source = esbuild.buildSync({
    stdin: {
      contents,
      resolveDir: path.dirname(entry),
      sourcefile: 'entry.mjs',
      loader: 'js',
    },
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    write: false,
  }).outputFiles[0].text;
  const bytes = Buffer.from(source);
  if (bytes.length > 48 * 1024)
    throw Error('Timeline Desk exceeds its separate 48 KiB asset budget.');
  const build = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  const script = `./assets/timeline-lab.${build}.js`;
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dist, script), bytes);
  return {
    config: { build, script, files: [script] },
    standalone: { source, build },
    bytes: bytes.length,
    gzipBytes: zlib.gzipSync(bytes).length,
  };
};
