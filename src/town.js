/* The town: the front page. Every published puzzle is one window; solving it turns its light on. A
precached chunk with its own styles. It reads titles and which puzzles are solved, never a solution, and
writes no save. What it remembers lives in this browser: tonight's case, and the lights already seen. */
(function (G) {
  'use strict';
  if (G.AlibiTown) return;
  const doc = document,
    root = doc.documentElement,
    esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    memory = (box, key, value) => {
      try {
        if (value === undefined) return JSON.parse(G[box].getItem(key));
        G[box].setItem(key, JSON.stringify(value));
      } catch {}
    };

  /* An address: name, line, roof, columns on a phone and on a wide screen, then window width, height
  and the gaps between windows. */
  const HOUSES = {
    dome: ['The Old Observatory', 'They were all watching the sky.', 'dome', 6, 6, 5, 8, 4, 5],
    lodge: ['The Winter Lodge', 'Snowed in with the wrong people.', 'chalet', 5, 5, 5, 6, 5, 5],
    salt: [
      'The Salt Observatory',
      'Bearings, tide charts and one dead astronomer.',
      'dome',
      9,
      11,
      4.4,
      6.6,
      3.2,
      4,
    ],
    briar: ['Briar House', 'A dinner ended early here.', 'gables', 5, 5, 6, 9, 6, 6],
    arcade: ['The Lower Arcade', 'Odd jobs, one of each.', 'flat', 5, 6, 5, 8, 4, 5],
    archive: [
      'The Night Archive',
      'Every kind of puzzle, filed after dark.',
      'clock',
      7,
      10,
      4.6,
      6.6,
      3,
      3.6,
    ],
    reading: ['The Reading Room', 'Quiet, please. Somebody is hiding.', 'gable', 4, 4, 5, 8, 4, 5],
    nocturne: [
      'The Nocturne Gallery',
      'Milo never saw the last hanging.',
      'pediment',
      11,
      13,
      4.2,
      6.8,
      3.2,
      4.2,
    ],
    vault: ['The Bank', 'Eighty vaults, none of them easy.', 'bank', 12, 14, 4.2, 6.4, 3, 3.4],
    custom: ['The Customs House', 'Charts of every causeway.', 'hip', 4, 5, 5.4, 7.6, 4, 4.6],
    winter: ['The Winter Post Office', 'One more letter to sort.', 'hip', 10, 13, 4.6, 7, 3, 4],
    signal: [
      'The Signal House',
      'Tracks, pipes and paths to connect.',
      'signal',
      9,
      12,
      4.6,
      6,
      2.8,
      3.6,
    ],
    sunrise: [
      'Sunrise Studios',
      'Suns, moons and small inequalities.',
      'mansard',
      8,
      11,
      5,
      7,
      3.4,
      4,
    ],
    gallery: [
      'Bellweather Gallery',
      'Something here changed frames.',
      'flat',
      5,
      5,
      5.4,
      8,
      4.4,
      5,
    ],
    hotel: ['The Harbour Hotel', 'Somebody never checked out.', 'hotel', 4, 4, 7, 9, 5, 5],
    row: ['Number Row', 'Small kitchens, plain numbers.', 'terrace', 12, 14, 5, 6.6, 4.2, 4.6],
    copper: [
      'The Copper Conservatory',
      'Vera was found among the orchids.',
      'glassdome',
      11,
      13,
      4.4,
      7.2,
      2.4,
      2.4,
    ],
    glass: ['The Glasshouse', 'Warm glass, wet footprints.', 'glass', 6, 6, 6, 7.4, 2.4, 2.4],
    pike: [
      'Pike & Tide, printers',
      'An invitation nobody admits to sending.',
      'gable',
      4,
      4,
      5.6,
      7.4,
      4.4,
      4.6,
    ],
    train: ['The Night Train', 'It never stopped. The conductor did.'],
    light: ['Bellweather Light', 'It went out at 19:40.'],
  };
  // Most puzzles name their address in the subtitle. The others belong where their kind belongs.
  const BY_NAME = {
    'The northbound sleeper': 'train',
    'Winter garden': 'glass',
    'The Glasshouse Folio': 'glass',
    'The Glasshouse Service Wing': 'glass',
    'The North Garden': 'glass',
    'Gallery No. 7': 'gallery',
    'The East Gallery': 'gallery',
    'The Alpine Lodge': 'lodge',
    'The observatory': 'dome',
    'The Hill Observatory Annex': 'dome',
    'The Observatory Accounts': 'dome',
    'Wren Library': 'reading',
    'The Upper Stacks': 'reading',
    'The Museum Stack': 'reading',
    'The Tidal Court': 'custom',
    'The River Customs House': 'custom',
  };
  for (const [id, [name]] of Object.entries(HOUSES)) BY_NAME[name] = id;
  function houseOf(p) {
    const s = p.subtitle || '';
    if (/^bellweather-/.test(p.id)) return 'light';
    if (/^Pike/.test(s)) return 'pike';
    if (/^Vault/.test(s)) return 'vault';
    if (/^Interlock/.test(s)) return 'signal';
    if (/^Night |^The Night Archive/.test(s)) return 'archive';
    if (/^Sunrise/.test(s)) return 'sunrise';
    return (
      BY_NAME[s] ||
      (p.type === 'bridges'
        ? 'custom'
        : /^(sudoku|binary|futoshiki|nonogram)$/.test(p.type)
          ? 'row'
          : 'arcade')
    );
  }
  const BOOKS = {
    'last-light-at-bellweather': 'light',
    'briar-house': 'briar',
    'night-train': 'train',
    glasshouse: 'glass',
    'the-unfinished-invitation': 'pike',
  };
  // The cases with a story of their own, in the order a newcomer should meet them. The two lines on
  // the card say what the story says; the title stays the puzzle's.
  const EVENINGS = {
    'scene-01': [
      'The dinner ended early. So did Ellis.',
      'Five people were inside when the lights went out.',
    ],
    'scene-02': [
      'The train never stopped. The conductor did.',
      'Someone in first class knows why.',
    ],
    'scene-08': [
      'She remembers every order, not who stood where.',
      'The café closed at six, with somebody still inside.',
    ],
    'scene-07': ['The keeper was not alone.', 'The ferry is cancelled and the island is cut off.'],
    'scene-05': [
      'Rain on the glass roof. Nobody admits to being inside.',
      'Somebody visited the rare plants that evening.',
    ],
    'scene-03': [
      'Five accounts of one final bow.',
      'The audience has gone, and they do not quite line up.',
    ],
    'scene-10': ['Dead air at Station Nine.', 'Who was beside the presenter?'],
    'scene-04': [
      'The clockmaker left one watch running.',
      'Put everyone back in the workshop for the last hour.',
    ],
    'scene-06': [
      'The collector never reached the champagne.',
      'A private viewing, and a switched label.',
    ],
    'scene-09': [
      'The author promised an ending. Four people left.',
      'One more had been invited to hear it.',
    ],
    'scene-11': [
      '“We never left our rooms.” The floor plan disagrees.',
      'Snowed in, all of them together.',
    ],
    'scene-12': [
      'Every statement is true. One of them still did it.',
      'Read them against each other.',
    ],
    'variation-scene-01': [
      'The gallery closed for the storm. Rowan stayed.',
      'Five people made the last round of the building.',
    ],
    'variation-scene-04': [
      'The dispatch is gone. So is Mara.',
      'Four entries survived on the duty board.',
    ],
    'variation-scene-05': ['A key went missing in the frost.', 'By morning, Iris Bell was dead.'],
    'variation-scene-02': [
      'The river cut the house off. Elias was not alone.',
      'The ledger knows where five people were. It will not say who was with him.',
    ],
    'variation-scene-03': [
      'The telescope test failed. Orin with it.',
      'Five people, no coordinates, one shared room.',
    ],
    'variation-scene-06': [
      'The last card in the catalogue names a room.',
      'June Vale was found when the stack reopened.',
    ],
  };

  /* Where everything stands: [ground line, [house, x]...] from the back of the town to the quay. */
  const TALL = {
      w: 400,
      h: 700,
      sea: 632,
      k: 0.98,
      castle: [104, 112, 0.66],
      moon: [276, 122, 11],
      hill: [190, 132, 92, 104, 140, 196],
      light: [352, 672, 0.86],
      // Drawn after this many streets.
      rail: 2,
      train: [128, 276, 0.92, 0, 400],
      layers: [
        [176, ['dome', 24], ['glass', 178], ['lodge', 306]],
        [244, ['salt', 6], ['briar', 128], ['arcade', 204], ['archive', 284]],
        [400, ['reading', 2], ['nocturne', 62], ['vault', 176], ['custom', 336]],
        [486, ['winter', 4], ['signal', 104], ['sunrise', 218], ['gallery', 324]],
        [566, ['hotel', 2], ['row', 78], ['copper', 214], ['pike', 334]],
      ],
    },
    WIDE = {
      w: 1280,
      h: 640,
      sea: 530,
      k: 1.14,
      castle: [742, 222, 1.1],
      moon: [1092, 96, 24],
      hill: [560, 500, 372, 262, 210, 196, 236, 330, 430, 520],
      light: [1168, 596, 1.5],
      rail: 4,
      train: [716, 498, 1.3, 640, 1280],
      layers: [
        [284, ['lodge', 590], ['glass', 700], ['dome', 908]],
        [366, ['reading', 470], ['salt', 548], ['briar', 700], ['archive', 800], ['custom', 960]],
        [
          446,
          ['arcade', 420],
          ['winter', 508],
          ['nocturne', 660],
          ['vault', 800],
          ['gallery', 980],
        ],
        [
          529,
          ['hotel', 400],
          ['row', 480],
          ['copper', 646],
          ['sunrise', 780],
          ['signal', 900],
          ['pike', 1030],
        ],
      ],
    };

  const f = (n) => Math.round(n * 10) / 10,
    R = (x, y, w, h, c) =>
      `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" class="t-${c}"/>`,
    // Numbers in a path are rounded here, so the drawing below can be written as it is thought.
    P = (c, ...d) =>
      `<path d="${d.map((v) => (typeof v === 'number' ? f(v) : v)).join(' ')}" class="t-${c}"/>`,
    O = (x, y, r, c) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" class="t-${c}"/>`;
  let seed = 7;
  const chance = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  // Everything below is drawn standing on y = 0 with its left edge at x = 0. It returns [drawing, width,
  // height, spot], where the spot is the middle of tonight's window.
  function light(town, p, x, y, w, h) {
    const lit = town.lit(p),
      hot = town.tonight === p.id && lit < 2,
      fresh = town.fresh.has(p.id);
    return [
      `<rect x="${f(x)}" y="${f(y)}" width="${w}" height="${h}" class="t-win${lit === 2 ? ' t-on' : lit ? ' t-half' : ''}${hot ? ' t-hot' : ''}${fresh ? ' t-new' : ''}"/>`,
      (lit === 2 ? O(x + w / 2, y + h / 2, w * 2.1, fresh ? 'glow t-new' : 'glow') : '') +
        (hot ? O(x + w / 2, y + h / 2, town.near ? 20 : 38, 'halo') : ''),
      hot && [x + w / 2, y + h / 2],
    ];
  }
  function building(id, town) {
    const [, , roof, few, many, ww, wh, gx, gy] = HOUSES[id],
      list = town.by[id] || [],
      cols = Math.min(town.wide ? many : few, Math.max(3, list.length)),
      rows = Math.ceil(list.length / cols) || 1,
      w = cols * (ww + gx) - gx + 10,
      h = rows * (wh + gy) + 14,
      mid = w / 2,
      side = Math.min(7, w * 0.12),
      top = -h;
    let up = 0,
      s =
        R(0, top, w, h + 70, /glass/.test(roof) ? 'glass' : 'wall') +
        R(w - side, top, side, h + 70, 'shade') +
        R(0, top, 1.1, h, 'rim');
    const eave = (over, thick) => R(-over, top - thick, w + 2 * over, thick, 'trim'),
      hood = (rise, over, flat) =>
        P('roof', 'M', -over, top, 'L', flat, top - rise, 'H', w - flat, 'L', w + over, top, 'Z'),
      stack = (x, y, tall) => R(x, y, 4.6, tall, 'wall');
    if (roof === 'gable') {
      s += stack(w * 0.72, top - 14, 12) + hood((up = 15), 3, mid);
    } else if (roof === 'chalet') {
      up = 23;
      s +=
        P('wall', 'M', 0, top + 1, 'L', mid, top - 17, 'L', w, top + 1, 'Z') +
        P(
          'roof',
          'M',
          -8,
          top + 4,
          'L',
          mid,
          top - 23,
          'L',
          w + 8,
          top + 4,
          'l -4 3 L',
          mid,
          top - 16,
          'L -4',
          top + 7,
          'Z',
        );
    } else if (roof === 'gables') {
      up = 21;
      const a = w / 3;
      s += stack(a - 2, top - 20, 18) + stack(2 * a - 2, top - 20, 18);
      for (let i = 0; i < 3; i++)
        s += P(
          'roof',
          'M',
          a * i - 1,
          top,
          'L',
          a * (i + 0.5),
          top - (i === 1 ? 20 : 15),
          'L',
          a * (i + 1) + 1,
          top,
          'Z',
        );
    } else if (roof === 'hip') {
      s += stack(12, top - 17, 9) + stack(w - 17, top - 17, 9) + hood((up = 12), 3, 9);
    } else if (roof === 'mansard') {
      s += hood((up = 13), 2, 3) + eave(3, 1.6);
      for (const at of [0.16, 0.44, 0.72]) s += R(w * at, top - 10, 5, 6, 'dim');
    } else if (roof === 'flat') {
      up = 11;
      s += stack(w * 0.62, top - 11, 9) + R(w * 0.15, top - 8, 8, 6, 'wall') + eave(3, 3);
    } else if (roof === 'hotel') {
      up = 18;
      s +=
        hood(9, 2, 3) +
        eave(3, 1.6) +
        `<text x="${f(mid)}" y="${f(top - 11)}" class="t-sign">HOTEL</text>`;
    } else if (roof === 'terrace') {
      up = 9;
      const a = w / 7;
      for (let i = 0; i < 7; i++)
        s +=
          (i % 2 ? stack(a * (i + 1) - 2.3, top - 9, 9) : '') +
          P('roof', 'M', a * i, top, 'L', a * (i + 0.5), top - 8, 'L', a * (i + 1), top, 'Z');
    } else if (roof === 'pediment') {
      up = 16;
      s +=
        eave(4, 3) +
        P('roof', 'M -5', top - 3, 'L', mid, top - 16, 'L', w + 5, top - 3, 'Z') +
        O(mid, top - 7.6, 2.5, 'dim');
    } else if (roof === 'bank') {
      up = 25;
      s +=
        eave(4, 3.4) +
        R(6, top - 9, w - 12, 6, 'wall') +
        R(3, top - 11, w - 6, 2, 'trim') +
        R(mid, top - 25, 1.2, 14, 'trim') +
        P('flag', 'M', mid + 1.2, top - 25, 'q 5 3 11 0 v 6 q -6 3 -11 0 Z');
    } else if (roof === 'dome') {
      const r = Math.min(w * 0.4, 30);
      up = r + 3;
      s +=
        eave(3, 3) +
        `<g transform="translate(${f(mid)} ${f(top - 3)}) scale(${f(r) / 20})">${P('scope', 'M 3 -9 L 17 -24')}${P('roof', 'M -20 0 a 20 19 0 0 1 40 0 Z')}${P('dim', 'M 1 0 V -18.8 l 5 1 1 17.8 Z')}</g>`;
    } else if (roof === 'clock') {
      up = 35;
      s +=
        eave(2, 2) +
        R(mid - 9, top - 21, 18, 21, 'wall') +
        R(mid + 5, top - 21, 4, 21, 'shade') +
        P('roof', 'M', mid - 11, top - 21, 'l 11 -14 11 14 Z') +
        O(mid, top - 12, 5.4, 'clock') +
        P('hand', 'M', mid, top - 15.8, 'v 3.8 l -2.4 -1.4');
    } else if (roof === 'signal') {
      up = 30;
      const x = w * 0.22;
      s +=
        eave(4, 3) +
        R(x, top - 30, 1.8, 28, 'trim') +
        P(
          'flag',
          'M',
          x - 9,
          top - 31,
          'l 10 4 -1 3 -10 -4 Z M',
          x + 1,
          top - 20,
          'h 9 v 3 h -9 Z',
        ) +
        O(x + 1, top - 13, 1.8, 'clock');
    } else if (roof === 'glassdome') {
      up = 27;
      s +=
        R(mid - 0.6, top - 30, 1.2, 9, 'trim') +
        P('pane', 'M', mid - 26, top - 2, 'a 26 21 0 0 1 52 0 Z') +
        P(
          'rib',
          'M',
          mid - 13,
          top - 2,
          'q 1 -15 13 -20.6 q 12 5.6 13 20.6 M',
          mid,
          top - 23,
          'v 21',
        ) +
        eave(3, 2);
    } else if (roof === 'glass') {
      up = 13;
      s +=
        P('pane', 'M -2', top, 'L', mid, top - 13, 'L', w + 2, top, 'Z') +
        P('rib', 'M', mid, top - 13, 'v 13 M', w * 0.25, top, 'v -6.5 M', w * 0.75, top, 'v -6.5') +
        eave(2, 1.4);
    }
    let over = '',
      spot;
    const last = (cols - (list.length % cols || cols)) / 2;
    list.forEach((p, i) => {
      const r = Math.floor(i / cols),
        x = 5 + ((i % cols) + (r === rows - 1 ? last : 0)) * (ww + gx),
        [a, b, c] = light(town, p, x, top + 5 + r * (wh + gy), ww, wh);
      s += a;
      over += b;
      spot = c || spot;
    });
    s += P('dim', 'M', mid - 3, 0, 'v -5 a 3 3 0 0 1 6 0 v 5 Z');
    return [s + over, w, h + up, spot];
  }
  function train(town) {
    const list = town.by.train || [];
    let spot,
      over = '',
      s =
        R(0, -10, 25, 9, 'car') +
        R(3, -17, 4, 8, 'car') +
        R(17, -14, 8, 6, 'car') +
        O(-3, -24, 5, 'smoke') +
        O(12, -32, 8, 'smoke') +
        O(36, -40, 11, 'smoke') +
        O(4, 0, 2.4, 'car') +
        O(14, 0, 2.4, 'car');
    list.forEach((p, i) => {
      const x = 27 * (i + 1);
      s += R(x, -12, 25, 11, 'car') + O(x + 5, 0, 1.8, 'car') + O(x + 20, 0, 1.8, 'car');
      for (const d of [2.6, 9.8, 17]) {
        const [a, b, c] = light(town, p, x + d, -9.6, 5, 4.6);
        s += a;
        // One halo to a carriage.
        if (d === 9.8) {
          over += b;
          spot = c || spot;
        }
      }
    });
    return [s + over, 27 * (list.length + 1), 20, spot];
  }
  function lighthouse(town) {
    const list = town.by.light || [],
      done = list.length && list.every((p) => town.lit(p) === 2);
    let over = '',
      spot,
      s =
        (done ? P('beam', 'M 42 -105 L -260 -160 V -70 Z') : '') +
        P('rock', 'M 0 14 Q 12 -6 30 -4 T 60 -8 T 98 14 Z') +
        R(60, -24, 22, 20, 'wall') +
        P('roof', 'M 58 -24 l 13 -9 13 9 Z') +
        P('tower', 'M 35 -4 L 39 -96 H 53 L 57 -4 Z') +
        P('band', 'M 36.4 -36 L 37.4 -58 H 54.6 L 55.6 -36 Z') +
        P('shade', 'M 50 -4 L 49 -96 H 53 L 57 -4 Z') +
        R(36, -99, 20, 3, 'trim') +
        R(41, -110, 10, 11, done ? 'win t-on' : 'win') +
        P('roof', 'M 39 -110 l 7 -9 7 9 Z');
    // The first record is the lowest window; the lamp is lit when all of them are.
    list.forEach((p, i) => {
      const [a, b, c] = light(town, p, 43.6, -17 - i * 14, 5, 7);
      s += a;
      over += b;
      spot = c || spot;
    });
    return [s + over, 98, 122, spot];
  }
  function castle() {
    const tower = (x, w, h, r) =>
      R(x, -h, w, h, 'far') + P('far', 'M', x - 2, -h, 'l', w / 2 + 2, -r, w / 2 + 2, r, 'Z');
    let s = R(0, -26, 110, 40, 'far');
    for (let i = 0; i < 10; i++) s += R(i * 11 + 1, -30, 6, 4, 'far');
    s +=
      tower(8, 16, 46, 20) + tower(38, 22, 62, 26) + tower(66, 14, 40, 16) + tower(90, 18, 52, 22);
    return [
      s +
        R(47, -52, 4, 8, 'win t-on') +
        R(97, -42, 3, 6, 'win t-on') +
        R(14, -36, 3, 6, 'win t-on'),
      110,
      88,
    ];
  }
  function garden() {
    const tree = (x, r) =>
      R(x - 1, -r, 2, r, 'dim') +
      `<ellipse cx="${x}" cy="${-r * 1.7}" rx="${r * 0.9}" ry="${r * 1.4}" class="t-tree"/>`;
    return [
      tree(4, 11) +
        tree(94, 14) +
        P('pane', 'M 24 0 V -26 Q 48 -58 72 -26 V 0 Z') +
        P('rib', 'M 36 0 V -34 M 48 0 V -42 M 60 0 V -34 M 24 -26 H 72 M 24 -13 H 72') +
        O(48, -12, 14, 'glow') +
        P('win t-on', 'M 44 0 v -10 a 4 4 0 0 1 8 0 v 10 Z') +
        tree(82, 8),
      100,
      54,
    ];
  }
  const DRAW = { train, light: lighthouse, castle, garden },
    draw = (id, town) => (DRAW[id] || building.bind(null, id))(town);

  // Paints both the town and the single pictures; the ids are per drawing.
  const paint = (n) =>
      `<defs><linearGradient id="t-sky${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="t-s0"/><stop offset=".6" class="t-s1"/><stop offset="1" class="t-s2"/></linearGradient><linearGradient id="t-sea${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="t-w0"/><stop offset="1" class="t-w1"/></linearGradient></defs>`,
    // Light fades out from its middle. One set for the page, because a colour cannot differ by drawing.
    fades = ['halo', 'glow', 'moonlight']
      .map(
        (c) =>
          `<radialGradient id="t-${c}"><stop offset="0" class="t-f-${c}"/><stop offset=".35" class="t-f-${c}" stop-opacity=".45"/><stop offset="1" class="t-f-${c}" stop-opacity="0"/></radialGradient>`,
      )
      .join('');
  function place(id, x, y, k, town) {
    const [s, w, h, spot] = draw(id, town),
      lit = (town.by[id] || []).filter((p) => town.lit(p) === 2).length,
      own = id === 'castle';
    if (spot) town.spot = [x + spot[0] * k, y + spot[1] * k];
    // On a small window the tap area is the whole house.
    return `<a href="#/${own ? 'quiet/castle' : 'town/' + id}" class="t-house" aria-label="${esc(own ? 'Wrenmere Castle' : `${HOUSES[id][0]}, ${lit} of ${town.by[id].length} windows lit`)}"><g transform="translate(${x} ${y}) scale(${k})">${s}<rect x="0" y="${-f(h)}" width="${f(w)}" height="${f(h)}" class="t-hit"/><text x="${f(w / 2)}" y="${f(-h - 8)}" class="t-name">${esc(own ? 'Wrenmere Castle' : HOUSES[id][0])}</text></g></a>`;
  }
  function picture(town) {
    const L = town.wide ? WIDE : TALL,
      { w, h, sea } = L,
      ridge = (ys, c) => {
        const step = (w + 20) / (ys.length - 1);
        let d = `M-10 ${h}V${ys[0]}`;
        for (let i = 1; i < ys.length; i++) {
          const x = step * i - 10;
          d += `C${f(x - step / 2)} ${ys[i - 1]} ${f(x - step / 2)} ${ys[i]} ${f(x)} ${ys[i]}`;
        }
        return `<path d="${d}V${h}Z" class="t-${c}"/>`;
      };
    seed = 7;
    let s =
      paint('') +
      `<rect y="-500" width="${w}" height="${h + 500}" fill="url(#t-sky)"/><g class="t-stars">`;
    for (let i = 0; i < (town.wide ? 120 : 60); i++)
      s += `<circle cx="${f(chance() * w)}" cy="${f(chance() * h * 0.7 - 260)}" r="${f(0.4 + chance() * 0.9)}" opacity="${f(0.25 + chance() * 0.7)}"/>`;
    const [mx, my, mr] = L.moon;
    s += `</g>${O(mx, my, mr * 6, 'moonlight')}${O(mx, my, mr, 'moon')}`;
    s += `${place('castle', ...L.castle, town)}<g class="t-l0">${ridge(L.hill, 'hill')}</g>`;
    const railway = () => {
      const [tx, ty, tk, from, to] = L.train;
      s += `<g class="t-l5">${town.wide ? R(-10, sea - 14, 660, 30, 'wall') : ''}${R(from, ty + 2, to - from, 6, 'wall')}`;
      for (let x = from; x < to; x += 30)
        s += P('wall', 'M', x, ty + 7, 'h 30 v 44 h -5 v -30 a 10 10 0 0 0 -20 0 v 30 h -5 Z');
      s += `</g>${place('train', tx, ty, tk, town)}`;
    };
    L.layers.forEach(([base, ...row], i) => {
      const n = i + (town.wide ? 2 : 1),
        // The town sits on the slope: each street is wider than the one behind it.
        ys = town.wide
          ? [
              [560, 540, 430, 290, 262, 258, 268, 300, 420, 520],
              [560, 540, 452, 352, 342, 340, 344, 360, 440, 530],
              [560, 536, 446, 424, 422, 420, 424, 436, 480, 530],
              [560, 520, 508, 506, 505, 505, 506, 508, 512, 530],
            ][i]
          : [base + 4, base - 9, base - 13, base - 9, base];
      s += `<g class="t-l${n}">${ridge(ys, 'hill')}`;
      for (let k = 0; k < (town.wide ? 13 : 7); k++) {
        const x = town.wide ? 420 + chance() * 660 : chance() * 400,
          r = 5 + chance() * 8;
        s += `<ellipse cx="${f(x)}" cy="${f(base - r * 0.7)}" rx="${f(r * 0.8)}" ry="${f(r * 1.3)}" class="t-tree"/>`;
      }
      for (const [id, x] of row) if (town.by[id]) s += place(id, x, base, L.k, town);
      s += '</g>';
      if (i + 1 === L.rail) railway();
    });
    s += `<rect y="${sea}" width="${w}" height="${h + 500}" fill="url(#t-sea)"/>`;
    for (let i = 0; i < (town.wide ? 60 : 30); i++)
      s += `<rect x="${f(chance() * w)}" y="${f(sea + 8 + chance() * 110)}" width="${f(8 + chance() * 34)}" height="1" class="t-wave" opacity="${f(0.12 + chance() * 0.45)}"/>`;
    const [lx, ly, lk] = L.light;
    return s + place('light', lx - 46 * lk, ly, lk, town);
  }
  // One address on its own ground, for lists and for its own page.
  let pictures = 0;
  function portrait(id, town, broad) {
    const [s, all, h] = draw(id, { ...town, near: true }),
      n = ++pictures,
      // The whole train would be a line: a small picture shows its front.
      w = id === 'train' && !broad ? 88 : all,
      tall = Math.max(h * 1.25, w * (broad ? 0.42 : 1.12)),
      wide = broad ? tall * 7 : tall,
      // The engine comes first, also where the picture is cut.
      x = id === 'train' && broad ? -34 : w / 2 - wide / 2,
      y = -tall * 0.88;
    let sky = '';
    seed = 7 + id.length * 31;
    for (let i = 0; i < (broad ? 90 : 7); i++)
      sky += `<circle cx="${f(x + chance() * wide)}" cy="${f(y + chance() * tall * 0.6)}" r="${f(0.3 + chance() * 0.6)}" opacity=".6"/>`;
    // Weather and hour, so that no two addresses look alike in a list.
    const fall = (n, one) => Array.from({ length: n }, one).join(''),
      at = () => [x + chance() * wide, y + chance() * tall * 0.88];
    if (/^(briar|nocturne|light|vault|archive|pike)$/.test(id))
      sky += `<g fill="var(--t-moon)">${O(w * (id === 'light' ? 1.1 : 0.12), -h * 0.92, h * 0.09, 'moon')}</g>`;
    if (/^(glass|copper|custom|row)$/.test(id))
      sky += fall(broad ? 260 : 26, () => {
        const [a, b] = at();
        return P('rain', 'M', a, b, 'l -2 7');
      });
    if (/^(lodge|winter|signal)$/.test(id))
      sky += fall(broad ? 200 : 26, () => O(...at(), 0.7, 'snow'));
    return `<svg class="t-map" viewBox="${f(x)} ${f(y)} ${f(wide)} ${f(tall)}" preserveAspectRatio="${id === 'train' && broad ? 'xMin' : 'xMid'}YMax slice" aria-hidden="true">${paint(n)}<rect x="${f(x)}" y="${f(y)}" width="${f(wide)}" height="${f(tall)}" fill="url(#t-sky${n})"/><g class="t-stars">${sky}</g><g class="t-l${id === 'train' ? 5 : 1}">${s}</g><rect x="${f(x)}" y="0" width="${f(wide)}" height="${f(tall)}" class="t-${/^(light|train)$/.test(id) ? 'deep' : 'ground'}"/></svg>`;
  }

  function survey(app) {
    const by = {};
    for (const p of app.puzzles) (by[houseOf(p)] ||= []).push(p);
    const lit = app.puzzles.filter((p) => app.lit(p) === 2).map((p) => p.id),
      kept = memory('sessionStorage', 'alibi:lights'),
      seen = Array.isArray(kept) && kept;
    return {
      by,
      count: lit.length,
      lit: app.lit,
      // Lights that came on since the town was last looked at.
      fresh: new Set(seen ? lit.filter((id) => !seen.includes(id)).slice(-12) : []),
      all: lit,
      wide: G.innerWidth > G.innerHeight * 1.02 && G.innerWidth >= 640,
    };
  }
  // One case an evening. It stays the same until the day ends, also after it is solved.
  function evening(app) {
    const now = new Date(),
      day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-'),
      kept = memory('localStorage', 'alibi:tonight:v1');
    let p = kept?.day === day && app.find(kept.id);
    if (!p) {
      const open = Object.keys(EVENINGS)
          .map(app.find)
          .filter((q) => q && app.lit(q) < 2),
        rest = open.length ? open : app.puzzles.filter((q) => app.lit(q) < 2);
      // Newcomers all begin at the same table.
      p = rest[app.puzzles.some((q) => app.lit(q)) ? Math.floor(now / 864e5) % rest.length : 0];
      if (p) memory('localStorage', 'alibi:tonight:v1', { day, id: p.id });
    }
    return p;
  }
  // On a phone the words lie over the sky and the card over the water, whatever their height: move the
  // town so that tonight's window is between them, before the first paint.
  function fit() {
    const front = doc.querySelector('.tw-front[data-tw="tall"]'),
      map = front?.querySelector('svg'),
      box = front?.getBoundingClientRect();
    if (!box?.width) return;
    const units = (px) => (px / box.width) * TALL.w,
      edge = (name, side) => front.querySelector(name).getBoundingClientRect()[side] - box.top,
      top = units(edge('.tw-say', 'bottom')),
      foot = units(edge('.tw-card', 'top')),
      y = +doc.getElementById('tw-spot')?.dataset.y || 300;
    map.setAttribute(
      'viewBox',
      `0 ${f(Math.min(TALL.h - foot, y - (top + foot) / 2))} ${TALL.w} ${f(units(box.height))}`,
    );
  }
  // The address closest to being fully lit gives the next small goal.
  function nearest(town) {
    let best;
    for (const [id, list] of Object.entries(town.by)) {
      const lit = list.filter((p) => town.lit(p) === 2).length,
        part = lit / list.length;
      if (lit && part < 1 && (!best || part > best.part))
        best = { id, part, left: list.length - lit };
    }
    return best;
  }

  /* A case in one tap, for whoever has never solved one. The people and the plan are invented here and
  belong to no puzzle, so nothing is given away. */
  const TRIAL = {
    rooms: 'llkllkhhk',
    at: { 3: ['F', 'Mr Finch, dead'], 8: ['C', 'the cook'] },
    goal: 1,
  };
  function trialCell(i, solved) {
    const room = { l: 'Library', k: 'Kitchen', h: 'Hall' }[TRIAL.rooms[i]],
      who = TRIAL.at[i] || (solved && i === TRIAL.goal ? ['N', 'the nephew'] : null),
      edge = (j, side) =>
        TRIAL.rooms[j] && TRIAL.rooms[j] !== TRIAL.rooms[i] ? ` tw-wall-${side}` : '';
    return `<button type="button" data-try="${i}" class="tw-${TRIAL.rooms[i]}${i > 2 ? edge(i - 3, 'n') : ''}${i % 3 ? edge(i - 1, 'w') : ''}" aria-label="${room}, row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}${who ? ', ' + who[1] : ''}">${TRIAL.rooms.indexOf(TRIAL.rooms[i]) === i ? `<small>${room}</small>` : ''}${who ? `<i class="tw-who tw-who-${who[0]}">${who[0]}</i>` : ''}</button>`;
  }
  const FOUND =
    'He was in the library, alone with Mr Finch. That was a whole case, only smaller. The real ones have more people and true clues.<br><a class="btn tw-go" href="#tw-top">To the red window</a>';
  // The page may be drawn again while somebody is still reading the answer.
  let cracked = false;
  const trial = () =>
    `<section class="tw-try${cracked ? ' tw-solved' : ''}" id="tw-try"><div class="tw-plan" role="group" aria-label="A floor plan, three squares by three">${[...TRIAL.rooms].map((_, i) => trialCell(i, cracked)).join('')}</div><div><h2>${cracked ? 'The nephew did it.' : 'Solve one in a single tap.'}</h2><p>Everyone has a row and a column to themselves. <b class="tw-who-F">Mr Finch</b> lies dead in the library. <b class="tw-who-C">The cook</b> was in the kitchen. Which square was the nephew’s?</p><p class="tw-told" role="status">${cracked ? FOUND : ''}</p></div></section>`;
  function tryCell(cell) {
    const box = cell.closest('.tw-try'),
      told = box.querySelector('.tw-told'),
      i = +cell.dataset.try,
      row = Math.floor(i / 3),
      col = i % 3;
    if (box.classList.contains('tw-solved')) return;
    if (i === TRIAL.goal) {
      cracked = true;
      cell.outerHTML = trialCell(i, true);
      box.classList.add('tw-solved');
      box.querySelector('h2').textContent = 'The nephew did it.';
      told.innerHTML = FOUND;
      box.querySelector(`[data-try="${i}"]`).focus({ preventScroll: true });
      G.AlibiTown.tried?.();
      return;
    }
    told.textContent = TRIAL.at[i]
      ? 'Somebody is already there.'
      : row === 1
        ? 'Mr Finch already has that row.'
        : row === 2
          ? 'The cook already has that row.'
          : col === 0
            ? 'Mr Finch already has that column.'
            : 'The cook already has that column.';
  }

  function front(app) {
    const town = survey(app),
      p = evening(app),
      total = app.puzzles.length,
      done = p && app.lit(p) === 2,
      open = app.open;
    town.tonight = p?.id;
    const near = nearest(town);
    const L = town.wide ? WIDE : TALL,
      map = picture(town),
      where = p && HOUSES[houseOf(p)][0],
      card = !p
        ? `<p class="tw-when">Every light is on.</p><h2>The whole town is awake.</h2><p>You solved all ${total}. Thank you for staying.</p>`
        : done
          ? `<p class="tw-when">Tonight’s light is on</p><h2>${esc(p.title)}, solved.</h2><p>Another red light comes tomorrow evening. Until then, any dark window will do.</p><a class="btn tw-go" href="${near ? `#/town/${near.id}` : '#/library'}">Find another window</a>`
          : `<p class="tw-when"><i></i>Tonight, ${esc(where)}</p><h2>${esc(EVENINGS[p.id]?.[0] || p.title)}</h2><p class="tw-line">${esc(EVENINGS[p.id]?.[1] || app.about(p))}</p><button class="btn tw-go" data-action="open" data-tw-enter data-id="${esc(app.key(p))}">${app.lit(p) ? 'Go back in' : 'Look inside'}</button><p class="tw-meta">${esc(app.facts(p))}${town.count ? '' : ' · free, no account'}</p>`,
      books = app.books.filter((b) => BOOKS[b.id]);
    memory('sessionStorage', 'alibi:lights', town.all);
    requestAnimationFrame(fit);
    return `<section class="tw-front${town.fresh.size ? ' tw-lighting' : ''}" data-tw="${town.wide ? 'wide' : 'tall'}"><svg class="t-map" viewBox="0 0 ${L.w} ${L.h}" preserveAspectRatio="xMidYMax slice" role="group" aria-label="The town, ${total} windows">${map}</svg><div class="tw-say"><h1>Every window is a case.</h1><p>${
      town.count
        ? `<strong>${town.count} lit</strong>, ${total - town.count} still dark. ${near ? `${esc(HOUSES[near.id][0])} needs ${near.left} more.` : 'A new one every evening.'}`
        : 'The lights are out all over town. Solve a case and one comes back on. A new case every evening.'
    }</p></div><div class="tw-card">${open ? `<a class="tw-back" href="${esc(open.href)}"><span>You left <b>${esc(open.title)}</b> open</span><span>Go on</span></a>` : ''}${card}</div>${town.spot ? `<span id="tw-spot" hidden data-x="${f(town.spot[0])}" data-y="${f(town.spot[1])}"></span>` : ''}</section><div class="tw-below">${town.count ? '' : trial()}<section><h2>What is behind the windows?</h2><p>${total} cases of thirteen kinds. Nothing is locked.</p>${app.kinds}</section><section><h2>Long cases</h2><p>One address, one story, a few evenings.</p><div class="tw-books">${books
      .map((b) => {
        const left = b.chapters.filter((c) => app.lit(app.find(c.id)) === 2).length;
        return `<a href="#/casebooks/${b.id}">${portrait(BOOKS[b.id], town, true)}<span><b>${esc(b.title)}</b><small>${esc(b.tagline)}</small><small class="tw-lit">${left} of ${b.chapters.length} lit</small></span></a>`;
      })
      .join(
        '',
      )}</div></section><section><h2>No crime tonight?</h2><p>Three places in town where nobody died.</p><div class="tw-streets">${[
      ['#/salon', 'hotel', 'The games room', 'A duel of lanterns, a pocket city, a quiet heist.'],
      ['#/quiet', 'garden', 'The quiet wing', 'A garden, a village to build, and animals.'],
      [
        '#/quiet/castle',
        'castle',
        'Wrenmere Castle',
        'Up the hill: old doors, papers and escape rooms.',
      ],
    ]
      .map(
        ([href, id, name, line]) =>
          `<a href="${href}">${portrait(id, town)}<span><b>${name}</b><small>${line}</small></span></a>`,
      )
      .join('')}</div></section></div>`;
  }

  function windows(app, list) {
    const hot = evening(app)?.id,
      ladder = (p) => app.levels.indexOf(p.difficulty);
    return `<ol class="tw-windows">${[...list]
      .sort((a, b) => ladder(a) - ladder(b))
      .map((p) => {
        const at = app.lit(p);
        return `<li><button data-action="open" id="tw-${esc(p.id)}" data-id="${esc(app.key(p))}" class="${at === 2 ? 'tw-on' : at ? 'tw-half' : ''}${p.id === hot && at < 2 ? ' tw-hot' : ''}"><i></i><span><b>${esc(EVENINGS[p.id]?.[0] || p.title)}</b><small>${EVENINGS[p.id] ? `${esc(p.title)} · ` : ''}${esc(app.facts(p))}${at === 2 ? ' · solved' : at ? ' · begun' : ''}</small></span></button></li>`;
      })
      .join('')}</ol>`;
  }
  function house(app, id) {
    const town = survey(app),
      list = town.by[id];
    const order = Object.keys(HOUSES),
      next = order[(order.indexOf(id) + 1) % order.length],
      lit = list.filter((p) => app.lit(p) === 2).length;
    town.tonight = evening(app)?.id;
    return `<div class="tw-house"><div class="tw-view">${portrait(id, town, true)}</div><div class="tw-below"><header><h1>${esc(HOUSES[id][0])}</h1><p>${esc(HOUSES[id][1])} ${lit === list.length ? `All ${lit} windows are lit.` : `${lit} of ${list.length} windows lit.`}</p></header>${windows(app, list)}<p class="tw-on-foot"><a href="#/town">All addresses</a><a href="#/town/${next}">Next door: ${esc(HOUSES[next][0])}</a></p></div></div>`;
  }
  const streets = (app, town = survey(app)) =>
    `<div class="tw-streets">${Object.keys(HOUSES)
      .filter((id) => town.by[id])
      .map(
        (id) =>
          `<a href="#/town/${id}">${portrait(id, town)}<span><b>${esc(HOUSES[id][0])}</b><small>${esc(HOUSES[id][1])}</small><small class="tw-lit">${town.by[id].filter((p) => app.lit(p) === 2).length} of ${town.by[id].length} lit</small></span></a>`,
      )
      .join('')}</div>`;

  const still = () =>
    root.dataset.reduced === 'true' || G.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The way in: the town comes closer until the window fills the screen.
  doc.addEventListener(
    'click',
    (e) => {
      const cell = e.target.closest?.('[data-try]');
      if (cell) return tryCell(cell);
      if (e.target.closest?.('[href="#tw-top"]')) {
        e.preventDefault();
        G.scrollTo({ top: 0, behavior: still() ? 'instant' : 'smooth' });
        doc.querySelector('.tw-card .tw-go')?.focus({ preventScroll: true });
        return;
      }
      const go = e.target.closest?.('[data-tw-enter]'),
        map = doc.querySelector('.tw-front > svg'),
        spot = doc.getElementById('tw-spot');
      if (!go || !map || !spot || go.dataset.gone || still()) return;
      e.stopPropagation();
      e.preventDefault();
      go.dataset.gone = 1;
      const at = new DOMPoint(+spot.dataset.x, +spot.dataset.y).matrixTransform(map.getScreenCTM()),
        box = map.getBoundingClientRect();
      map.style.transformOrigin = `${at.x - box.left}px ${at.y - box.top}px`;
      map.parentElement.classList.add('tw-entering');
      map
        .animate(
          { transform: ['none', 'scale(14)'] },
          { duration: 520, easing: 'cubic-bezier(.6,0,.9,.5)', fill: 'forwards' },
        )
        .finished.catch(() => {})
        .then(() => go.isConnected && go.click());
    },
    true,
  );
  // A notice above the site pushes the town down; the town gives up that height, so that the way into
  // tonight's case stays on the first screen.
  const notice = doc.querySelector('[data-pulseboard-bar]');
  if (notice && G.ResizeObserver)
    new ResizeObserver(() => {
      doc.documentElement.style.setProperty('--above', `${notice.offsetHeight}px`);
      fit();
    }).observe(notice);
  // Turning a tablet changes which town is drawn.
  let settle;
  G.addEventListener('resize', () => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      const now = doc.querySelector('.tw-front')?.dataset.tw,
        wide = G.innerWidth > G.innerHeight * 1.02 && G.innerWidth >= 640;
      if (now && now !== (wide ? 'wide' : 'tall')) G.AlibiTown.redraw?.();
      else fit();
    }, 150);
  });
  G.AlibiTown = {
    page: (app, id) => (id === undefined ? front(app) : house(app, id)),
    portrait: (app, id, broad) =>
      portrait(id, { ...survey(app), tonight: evening(app)?.id }, broad),
    // What else is behind the windows of a long case's address.
    others(app, id, ids) {
      const list = app.puzzles.filter((p) => houseOf(p) === id && !ids.includes(p.id));
      return list.length ? windows(app, list) : '';
    },
    houseOf,
    streets: (app) => streets(app),
    name: (id) => HOUSES[id]?.[0],
    book: (id) => BOOKS[id],
  };
  // The page is drawn again and again; the fading lights stay.
  doc.body.insertAdjacentHTML(
    'beforeend',
    `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${fades}</defs></svg>`,
  );
  const style = doc.createElement('style');
  style.textContent = 'TOWN_CSS';
  doc.head.append(style);
})(globalThis);
