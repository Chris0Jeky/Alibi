'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const { payloadDigest } = require('../tools/platform-identity.cjs');

test('runtime digest preserves canonical results across empty files, byte boundaries and short reads with a bounded window', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alibi-payload-window-'));
  try {
    const oracle = crypto.createHash('sha256');
    for (const dir of ['icons', 'assets/nested'])
      fs.mkdirSync(path.join(root, dir), { recursive: true });
    for (const [name, size] of [
      ['assets/0-empty', 0],
      ['assets/nested/binary', 3 * 65536 + 7],
      ['icons/icon', 65536],
    ]) {
      const bytes = Buffer.from(Uint8Array.from({ length: size }, (_, i) => i % 251));
      fs.writeFileSync(path.join(root, name), bytes);
      oracle.update(name).update('\0').update(bytes).update('\0');
    }
    const read = fs.readSync;
    let maximum = 0,
      calls = 0;
    try {
      fs.readSync = function (fd, buf, off, len, pos) {
        maximum = Math.max(maximum, buf.length);
        calls++;
        return read.call(fs, fd, buf, off, Math.min(len, 8191), pos);
      };
      assert.equal(payloadDigest(root), oracle.digest('hex'));
    } finally {
      fs.readSync = read;
    }
    assert.ok(calls > 20, 'injected short reads were actually exercised');
    assert.ok(maximum <= 64 * 1024, 'no whole-artifact allocation for a large file');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('read errors propagate and release the current file descriptor', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alibi-payload-read-error-'));
  try {
    fs.mkdirSync(path.join(root, 'assets'));
    fs.writeFileSync(path.join(root, 'assets/a'), 'sample');
    const read = fs.readSync;
    let fd;
    try {
      fs.readSync = function (opened) {
        fd = opened;
        throw Error('injected read error');
      };
      assert.throws(() => payloadDigest(root), /injected read error/);
    } finally {
      fs.readSync = read;
    }
    assert.throws(() => fs.fstatSync(fd), { code: 'EBADF' });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
