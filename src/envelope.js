/* A sealed case: a puzzle one person sends to another. An optional chunk loaded for two jobs:
'open' greets a puzzle that arrived through a link ending in ?sealed, and 'solved' offers to send the
one just solved. The table (src/table.js) shows scenes; any other puzzle hands over `paper`, which
draws its board as it first lies. The link names the puzzle and nothing else; it is made here, and
leaves the device only when the player shares or copies it. */
(function (G) {
  'use strict';
  if (G.AlibiEnvelope) return;
  const doc = document,
    icon = G.AlibiUI.icon,
    SEALED = /\?sealed$/,
    EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    PARTS = '.board-scroll, .logic-table, .witness-rule, .statement-list',
    box = (cls, inner = '') => `<div class="ev-box ${cls}">${inner}</div>`,
    wax = '<span class="ev-wax"><b>a:</b></span>';

  // The plan or board as a sheet of paper lying exactly where the page shows it.
  function sheet(paper) {
    const el = doc.createElement('div');
    let from, height;
    if (paper) {
      // The same parts as on the page, cut to the shape of a page when they are tall.
      el.innerHTML = paper();
      el.replaceChildren(...el.querySelectorAll(PARTS));
      const live = [...doc.querySelectorAll(PARTS)];
      from = live[0].getBoundingClientRect();
      height = Math.min(live.at(-1).getBoundingClientRect().bottom - from.top, from.width * 1.2);
    } else {
      from = doc.querySelector('.tb-sheet').getBoundingClientRect();
      height = from.height;
      const live = doc.querySelector('.tb-plan'),
        plan = live.getBoundingClientRect(),
        copy = live.cloneNode(true);
      copy.querySelectorAll('.tb-tone, #tb-may, pattern').forEach((x) => x.remove());
      copy.style.cssText = `position:absolute;inset:auto;left:${plan.left - from.left}px;top:${plan.top - from.top}px;width:${plan.width}px;height:${plan.height}px`;
      el.append(copy);
    }
    el.className = 'ev-sheet';
    el.inert = true;
    el.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${height}px`;
    return el;
  }

  // Only the official puzzles, and only on the primary address, where a friend can open them.
  const sendable = (p) =>
    G.ALIBI_VOICES?.origin === G.location.origin &&
    G.ALIBI_CATALOG.puzzles.some((q) => q.id === p.id && q.revision === p.revision);
  function offer(puzzle, paper) {
    const next = doc.querySelector('#tb-next, .play-end [data-action=review-record]');
    if (!next || doc.getElementById('ev-send') || !sendable(puzzle)) return;
    next.insertAdjacentHTML(
      'afterend',
      `<button class="ev-send-on${paper ? ' btn secondary' : ''}" id="ev-send"><i></i>Send to a friend</button>`,
    );
    doc.getElementById('ev-send').addEventListener('click', () => {
      const back = () => doc.getElementById('ev-send')?.focus({ preventScroll: true });
      envelope('send', puzzle, back, paper);
    });
  }

  function envelope(job, puzzle, done, paper) {
    if (job === 'solved') return offer(puzzle, paper);
    // The player may have gone elsewhere while this chunk was on its way.
    if (
      !doc.querySelector(paper ? PARTS : '.tb-sheet') ||
      (job === 'open' && !SEALED.test(G.location.hash))
    )
      return done();
    const opening = job === 'open',
      arrived = G.location.hash,
      // Set by the table, or by the app for the ordinary page.
      calm = doc.documentElement.classList.contains('tb-plain'),
      type = puzzle.type,
      noun = /scene|dossier|witness/.test(type) ? 'case' : 'puzzle',
      // The header above the board already gives the level and, beside it, the size.
      level = doc.querySelector('#main .difficulty'),
      about = `${level.textContent.split(' · ')[0]} ${
        type === 'scene'
          ? `crime scene. ${puzzle.people.length} people, ${puzzle.clues.length} clues`
          : `${G.AlibiUI.data[type].title.toLowerCase()}. ${level.nextSibling.textContent}`
      }.`,
      link = `${G.location.origin}/case/#/play/${puzzle.id}@${puzzle.revision}?sealed`,
      text = `I sealed a ${noun} for you: “${puzzle.title}”. ${about}`,
      share = !!G.navigator.share,
      el = doc.createElement('dialog');
    el.className = `ev ev-${job}${paper ? ' ev-page' : ''}`;
    el.setAttribute('aria-labelledby', 'ev-title');
    if (opening) el.tabIndex = -1;
    el.innerHTML = `<div class="ev-dark"></div><div class="ev-stage" aria-hidden="true">${box('ev-back')}${box('ev-pocket', '<i></i><i></i><i></i>')}${box('ev-flap', '<i></i><i></i>')}${box('ev-seal', wax + wax)}</div><div class="ev-words"><small>${opening ? `A sealed ${noun}, for you` : 'Sealed and ready'}</small><h2 id="ev-title"></h2><p></p>${
      opening
        ? '<button class="ev-go" id="ev-break">Break the seal</button>'
        : `<div class="ev-row"><button class="ev-go" id="ev-${share ? 'share' : 'copy'}" autofocus>${share ? 'Send it' : 'Copy the link'}</button>${share ? '<button id="ev-copy">Copy the link</button>' : ''}</div><p class="ev-fine" id="ev-said" role="status">The link holds only the puzzle. Your moves and your time stay here.</p>`
    }</div>${opening ? '' : `<button class="ev-close" id="ev-close" aria-label="Close">${icon('close')}</button>`}`;
    doc.body.append(el);
    const $ = (q) => el.querySelector(q),
      stage = $('.ev-stage'),
      page = sheet(paper),
      // Where the paper lies when it is inside: small, and square to the envelope.
      inside = () => {
        const e = $('.ev-back').getBoundingClientRect(),
          p = page.getBoundingClientRect();
        return [
          e.left + e.width / 2 - (p.left + p.width / 2),
          e.top + e.height / 2 - (p.top + p.height / 2),
          (e.height * 0.84) / p.height,
        ];
      },
      running = [];
    $('h2').textContent = puzzle.title;
    $('.ev-words p').textContent = about;
    let over = false,
      opened = false;
    const move = (target, frames, duration, delay = 0, easing = EASE) => {
      const a = target.animate(frames, { duration, delay, easing, fill: 'both' });
      running.push(a);
      return a.finished.catch(() => {});
    };
    function leave() {
      if (over) return;
      over = true;
      G.removeEventListener('hashchange', leave);
      running.forEach((a) => a.cancel());
      el.close();
      el.remove();
      // Opened once: a reload, or coming back, finds the plan and not the envelope.
      if (opening && G.location.hash === arrived)
        G.history.replaceState(null, '', G.location.hash.slice(0, -7));
      done();
    }
    G.addEventListener('hashchange', leave);
    // A browser may close a dialog without asking.
    el.addEventListener('close', leave);
    el.showModal();
    // The envelope itself takes the first focus, so Enter breaks the seal and no ring is drawn.
    if (opening) el.focus();
    stage.children[0].after(page);
    const [x, y, s] = inside(),
      at = (dy, size = s) => `translate(${x}px, ${y + dy}px) scale(${size})`,
      flap = $('.ev-flap'),
      high = $('.ev-back').offsetHeight,
      seal = $('.ev-seal');

    async function open() {
      if (opened) return leave();
      opened = true;
      if (calm) return leave();
      el.classList.add('ev-broken');
      const [left, right] = seal.children;
      move($('.ev-words'), { opacity: [1, 0] }, 180);
      move(left, [{}, { transform: 'translate(-26px, 74px) rotate(-38deg)', opacity: 0 }], 520, 90);
      move(right, [{}, { transform: 'translate(30px, 88px) rotate(46deg)', opacity: 0 }], 560, 90);
      // Past upright the flap shows its lining and lies behind the paper.
      move(
        flap,
        [
          { transform: 'rotateX(0)', zIndex: 4 },
          { transform: 'rotateX(90deg)', zIndex: 4, offset: 0.5 },
          { transform: 'rotateX(90deg)', zIndex: 1, offset: 0.5 },
          { transform: 'rotateX(180deg)', zIndex: 1 },
        ],
        520,
        230,
        'ease-in-out',
      );
      move(flap.lastChild, { opacity: [0, 0, 1, 1], offset: [0, 0.5, 0.5, 1] }, 520, 230);
      await move(page, { transform: [at(0), at(-high * 0.62)] }, 460, 640);
      if (over) return;
      el.querySelectorAll('.ev-box:not(.ev-seal)').forEach((b) =>
        move(b, { translate: ['0 0', '0 70vh'], opacity: [1, 1, 0] }, 620, 0, 'ease-in'),
      );
      move($('.ev-dark'), { opacity: [1, 0] }, 700);
      move(stage, { rotate: ['-2deg', '0deg'] }, 720, 40);
      await move(page, { transform: [at(-high * 0.62), 'none'] }, 720, 40);
      if (over) return;
      doc
        .querySelectorAll(
          '.tb-head, .tb-slip, .tb-tray, .tb-dock, .tb-evidence, .play-head, .controls, .main-tools, .evidence-column',
        )
        .forEach((part, i) =>
          part.animate(
            { opacity: [0, 1], translate: ['0 10px', '0 0'] },
            { duration: 380, delay: i * 60, easing: EASE, fill: 'backwards' },
          ),
        );
      leave();
    }

    function close() {
      // Leaving for another page does not wait for this, so a hidden tab cannot hold it open.
      if (calm) leave();
      else move(el, { opacity: [1, 0] }, 180).then(leave);
    }

    if (opening) {
      page.style.transform = at(0);
      if (!calm) {
        move(
          stage,
          [{ transform: 'translateY(-34px) scale(1.08) rotate(-5deg)', opacity: 0 }, {}],
          620,
        );
        move($('.ev-words'), { opacity: [0, 1] }, 420, 380);
      }
      stage.addEventListener('click', open);
      $('#ev-break').addEventListener('click', open);
    } else {
      page.style.transform = at(0);
      if (!calm) {
        move($('.ev-words'), { opacity: [0, 1] }, 360, 380);
        // The plan lifts off the table and goes in; the flap comes down; the wax is pressed.
        move(
          $('.ev-back').parentNode.querySelector('.ev-pocket'),
          { translate: ['0 60vh', '0 0'] },
          480,
        );
        move($('.ev-back'), { translate: ['0 60vh', '0 0'] }, 480);
        move(page, { transform: ['none', at(-high * 0.62), at(0)], offset: [0, 0.62, 1] }, 1000);
        move(
          flap,
          [
            { transform: 'rotateX(180deg)', translate: '0 60vh', zIndex: 1, offset: 0 },
            { transform: 'rotateX(180deg)', translate: '0 0', zIndex: 1, offset: 0.36 },
            { transform: 'rotateX(180deg)', translate: '0 0', zIndex: 1, offset: 0.74 },
            { transform: 'rotateX(90deg)', translate: '0 0', zIndex: 1, offset: 0.87 },
            { transform: 'rotateX(90deg)', translate: '0 0', zIndex: 4, offset: 0.87 },
            { transform: 'rotateX(0)', translate: '0 0', zIndex: 4, offset: 1 },
          ],
          1340,
          0,
          'linear',
        );
        move(
          flap.lastChild,
          { opacity: [1, 1, 0, 0], offset: [0, 0.87, 0.87, 1] },
          1340,
          0,
          'linear',
        );
        move(
          seal,
          [
            { transform: 'scale(2.4) rotate(-14deg)', opacity: 0 },
            { transform: 'scale(0.9)', opacity: 1, offset: 0.7 },
            { transform: 'none', opacity: 1 },
          ],
          360,
          1330,
          'ease-in',
        );
        move(stage, { transform: ['none', 'translateY(5px) scale(0.985)', 'none'] }, 260, 1580);
      }
      const said = (words) => ($('#ev-said').textContent = words);
      $('#ev-share')?.addEventListener('click', () =>
        G.navigator.share({ title: puzzle.title, text, url: link }).catch((e) => {
          // Closing the share panel is an answer, not a failure.
          if (e.name !== 'AbortError') said('Sharing did not open. Copy the link instead.');
        }),
      );
      $('#ev-copy').addEventListener('click', async (e) => {
        try {
          await G.navigator.clipboard.writeText(`${text} ${link}`);
          e.target.textContent = 'Copied';
          said('Copied. Paste it to a friend.');
        } catch {
          // No clipboard here: show the link to copy by hand.
          said(link);
          G.getSelection().selectAllChildren($('#ev-said'));
        }
      });
      $('#ev-close').addEventListener('click', close);
      el.addEventListener('click', (e) => {
        if (e.target === el || e.target.closest('.ev-dark')) close();
      });
    }
    // Keys belong to the envelope while it is up, not to the board or the app under it.
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.target === el && (e.key === 'Enter' || e.key === ' ') && !e.repeat) open();
    });
    el.addEventListener('cancel', (e) => {
      e.preventDefault();
      opening ? open() : close();
    });
  }

  const style = doc.createElement('style');
  style.textContent = 'ENVELOPE_CSS';
  doc.head.append(style);
  G.AlibiEnvelope = envelope;
})(globalThis);
