/* Procedural cover art: one engraved, seeded drawing per puzzle family.
   An optional chunk loaded after startup. The same family and puzzle id always draw the same
   cover; nothing here reads a puzzle's solution, board or clues. Until this chunk arrives, and
   whenever it cannot load, src/presentation.js keeps drawing its static diagrams. */
(function (root) {
  'use strict';
  const { sin, cos, PI, floor, min, max, abs, hypot } = Math,
    TAU = 2 * PI,
    PAL = {
      green: ['#e1e8dc', '#cedac8', '#244d3f', '#e6b879'],
      blue: ['#e0eaf0', '#c9dbe5', '#365f75', '#c89e6c'],
      rose: ['#eee1dc', '#e3ccc4', '#805d55', '#d4a960'],
      amber: ['#f2e8d0', '#e4d4af', '#80693c', '#d99756'],
    },
    CREAM = '#fffaf0',
    N = (v) => +v.toFixed(1);

  // Seeded generator: FNV-1a over the key, then mulberry32.
  function seeded(key) {
    let h = 2166136261;
    for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const id = (h >>> 0).toString(36);
    const r = () => {
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), h | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.id = id;
    r.range = (a, b) => a + r() * (b - a);
    r.int = (a, b) => a + floor(r() * (b - a + 1));
    r.pick = (list) => list[floor(r() * list.length)];
    r.shuffle = (list) => {
      for (let i = list.length - 1; i > 0; i--) {
        const j = floor(r() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    };
    return r;
  }

  // Relative path data with one decimal: short, and it compresses well.
  function trace(points, close) {
    let px = N(points[0][0]),
      py = N(points[0][1]),
      d = `M${px} ${py}`;
    for (let i = 1; i < points.length; i++) {
      const x = N(points[i][0]),
        y = N(points[i][1]);
      d += `l${N(x - px)} ${N(y - py)}`;
      px = x;
      py = y;
    }
    return d + (close ? 'z' : '');
  }
  // A closed curve through the midpoints of a polygon: softer silhouettes from few points.
  function smooth(points) {
    const m = (a, b) => [N((a[0] + b[0]) / 2), N((a[1] + b[1]) / 2)],
      n = points.length;
    let d = `M${m(points[n - 1], points[0]).join(' ')}`;
    for (let i = 0; i < n; i++)
      d += `Q${N(points[i][0])} ${N(points[i][1])} ${m(points[i], points[(i + 1) % n]).join(' ')}`;
    return d + 'z';
  }
  const path = (d, fill = 'none', stroke = '', width = 1, more = '') =>
    `<path d="${d}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${width}"` : ''}${more}/>`;
  const circle = (x, y, r, fill, more = '') =>
    `<circle cx="${N(x)}" cy="${N(y)}" r="${N(r)}" fill="${fill}"${more}/>`;
  const text = (x, y, value, fill, size = 12, more = '', anchor = 'middle') =>
    `<text x="${N(x)}" y="${N(y)}" font-size="${size}" font-family="Georgia,serif" text-anchor="${anchor}" fill="${fill}"${more}>${value}</text>`;
  const line = (x1, y1, x2, y2) => `M${N(x1)} ${N(y1)}L${N(x2)} ${N(y2)}`;
  // A wave drawn with one curve and its repeats: an engraved sea or water line.
  const wave = (x, y, amp, span, count) =>
    `M${N(x)} ${N(y)}q${span / 2} ${N(-amp)} ${span} 0` + `t${span} 0`.repeat(count);
  // A soft blob: a circle bent by two harmonics.
  function blob(r, x, y, radius, wobble = 0.18, steps = 28) {
    const a = r.range(0, TAU),
      b = r.range(0, TAU),
      k = r.int(2, 4),
      pts = [];
    for (let i = 0; i < steps; i++) {
      const t = (TAU * i) / steps,
        q = radius * (1 + wobble * sin(k * t + a) + wobble * 0.55 * sin((k + 2) * t + b));
      pts.push([x + q * cos(t), y + q * sin(t) * 0.82]);
    }
    return pts;
  }
  const scale = (pts, x, y, k) => pts.map(([px, py]) => [x + (px - x) * k, y + (py - y) * k]);

  /* Families. Each receives the generator, its palette [ground, wash, ink, accent], and the
     unique id for gradients. Each returns SVG drawn into a 320 x 180 plate. */
  const families = {
    // An island chart: islands with depth rings, a planked bridge network and a compass.
    bridges(r, [, wash, ink, gold]) {
      let sea = '';
      for (let y = 14, i = 0; y < 180; y += 10, i++)
        sea += wave(-24 + (i % 2) * 11, y, r.range(0.8, 2.2), 22, 15);
      let out = path(sea, 'none', wash, 0.9);
      const cols = 4,
        rows = 3,
        cells = r.shuffle([...Array(cols * rows).keys()]).slice(0, r.int(5, 7)),
        isles = cells.map((c) => ({
          c: c % cols,
          w: floor(c / cols),
          x: 62 + (c % cols) * 66 + r.range(-6, 6),
          y: 42 + floor(c / cols) * 48 + r.range(-5, 5),
          n: 0,
        })),
        edges = [],
        root = isles.map((_, i) => i),
        find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
      const candidates = [];
      isles.forEach((a, i) =>
        isles.forEach((b, j) => {
          if (j <= i) return;
          const sameRow = a.w === b.w,
            sameCol = a.c === b.c;
          if (!sameRow && !sameCol) return;
          const between = isles.some(
            (o) =>
              o !== a &&
              o !== b &&
              (sameRow
                ? o.w === a.w && o.c > min(a.c, b.c) && o.c < max(a.c, b.c)
                : o.c === a.c && o.w > min(a.w, b.w) && o.w < max(a.w, b.w)),
          );
          if (!between) candidates.push([i, j, sameRow]);
        }),
      );
      const crosses = (p, q) => {
        const [a, b, ha] = p,
          [c, d, hc] = q;
        if (ha === hc) return false;
        const H = ha ? [isles[a], isles[b]] : [isles[c], isles[d]],
          V = ha ? [isles[c], isles[d]] : [isles[a], isles[b]];
        const hy = H[0].w,
          vx = V[0].c;
        return (
          vx > min(H[0].c, H[1].c) &&
          vx < max(H[0].c, H[1].c) &&
          hy > min(V[0].w, V[1].w) &&
          hy < max(V[0].w, V[1].w)
        );
      };
      for (const e of r.shuffle(candidates)) {
        if (edges.some((o) => crosses(o, e))) continue;
        const joined = find(e[0]) !== find(e[1]);
        if (joined || r() < 0.3) {
          root[find(e[0])] = find(e[1]);
          e.push(r() < 0.4 ? 2 : 1);
          edges.push(e);
        }
      }
      for (const isle of isles) {
        isle.shape = blob(r, isle.x, isle.y, r.range(15, 19), 0.18, 20);
        for (const k of [1.7])
          out += path(
            trace(scale(isle.shape, isle.x, isle.y, k), 1),
            'none',
            ink,
            0.6,
            ' opacity=".28" stroke-dasharray="2 3"',
          );
      }
      for (const [a, b, horizontal, count] of edges) {
        const A = isles[a],
          B = isles[b];
        A.n += count;
        B.n += count;
        const offsets = count === 2 ? [-3, 3] : [0];
        for (const o of offsets) {
          const d = horizontal
            ? line(A.x, A.y + o, B.x, B.y + o)
            : line(A.x + o, A.y, B.x + o, B.y);
          out += path(d, 'none', gold, 3.4) + path(d, 'none', ink, 1, ' stroke-dasharray="1 4"');
        }
      }
      for (const isle of isles) {
        out += path(trace(isle.shape, 1), '#efe3c6', ink, 1.4);
        out += path(
          trace(scale(isle.shape, isle.x, isle.y, 0.72), 1),
          'none',
          '#9db58f',
          1.2,
          ' opacity=".7"',
        );
        out += circle(isle.x, isle.y, 9, CREAM, ` stroke="${ink}" stroke-width="1.2"`);
        out += text(isle.x, isle.y + 4, isle.n || 1, ink, 11);
      }
      const cx = r() < 0.5 ? 28 : 292,
        cy = 152,
        star = [];
      for (let i = 0; i < 16; i++) {
        const q = i % 4 === 0 ? 14 : i % 2 ? 4 : 8;
        star.push([cx + q * sin((i * TAU) / 16), cy - q * cos((i * TAU) / 16)]);
      }
      out += circle(cx, cy, 11, 'none', ` stroke="${ink}" stroke-width=".6" opacity=".5"`);
      out += path(trace(star, 1), ink, '', 1, ' opacity=".75"');
      return out;
    },

    // A floor plan on drafting paper: rooms split in turn, doors left in the walls,
    // one lamp-lit room and a trail of footsteps.
    scene(r, [, wash, ink, gold], id) {
      const W = 196,
        H = 136,
        tilt = N(r.range(-5, 5)),
        rooms = [],
        walls = [];
      (function split(x, y, w, h, depth) {
        const vertical = w > h ? r() < 0.8 : r() < 0.2;
        if (depth > 2 || (vertical ? w : h) < 70 || (depth > 0 && r() < 0.2)) {
          rooms.push([x, y, w, h]);
          return;
        }
        const k = r.range(0.35, 0.65);
        if (vertical) {
          const sx = x + w * k;
          walls.push([sx, y, sx, y + h]);
          split(x, y, sx - x, h, depth + 1);
          split(sx, y, x + w - sx, h, depth + 1);
        } else {
          const sy = y + h * k;
          walls.push([x, sy, x + w, sy]);
          split(x, y, w, sy - y, depth + 1);
          split(x, sy, w, y + h - sy, depth + 1);
        }
      })(0, 0, W, H, 0);
      const tints = ['#e9dfcc', '#d4e0d0', '#e4d4c9', '#d3dfe4', '#ece3d3'];
      let plan = rooms
        .map(
          ([x, y, w, h], i) =>
            `<rect x="${N(x)}" y="${N(y)}" width="${N(w)}" height="${N(h)}" fill="${tints[i % 5]}"/>`,
        )
        .join('');
      let grid = '';
      for (let g = 17; g < W; g += 17) grid += line(g, 0, g, H);
      for (let g = 17; g < H; g += 17) grid += line(0, g, W, g);
      plan += path(grid, 'none', ink, 0.4, ' opacity=".18"');
      const lit = r.pick(rooms);
      plan += `<radialGradient id="${id}l"><stop offset="0" stop-color="${gold}" stop-opacity=".85"/><stop offset="1" stop-color="${gold}" stop-opacity="0"/></radialGradient><ellipse class="cv-glow" cx="${N(lit[0] + lit[2] / 2)}" cy="${N(lit[1] + lit[3] / 2)}" rx="${N(lit[2] * 0.6)}" ry="${N(lit[3] * 0.6)}" fill="url(#${id}l)"/>`;
      for (const [x, y, w, h] of rooms) {
        if (r() < 0.6) {
          const fw = min(w * 0.4, 30),
            fh = min(h * 0.3, 16);
          plan += `<rect x="${N(x + r.range(6, w - fw - 6))}" y="${N(y + r.range(6, h - fh - 6))}" width="${N(fw)}" height="${N(fh)}" rx="3" fill="${ink}" opacity=".22"/>`;
        }
        if (r() < 0.3)
          plan += circle(
            x + w / 2,
            y + h / 2,
            min(w, h) * 0.18,
            'none',
            ` stroke="${ink}" stroke-width=".8" stroke-dasharray="2 2" opacity=".4"`,
          );
      }
      let wallPath = `M0 0H${W}V${H}H0Z`;
      for (const [x1, y1, x2, y2] of walls) {
        const vertical = x1 === x2,
          len = vertical ? y2 - y1 : x2 - x1,
          at = r.range(10, len - 24);
        wallPath += vertical
          ? line(x1, y1, x1, y1 + at) + line(x1, y1 + at + 14, x2, y2)
          : line(x1, y1, x1 + at, y1) + line(x1 + at + 14, y1, x2, y2);
      }
      plan += path(wallPath, 'none', ink, 3);
      // Footsteps along a gentle curve, alternating left and right.
      const p0 = [r.range(14, 50), r.range(20, H - 20)],
        p2 = [r.range(W - 50, W - 14), r.range(20, H - 20)],
        p1 = [W / 2 + r.range(-30, 30), r.range(0, H)];
      for (let i = 0; i < 9; i++) {
        const t = 0.08 + i * 0.105,
          u = 1 - t,
          x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
          y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
          dx = 2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]),
          dy = 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]),
          a = Math.atan2(dy, dx),
          side = i % 2 ? 3 : -3;
        plan += `<ellipse cx="${N(x - side * sin(a))}" cy="${N(y + side * cos(a))}" rx="3.4" ry="1.7" transform="rotate(${N((a * 180) / PI)} ${N(x - side * sin(a))} ${N(y + side * cos(a))})" fill="${ink}" opacity=".55"/>`;
      }
      const marks = r.shuffle(rooms.slice()).slice(0, 2);
      marks.forEach(([x, y, w, h], i) => {
        const mx = x + w * 0.7,
          my = y + h * 0.3;
        plan +=
          path(`M${N(mx - 6)} ${N(my + 5)}l6 -11l6 11z`, gold, ink, 0.8) +
          text(mx, my + 3.6, i + 1, ink, 6.5);
      });
      return `<g transform="translate(62 22) rotate(${tilt} ${W / 2} ${H / 2})"><rect x="4" y="6" width="${W}" height="${H}" rx="3" fill="${ink}" opacity=".16"/><rect width="${W}" height="${H}" fill="#faf8ef"/>${plan}</g>${path(wave(0, 166, 0.6, 12, 28), 'none', wash, 1)}`;
    },

    // A pinboard: scattered cards and photographs, a fingerprint, and red thread between pins.
    dossier(r, [, wash, ink]) {
      let out = '';
      for (let y = 18; y < 180; y += 11) out += path(line(0, y, 320, y), 'none', wash, 0.7);
      const count = r.int(4, 5),
        slots = r
          .shuffle([
            [60, 52],
            [128, 42],
            [196, 54],
            [262, 46],
            [92, 118],
            [166, 124],
            [236, 116],
          ])
          .slice(0, count),
        pins = [];
      slots.forEach(([x, y], i) => {
        const kind = i === 0 ? 'print' : r.pick(['photo', 'note', 'note', 'photo', 'map']),
          w = kind === 'photo' ? 52 : 58,
          h = kind === 'photo' ? 60 : 44,
          rot = N(r.range(-11, 11));
        let body = `<rect x="2" y="3" width="${w}" height="${h}" fill="${ink}" opacity=".18"/><rect width="${w}" height="${h}" fill="${CREAM}" stroke="${wash}"/>`;
        if (kind === 'photo') {
          body += `<rect x="5" y="5" width="${w - 10}" height="${h - 18}" fill="${ink}" opacity=".78"/>`;
          const hx = r.range(16, w - 16);
          body +=
            circle(hx, 21, 7, wash, ' opacity=".9"') +
            path(`M${N(hx - 14)} ${h - 13}q14 -22 28 0z`, wash, '', 1, ' opacity=".9"');
          body += path(line(8, h - 7, w - 16, h - 7), 'none', ink, 1.2, ' opacity=".5"');
        } else if (kind === 'print') {
          const fx = w / 2,
            fy = h / 2 + 1;
          for (let k = 1; k <= 7; k++)
            body += `<ellipse cx="${N(fx + k * 0.25)}" cy="${N(fy - k * 0.2)}" rx="${N(2.2 * k)}" ry="${N(2.8 * k)}" fill="none" stroke="${ink}" stroke-width=".7" stroke-dasharray="${r.int(4, 9)} ${r.int(1, 2)}" transform="rotate(${N(r.range(-8, 8))} ${fx} ${fy})" opacity=".7"/>`;
        } else if (kind === 'map') {
          body += path(
            wave(5, 14, 3, 8, 5) + wave(5, 26, 2, 8, 5),
            'none',
            ink,
            0.8,
            ' opacity=".55"',
          );
          body += circle(
            r.range(12, w - 12),
            r.range(10, h - 10),
            3,
            'none',
            ` stroke="#b5534a" stroke-width="1.2"`,
          );
        } else {
          for (let k = 0; k < 4; k++)
            body += path(
              line(7, 11 + k * 8, 7 + r.range(20, w - 14), 11 + k * 8),
              'none',
              ink,
              1.3,
              ' opacity=".55"',
            );
        }
        out += `<g transform="translate(${N(x - w / 2)} ${N(y - h / 2)}) rotate(${rot} ${w / 2} ${h / 2})">${body}</g>`;
        pins.push([x + r.range(-4, 4), y - h / 2 + 4]);
      });
      const order = r.shuffle(pins.slice());
      let thread = `M${N(order[0][0])} ${N(order[0][1])}`;
      for (let i = 1; i < order.length; i++) {
        const [x, y] = order[i],
          [px, py] = order[i - 1];
        thread += `Q${N((x + px) / 2)} ${N(max(y, py) + 12 + hypot(x - px, y - py) * 0.08)} ${N(x)} ${N(y)}`;
      }
      out += path(thread, 'none', '#b5534a', 1.3, ' opacity=".9"');
      for (const [x, y] of pins)
        out += circle(x, y, 3.4, '#b5534a') + circle(x - 1, y - 1, 1.1, '#f5d6cf');
      return out;
    },

    // Three cameo portraits engraved in ruled lines; the one in the middle tells the truth.
    witness(r, [, wash, ink, gold], id) {
      let out = '';
      for (let i = 0; i < 3; i++) {
        const cx = 70 + i * 90,
          cy = 80 + (i === 1 ? -6 : 4),
          rx = 32,
          ry = 42,
          clip = `${id}c${i}`,
          facing = r() < 0.5 ? 1 : -1;
        let rules = '';
        for (let y = cy - ry; y <= cy + ry; y += 3.2) rules += line(cx - rx, y, cx + rx, y);
        const nose = r.range(4, 9),
          chin = r.range(-2, 3),
          brow = r.range(-1, 2),
          pts = [
            [-30, 46],
            [-11, 24],
            [-19, 6],
            [-20, -10],
            [-9, -24],
            [6, -25],
            [15, -16],
            [17 + brow, -7],
            [17, -3],
            [18 + nose, 5],
            [17, 8],
            [18, 11],
            [16, 13],
            [17.5, 15],
            [14 + chin, 21],
            [7, 25],
            [8, 30],
            [30, 46],
          ]
            // Doubled points keep the profile sharp where the curve would round it away.
            .flatMap((p, k) => (k > 6 && k < 15 ? [p, p] : [p]))
            .map(([x, y]) => [x * facing, y]);
        const hair = r.pick(['bun', 'hat', 'long', 'short']);
        let extra = '';
        if (hair === 'bun') extra = circle(-17 * facing, -20, 8, ink);
        else if (hair === 'hat')
          extra =
            path(
              trace(
                [
                  [-24, -18],
                  [24, -18],
                  [24, -15],
                  [-24, -15],
                ].map(([x, y]) => [x * facing, y]),
                1,
              ),
              ink,
            ) +
            path(
              trace(
                [
                  [-14, -16],
                  [-12, -36],
                  [12, -36],
                  [14, -16],
                ].map(([x, y]) => [x * facing, y]),
                1,
              ),
              ink,
            );
        else if (hair === 'long')
          extra = path(
            smooth(
              [
                [-9, -24],
                [-24, -6],
                [-26, 30],
                [-12, 34],
                [-10, 10],
              ].map(([x, y]) => [x * facing, y]),
            ),
            ink,
          );
        out += `<clipPath id="${clip}"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/></clipPath>`;
        out += `<ellipse cx="${cx + 2}" cy="${cy + 3}" rx="${rx + 6}" ry="${ry + 6}" fill="${ink}" opacity=".14"/><ellipse cx="${cx}" cy="${cy}" rx="${rx + 5}" ry="${ry + 5}" fill="${i === 1 ? gold : wash}" stroke="${ink}" stroke-width="1"/>`;
        out += `<g clip-path="url(#${clip})"><rect x="${cx - rx}" y="${cy - ry}" width="${rx * 2}" height="${ry * 2}" fill="${CREAM}"/>${path(rules, 'none', wash, 1.1)}<g transform="translate(${cx} ${cy + 8})">${path(smooth(pts), ink)}${extra}</g></g>`;
        out += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${ink}" stroke-width=".8"/>`;
        out +=
          `<rect x="${cx - 13}" y="${cy + ry + 9}" width="26" height="15" rx="3" fill="${CREAM}" stroke="${ink}" stroke-width=".7"/>` +
          text(cx, cy + ry + 20.5, i === 1 ? '✓' : '?', ink, 11);
      }
      return out;
    },

    // A banknote rosette beside a lattice of givens.
    sudoku(r, [, wash, ink, gold]) {
      const cx = 86,
        cy = 90,
        petals = r.int(5, 9),
        weave = petals + r.int(2, 7),
        depth = r.range(0.1, 0.22),
        from = r.range(18, 26),
        to = r.range(54, 62);
      let rose = '';
      for (let j = 0; j < 4; j++) {
        const pts = [];
        for (let i = 0; i < 90; i++) {
          const a = (TAU * i) / 90,
            edge = cos(petals * a) * depth,
            low = from * (1 - edge * 0.6),
            high = to * (1 + edge),
            q = (low + high) / 2 + ((high - low) / 2) * sin(weave * a + (TAU * j) / 4);
          pts.push([cx + q * cos(a), cy + q * sin(a)]);
        }
        rose += trace(pts, 1);
      }
      let out = circle(cx, cy, to + 12, 'none', ` stroke="${wash}" stroke-width="5"`);
      out += `<g class="cv-turn">${path(rose, 'none', ink, 0.7, ' opacity=".8"')}</g>`;
      out +=
        circle(cx, cy, from * 0.6, gold, ` stroke="${ink}" stroke-width=".8"`) +
        text(cx, cy + 5, r.int(1, 9), ink, 14);
      const gx = 172,
        gy = 22,
        s = 15;
      let thin = '',
        bold = '',
        digits = '';
      for (let k = 0; k <= 9; k++)
        k % 3
          ? (thin +=
              line(gx + k * s, gy, gx + k * s, gy + 9 * s) +
              line(gx, gy + k * s, gx + 9 * s, gy + k * s))
          : (bold +=
              line(gx + k * s, gy, gx + k * s, gy + 9 * s) +
              line(gx, gy + k * s, gx + 9 * s, gy + k * s));
      // A valid filled grid from the classic pattern, with its digits, rows and columns
      // shuffled inside bands; it is decoration, unrelated to any puzzle's answer.
      const digit = r.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]),
        band = () =>
          r.shuffle([0, 1, 2]).flatMap((b) => r.shuffle([0, 1, 2]).map((k) => b * 3 + k)),
        rows = band(),
        cols = band();
      for (let c = 0; c < 41; c++)
        if (r() < 0.3)
          for (const cell of c === 40 ? [40] : [c, 80 - c]) {
            const y = rows[floor(cell / 9)],
              x = cols[cell % 9];
            digits += text(
              gx + (cell % 9) * s + s / 2,
              gy + floor(cell / 9) * s + 11,
              digit[(y * 3 + floor(y / 3) + x) % 9],
              ink,
              9.5,
            );
          }
      out += `<rect x="${gx}" y="${gy}" width="${9 * s}" height="${9 * s}" fill="${CREAM}"/>`;
      out += path(thin, 'none', wash, 0.7) + path(bold, 'none', ink, 1.6) + digits;
      return out;
    },

    // A mirrored picture in a lattice with its own run clues, painted or cross-stitched.
    nonogram(r, [, wash, ink, gold]) {
      const n = 8,
        cells = [],
        stitched = r() < 0.4;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n / 2; x++) {
          const edge = hypot(x - 3.5, y - 3.5) / 5;
          cells[y * n + x] = cells[y * n + (n - 1 - x)] = r() < 0.78 - edge * 0.55 ? 1 : 0;
        }
      const runs = (line) => {
          const out = [];
          let k = 0;
          for (const v of line.concat(0)) v ? k++ : k && (out.push(k), (k = 0));
          return out.length ? out : [0];
        },
        s = 13,
        gx = 168,
        gy = 60;
      let out = `<rect x="${gx - 2}" y="${gy - 2}" width="${n * s + 4}" height="${n * s + 4}" fill="${CREAM}" stroke="${ink}" stroke-width="1.2"/>`;
      let grid = '';
      for (let k = 1; k < n; k++)
        grid +=
          line(gx + k * s, gy, gx + k * s, gy + n * s) +
          line(gx, gy + k * s, gx + n * s, gy + k * s);
      out += path(grid, 'none', wash, 0.6);
      let fill = '',
        shine = '';
      cells.forEach((v, i) => {
        if (!v) return;
        const x = gx + (i % n) * s,
          y = gy + floor(i / n) * s;
        if (stitched)
          fill +=
            line(x + 2.5, y + 2.5, x + s - 2.5, y + s - 2.5) +
            line(x + s - 2.5, y + 2.5, x + 2.5, y + s - 2.5);
        else {
          fill += `M${x + 1} ${y + 1}h${s - 2}v${s - 2}h${2 - s}z`;
          shine += `M${x + 2} ${y + s - 3}V${y + 2}H${x + s - 3}`;
        }
      });
      out += stitched
        ? path(fill, 'none', ink, 2)
        : path(fill, ink) + path(shine, 'none', gold, 0.8, ' opacity=".55"');
      for (let k = 0; k < n; k++) {
        const row = runs(cells.slice(k * n, k * n + n)),
          col = runs(cells.filter((_, i) => i % n === k));
        out += text(gx - 6, gy + k * s + 9, row.join(' '), ink, 7.5, '', 'end');
        col.forEach(
          (v, j) =>
            (out += text(gx + k * s + s / 2, gy - 6 - (col.length - 1 - j) * 8, v, ink, 7.5)),
        );
      }
      out +=
        path(
          trace(
            [
              [24, 150],
              [52, 112],
              [74, 136],
              [96, 104],
              [126, 150],
            ],
            1,
          ),
          wash,
          '',
          1,
          ' opacity=".9"',
        ) + circle(r.range(30, 110), r.range(46, 70), 9, gold, ' opacity=".8"');
      return out;
    },

    // Day and night meet on a wave: sun rays, a crescent moon and a band of tokens.
    binary(r, [, wash, ink, gold]) {
      const mid = r.range(140, 180),
        amp = r.range(10, 22),
        edge = [];
      for (let y = -4; y <= 184; y += 12)
        edge.push([mid + amp * sin(y / 28 + r.range(-0.2, 0.2)), y]);
      let out = path(trace([[320, -4], ...edge, [320, 184]], 1), '#3b3a4a');
      for (let k = 0; k < 18; k++)
        out += circle(
          r.range(mid + 30, 312),
          r.range(8, 172),
          r.range(0.5, 1.3),
          '#f3ead2',
          ' opacity=".8"',
        );
      const sx = r.range(52, 92),
        sy = r.range(52, 80);
      let rays = '';
      for (let k = 0; k < 24; k++) {
        const a = (k * TAU) / 24,
          q = k % 2 ? 30 : 38;
        rays += line(sx + 19 * cos(a), sy + 19 * sin(a), sx + q * cos(a), sy + q * sin(a));
      }
      out +=
        `<g class="cv-turn">${path(rays, 'none', gold, 1.4)}</g>` +
        circle(sx, sy, 16, gold, ` stroke="${ink}" stroke-width=".8"`);
      for (let k = 1; k < 4; k++)
        out += circle(
          sx,
          sy,
          16 + k * 26,
          'none',
          ` stroke="${wash}" stroke-width=".8" stroke-dasharray="1 5"`,
        );
      const mx = r.range(mid + 60, 270),
        my = r.range(46, 76);
      out += path(`M${N(mx)} ${N(my - 17)}a17 17 0 1 0 0 34a22 22 0 0 1 0-34z`, '#f3ead2');
      const tokens = [];
      for (let i = 0; i < 8; i++) {
        let v = r() < 0.5 ? 1 : 0;
        if (i > 1 && tokens[i - 1] === tokens[i - 2]) v = 1 - tokens[i - 1];
        tokens.push(v);
      }
      tokens.forEach((v, i) => {
        const x = 52 + i * 31,
          y = 142;
        out += `<rect x="${x - 12}" y="${y - 12}" width="24" height="24" rx="5" fill="${CREAM}" stroke="${ink}" stroke-width=".8" opacity=".95"/>`;
        out += v
          ? circle(x, y, 6, gold)
          : path(`M${x + 1} ${y - 7}a7 7 0 1 0 0 14a9 9 0 0 1 0-14z`, ink);
      });
      return out;
    },

    // Inequality chevrons woven into a field, with a small board of signs.
    futoshiki(r, [, wash, ink, gold]) {
      let field = '';
      const dir = r() < 0.5 ? 1 : -1;
      for (let y = 10; y < 180; y += 14)
        for (let x = (y / 14) % 2 ? 0 : 10; x < 330; x += 20) {
          const w = 5 * (r() < 0.86 ? dir : -dir);
          field += `M${x - w} ${y - 5}l${w} 5l${-w} 5`;
        }
      let out = path(field, 'none', wash, 1.3);
      const big = [];
      for (let k = 0; k < 6; k++)
        big.push(`M${104 + k * 5} 46L${48 + k * 5} 90L${104 + k * 5} 134`);
      out += path(big.join(''), 'none', ink, 2.2, ' opacity=".8"');
      const n = 4,
        s = 28,
        gx = 172,
        gy = 34;
      out += `<rect x="${gx - 8}" y="${gy - 8}" width="${n * s + 4 + 8}" height="${n * s + 4 + 8}" rx="6" fill="${CREAM}" stroke="${ink}" stroke-width="1"/>`;
      // A Latin square (each number once per row and column) so the shown numbers and signs agree.
      const order = r.shuffle([1, 2, 3, 4]),
        step = r.pick([1, 3]),
        value = (k) => order[((k % n) * step + floor(k / n)) % n];
      for (let i = 0; i < n * n; i++) {
        const x = gx + (i % n) * s,
          y = gy + floor(i / n) * s;
        out += `<rect x="${x}" y="${y}" width="${s - 8}" height="${s - 8}" rx="3" fill="${r() < 0.5 ? CREAM : wash}" stroke="${ink}" stroke-width=".7"/>`;
        if (r() < 0.25) out += text(x + 10, y + 14.5, value(i), ink, 12);
        if (i % n < n - 1 && r() < 0.35) {
          const w = value(i) < value(i + 1) ? 3 : -3,
            mx = x + s - 4;
          out += path(`M${mx + w} ${y + 6}l${-2 * w} 4l${2 * w} 4`, 'none', gold, 1.8);
        }
        if (floor(i / n) < n - 1 && r() < 0.3) {
          const w = value(i) < value(i + n) ? 3 : -3,
            my = y + s - 4;
          out += path(`M${x + 6} ${my + w}l4 ${-2 * w}l4 ${2 * w}`, 'none', gold, 1.8);
        }
      }
      return out;
    },

    // A dark room of walls, with lamps placed so that their light really reaches each square.
    lightup(r, [, wash, ink, gold], id) {
      const C = 8,
        R = 5,
        s = 24,
        gx = 64,
        gy = 30,
        wall = [],
        lamp = [],
        lit = [];
      for (let i = 0; i < C * R; i++) wall[i] = r() < 0.2;
      const beam = (i, f) => {
        const x = i % C,
          y = floor(i / C);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          for (let k = 1; ; k++) {
            const nx = x + dx * k,
              ny = y + dy * k,
              j = ny * C + nx;
            if (nx < 0 || ny < 0 || nx >= C || ny >= R || wall[j]) break;
            f(j, k, dx, dy);
          }
      };
      for (const i of r.shuffle([...Array(C * R).keys()]))
        if (!wall[i] && !lit[i]) {
          lamp[i] = lit[i] = 1;
          beam(i, (j) => (lit[j] = 1));
        }
      let out = `<radialGradient id="${id}g"><stop offset="0" stop-color="#fff2c4"/><stop offset=".4" stop-color="${gold}" stop-opacity=".7"/><stop offset="1" stop-color="${gold}" stop-opacity="0"/></radialGradient>`;
      out += `<rect x="${gx - 8}" y="${gy - 8}" width="${C * s + 16}" height="${R * s + 16}" rx="8" fill="#2c2a26"/>`;
      let cellsLit = '',
        cellsDark = '',
        walls = '',
        labels = '',
        glow = '',
        beams = '';
      for (let i = 0; i < C * R; i++) {
        const x = gx + (i % C) * s,
          y = gy + floor(i / C) * s,
          box = `M${x + 1} ${y + 1}h${s - 2}v${s - 2}h${2 - s}z`;
        if (wall[i]) {
          walls += box;
          if (r() < 0.6) {
            let k = 0;
            for (const j of [i - C, i + C, i % C ? i - 1 : -1, i % C < C - 1 ? i + 1 : -1])
              if (j >= 0 && j < C * R && lamp[j]) k++;
            labels += text(x + s / 2, y + 16, k, '#f3ead2', 11);
          }
        } else lit[i] ? (cellsLit += box) : (cellsDark += box);
        if (lamp[i]) {
          glow += circle(x + s / 2, y + s / 2, s * 1.05, `url(#${id}g)`);
          beam(
            i,
            (j, k, dx, dy) =>
              k === 1 &&
              (beams += line(
                x + s / 2,
                y + s / 2,
                x + s / 2 + dx * s * 0.9,
                y + s / 2 + dy * s * 0.9,
              )),
          );
        }
      }
      out +=
        path(cellsDark, '#4a463d') +
        path(cellsLit, '#f1d995', '', 1, ' opacity=".92"') +
        `<g class="cv-glow">${path(beams, 'none', '#fff6d8', 3, ' opacity=".55"')}${glow}</g>`;
      for (let i = 0; i < C * R; i++)
        if (lamp[i]) {
          const x = gx + (i % C) * s + s / 2,
            y = gy + floor(i / C) * s + s / 2;
          out +=
            path(`M${x - 4} ${y + 3}h8l-1.4 3h-5.2z`, ink) +
            circle(x, y - 1, 4.4, '#fff8de', ` stroke="${ink}" stroke-width=".9"`);
        }
      return out + path(walls, '#191815') + labels;
    },

    // A campsite at dusk: layered ridges, pines and tents in the clearings.
    tents(r, [, wash, ink, gold]) {
      let out = '';
      const sx = r.range(60, 260),
        sy = r.range(28, 52);
      out += circle(sx, sy, 24, '#fff7dd', ' opacity=".5"') + circle(sx, sy, 13, '#f6e6b5');
      for (let k = 0; k < 14; k++)
        out += circle(r.range(8, 312), r.range(6, 70), r.range(0.4, 1), CREAM, ' opacity=".9"');
      const layers = [
          [96, 12, '#b7c8b4'],
          [118, 10, '#8fa98e'],
          [140, 8, '#5f7f67'],
        ],
        trees = [],
        tents = [];
      layers.forEach(([base, amp, fill], li) => {
        const a = r.range(0, TAU),
          b = r.range(0, TAU),
          pts = [[-4, 184]];
        for (let x = -4; x <= 324; x += 16)
          pts.push([x, base + amp * sin(x / 41 + a) + amp * 0.6 * sin(x / 17 + b)]);
        pts.push([324, 184]);
        out += path(trace(pts, 1), fill);
        if (li)
          for (let k = 0; k < 7 + li * 3; k++) {
            const x = r.range(14, 306),
              y = base + amp * sin(x / 41 + a) + amp * 0.6 * sin(x / 17 + b) + r.range(4, 14);
            (r() < 0.12 * li ? tents : trees).push([x, y, li]);
          }
      });
      trees.sort((p, q) => p[1] - q[1]);
      for (const [x, y, li] of trees) {
        const h = (li === 1 ? 14 : 22) * r.range(0.8, 1.25),
          w = h * 0.42,
          shade = li === 1 ? '#4f6b55' : ink;
        out += path(
          `M${N(x)} ${N(y - h)}l${N(w * 0.6)} ${N(h * 0.42)}h${N(-w * 0.25)}l${N(w * 0.6)} ${N(h * 0.4)}h${N(-w * 0.3)}l${N(w * 0.55)} ${N(h * 0.36)}h${N(-w * 2.4)}l${N(w * 0.55)} ${N(-h * 0.36)}h${N(-w * 0.3)}l${N(w * 0.6)} ${N(-h * 0.4)}h${N(-w * 0.25)}z`,
          shade,
        );
      }
      if (!tents.length) tents.push([r.range(40, 280), 162, 2]);
      for (const [x, y] of tents.slice(0, 3).map(([x, y]) => [min(max(x, 30), 270), y])) {
        out +=
          path(`M${N(x - 13)} ${N(y)}L${N(x)} ${N(y - 16)}L${N(x + 13)} ${N(y)}z`, gold, ink, 0.9) +
          path(`M${N(x)} ${N(y - 16)}L${N(x - 2.5)} ${N(y)}h5z`, ink, '', 1, ' opacity=".7"');
        out += circle(x + 18, y - 1.5, 2.6, gold, ' class="cv-glow"');
      }
      return out;
    },

    // Tanks of different widths, each filled to its own level, with weed and bubbles.
    aquarium(r, [, wash, ink, gold], id) {
      const x0 = 70,
        y0 = 24,
        W = 180,
        H = 136,
        splits = [0];
      for (let x = r.range(40, 70); x < W - 34; x += r.range(38, 64)) splits.push(N(x));
      splits.push(W);
      let out = `<linearGradient id="${id}w" x2="0" y2="1"><stop offset="0" stop-color="#9cc5d4"/><stop offset="1" stop-color="#4f8aa2"/></linearGradient>`;
      out += `<rect x="${x0 - 6}" y="${y0 - 6}" width="${W + 12}" height="${H + 12}" rx="8" fill="${ink}" opacity=".16"/><rect x="${x0}" y="${y0}" width="${W}" height="${H}" fill="#f6fbfd"/><clipPath id="${id}t"><rect x="${x0}" y="${y0}" width="${W}" height="${H}"/></clipPath><g clip-path="url(#${id}t)">`;
      let walls = '',
        weed = '',
        bubbles = '';
      for (let i = 0; i < splits.length - 1; i++) {
        const a = x0 + splits[i],
          b = x0 + splits[i + 1],
          level = y0 + r.range(16, H - 34);
        out += `<rect x="${a}" y="${N(level)}" width="${N(b - a)}" height="${N(y0 + H - level)}" fill="url(#${id}w)"/>`;
        let ruled = '';
        for (let y = level + 9; y < y0 + H - 3; y += 7) ruled += line(a + 3, y, b - 3, y);
        out += path(ruled, 'none', '#d9edf3', 0.6, ' opacity=".5"');
        out += `<g class="cv-drift">${path(wave(a - 8, level, 1.8, 8, floor((b - a) / 8) + 2), 'none', '#f4fbfd', 1.4)}</g>`;
        for (let k = 0; k < r.int(1, 3); k++) {
          const wx = r.range(a + 8, b - 8),
            h = r.range(16, min(46, y0 + H - level - 6));
          weed += `M${N(wx)} ${y0 + H}q${N(r.range(-8, 8))} ${N(-h / 2)} 0 ${N(-h)}`;
        }
        for (let k = 0; k < r.int(2, 4); k++)
          bubbles += circle(
            r.range(a + 6, b - 6),
            r.range(level + 8, y0 + H - 8),
            r.range(1.2, 3),
            'none',
            ' stroke="#f4fbfd" stroke-width=".8"',
          );
        if (i) walls += line(a, y0, a, y0 + H);
      }
      out += `<g class="cv-sway">${path(weed, 'none', '#4f7d5f', 2.2)}</g>${bubbles}</g>`;
      if (r() < 0.7) {
        const fx = r.range(x0 + 30, x0 + W - 30),
          fy = y0 + H - r.range(14, 30),
          f = r() < 0.5 ? 1 : -1;
        out += `<g transform="translate(${N(fx)} ${N(fy)}) scale(${f} 1)"><ellipse rx="8" ry="4.4" fill="${gold}"/>${path('M7 0l7 -5v10z', gold)}${circle(-4, -1, 1, ink)}</g>`;
      }
      return (
        out +
        path(walls, 'none', ink, 3) +
        `<rect x="${x0}" y="${y0}" width="${W}" height="${H}" fill="none" stroke="${ink}" stroke-width="3"/>`
      );
    },

    // A maze of signal lines: a random spanning tree grown from the source, lit as it flows.
    network(r, [, wash, ink, gold]) {
      const C = 7,
        R = 4,
        s = 30,
        gx = 56,
        gy = 30,
        seen = [],
        links = [],
        degree = Array(C * R).fill(0),
        start = r.int(0, C * R - 1),
        stack = [start];
      seen[start] = 1;
      while (stack.length) {
        const i = stack[stack.length - 1],
          next = [i - C, i + C, i % C ? i - 1 : -1, i % C < C - 1 ? i + 1 : -1].filter(
            (j) => j >= 0 && j < C * R && !seen[j],
          );
        if (!next.length) {
          stack.pop();
          continue;
        }
        const j = r.pick(next);
        seen[j] = 1;
        links.push([i, j]);
        degree[i]++;
        degree[j]++;
        stack.push(j);
      }
      const at = (i) => [gx + (i % C) * s + s / 2, gy + floor(i / C) * s + s / 2];
      let out = `<rect x="${gx - 8}" y="${gy - 8}" width="${C * s + 16}" height="${R * s + 16}" rx="10" fill="${ink}"/>`;
      let tiles = '';
      for (let i = 0; i < C * R; i++) {
        const x = gx + (i % C) * s,
          y = gy + floor(i / C) * s;
        tiles += `M${x + 1.5} ${y + 1.5}h${s - 3}v${s - 3}h${3 - s}z`;
      }
      out += path(tiles, '#365d4d');
      const d = links.map(([i, j]) => line(...at(i), ...at(j))).join('');
      out +=
        path(d, 'none', gold, 7, ' opacity=".25"') +
        path(d, 'none', '#e4c891', 3) +
        path(d, 'none', '#fff4d6', 1, ' class="cv-flow" stroke-dasharray="2 7"');
      for (let i = 0; i < C * R; i++) {
        const [x, y] = at(i);
        if (i === start)
          out +=
            circle(x, y, 8, gold, ` stroke="#fff4d6" stroke-width="1.5"`) +
            circle(x, y, 3, '#fff4d6');
        else if (degree[i] === 1)
          out += circle(x, y, 5, '#d6e3d5', ` stroke="${gold}" stroke-width="1.6"`);
        else out += circle(x, y, 2.2, '#d6e3d5');
      }
      return out;
    },

    // A numbered trail walked across a contour map: a Hamiltonian path, reshaped by backbites.
    trail(r, [, wash, ink, gold]) {
      let out = '';
      const peaks = [
        [r.range(40, 140), r.range(40, 140)],
        [r.range(180, 290), r.range(40, 140)],
      ];
      for (const [px, py] of peaks)
        for (let k = 1; k <= 5; k++)
          out += path(
            trace(blob(r, px, py, k * 15, 0.12, 30), 1),
            'none',
            ink,
            0.6,
            ` opacity="${N(0.12 + k * 0.04)}"`,
          );
      const C = 6,
        R = 4,
        s = 34,
        gx = 70,
        gy = 30;
      // Start from a boustrophedon and apply backbite moves to make an irregular path.
      let p = [];
      for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) p.push([y % 2 ? C - 1 - x : x, y]);
      for (let step = 0; step < 220; step++) {
        if (r() < 0.5) p.reverse();
        const [hx, hy] = p[0],
          [dx, dy] = r.pick([
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]),
          nx = hx + dx,
          ny = hy + dy;
        if (nx < 0 || ny < 0 || nx >= C || ny >= R) continue;
        const k = p.findIndex(([x, y]) => x === nx && y === ny);
        if (k > 1) p = p.slice(0, k).reverse().concat(p.slice(k));
      }
      const pts = p.map(([x, y]) => [gx + x * s + s / 2, gy + y * s + s / 2]);
      out += path(trace(pts), 'none', wash, 12, ' stroke-linejoin="round" opacity=".85"');
      out += path(trace(pts), 'none', ink, 2.4, ' class="cv-flow" stroke-dasharray="0 6"');
      const marks = [0, floor(pts.length / 3), floor((2 * pts.length) / 3), pts.length - 1];
      marks.forEach((k, i) => {
        const [x, y] = pts[k];
        out +=
          circle(x, y, 9, i === 3 ? gold : CREAM, ` stroke="${ink}" stroke-width="1.2"`) +
          text(x, y + 3.8, k + 1, ink, 10);
      });
      const [fx, fy] = pts[pts.length - 1];
      out += path(`M${N(fx + 6)} ${N(fy - 8)}v-16l11 4l-11 4`, gold, ink, 0.9);
      return out;
    },
  };

  // The shared plate: ground, a soft light, an engraved grain, an inner border and a serial.
  function cover(type, seed) {
    const family = families[type],
      meta = root.AlibiUI?.data?.[type];
    if (!family || !meta) return '';
    const key = `${type}:${seed}`,
      r = seeded(key),
      col = PAL[meta.color] || PAL.green,
      id = `cv${type.slice(0, 3)}${r.id}`,
      [bg, wash, ink] = col,
      lx = N(r.range(40, 280)),
      ly = N(r.range(20, 70));
    let grain = '';
    for (let k = -180; k < 320; k += 9) grain += `M${k} 0l180 180`;
    const body = family(r, col, id);
    const serial = String(parseInt(r.id, 36) % 10000).padStart(4, '0');
    return (
      `<svg viewBox="0 0 320 180" aria-hidden="true" focusable="false" class="puzzle-art cv cv-in cv-${type}">` +
      `<defs><radialGradient id="${id}a" cx="${N(lx / 320)}" cy="${N(ly / 180)}" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="${id}v" r=".75"><stop offset=".62" stop-color="${ink}" stop-opacity="0"/><stop offset="1" stop-color="${ink}" stop-opacity=".2"/></radialGradient></defs>` +
      `<rect width="320" height="180" fill="${bg}"/><rect width="320" height="180" fill="url(#${id}a)"/>` +
      path(grain, 'none', wash, 0.5, ' opacity=".5"') +
      `<g class="cv-art" stroke-linecap="round" stroke-linejoin="round">${body}</g>` +
      `<rect width="320" height="180" fill="url(#${id}v)"/>` +
      `<rect x="6.5" y="6.5" width="307" height="167" rx="4" fill="none" stroke="${ink}" stroke-opacity=".28"/>` +
      text(296, 166, `№ ${serial}`, ink, 7, ' opacity=".55" letter-spacing=".6"') +
      '</svg>'
    );
  }

  // Motion that answers a hand: still until the card is hovered or focused, and never with
  // reduced motion (the device setting or Alibi's own).
  // Turning groups are drawn symmetric about their centre, so with fill-box the centre of their
  // own box is the pivot.
  const STYLE = `.cv-in{animation:cv-in .45s ease-out both}.cv-art>*{transition:transform .6s cubic-bezier(.2,.7,.2,1)}
.cv-turn,.cv-glow,.cv-drift,.cv-sway,.cv-flow{animation:12s linear infinite paused;transform-box:fill-box}
.cv-turn{animation-name:cv-turn;animation-duration:40s;transform-origin:50% 50%}.cv-glow{animation:cv-glow 3.2s ease-in-out infinite alternate paused}
.cv-drift{animation:cv-drift 4s ease-in-out infinite alternate paused}.cv-sway{animation:cv-sway 3.4s ease-in-out infinite alternate paused;transform-origin:50% 100%}
.cv-flow{animation:cv-flow 1.6s linear infinite paused}
:is(.card-open,.club-category,.book-card):is(:hover,:focus-visible) .cv :is(.cv-turn,.cv-glow,.cv-drift,.cv-sway,.cv-flow){animation-play-state:running}
:is(.card-open,.club-category):is(:hover,:focus-visible) .cv-art{transform:translateY(-1.5px)}
@keyframes cv-in{from{opacity:0}}@keyframes cv-turn{to{transform:rotate(1turn)}}@keyframes cv-glow{to{opacity:.55}}
@keyframes cv-drift{to{transform:translateX(6px)}}@keyframes cv-sway{to{transform:skewX(6deg)}}@keyframes cv-flow{to{stroke-dashoffset:-18}}
@media (prefers-reduced-motion:reduce){.cv *,.cv{animation:none!important;transition:none!important}}
html[data-reduced='true'] .cv,html[data-reduced='true'] .cv *{animation:none!important;transition:none!important}`;

  // Upgrade drawings already on the page, keep run previews, and draw new ones from here on.
  function install(doc) {
    if (!doc || doc.getElementById('alibi-covers')) return;
    const style = doc.createElement('style');
    style.id = 'alibi-covers';
    style.textContent = STYLE;
    doc.head.append(style);
    for (const svg of doc.querySelectorAll('svg.puzzle-art[data-cover*="|"]')) {
      const [type, seed] = svg.dataset.cover.split('|'),
        next = cover(type, seed);
      if (next) svg.outerHTML = next;
    }
  }

  root.AlibiCovers = Object.assign((type, seed) => cover(type, String(seed)), {
    families: Object.keys(families),
    seeded,
  });
  if (root.document) install(root.document);
})(globalThis);
