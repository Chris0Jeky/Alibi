'use strict';

// One fresh process per sample; the input must be the SAME already-built dist for both revisions.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

async function main([source, fixture]) {
  if (!source || !fixture)
    throw Error('Usage: node tools/bench-build-archive.cjs <source-checkout> <frozen-dist>');
  const module = require(path.resolve(source, 'tools/build.cjs'));
  const directory = path.resolve(fixture);
  if (!fs.existsSync(path.join(directory, 'index.html'))) throw Error('Expected built Alibi dist.');
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'alibi-pack-bench-'));
  const out = path.join(temporary, 'product.zip');
  try {
    const cpu = process.cpuUsage();
    const started = performance.now();
    if (module.zipDirectory) module.zipDirectory(directory, out);
    else {
      // Old production entry point eagerly materialised all member bodies.
      module.zip(
        module
          .files(directory)
          .map((file) => [
            path.relative(directory, file).split(path.sep).join('/'),
            fs.readFileSync(file),
          ]),
        out,
      );
    }
    const wallMs = performance.now() - started;
    const { user, system } = process.cpuUsage(cpu);
    const maxRssKiB = process.resourceUsage().maxRSS;
    // Independent byte comparison is outside the measured region.
    const checksum = crypto.createHash('sha256');
    for await (const chunk of fs.createReadStream(out)) checksum.update(chunk);
    console.log(
      JSON.stringify({
        wallMs: Math.round(wallMs),
        cpuMs: Math.round((user + system) / 1000),
        maxRssKiB,
        archiveBytes: fs.statSync(out).size,
        sha256: checksum.digest('hex'),
      }),
    );
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
