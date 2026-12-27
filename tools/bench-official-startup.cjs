'use strict';
// Compare the actual emitted scripts from two normal builds, not a synthetic decoder input.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { performance } = require('node:perf_hooks');

function inputs(dir) {
  return ['content', 'deferred'].map((kind) => {
    const files = fs
      .readdirSync(dir)
      .filter((name) => new RegExp('^official-' + kind + '\\.[a-f0-9]{12}\\.js$').test(name));
    assert.equal(files.length, 1, 'expected exactly one official ' + kind + ' script');
    const bytes = fs.readFileSync(path.join(dir, files[0]));
    return {
      script: new vm.Script(bytes.toString()),
      bytes: bytes.length,
      gzip: zlib.gzipSync(bytes).length,
    };
  });
}
function run(inputs) {
  const world = vm.createContext({});
  const start = performance.now();
  inputs[0].script.runInContext(world);
  const listed = performance.now();
  inputs[1].script.runInContext(world);
  const loaded = performance.now();
  assert.equal(world.ALIBI_DEFERRED.ready, true);
  return [listed - start, loaded - listed];
}
function snapshot(inputs) {
  const world = vm.createContext({});
  function values() {
    const globals = Object.keys(world).filter((key) => key !== 'ALIBI_DEFERRED');
    return JSON.stringify([globals.map((key) => [key, world[key]]), world.ALIBI_DEFERRED.keys]);
  }
  inputs[0].script.runInContext(world);
  const listing = values();
  inputs[1].script.runInContext(world);
  return {
    listing,
    loaded: values(),
    puzzles: world.ALIBI_CATALOG.puzzles.length,
    deferred: world.ALIBI_DEFERRED.keys.length,
  };
}
const [before, after] = process.argv.slice(2).map(inputs);
assert.ok(
  before && after,
  'usage: node tools/bench-official-startup.cjs BASE_ASSETS CANDIDATE_ASSETS',
);
const reference = snapshot(before);
assert.deepEqual(
  snapshot(after),
  reference,
  'ordered runtime globals and all definitions must match',
);
const results = [[], []];
for (let pair = 0; pair < 36; pair++) {
  for (const which of pair % 2 ? [1, 0] : [0, 1]) {
    const times = run(which ? after : before);
    if (pair >= 6) results[which].push(times);
  }
}
function summarize(samples) {
  return [0, 1, 2].map((index) => {
    const series = samples.map((s) => (index === 2 ? s[0] + s[1] : s[index])).sort((a, b) => a - b);
    return Number(((series[14] + series[15]) / 2).toFixed(3));
  });
}
console.log(
  JSON.stringify(
    {
      node: process.version,
      warmups: 6,
      pairs: 30,
      puzzles: reference.puzzles,
      deferred: reference.deferred,
      columns: ['initial', 'deferred', 'combined'],
      beforeMedianMs: summarize(results[0]),
      afterMedianMs: summarize(results[1]),
      assetBytes: [before, after].map((v) => v.map(({ bytes, gzip }) => ({ bytes, gzip }))),
    },
    null,
    2,
  ),
);
