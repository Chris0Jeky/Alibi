'use strict';
// Another look for the crime scene table starts from its tokens, so the rules below them may not
// name a colour. Black and white stay allowed: they are the shadows and the shine.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const css = fs
  .readFileSync(path.join(__dirname, '..', 'src', 'table.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');
const [lamp] = css.match(/^html \{[^}]*\}/m),
  [day] = css.match(/^html\.tb-daylight \{[^}]*\}/m);

test('the table names every colour in its tokens', () => {
  const rules = css
      .replace(lamp, '')
      .replace(day, '')
      .replace(/^[^{}]*\{/gm, ''),
    colours =
      rules.match(
        /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch)|color)\([^)]*\)|(?<=[:,(\s])(?:black|white|gr[ae]y|silver|red|orange|gold|yellow|green|teal|cyan|blue|navy|purple|pink|brown|tan|beige|ivory)(?=[\s,;)!])/gi,
      ) || [];
  assert.deepEqual(
    colours.filter((c) => !/^(#fff|#0005|rgba\((0, 0, 0|255, 255, 255), [\d.]+\))$/.test(c)),
    [],
  );
});

test('every token the table uses has a value, and daylight adds none of its own', () => {
  const names = (text, re) => [...new Set([...text.matchAll(re)].map((m) => m[1]))],
    given = names(lamp, /(--tb-[\w-]+):\s*[^\s;]/g);
  assert.deepEqual(
    [...names(css, /var\((--tb-[\w-]+)/g), ...names(day, /(--tb-[\w-]+):/g)].filter(
      (n) => !given.includes(n),
    ),
    [],
  );
});
