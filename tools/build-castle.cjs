'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { encode, decode } = require('./official-data-codec.cjs');

const ROOM_IDS = [
  'cartography',
  'conservatory',
  'estate-1911',
  'estate-today',
  'gatehouse',
  'library',
  'museum',
  'observatory',
  'orangery',
  'study',
  'west-stair',
  'workshop',
];
const SCENE_BUDGET = 180 * 1024;
const FILM_BUDGET = 1024 * 1024;
// Castle completion/navigation fixes: measured 98,062 -> 100,837 bytes; ceiling +2,816.
const SCRIPT_BUDGET = 96 * 1024 + 2816;
// Experimental escape rooms (#467): player, adapter and six room sources.
// Loaded only from its Castle route, never precached or carried by the Castle script.
const ESCAPE_BUDGET = 88 * 1024;

// Keep the room list in play order. Only the delivered representation changes:
// the notebook still pins the original files and indexes actions in authored order.
function escapeRoomSource(root) {
  const ids = [
    'tidekeeper-workshop',
    'printmaker-cabinet',
    'moonseed-conservatory',
    'herbarium-lift',
    'counterweight-loft',
    'clockmaker-rehearsal',
  ];
  const rooms = ids.map((id) =>
    JSON.parse(fs.readFileSync(path.join(root, 'content/escape-rooms', id + '.json'), 'utf8')),
  );
  return `(${decode.toString()})(${JSON.stringify(encode(rooms))})`;
}

const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12);

function writeAsset(dist, prefix, bytes, extension, label = '') {
  const suffix = label ? `.${label}` : '';
  const url = `./assets/${prefix}.${hash(bytes)}${suffix}.${extension}`;
  fs.writeFileSync(path.join(dist, url), bytes);
  return url;
}

function hideUnresolvedRoute(bytes, id) {
  if (id !== 'estate-1911') return bytes;
  const source = bytes.toString('utf8');
  // The supplied 1911 master contains a second dashed line that names the
  // service stair. The deduction owns that reveal, so keep it in the master
  // but remove it from the automatically delivered pre-reveal scene.
  const safe = source.replace(
    /<path d="M367 483l8-38 90-31 22 31"[^>]*stroke-dasharray="4 4"[^>]*\/>/g,
    '',
  );
  return Buffer.from(safe);
}

function validateAuthoring(root) {
  const source = require('esbuild').buildSync({
    entryPoints: [path.join(root, 'src/castle/authoring-validation-entry.mjs')],
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    write: false,
  }).outputFiles[0].text;
  vm.runInNewContext(source, {}, { filename: 'castle-validation.js' });
}

