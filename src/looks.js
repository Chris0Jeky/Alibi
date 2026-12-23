/* The look of the puzzle screens: Lamplit, Case desk or Open book. An optional chunk, loaded when a
puzzle opens; without it the pages keep their ordinary colours. It holds styles and one choice. It
never sees a puzzle or a save. The choice stays in this browser, under a key of its own. */
(function (G) {
  'use strict';
  if (G.AlibiLooks) return;
  const doc = document,
    root = doc.documentElement,
    KEY = 'alibi:look:v1',
    NAMES = { lamp: 'Lamplit', desk: 'Case desk', book: 'Open book' },
    read = (key) => {
      try {
        return G.localStorage.getItem(key);
      } catch {}
    },
    show = (name) => {
      root.dataset.look = Object.hasOwn(NAMES, name) ? name : 'lamp';
      doc
        .querySelectorAll('[data-look-name]')
        .forEach((el) =>
          el.setAttribute('aria-pressed', el.dataset.lookName === root.dataset.look),
        );
    };
  G.AlibiLooks = () =>
    `<div class="looks" role="group" aria-label="Look">${Object.entries(NAMES)
      .map(
        ([name, label]) =>
          `<button id="look-${name}" data-look-name="${name}" aria-pressed="${name === root.dataset.look}"><i></i>${label}</button>`,
      )
      .join('')}</div>`;
  doc.addEventListener('click', (e) => {
    const name = e.target.closest?.('[data-look-name]')?.dataset.lookName;
    if (!name) return;
    show(name);
    try {
      G.localStorage.setItem(KEY, name);
    } catch {}
  });
  // Another tab may have chosen since.
  G.addEventListener('storage', (e) => {
    if (e.key === KEY) show(e.newValue);
  });
  const style = doc.createElement('style');
  style.textContent = 'LOOKS_CSS';
  doc.head.append(style);
  // Daylight is a setting of the table; the other pages follow it from the first one opened.
  root.classList.toggle('tb-daylight', /"day":true/.test(read('alibi:table:v1')));
  show(read(KEY));
  // A slow file can arrive after its page: add the choice there.
  doc.querySelector('.play-secondary')?.insertAdjacentHTML('afterbegin', G.AlibiLooks());
  // Once seen, the looks also open offline: they join this release's shell cache.
  const cfg = G.ALIBI_CONFIG,
    shell = 'alibi-shell-' + cfg.build;
  G.navigator.serviceWorker?.ready
    .then(() => G.caches.has(shell))
    .then((has) => has && G.caches.open(shell))
    .then((cache) => cache && cache.add(cfg.looks))
    .catch(() => {});
})(globalThis);
