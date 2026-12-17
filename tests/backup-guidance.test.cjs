'use strict';
// #976: combined-export guidance names the labs that keep separate backups.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');

test('combined backup guidance names both labs with separate backups', () => {
  assert.match(
    app,
    /Export these four saves together; the manifest lists included sections and read failures\. Restore each separately, with a recovery copy\. Export challenge replays from each challenge\. Eclipse Lab and Timeline Desk have their own backups and feedback exports\./,
  );
  assert.doesNotMatch(
    app,
    /Eclipse Lab has its own backup and feedback export\./,
    'the old guidance that omitted Timeline Desk is gone',
  );
});

test('each lab keeps its own backup entry point available', () => {
  const timeline = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'timeline-lab', 'player.mjs'),
    'utf8',
  );
  const eclipse = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'eclipse-lab', 'player.mjs'),
    'utf8',
  );
  assert.match(timeline, /Export desk backup/);
  assert.match(eclipse, /export/i);
});
