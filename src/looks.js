/* The look of every page: Lamplit, Case desk or Open book. A precached chunk, loaded before the first
page is drawn; without it the pages keep their ordinary colours. It holds styles and one choice. It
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
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', { desk: '#10191d', book: '#efe3c8' }[name] || '#081520');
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
    if (e.key === KEY) show(read(KEY));
  });
  const style = doc.createElement('style');
  style.textContent = 'LOOKS_CSS';
  doc.head.append(style);
  // Daylight is a setting of the table; the other pages follow it.
  root.classList.toggle('tb-daylight', /"day":true/.test(read('alibi:table:v1')));
  show(read(KEY));
  // A slow file can arrive after its page: add the choice there.
  doc.querySelector('.play-secondary')?.insertAdjacentHTML('afterbegin', G.AlibiLooks());
})(globalThis);
