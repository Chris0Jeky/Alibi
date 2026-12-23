/* The lamplit table: the play screen for crime scenes. An optional chunk, loaded when a scene
opens; without it app.js keeps its ordinary play screen. It draws the board and turns taps, drags
and keys into the same reducer actions. Rules, saves, undo, hints and pauses stay in app.js.
Colours, materials and light are the --tb-* tokens at the top of src/table.css. */
(function (G) {
  'use strict';
  if (G.AlibiTable) return;
  const C = G.AlibiCore,
    doc = document,
    icon = G.AlibiUI.icon,
    LOOK = 'alibi:table:v1',
    $ = (q) => doc.querySelector(q),
    all = (q) => [...doc.querySelectorAll(q)],
    id = (v) => doc.getElementById(v),
    esc = (v) =>
      String(v ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
      );

  /* Rules: plain functions of a puzzle and its saved state. */
  const letter = (i) => String.fromCharCode(65 + i),
    at = (p, i) => letter(i % p.size) + (Math.floor(i / p.size) + 1),
    crosses = (p, a, b) =>
      a % p.size === b % p.size || Math.floor(a / p.size) === Math.floor(b / p.size),
    thing = (p, i) => p.objects.find((o) => o.cell === i),
    on = (p, s, i) => p.people.find((w) => s.placements[w.id] === i),
    shut = (p, s, who, i) =>
      !!thing(p, i) ||
      Object.entries(s.placements).some(([w, cell]) => w !== who && crosses(p, cell, i)),
    // 'yes' fits, 'no' does not, '' is still open.
    clueState = (p, s, cl) => {
      const a = s.placements[cl.who],
        b = s.placements[cl.other];
      if (a === undefined || (cl.other && b === undefined)) return '';
      return (cl.other ? C.scenePair(p, cl, a, b) : C.sceneSingle(p, cl, a)) ? 'yes' : 'no';
    },
    // Whom a clue speaks about now, and the squares it leaves them: the person in hand if it names
    // them, or whoever is still to place. The other one stands where they are, or anywhere.
    allowed = (p, s, cl, hand) => {
      const later =
          cl.other && s.placements[cl.who] !== undefined && s.placements[cl.other] === undefined,
        who = hand && hand === cl.other ? hand : hand !== cl.who && later ? cl.other : cl.who,
        partner = s.placements[who === cl.who ? cl.other : cl.who],
        free = C.range(p.size ** 2).filter((i) => !thing(p, i)),
        fits = (i, j) => (who === cl.who ? C.scenePair(p, cl, i, j) : C.scenePair(p, cl, j, i));
      return {
        who,
        cells: free.filter((i) =>
          cl.other
            ? (partner === undefined ? free : [partner]).some(
                (j) => !crosses(p, i, j) && fits(i, j),
              )
            : C.sceneSingle(p, cl, i),
        ),
      };
    },
    clashes = (p, s, checked) => {
      const cells = Object.values(s.placements),
        bad = new Set(cells.filter((a) => cells.some((b) => a !== b && crosses(p, a, b))));
      if (checked)
        for (const x of C.registry.scene.validate(p, s)) for (const i of x.cells) bad.add(i);
      return bad;
    },
    // The first name, unless two people share it.
    first = (p, w) => {
      const name = w.name.split(' ')[0];
      return p.people.some((x) => x !== w && x.name.split(' ')[0] === name) ? w.name : name;
    },
    initial = (p, w) => {
      const [a, b] = w.name.split(' ');
      return p.people.some((x) => x !== w && x.name[0] === a[0])
        ? a[0] + (b || a.slice(1)).slice(0, 1)
        : a[0];
    };

  /* What the table remembers between draws. Nothing here is part of a save. */
  let ui, // the latest view from app.js
    run = null,
    shown = {},
    held = null,
    pick = -1, // the clue whose squares are marked
    notes = false,
    past = 0, // the move in view while looking back
    since, // and the state that was now when it began
    open = '', // '', 'menu', 'clues' or 'back'
    cursor = 0,
    drag = null,
    skipClick = 0,
    printing = G.matchMedia('print').matches,
    slowFrames = 0,
    solvedShown = false,
    wasPaused = false,
    again = false,
    lamp,
    live;
  const look = { day: false, squares: true, plain: false };
  // Read again before each write: src/looks.js keeps the chosen look in the same place.
  const load = () => {
    try {
      Object.assign(look, JSON.parse(G.localStorage.getItem(LOOK)));
    } catch {}
  };
  load();
  // Little memory is the one thing a device says about itself; slow frames are measured in aim().
  let slow = G.navigator?.deviceMemory <= 2;
  const calm = G.matchMedia('(prefers-reduced-motion: reduce)'),
    still = () => calm.matches || doc.documentElement.dataset.reduced === 'true',
    plainNow = () => look.plain || slow || still();

  /* Drawing. */
  const THINGS = {
    shelf:
      '<rect x="-34" y="-17" width="68" height="34" rx="2"/><path d="M-34 0H34M-22-17V0M-10-17V0M4-17V0M16-17V0M25-17V0M-26 0V17M-14 0V17M-2 0V17M8 0V17M22 0V17"/>',
    lamp: '<circle r="12"/><circle r="26" stroke-dasharray="4 7"/><path d="M0-12V12M-12 0H12"/>',
    table:
      '<circle r="25"/><circle r="17" opacity=".5"/><path d="M-9-31H9M-9 31H9M-31-9V9M31-9V9"/>',
    plant:
      '<circle r="6"/><path d="M0-6C-7-18-5-26 0-31 5-26 7-18 0-6M0 6C-7 18-5 26 0 31 5 26 7 18 0 6M-6 0C-18-7-26-5-31 0-26 5-18 7-6 0M6 0C18-7 26-5 31 0 26 5 18 7 6 0M-4-4C-17-10-21-17-22-22-17-21-10-17-4-4M4 4C17 10 21 17 22 22 17 21 10 17 4 4M4-4C10-17 17-21 22-22 21-17 17-10 4-4M-4 4C-10 17-17 21-22 22-21 17-17 10-4 4"/>',
    piano:
      '<path d="M-30 26V-14C-30-34 2-34 6-16 10 0 30-6 30 12V26Z"/><path d="M-30 14H30M-20 14V26M-10 14V26M0 14V26M10 14V26M20 14V26"/>',
  };
  // A room name sits in the room's widest row, on two lines when it is long.
  function roomName(p, room) {
    const n = p.size;
    let best = null;
    for (let i = 0; i < n * n; i++) {
      if (p.rooms[i] !== room || (i % n && p.rooms[i - 1] === room)) continue;
      let w = 1;
      while ((i + w) % n && p.rooms[i + w] === room) w++;
      if (!best || w > best.w) best = { i, w };
    }
    const words = p.roomNames[room].toUpperCase().split(' '),
      wide = best.w * 100 - 18,
      whole = words.join(' '),
      half = Math.ceil(words.length / 2),
      lines =
        whole.length * 10.6 > wide && words[1]
          ? [words.slice(0, half).join(' '), words.slice(half).join(' ')]
          : [whole],
      size = Math.min(15, wide / (Math.max(...lines.map((l) => l.length)) * 0.76));
    return lines
      .map(
        (line, k) =>
          `<text x="${(best.i % n) * 100 + 10}" y="${(Math.floor(best.i / n) * 100 + 21 + k * size * 1.12).toFixed(1)}" font-size="${size.toFixed(1)}">${esc(line)}</text>`,
      )
      .join('');
  }
  // The architectural plan: walls from the room map, one doorway where two rooms meet.
  let planKey, planSvg;
  function plan(p) {
    const key = JSON.stringify([p.size, p.rooms, p.objects, p.roomNames]);
    if (key === planKey) return planSvg;
    const n = p.size,
      N = n * 100,
      seams = new Map();
    for (let i = 0; i < n * n; i++)
      for (const [j, v] of [
        [i + 1, 1],
        [i + n, 0],
      ]) {
        if (j >= n * n || (v && !(j % n)) || p.rooms[i] === p.rooms[j]) continue;
        const pair = [p.rooms[i], p.rooms[j]].sort().join();
        if (!seams.has(pair)) seams.set(pair, []);
        seams.get(pair).push({
          v,
          x: ((i % n) + v) * 100,
          y: (Math.floor(i / n) + 1 - v) * 100,
          clear: !thing(p, i) && !thing(p, j),
        });
      }
    let walls = '',
      doors = '';
    for (const list of seams.values()) {
      const clear = list.filter((w) => w.clear),
        door = clear[Math.floor(clear.length / 2)];
      for (const w of list) {
        const { v, x, y } = w;
        if (w !== door) walls += `M${x} ${y}${v ? 'V' + (y + 100) : 'H' + (x + 100)}`;
        else if (v) {
          walls += `M${x} ${y}V${y + 26}M${x} ${y + 74}V${y + 100}`;
          doors += `M${x} ${y + 26}H${x + 46}A46 46 0 0 1 ${x} ${y + 74}`;
        } else {
          walls += `M${x} ${y}H${x + 26}M${x + 74} ${y}H${x + 100}`;
          doors += `M${x + 26} ${y}V${y + 46}A46 46 0 0 0 ${x + 74} ${y}`;
        }
      }
    }
    const each = (fn) =>
        C.range(n * n)
          .map(fn)
          .join(''),
      rect = (i, size, cls) =>
        `<rect class="${cls}" x="${(i % n) * 100}" y="${Math.floor(i / n) * 100}" width="${size}" height="${size}"/>`,
      hair = C.range(n - 1).map((k) => `M${k * 100 + 100} 0V${N}M0 ${k * 100 + 100}H${N}`),
      things = p.objects.map(
        (o) =>
          `<g class="tb-thing" transform="translate(${(o.cell % n) * 100 + 50} ${Math.floor(o.cell / n) * 100 + 54})">${THINGS[o.kind] || THINGS.table}</g>`,
      );
    planKey = key;
    planSvg = `<svg class="tb-plan" viewBox="-6 -6 ${N + 12} ${N + 12}" aria-hidden="true"><pattern id="tb-lines" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V12"/></pattern><g class="tb-wash">${each((i) => rect(i, 100.5, 'tb-room-' + p.rooms[i]))}</g><g>${each((i) => rect(i, 100, 'tb-tone'))}</g><path id="tb-may" fill="url(#tb-lines)"/><path class="tb-hair" d="${hair.join('')}"/><path class="tb-door" d="${doors}"/>${things.join('')}<path class="tb-wall tb-outer" d="M0 0H${N}V${N}H0Z"/><path class="tb-wall" d="${walls}"/><g class="tb-names">${[...new Set(p.rooms)].map((r) => roomName(p, r)).join('')}</g></svg>`;
    return planSvg;
  }
  const disc = (p, w, cls = '') =>
    `<span class="tb-disc tb-who-${w.color} ${w.id === p.victim ? 'tb-victim' : ''} ${cls}" aria-hidden="true"><b>${esc(initial(p, w))}</b></span>`;
  // The victim is named as one, unless the case asks something else about them.
  const role = (p, w) => (w.id === p.victim && !p.question ? 'the victim' : 'to place');
  function square(p, s, i, bad) {
    const o = thing(p, i),
      w = on(p, s, i),
      fresh = w && shown[w.id] !== i,
      maybe = p.people.filter(
        (x) => s.placements[x.id] === undefined && s.candidates?.[i]?.includes(x.id),
      ),
      not = p.people.filter((x) => s.notes[x.id]?.includes(i)),
      cross = s.crosses?.includes(i),
      names = (list) => list.map((x) => x.name).join(', ');
    let label = `Row ${Math.floor(i / p.size) + 1}, column ${letter(i % p.size)}, ${p.roomNames[p.rooms[i]]}, ${o ? 'blocked by ' + o.name : w ? w.name : 'empty'}`;
    if (cross) label += ', board cross';
    if (maybe.length) label += ', maybe ' + names(maybe);
    if (not.length) label += ', not ' + names(not);
    if (bad.has(i)) label += ', does not fit';
    return `<button class="tb-cell ${bad.has(i) ? 'tb-clash' : ''}" id="cell-${i}" data-cell="${i}" tabindex="${i === cursor ? 0 : -1}" aria-label="${esc(label)}" ${o || run.completedAt ? 'aria-disabled="true"' : ''}>${
      w
        ? disc(p, w, fresh ? 'tb-new' : '') + (fresh ? '<i class="tb-ring"></i>' : '')
        : `${cross ? '<i class="tb-cross"></i>' : ''}<span class="tb-pen" aria-hidden="true">${maybe.map((x) => `<span>${esc(initial(p, x))}</span>`).join('')}${not.map((x) => `<s>${esc(initial(p, x))}</s>`).join('')}</span>`
    }</button>`;
  }
  const act = (label, action, ic, attrs = '') =>
      `<button data-action="${action}" ${attrs}>${icon(ic)}${label}</button>`,
    key = (label, ic, attrs, cls = '') =>
      `<button class="tb-key ${cls}" ${attrs}>${icon(ic)}<span>${label}</span></button>`,
    toggle = (name, label, on, attrs = '') =>
      `<button data-tb="look" data-look="${name}" id="tb-look-${name}" aria-pressed="${!!on}" ${attrs}><i>${on ? icon('check') : ''}</i>${label}</button>`;
  function asks(p) {
    const victim = p.people.find((w) => w.id === p.victim);
    return `<section class="tb-ask" aria-label="Final question"><h2>${esc(p.question || `Who was alone with ${first(p, victim)}?`)}</h2><p>${esc(p.questionContext || 'Everything fits. The lit room is where it happened.')}</p>${ui.reply}<div class="tb-suspects">${p.people
      .filter((w) => w !== victim)
      .map(
        (w) =>
          `<button class="tb-seat" id="ask-${esc(w.id)}" data-action="submit-accuse" data-value="${esc(w.id)}">${disc(p, w)}<span>${esc(first(p, w))}</span></button>`,
      )
      .join(
        '',
      )}</div><div class="tb-quiet"><button data-action="undo">Back to the plan</button></div></section>`;
  }
  // A sealed case (src/envelope.js): a scene that came from a friend, or a solved one to send on.
  let sealed = false;
  function envelope(job, done) {
    const s = doc.createElement('script'),
      from = run,
      go = () => {
        clearTimeout(s.late);
        s.onload = s.onerror = null;
        // Another puzzle may be open by now; it asks for itself.
        if (from === run) (G.AlibiEnvelope || done)(job, run.puzzle, done);
      };
    if (G.AlibiEnvelope) return go();
    s.late = setTimeout(go, 4000);
    s.onload = s.onerror = go;
    s.src = 'ENVELOPE_URL';
    doc.head.append(s);
  }
  function solved(p, s) {
    const who = p.people.find((w) => w.id === C.murderer(p, s)),
      victim = p.people.find((w) => w.id === p.victim),
      room = p.roomNames[p.rooms[s.placements[p.victim]]];
    return `<section class="tb-ask tb-solved" aria-label="Solved"><small>${esc(ui.conclusion[0])}</small><h2>It was ${esc(who.name)}.</h2><div class="tb-reveal"><p>${esc(who.name)} was the only other person in the ${esc(room)} with ${esc(victim.name)}.</p>${ui.reveal}</div><div class="play-end"><p>${run.moves} move${run.moves === 1 ? '' : 's'}. ${esc(ui.ending)}</p></div><button class="tb-next" id="tb-next" data-action="next">${icon('arrow')}<span><b>${esc(ui.after ? ui.after.title : ui.conclusion[1])}</b>${ui.after ? `Next crime scene · ${ui.difficulty(ui.after.difficulty, ui.after)}` : ''}</span></button><div class="tb-quiet"><button data-action="undo" ${run.undo.length ? '' : 'disabled'}>Undo</button><button data-action="review-record">Review the record</button></div></section>`;
  }
  const MARK = { yes: ['check', 'fits'], no: ['close', 'does not fit'] };
  function clueRow(p, s, cl, i) {
    const state = clueState(p, s, cl),
      kept = s.clueMarks.includes(i);
    return `<div class="tb-clue ${state && 'tb-' + state} ${kept ? 'tb-kept' : ''}" data-who="${esc(cl.who)} ${esc(cl.other || '')}"><button class="tb-tick" id="clue-${i}" data-action="clue" data-index="${i}" aria-label="Tick off clue ${i + 1}" aria-pressed="${kept}">${kept ? icon('check') : i + 1}</button><button id="tb-clue-${i}" data-tb="pick" data-pick="${i}" aria-pressed="false"><span>${esc(C.clueText(p, cl))}</span><em>${state ? icon(MARK[state][0]) + MARK[state][1] : ''}</em></button></div>`;
  }
  // The slip under the plan: a reply, or the clues for whoever is in hand.
  function slip(p, s) {
    if (ui.reply && !p.clues[pick]) return ui.reply;
    const mine = p.clues[pick]
      ? [p.clues[pick]]
      : held
        ? p.clues.filter((c) => c.who === held || c.other === held)
        : p.clues.filter((c) => clueState(p, s, c) !== 'yes').slice(0, 2);
    if (!mine.length)
      return `<p>${
        held
          ? `No clue names ${esc(
              first(
                p,
                p.people.find((w) => w.id === held),
              ),
            )}. Use what the others leave.`
          : 'Every clue fits. Place whoever is left.'
      }</p>`;
    const lines = mine.map((c) => {
      const state = clueState(p, s, c),
        i = p.clues.indexOf(c);
      return `<button class="${state && 'tb-' + state}" id="tb-said-${i}" data-tb="pick" data-pick="${i}" aria-pressed="${i === pick}"><i>${state ? icon(MARK[state][0]) : '·'}</i><span>${state ? `<span class="sr-only">${MARK[state][1]}: </span>` : ''}${esc(C.clueText(p, c))}</span></button>`;
    });
    // The chosen clue comes first: on a short screen the slip shows two lines or so.
    if (p.clues[pick]) lines.push(`<small>${esc(said(p, s))}</small>`, ui.reply);
    return lines.join('');
  }
  function said(p, s) {
    const { who, cells } = allowed(p, s, p.clues[pick], held),
      name = first(
        p,
        p.people.find((w) => w.id === who),
      );
    return `The ${cells.length} striped squares fit this clue for ${name}.`;
  }
  function tray(p, s) {
    return `<div class="tb-tray" role="group" aria-label="People">${p.people
      .map((w) => {
        const cell = s.placements[w.id];
        return `<button class="tb-seat ${cell === undefined ? '' : 'tb-out'}" id="who-${esc(w.id)}" data-hold="${esc(w.id)}" aria-pressed="false" title="${esc(w.name)} · ${esc(w.role)}">${disc(p, w)}<span>${esc(first(p, w))}<small>${cell === undefined ? role(p, w) : 'at ' + at(p, cell)}</small></span></button>`;
      })
      .join('')}</div>`;
  }
  function dock(p, s) {
    const fits = p.clues.filter((c) => clueState(p, s, c) === 'yes').length;
    return `<div class="tb-dock" role="group" aria-label="Puzzle tools">${key('Undo', 'undo', `id="tb-undo" data-action="undo" ${run.undo.length ? '' : 'disabled'}`)}${key('Notes', 'pencil', 'id="tb-notes" data-tb="notes" aria-pressed="false"')}${key(`Clues ${fits}/${p.clues.length}`, 'dossier', 'id="tb-clues" data-tb="clues" aria-expanded="false" aria-controls="tb-evidence"', 'tb-main')}${key('Check', 'check', 'id="tb-check" data-action="check"')}${key('Hint', 'lightup', 'id="tb-hint" data-action="hint"')}</div>`;
  }
  /* Looking back: the kept states in order, of which `run.undo.length` is now. */
  const frames = () => [...run.undo, run.state, ...[...run.redo].reverse()],
    seen = () => (open === 'back' && frames()[past]) || run.state;
  function told(p) {
    const all = frames(),
      s = all[past],
      was = all[past - 1];
    // Eighty moves are kept, so the first one left may not be the start.
    if (!was)
      return JSON.stringify(s) === JSON.stringify(C.registry.scene.initial(p))
        ? 'An empty plan.'
        : 'As far back as is kept.';
    const moved = p.people.filter((w) => s.placements[w.id] !== was.placements[w.id]);
    if (!moved.length) {
      const tick = p.clues.findIndex(
        (_, i) => s.clueMarks.includes(i) !== was.clueMarks.includes(i),
      );
      if (tick >= 0)
        return `Clue ${tick + 1} ${s.clueMarks.includes(tick) ? '' : 'no longer '}ticked off.`;
      if (s.accused === was.accused) return 'A note.';
      const who = p.people.find((w) => w.id === s.accused);
      return who ? `The answer: ${first(p, who)}.` : 'The answer taken back.';
    }
    // Taking someone's square moves two people at once.
    return (
      moved
        .map((w) => {
          const cell = s.placements[w.id];
          return `${first(p, w)} ${cell === undefined ? 'back in the tray' : 'to ' + at(p, cell)}`;
        })
        .join(', ') + '.'
    );
  }
  function back(p) {
    const last = frames().length - 1,
      words = `Move ${past} of ${last}. ${told(p)}`;
    return `<section class="tb-back-row" aria-label="Look back"><p id="tb-told">${esc(words)}</p><input type="range" id="tb-past" min="0" max="${last}" value="${past}" aria-label="Move" aria-valuetext="${esc(words)}"><div class="tb-quiet"><button data-tb="now" id="tb-now">Back to now</button><button data-tb="from" id="tb-from" ${past === run.undo.length ? 'disabled' : ''}>Play on from here</button></div></section>`;
  }
  // Show another move without a redraw, which would take the slider out of the hand.
  function glance(k) {
    const p = run.puzzle,
      was = seen().placements;
    past = k;
    const s = seen();
    shown = { ...was };
    $('.tb-cells').innerHTML = cells(p, s, clashes(p, s));
    all('.tb-clue').forEach((el, i) => (el.outerHTML = clueRow(p, s, p.clues[i], i)));
    shown = { ...s.placements };
    const box = $('.tb-cells').getBoundingClientRect().width / p.size;
    if (!still())
      for (const w of p.people) {
        const a = was[w.id],
          b = s.placements[w.id];
        if (a === undefined || b === undefined || a === b) continue;
        const el = $(`#cell-${b} .tb-disc`),
          x = ((a % p.size) - (b % p.size)) * box,
          y = (Math.floor(a / p.size) - Math.floor(b / p.size)) * box;
        el.parentNode.style.zIndex = 3;
        el.classList.remove('tb-new');
        el.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], {
          duration: 320,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        });
      }
    const slider = id('tb-past'),
      words = `Move ${past} of ${slider.max}. ${told(p)}`;
    id('tb-told').textContent = words;
    slider.setAttribute('aria-valuetext', words);
    id('tb-from').disabled = past === run.undo.length;
    sync();
  }
  function more() {
    return `<div class="tb-more" id="tb-more" hidden>${act('How to play', 'lesson', 'book', 'id="play-help" data-type="scene"')}${act('My notes', 'quick-panel', 'pencil', 'data-value="notes"')}${act('Redo', 'redo', 'redo', run.redo.length ? '' : 'disabled')}<button data-tb="back" id="tb-look-back" ${run.undo.length + run.redo.length && !ui.paused && !ui.locked ? '' : 'disabled'}>${icon('undo')}Look back through moves</button>${ui.paused ? '' : act('Pause', 'pause', 'pause', 'id="play-pause"')}<button data-tb="look" data-look="day" id="tb-look-day">${icon(look.day ? 'moon' : 'sun')}${look.day ? 'Lamplight' : 'Daylight'}</button>${toggle('squares', 'Light the open squares', look.squares)}${toggle('plain', still() ? 'Plain light (reduced motion)' : 'Plain light', plainNow(), still() ? 'disabled' : '')}${act('Settings', 'navigate', 'settings', 'data-page="settings"')}<div class="play-secondary">${ui.more}</div></div>`;
  }
  const cells = (p, s, bad) =>
    C.range(p.size ** 2)
      .map((i) => square(p, s, i, bad))
      .join('');
  function view(next) {
    ui = next;
    // Paper keeps the ordinary page. So does a restored record that says solved with nobody placed.
    if (printing || (ui.run.completedAt && !C.murderer(ui.run.puzzle, ui.run.state))) return '';
    const p = ui.run.puzzle;
    let s = ui.run.state;
    // Another puzzle, the same one come back to, or one restarted.
    if (run !== ui.run || again) {
      drag?.ghost?.remove();
      drag = null;
      again = false;
      run = ui.run;
      shown = { ...s.placements };
      held = null;
      pick = -1;
      notes = false;
      open = '';
      solvedShown = !!run.completedAt;
      sealed = /\?sealed$/.test(G.location.hash) && !run.moves && !solvedShown;
      cursor = C.range(p.size ** 2).find((i) => !thing(p, i)) ?? 0;
    }
    // A move made or a save locked elsewhere, such as in another tab, ends looking back.
    if (open === 'back' && (ui.locked || s !== since)) open = '';
    const then = open === 'back';
    if (then) {
      past = Math.min(past, frames().length - 1);
      s = seen();
    }
    const done = !then && !!run.completedAt,
      asking = !then && !done && C.sceneComplete(p, s);
    if (then || done || asking || ui.paused) ((held = null), (pick = -1));
    const bad = clashes(p, s, ui.checking && !then),
      axis = (cls, name) =>
        `<div class="tb-axis ${cls}" aria-hidden="true">${C.range(p.size)
          .map((k) => `<span>${name(k)}</span>`)
          .join('')}</div>`,
      sheet = `<section class="tb-sheet" aria-label="Floor plan"><span id="tb-fits" hidden>Fits the chosen clue.</span>${axis('', letter)}${axis('tb-rows', (k) => k + 1)}<div class="tb-board">${plan(p)}<div class="tb-cells" role="group" aria-label="${p.size} by ${p.size} floor plan">${cells(p, s, bad)}</div></div>${done ? `<div class="tb-stamp ${solvedShown ? '' : 'tb-new'}" aria-hidden="true">${ui.conclusion[0] === 'Case closed.' ? 'Case closed' : 'Solved'}</div>` : ''}</section>`,
      up = open === 'clues' ? 'tb-up' : '',
      evidence = `<div class="tb-scrim ${up}" data-tb="close"></div><aside class="tb-evidence ${up}" id="tb-evidence" data-scroll-key="tb-evidence" aria-label="Clues"><div class="tb-top"><h2>What they remember</h2><button class="tb-round" id="tb-close" data-tb="close" aria-label="Close clues">${icon('close')}</button></div><p class="tb-story">${esc(p.story)}</p>${p.clues.map((cl, i) => clueRow(p, s, cl, i)).join('')}<p class="tb-fine">Every clue is true. Tap one to see its squares, or its number to tick it off.</p>${ui.context}</aside>`,
      cover = `<div class="paused-cover">${icon('pause')}<h2>Take your time.</h2><p>Your place is kept. There is no rush.</p><button class="btn" data-action="pause">${icon('play')}Return to the puzzle</button></div>`;
    queueMicrotask(after);
    return `${ui.banner}<div class="tb ${look.day ? 'tb-day' : ''} ${done || asking ? 'tb-asking' : ''}" style="--n:${p.size}" ${sealed ? 'inert' : ''}><div class="tb-in"><header class="tb-head"><button class="tb-back" id="play-back" data-action="back-to-collection" aria-label="${esc(ui.back)}">${icon('back')}<span>${esc(ui.back)}</span></button><div class="tb-title"><h1>${esc(p.title)}</h1><div>${ui.difficulty(p.difficulty, p)}${ui.save}</div></div><button class="tb-round" id="tb-menu" data-tb="menu" aria-label="More tools and settings" aria-expanded="false" aria-controls="tb-more">${icon('more')}</button></header>${
      ui.paused
        ? cover
        : sheet +
          (then
            ? back(p)
            : done
              ? solved(p, s)
              : asking
                ? asks(p)
                : `<div class="tb-slip" id="tb-slip">${slip(p, s)}</div>${tray(p, s)}${dock(p, s)}`) +
          evidence
    }</div>${more()}</div>`;
  }

  /* After a draw, and whenever something is picked up: everything that is not saved. */
  function sync() {
    const root = $('.tb');
    if (!root) return;
    const p = run.puzzle,
      s = seen(),
      done = !!run.completedAt,
      asking = root.classList.contains('tb-asking'),
      dark = doc.documentElement.classList;
    // Growing the window can put the clues beside the plan while their sheet is up.
    if (open === 'clues' && !id('tb-clues')?.offsetParent) open = '';
    all('.tb-head, .tb-sheet, .tb-slip, .tb-tray, .tb-dock').forEach(
      (el) => (el.inert = open === 'clues'),
    );
    // Marks made now would not belong to the move in view.
    if (open === 'back') {
      all('.tb-clue button').forEach((el) => (el.disabled = true));
      $('.tb .play-context').inert = true;
    }
    dark.toggle('tb-plain', plainNow());
    dark.toggle('tb-daylight', look.day);
    all('.tb-seat[data-hold]').forEach((el) =>
      el.setAttribute('aria-pressed', el.dataset.hold === held),
    );
    const tones = all('.tb-tone'),
      paint = held && look.squares,
      cl = p.clues[pick],
      may = cl && allowed(p, s, cl, held).cells;
    id('tb-may')?.setAttribute(
      'd',
      (may || [])
        .map((i) => `M${(i % p.size) * 100} ${Math.floor(i / p.size) * 100}h100v100h-100z`)
        .join(''),
    );
    all('.tb-cell').forEach((el, i) => {
      const free = paint && (s.placements[held] === i || !shut(p, s, held, i)),
        lit = asking ? p.rooms[i] === p.rooms[s.placements[p.victim]] : free;
      tones[i].setAttribute(
        'class',
        'tb-tone' +
          (lit
            ? ' tb-lit'
            : paint || (asking && !done) || (may && !held && !may.includes(i))
              ? ' tb-dim'
              : ''),
      );
      el.classList.toggle('tb-open', !!free);
      may?.includes(i)
        ? el.setAttribute('aria-describedby', 'tb-fits')
        : el.removeAttribute('aria-describedby');
    });
    all('.tb-clue').forEach((el) =>
      el.classList.toggle('tb-mine', !!held && el.dataset.who.split(' ').includes(held)),
    );
    all('[data-pick]').forEach((el) =>
      el.setAttribute('aria-pressed', Number(el.dataset.pick) === pick),
    );
    const paper = id('tb-slip'),
      was = paper?.contains(doc.activeElement) && doc.activeElement.id;
    if (paper) paper.innerHTML = slip(p, s);
    if (was) (id(was) || $('.tb-seat'))?.focus({ preventScroll: true });
    id('tb-notes')?.setAttribute('aria-pressed', notes);
    id('tb-more').hidden = open !== 'menu';
    id('tb-menu').setAttribute('aria-expanded', open === 'menu');
    id('tb-clues')?.setAttribute('aria-expanded', open === 'clues');
    all('.tb-evidence, .tb-scrim').forEach((el) => el.classList.toggle('tb-up', open === 'clues'));
    aim(
      s.placements[asking ? p.victim : held],
      done ? 1.5 : asking ? 0.72 : 0.92 + Object.keys(s.placements).length * 0.05,
    );
  }
  function after() {
    if (!$('.tb')) return;
    room();
    sync();
    shown = { ...seen().placements };
    if (run.completedAt && !solvedShown) id('tb-next')?.focus({ preventScroll: true });
    solvedShown = !!run.completedAt;
    // Pause lives in the menu, which is closed by the time play resumes.
    if (wasPaused && !ui.paused) id('tb-menu').focus({ preventScroll: true });
    wasPaused = ui.paused;
    if (sealed === true) {
      sealed = 1;
      envelope('open', () => {
        sealed = false;
        if (!$('.tb')) return;
        $('.tb').inert = false;
        tell('Pick someone up, then tap the square where they stood. Every clue is true.');
        id('main').focus({ preventScroll: true });
      });
    } else if (run.completedAt) envelope('solved', () => {});
  }
  // The wood, the lamp and the spoken line live outside #app, so a redraw never restarts them.
  function room() {
    if (lamp) return;
    const style = doc.createElement('style'),
      table = doc.createElement('div');
    style.textContent = 'TABLE_CSS';
    doc.head.append(style);
    table.id = 'tb-room';
    table.setAttribute('aria-hidden', 'true');
    table.innerHTML = '<i></i>';
    live = doc.createElement('p');
    live.className = 'sr-only';
    live.setAttribute('role', 'status');
    live.style.top = 0;
    doc.body.append(table, live);
    lamp = table.firstChild;
  }
  /* The lamp leans toward whatever matters now, on the compositor. Two moves drawn at under 30
  frames a second turn the light plain for this visit. */
  function aim(cell, pool) {
    const board = $('.tb-board')?.getBoundingClientRect();
    if (!board) return;
    const n = run.puzzle.size,
      x = board.left + board.width * (cell === undefined ? 0.5 : ((cell % n) + 0.5) / n),
      y = board.top + board.height * (cell === undefined ? 0.45 : (Math.floor(cell / n) + 0.5) / n),
      to = `translate(${Math.round(x)}px,${Math.round(y)}px) scale(${(3 * pool).toFixed(2)})`,
      moved = lamp.style.transform;
    if (moved === to) return;
    lamp.style.transform = to;
    if (!moved || plainNow()) return;
    let frames = 0;
    const start = performance.now(),
      tick = (now) => {
        frames++;
        if (now - start < 500) return requestAnimationFrame(tick);
        if (doc.hidden || frames > ((now - start) / 1000) * 30) return;
        if (++slowFrames > 1) {
          slow = true;
          sync();
        }
      };
    requestAnimationFrame(tick);
  }

  /* Input: tap then tap, drag, or keys. */
  const here = () => $('.tb') && !sealed && !$('dialog[open]') && !ui.paused,
    playing = () => here() && open !== 'back' && !$('.tb-asking');
  // A short answer goes on the slip, where nothing covers the plan or the tools.
  function tell(text) {
    ui.reply = `<div class="feedback">${esc(text)}</div>`;
    live.textContent = text;
    sync();
  }
  function hold(who, quiet) {
    held = held === who ? null : who;
    ui.reply = '';
    // The clue in view stays only for the people it names.
    const cl = run.puzzle.clues[pick];
    if (held && cl && cl.who !== held && cl.other !== held) pick = -1;
    if (held && !quiet) {
      const p = run.puzzle,
        free = C.range(p.size ** 2).filter((i) => !shut(p, run.state, held, i)).length;
      live.textContent = `${p.people.find((w) => w.id === held).name} in hand.${look.squares ? ` ${free} open squares.` : ''} Choose a square.`;
    }
    sync();
  }
  function mark(s, i) {
    // A cross says nobody, so it comes off before anyone can be marked there.
    if (!held || s.crosses?.includes(i)) return ui.act({ type: 'board-cross', cell: i });
    if (s.notes[held]?.includes(i)) return ui.act({ type: 'exclude', who: held, cell: i });
    // One step from maybe to not, so one Undo takes it back.
    const step = s.candidates?.[i]?.includes(held);
    ui.act({ type: step ? 'cycle-mark' : 'candidate', who: held, cell: i });
  }
  function drop(i, marking = notes) {
    const p = run.puzzle,
      o = thing(p, i),
      there = on(p, run.state, i),
      who = p.people.find((w) => w.id === held);
    if (o) return tell(`The ${o.name} stands here.`);
    if (marking && !there) return mark(run.state, i);
    if (!who)
      return there ? hold(there.id) : tell(`Pick someone up first, then choose ${at(p, i)}.`);
    if (!ui.act({ type: 'place', who: held, cell: i })) return;
    live.textContent =
      who === there ? `${who.name} back in the tray.` : `${who.name} at ${at(p, i)}.`;
    // act() drew with the piece still in hand.
    if (who !== there) ((held = null), (pick = -1));
    sync();
  }
  function show(name, focus) {
    open = name;
    sync();
    focus?.focus({ preventScroll: true });
  }
  const close = () => {
    const was = open;
    open = '';
    if (was === 'back') ui.render();
    show('', id(was === 'clues' ? 'tb-clues' : 'tb-menu'));
  };
  const DO = {
    menu: () => (open ? close() : show('menu', $('#tb-more button'))),
    clues: () => show('clues', id('tb-close')),
    close,
    now: close,
    back: () => {
      past = run.undo.length;
      since = run.state;
      open = 'back';
      ui.reply = '';
      ui.render();
      id('tb-past').focus({ preventScroll: true });
    },
    from: () => {
      const steps = past - run.undo.length;
      open = '';
      ui.undo(steps > 0, Math.abs(steps));
      // Undo declines while the app is updating or restoring.
      if (id('tb-past')) ui.render();
      id('tb-menu').focus({ preventScroll: true });
    },
    pick: (el) => {
      const i = Number(el.dataset.pick);
      pick = pick === i ? -1 : i;
      ui.reply = '';
      const cl = run.puzzle.clues[pick];
      if (cl && held !== cl.who && held !== cl.other) held = null;
      // On a phone the squares are under the sheet, so choosing a clue puts the sheet away.
      const sheet = open;
      open = '';
      sync();
      if (sheet) (id('tb-said-' + i) || id('tb-clues')).focus({ preventScroll: true });
      if (cl) $('.tb-sheet').scrollIntoView({ block: 'nearest' });
      if (cl) live.textContent = said(run.puzzle, run.state);
    },
    notes: () => {
      notes = !notes;
      tell(
        notes
          ? 'Notes on. With someone in hand, a square goes maybe, not, clear. With nobody, it takes a cross.'
          : 'Notes off. Tap a square to place.',
      );
    },
    look: (el) => {
      const name = el.dataset.look;
      load();
      look[name] = name === 'plain' ? !plainNow() : !look[name];
      // Asking for the full light again also forgets a slow reading.
      if (name === 'plain' && !look.plain) slow = !!(slowFrames = 0);
      try {
        G.localStorage.setItem(LOOK, JSON.stringify(look));
      } catch {}
      ui.render();
    },
  };
  function focusCell(i) {
    const old = id('cell-' + cursor),
      el = id('cell-' + i);
    old.tabIndex = -1;
    el.tabIndex = 0;
    cursor = i;
    el.focus({ preventScroll: true });
  }
  doc.addEventListener(
    'click',
    (e) => {
      // A restart clears the same run, so what is in hand has to be put down too.
      if (e.target.closest('[data-action="restart-confirm"]')) again = true;
      if (!$('.tb') || $('#dialog').open) return;
      const el = e.target.closest('.tb [data-cell], .tb [data-hold], .tb [data-tb]');
      if (!el) {
        // Using a tool from the menu, or a tap anywhere else, puts the menu away.
        if (open === 'menu') e.target.closest('.tb-more') ? close() : show('');
        return;
      }
      e.stopPropagation();
      if (performance.now() < skipClick) return;
      if (el.dataset.tb) return DO[el.dataset.tb](el);
      if (open === 'menu') return close();
      if (!playing()) return;
      if (el.dataset.hold) return hold(el.dataset.hold);
      focusCell(Number(el.dataset.cell));
      drop(cursor);
    },
    true,
  );
  doc.addEventListener(
    'keydown',
    (e) => {
      const take = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (!here()) return;
      if (e.key === 'Escape' && (open || held || pick >= 0)) {
        take();
        if (e.repeat) return;
        if (open) return close();
        // One thing at a time: the clue, then whoever is in hand.
        if (pick >= 0) pick = -1;
        else held = null;
        return sync();
      }
      if (['INPUT', 'TEXTAREA', 'SELECT', 'SUMMARY'].includes(e.target.tagName)) return;
      // A held key would place, lift and undo in turn. Only moving about repeats.
      const undoing = (e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key);
      if (e.repeat && (undoing || (e.key === 'Enter' && e.target.closest('.tb button'))))
        return take();
      // The board does not answer to a key under the clue sheet. While looking back it can be read.
      if (open === 'clues' || (open === 'back' && !/^Arrow/.test(e.key)))
        return e.stopPropagation();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const p = run.puzzle,
        n = p.size,
        step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[
          e.key
        ];
      if (step) {
        // The app would move its own selection and draw again.
        e.stopPropagation();
        if (!e.target.closest('.tb-cell')) return;
        e.preventDefault();
        const r = Math.floor(cursor / n) + step[0],
          c = (cursor % n) + step[1];
        if (r >= 0 && c >= 0 && r < n && c < n) focusCell(r * n + c);
      } else if (e.key.toLowerCase() === 'n') {
        take();
        if (!e.repeat && playing()) DO.notes();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        take();
        const cell = e.target.closest('.tb-cell');
        if (cell && playing()) ui.act({ type: 'clear', cell: cursor });
      } else if (/^[1-9]$/.test(e.key)) {
        take();
        if (!e.repeat && playing() && p.people[e.key - 1]) hold(p.people[e.key - 1].id);
      }
    },
    true,
  );
  doc.addEventListener('input', (e) => {
    if (e.target.id === 'tb-past') glance(Number(e.target.value));
  });
  // Drag is an addition to tap then tap, never the only way.
  doc.addEventListener(
    'pointerdown',
    (e) => {
      const el = e.target.closest('.tb-seat[data-hold], .tb-cell');
      if (!el || e.button || !playing()) return;
      const who = el.dataset.hold || on(run.puzzle, run.state, Number(el.dataset.cell))?.id;
      if (!who) return;
      drag = { who, x: e.clientX, y: e.clientY, pointer: e.pointerId };
      try {
        e.target.releasePointerCapture(e.pointerId);
      } catch {}
    },
    true,
  );
  const under = (e) => doc.elementFromPoint(e.clientX, e.clientY)?.closest('.tb-cell'),
    over = (el) => {
      $('.tb-over')?.classList.remove('tb-over');
      el?.classList.add('tb-over');
    };
  doc.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag?.pointer) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      if (held !== drag.who) hold(drag.who, true);
      drag.ghost = doc.createElement('div');
      drag.ghost.id = 'tb-ghost';
      drag.ghost.innerHTML = disc(
        run.puzzle,
        run.puzzle.people.find((w) => w.id === drag.who),
      );
      doc.body.append(drag.ghost);
    }
    drag.ghost.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
    over(under(e));
  });
  const letGo = (e) => {
    if (e.pointerId !== drag?.pointer) return;
    const { ghost, who } = drag;
    drag = null;
    if (!ghost) return;
    ghost.remove();
    over();
    // The click that ends a drag is not a tap.
    skipClick = performance.now() + 60;
    const target = e.type === 'pointerup' && playing() && under(e);
    if (target && run.state.placements[who] !== Number(target.dataset.cell)) {
      focusCell(Number(target.dataset.cell));
      drop(cursor, false);
    }
    held = null;
    sync();
  };
  doc.addEventListener('pointerup', letGo);
  doc.addEventListener('pointercancel', letGo);
  G.addEventListener('hashchange', () => (again = true));
  G.addEventListener('resize', sync);
  calm.addEventListener('change', sync);
  const paper = (value) => {
    if (printing === value) return;
    printing = value;
    if (/^#\/?play\//.test(G.location.hash)) ui?.render();
  };
  G.matchMedia('print').addEventListener('change', (e) => paper(e.matches));
  G.addEventListener('beforeprint', () => paper(true));
  G.addEventListener('afterprint', () => paper(false));
  // Once seen, the table also opens offline: it joins this release's shell cache.
  const cfg = G.ALIBI_CONFIG,
    shell = 'alibi-shell-' + cfg.build;
  G.navigator.serviceWorker?.ready
    .then(() => G.caches.has(shell))
    .then((has) => has && G.caches.open(shell))
    .then((cache) => cache && cache.add(cfg.table))
    .catch(() => {});
  G.AlibiTable = { view };
})(globalThis);