module.exports = function buildCastle(root, dist) {
  validateAuthoring(root);
  const caseDir = path.join(dist, 'assets/cases');
  fs.mkdirSync(caseDir, { recursive: true });
  const caseBytes = fs.readFileSync(path.join(root, 'content/cases/reading-room-blackout.json'));
  const { definition } = require('./case-authoring.cjs').parseCase(caseBytes.toString('utf8'));
  const sha256 = crypto.createHash('sha256').update(caseBytes).digest('hex');
  if (sha256 !== '6b86c2495fdf4b8c720203b00b4765772aeac0505614b31be4b1aa378cfb6a2c')
    throw Error('The Castle case changed. Review its pinned save contract before delivery.');
  const download = `${definition.id}.${sha256}.json`;
  const receiptBytes = require('esbuild').buildSync({
    entryPoints: [path.join(root, 'src/castle/case-receipt.mjs')],
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    write: false,
  }).outputFiles[0].contents;
  const receiptSha256 = crypto.createHash('sha256').update(receiptBytes).digest('hex');
  const receipt = {
    download: `receipt.${hash(receiptBytes)}.js`,
    sha256: receiptSha256,
    bytes: receiptBytes.length,
  };
  fs.writeFileSync(path.join(caseDir, receipt.download), receiptBytes);
  const casePlayer = require('esbuild').buildSync({
    entryPoints: [path.join(root, 'src/castle/case-player.mjs')],
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    write: false,
    define: {
      CASE_DELIVERY: JSON.stringify({
        id: definition.id,
        download,
        sha256,
        bytes: caseBytes.length,
        receipt,
      }),
    },
  }).outputFiles[0].contents;
  const caseScript = `player.${hash(casePlayer)}.js`;
  fs.writeFileSync(path.join(caseDir, caseScript), casePlayer);
  fs.writeFileSync(path.join(caseDir, download), caseBytes);
  const caseStudy = `./assets/cases/${caseScript}`;
  const escapeBytes = require('esbuild').buildSync({
    stdin: {
      resolveDir: root,
      contents: `import { createEscapePlayer } from './src/castle/escape-player.mjs';
        export const mount = createEscapePlayer(${escapeRoomSource(root)});`,
    },
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    write: false,
  }).outputFiles[0].contents;
  if (escapeBytes.length > ESCAPE_BUDGET)
    throw Error(
      `Escape rooms are ${escapeBytes.length} bytes; their separate budget is ${ESCAPE_BUDGET} bytes.`,
    );
  fs.mkdirSync(path.join(dist, 'assets/escape'), { recursive: true });
  const escape = `./assets/escape/rooms.${hash(escapeBytes)}.js`;
  fs.writeFileSync(path.join(dist, escape), escapeBytes);
  const source = require('esbuild').buildSync({
    entryPoints: [path.join(root, 'src/castle/entry.mjs')],
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    write: false,
    define: { CASTLE_VALIDATION: 'false' },
  }).outputFiles[0].text;
  const scriptBytes = Buffer.from(source);
  const bytes = scriptBytes.byteLength;
  if (bytes > SCRIPT_BUDGET)
    throw Error(
      `Castle activity is ${bytes} bytes; its separate budget is ${SCRIPT_BUDGET} bytes.`,
    );
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  const script = writeAsset(dist, 'quiet-castle', scriptBytes, 'js');

  const roomDir = path.join(root, 'assets-source/castle/rooms');
  const roomBytes = new Map();
  for (const id of ROOM_IDS) {
    const original = fs.readFileSync(path.join(roomDir, `${id}.svg`));
    const delivered = hideUnresolvedRoute(original, id);
    roomBytes.set(id, { original, delivered });
  }
  const originalSceneBytes = [...roomBytes.values()].reduce(
    (total, value) => total + value.original.length,
    0,
  );
  if (originalSceneBytes > SCENE_BUDGET)
    throw Error('Castle scene SVGs exceed their separate 180 KiB budget.');

  const media = {};
  const files = [script];
  for (const id of ROOM_IDS) {
    const url = writeAsset(dist, 'quiet-castle', roomBytes.get(id).delivered, 'svg', id);
    media[id] = url;
    files.push(url);
  }

  const prologueDir = path.join(root, 'assets-source/castle/prologue');
  const filmBytes = fs.readFileSync(path.join(prologueDir, 'wrenmere-prologue.mp4'));
  if (filmBytes.length > FILM_BUDGET)
    throw Error('Wrenmere prologue film exceeds its 1 MiB budget.');
  const posterBytes = fs.readFileSync(path.join(prologueDir, 'prologue-poster.png'));
  const captionsBytes = fs.readFileSync(path.join(prologueDir, 'prologue.vtt'));
  const transcriptBytes = fs.readFileSync(path.join(prologueDir, 'prologue-transcript.txt'));
  const film = {
    src: writeAsset(dist, 'quiet-castle', filmBytes, 'mp4'),
    poster: writeAsset(dist, 'quiet-castle', posterBytes, 'png'),
    captions: writeAsset(dist, 'quiet-castle', captionsBytes, 'vtt'),
    transcript: writeAsset(dist, 'quiet-castle', transcriptBytes, 'txt'),
  };
  const optionalBytes =
    filmBytes.length + posterBytes.length + captionsBytes.length + transcriptBytes.length;
  const totalBytes =
    bytes +
    [...roomBytes.values()].reduce((total, value) => total + value.delivered.length, 0) +
    optionalBytes +
    casePlayer.length +
    escapeBytes.length +
    receiptBytes.length +
    caseBytes.length;
  return {
    config: { script, files, build: hash(scriptBytes), media, film, caseStudy, escape },
    receipt,
    // The self-contained preview has no network origin, so embed only the
    // bounded scene set. The film remains explicitly on-demand there too.
    standalone: {
      source,
      media: Object.fromEntries(
        [...roomBytes.entries()].map(([id, value]) => [
          id,
          `data:image/svg+xml;base64,${value.delivered.toString('base64')}`,
        ]),
      ),
      film: null,
    },
    bytes: totalBytes,
    scriptBytes: bytes,
    escapeBytes: escapeBytes.length,
    sceneBytes: [...roomBytes.values()].reduce((total, value) => total + value.delivered.length, 0),
    originalSceneBytes,
    filmBytes: optionalBytes,
  };
};

module.exports.ROOM_IDS = ROOM_IDS;
module.exports.SCENE_BUDGET = SCENE_BUDGET;
module.exports.FILM_BUDGET = FILM_BUDGET;
module.exports.ESCAPE_BUDGET = ESCAPE_BUDGET;
module.exports.escapeRoomSource = escapeRoomSource;
