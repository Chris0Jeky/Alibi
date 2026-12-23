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

  // The board rises and settles once, square by square: along the trail, out from the signal's source,
  // or down from the first corner.
  function bow(p) {
    const cells = [...doc.querySelectorAll('#app .board-scroll [data-cell]')],
      n = p.size,
      from = p.type === 'network' ? p.source : 0,
      steps = cells.map((el) => {
        const i = Number(el.dataset.cell);
        return p.type === 'trail'
          ? parseInt(el.textContent, 10) || 0
          : Math.abs(Math.floor(i / n) - Math.floor(from / n)) + Math.abs((i % n) - (from % n));
      }),
      pace = 620 / Math.max(1, ...steps);
    cells.forEach((el, k) =>
      el.animate([{}, { translate: '0 -5px', scale: 1.07, filter: 'brightness(1.12)' }, {}], {
        duration: 420,
        delay: steps[k] * pace,
        easing: 'ease-in-out',
      }),
    );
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
    // The way on says where it goes. A rating changes which puzzle comes next, and so the name.
    // The app may rename the button's last child, which then drops the name.
    const name = doc.createElement('small'),
      ahead = () => {
        const n = next && next();
        name.textContent = n ? `${n.title} · ${n.difficulty}` : '';
        return n;
      };
    if (ahead()) {
      const way = panel.querySelector('[data-action=next]'),
        go = doc.createElement('span');
      go.append(way.lastChild, name);
      way.append(go);
    }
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
        column = side.left >= page.right && side.width >= 240,
        // A phone on its side has no room under the board, even where the page is one column.
        short = G.innerHeight < 500 && G.innerWidth > G.innerHeight;
      d.classList.toggle('fin-side', column || short);
      d.style.cssText = column
        ? `left:${side.left}px;width:${side.width}px`
        : short
          ? 'left:auto;right:8px;width:min(230px,42vw)'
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
