/* The ending of a puzzle: an optional chunk, loaded when a puzzle opens. The app has already said that
the puzzle is solved, in its own dialog; this lays that dialog beside the finished board instead of over
it, stamps it, and lets the board take a bow. Without this file the plain dialog stays. The crime scene
table (src/table.js) has its own. It reads the puzzle and changes neither a rule nor a save. */
(function (G) {
  'use strict';
  if (G.AlibiEnding) return;
  const doc = document,
    root = doc.documentElement,
    LINES = {
      sudoku: 'Every number has its place.',
      nonogram: 'The picture is complete.',
      binary: 'Every line is in balance.',
      futoshiki: 'Every sign holds true.',
      lightup: 'Every corner is lit.',
      tents: 'Every tent has its tree.',
      aquarium: 'The water is level.',
      network: 'The signal reaches every tile.',
      trail: 'One path, first number to last.',
      bridges: 'Every island is connected.',
    };

  // The board takes one bow, in the way of its own kind: the numbers one after another, the signal out
  // along its wires, the light out from the lanterns, the water from the bottom up, the picture from
  // its middle, a tent and then the next, the bridges from island to island.
  function bow(p) {
    const cells = [...doc.querySelectorAll('#app .board-scroll [data-cell]')],
      n = p.size,
      at = (el) => Number(el.dataset.cell),
      far = (a, b) => Math.abs(Math.floor(a / n) - Math.floor(b / n)) + Math.abs((a % n) - (b % n)),
      has = (q) => cells.filter((el) => el.matches(q)),
      nearest = (from) => (el) => Math.min(...from.map((one) => far(at(el), at(one)))),
      // Each part, one after another, within the same short time.
      play = (list, order, frames, own) => {
        const steps = list.map(order),
          pace = 620 / Math.max(1, ...steps);
        list.forEach((el, k) =>
          el.animate(frames, {
            duration: 420,
            delay: steps[k] * pace,
            easing: 'ease-in-out',
            ...own,
          }),
        );
      },
      drawn = (list) => list.map((el) => el.firstElementChild).filter(Boolean),
      cell = (order) => (el) => order(el.closest('[data-cell]')),
      row = (el) => Math.floor(at(el) / n),
      corner = (el) => row(el) + (at(el) % n),
      number = (el) => parseInt(el.textContent, 10) || 0,
      rise = [{}, { translate: '0 -5px', scale: 1.07, filter: 'brightness(1.12)' }, {}],
      glow = [{}, { filter: 'brightness(1.45) drop-shadow(0 0 7px #ffc95e)' }, {}],
      turn = (by) => [{}, { rotate: by, scale: 1.25 }, {}];
    if (p.type === 'network') {
      // Out along the wires, tile by tile, and not across the walls between them.
      const reach = new Map([[p.source, 0]]),
        wires = new Map(cells.map((el) => [at(el), [...el.querySelectorAll('.pipe')]]));
      for (const [i, step] of reach)
        for (const wire of wires.get(i)) {
          const [x, y] = wire.getAttribute('d').split('L')[1].split(' ').map(Number),
            next = i + (x > 99) - (x < 0) + n * ((y > 99) - (y < 0));
          if (!reach.has(next)) reach.set(next, step + 1);
        }
      play(
        drawn(cells),
        cell((el) => reach.get(at(el)) ?? 0),
        glow,
      );
    } else if (p.type === 'lightup') {
      const lamps = has('.lantern');
      play(has('.lit'), nearest(lamps), [{}, { filter: 'brightness(1.16)' }, {}]);
      play(drawn(lamps), () => 0, [{}, { scale: 1.3 }, {}]);
    } else if (p.type === 'aquarium')
      play(
        has('.wet'),
        (el) => n - row(el) + (at(el) % n) / n,
        [{}, { translate: '0 -4px', filter: 'brightness(1.1)' }, { translate: '0 2px' }, {}],
        { duration: 640 },
      );
    else if (p.type === 'nonogram') {
      const mid = (n - 1) / 2;
      play(has('.filled'), (el) => Math.hypot(row(el) - mid, (at(el) % n) - mid), [
        {},
        { scale: 0.55 },
        { scale: 1.1 },
        {},
      ]);
    } else if (p.type === 'tents') {
      play(drawn(has('.tent')), cell(corner), [{}, { scale: 1.3, ...glow[1] }, {}], {
        duration: 600,
      });
      play(
        drawn(has('.tent-tree')),
        cell(corner),
        [{}, { rotate: '7deg' }, { rotate: '-5deg' }, {}],
        {
          duration: 700,
        },
      );
    } else if (p.type === 'binary') {
      play(drawn(has('.sun-cell')), cell(corner), turn('90deg'));
      play(drawn(has('.moon-cell')), cell(corner), turn('-28deg'));
    } else if (p.type === 'bridges') {
      const lines = [...doc.querySelectorAll('#app .bridge-lines line')];
      play(
        lines,
        // A pair lies a little to both sides of its islands.
        (el) => Math.round((el.x1.baseVal.value + el.y1.baseVal.value) / 100) - 1,
        // Longer than any bridge on a screen: the dash slides in from the first island.
        [
          { strokeDasharray: 700, strokeDashoffset: 700 },
          { strokeDasharray: 700, strokeDashoffset: 0 },
        ],
        { duration: 700, fill: 'backwards' },
      );
      play(cells, corner, rise);
    } else play(cells, /^(trail|sudoku|futoshiki)$/.test(p.type) ? number : corner, rise);
  }

  G.AlibiEnding = (p, who, next) => {
    const d = doc.getElementById('dialog'),
      board = doc.querySelector('#app .board-wrap');
    if (!board || !d.open) return;
    const panel = doc.createElement('div'),
      stamp = doc.createElement('div'),
      extra = doc.createElement('div'),
      title = d.querySelector('h2'),
      $ = (q) => doc.querySelector('#app ' + q);
    panel.className = 'fin';
    panel.append(...d.childNodes);
    stamp.className = 'fin-stamp';
    stamp.ariaHidden = 'true';
    // A chapter does not close its case.
    stamp.textContent = title.textContent === 'Case closed.' ? 'Case closed' : 'Solved';
    d.append(panel, stamp);
    // The answer in large letters. A case keeps its reasons under it.
    const line = doc.createElement('p');
    line.className = 'fin-line';
    line.textContent = who ? `It was ${who}.` : LINES[p.type];
    title.after(line);
    if (!who) panel.querySelector('.fin-line ~ p').remove();
    // The way on says where it goes, in a line the stylesheet writes under its label: the app may
    // rename that label. A rating changes which puzzle comes next, and so the line.
    const way = panel.querySelector('[data-action=next]'),
      go = doc.createElement('span'),
      ahead = () => {
        const n = next && next();
        if (n) go.dataset.next = `${n.title} · ${n.difficulty}`;
        else delete go.dataset.next;
      };
    go.append(way.lastChild);
    way.append(go);
    ahead();
    extra.className = 'fin-extra';
    // On a short screen the way on comes first.
    panel.querySelector(G.innerHeight < 500 ? '.dialog-actions' : '.success-facts').after(extra);

    // The rating and the envelope are drawn on the page behind, some of it later. While the ending is
    // up they are here, and afterwards back where they were.
    const HOMES = [
        ['#vo-rate', '.play-end p', extra],
        [
          '#ev-send',
          '.play-end [data-action=review-record]',
          panel.querySelector('.dialog-actions'),
        ],
      ],
      adopt = () => {
        // Another dialog has taken its place.
        if (!panel.isConnected) return leave();
        ahead();
        for (const [q, , home] of HOMES) {
          const el = $(q);
          if (!el) continue;
          home.querySelector(q)?.remove();
          home.append(el);
        }
      },
      watch = new MutationObserver(adopt);

    // Beside the board where there is room for both, and under it where there is not.
    function place() {
      const page = $('.board-wrap').getBoundingClientRect(),
        side = $('.evidence-column').getBoundingClientRect(),
        // The evidence may be under the board. Then the ending takes the room beside the board.
        column = side.left >= page.right && side.width >= 240,
        left = column ? side.left : page.right + 12,
        width = column ? side.width : Math.min(320, G.innerWidth - left - 8),
        // A phone on its side has no room under the board, even where the page is one column.
        short = G.innerHeight < 500 && G.innerWidth > G.innerHeight;
      d.classList.toggle('fin-side', short || width >= 240);
      d.style.cssText =
        short && !column
          ? 'left:auto;right:8px;width:min(230px,42vw)'
          : width >= 240
            ? `left:${left}px;width:${width}px`
            : '';
      // What is finished belongs in the light: the middle of the board, and as far as its corners.
      d.style.setProperty('--x', `${page.left + page.width / 2}px`);
      d.style.setProperty(
        '--y',
        `${page.top + Math.min(page.height, G.innerHeight - Math.max(0, page.top)) / 2}px`,
      );
      d.style.setProperty('--r', `${Math.min(Math.hypot(page.width, page.height) / 2, 620)}px`);
    }
    // A close event can come late, from the hint that opened this; the dialog is open again by then.
    const closed = () => d.open || leave();
    function leave() {
      watch.disconnect();
      G.removeEventListener('resize', place);
      d.removeEventListener('close', closed);
      d.style.cssText = '';
      // Nothing stays behind in a closed dialog, or the next page would think it has them.
      for (const [q, before] of HOMES) {
        const el = panel.querySelector(q),
          home = $(before);
        if (el && home && !$(q)) home.after(el);
        else el?.remove();
      }
    }
    // The page is drawn once more after this; then it can be moved and measured.
    G.requestAnimationFrame(() => {
      if (!d.open || !panel.isConnected || !$('.board-wrap')) return;
      const top = $('.board-wrap').getBoundingClientRect().top;
      G.scrollTo({ top: G.scrollY + top - (G.innerWidth > 1000 ? 60 : 14), behavior: 'instant' });
      place();
      G.addEventListener('resize', place);
      d.addEventListener('close', closed);
      watch.observe(doc.getElementById('app'), { childList: true, subtree: true });
      watch.observe(d, { childList: true });
      // The rating says so here once it is kept.
      watch.observe(extra, { childList: true, subtree: true });
      adopt();
      if (
        root.dataset.reduced !== 'true' &&
        !doc.body.classList.contains('club-zen') &&
        !G.matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        bow(p);
    });
    title.focus({ preventScroll: true });
  };

  const style = doc.createElement('style');
  style.textContent = 'ENDING_CSS';
  doc.head.append(style);
  // Once seen, the ending also plays offline: it joins this release's shell cache.
  const cfg = G.ALIBI_CONFIG,
    shell = 'alibi-shell-' + cfg.build;
  G.navigator.serviceWorker?.ready
    .then(() => G.caches.has(shell))
    .then((has) => has && G.caches.open(shell))
    .then((cache) => cache && cache.add(cfg.ending))
    .catch(() => {});
})(globalThis);
