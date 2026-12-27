'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

// Node 22.0/22.1 predate zlib.crc32; preserve the declared Node >=22 floor.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(b) {
  let c = 0xffffffff;
  for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function writeMembers(fd, entries) {
  let offset = 0,
    count = 0,
    uncompressedBytes = 0;
  const central = [];
  for (const [name, data] of entries) {
    const n = Buffer.from(name),
      b = Buffer.isBuffer(data) ? data : Buffer.from(data),
      compressed = zlib.deflateRawSync(b, { level: 9 }),
      crc = (zlib.crc32 || crc32)(b),
      local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0x2121, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(b.length, 22);
    local.writeUInt16LE(n.length, 26);
    fs.writeFileSync(fd, local);
    fs.writeFileSync(fd, n);
    fs.writeFileSync(fd, compressed);
    const ce = Buffer.alloc(46);
    ce.writeUInt32LE(0x02014b50);
    ce.writeUInt16LE(20, 4);
    ce.writeUInt16LE(20, 6);
    ce.writeUInt16LE(0x800, 8);
    ce.writeUInt16LE(8, 10);
    ce.writeUInt16LE(0x2121, 14);
    ce.writeUInt32LE(crc, 16);
    ce.writeUInt32LE(compressed.length, 20);
    ce.writeUInt32LE(b.length, 24);
    ce.writeUInt16LE(n.length, 28);
    ce.writeUInt32LE(offset, 42);
    central.push(ce, n);
    count++;
    uncompressedBytes += b.length;
    offset += local.length + n.length + compressed.length;
  }
  const cd = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  fs.writeFileSync(fd, cd);
  fs.writeFileSync(fd, end);
  return { files: count, uncompressedBytes };
}

// On Windows a scanner can hold a fresh file for a moment; wait for it, for a second at most.
function replace(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      return fs.renameSync(from, to);
    } catch (error) {
      if (attempt === 10 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

// Retain only the ZIP central directory between members. Stage on the destination
// filesystem so an incomplete write or failed input never replaces a good archive.
function zip(entries, out) {
  const parent = path.dirname(out);
  fs.mkdirSync(parent, { recursive: true });
  const staging = fs.mkdtempSync(path.join(parent, '.alibi-archive-'));
  const pending = path.join(staging, 'pending.zip');
  try {
    const fd = fs.openSync(pending, 'wx');
    let receipt;
    try {
      receipt = writeMembers(fd, entries);
    } finally {
      fs.closeSync(fd);
    }
    replace(pending, out);
    return receipt;
  } finally {
    // Best effort: a leftover folder must not fail a finished build or hide the first error.
    try {
      fs.rmSync(staging, { recursive: true, force: true, maxRetries: 5 });
    } catch {}
  }
}

module.exports = { zip };
