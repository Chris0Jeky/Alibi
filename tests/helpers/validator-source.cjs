'use strict';
// The text the app gives its validation worker: the club engines, then the built validator.
const fs = require('node:fs');

module.exports = function validatorSource() {
  return ['club-engines', 'validator']
    .map((kind) => {
      const name = fs
        .readdirSync('dist/assets')
        .find((file) => new RegExp(`^${kind}\\.[a-f0-9]+\\.js$`).test(file));
      if (!name) throw Error(`Build first: no ${kind} asset in dist/assets.`);
      return fs.readFileSync('dist/assets/' + name, 'utf8');
    })
    .join('\n');
};
