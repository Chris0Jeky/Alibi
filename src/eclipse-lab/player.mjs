import { MODES, applyMark, check, component, hint } from './model.mjs';
import { MIRROR_TIERS, PUZZLES } from './puzzles.mjs';
import { feedbackText, canSendFeedback, reviewFeedback } from './feedback.mjs';

// Drafts outlive route changes and mounts; no text is transmitted.
const drafts = new Map();
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const idOf = (p) => `${p.id}@${p.revision}`;
const valueName = (v) => (v === 1 ? 'Sun' : v === 0 ? 'Moon' : 'Empty');
function dirtyDrafts() {
  return PUZZLES.filter((x) => drafts.get(idOf(x))?.dirty);
}
function draftNotice() {
  const dirty = dirtyDrafts();
  return dirty.length
    ? `<p class="notice draft-notice" role="status">Unsaved feedback draft: ${dirty.map((x) => `<a href="#/quiet/eclipse/${esc(x.id)}">${esc(x.title)}</a>`).join(', ')}. Save or discard before updating or exporting.</p>`
    : '';
}
export function flushDrafts() {
  if ([...drafts.values()].some((d) => d.dirty)) {
    const dirty = dirtyDrafts();
    throw Error(
      `Save or discard your Eclipse Lab feedback draft before updating or exporting${dirty.length ? ` (${dirty.map((x) => x.title).join(', ')})` : ''}.`,
    );
  }
}
function download(name, contents) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function mount({ root, css, preferences, store, offline }) {
  let disposed = false,
    p = null,
    run = null,
    brush = 1,
    selected = 0,
    highlight = [],
    message = '',
    feedbackMessage = '',
    preview = null,
    pendingRestore = null,
    reviewGeneration = 0,
    restoring = false,
    busy = false,
    offlineReady = !!offline;
  let prefs = preferences || {},
    pending = Promise.resolve(),
    turn = Promise.resolve(),
    routeGeneration = 0;
  // Serialize edits so a save already in flight cannot silently discard, or be
  // overtaken by, a later intent: each intent is computed from the run left by
  // the previous one, in click order. An intent captures the route generation
  // at enqueue time; once route() switches puzzles the generation moves on and
  // any late intent queued against the old board is dropped rather than applied
  // to the new puzzle.
  function enqueue(op) {
    const generation = routeGeneration;
    const task = turn.then(() => (disposed || generation !== routeGeneration ? undefined : op()));
    turn = task.catch(() => {});
    return task;
  }
  // Drain until quiescent: clicks landing while an earlier drain is waiting
  // extend the chain, so route()/flush() must re-check after each settle.
  async function drainTurn() {
    let snapshot;
    do {
      snapshot = turn;
      await Promise.allSettled([pending, snapshot]);
    } while (turn !== snapshot);
  }
  const selectPuzzle = () => {
    try {
      return (
        PUZZLES.find(
          (x) => x.id === decodeURIComponent(location.hash.slice('#/quiet/eclipse/'.length)),
        ) || null
      );
    } catch {
      return null;
    }
  };
  const draftFor = () => {
    const key = idOf(p);
    if (!drafts.has(key)) drafts.set(key, { edited: new Set(), dirty: false });
    const draft = drafts.get(key);
    // Untouched fields follow the current saved run, including after a restore.
    for (const field of ['rating', 'difficulty', 'feedback'])
      if (!draft.edited.has(field)) draft[field] = run[field];
    return draft;
  };
  function setPreferences(value) {
    prefs = value || {};
    const h = root.host;
    const dark =
      prefs.theme === 'night' ||
      (prefs.theme === 'system' && globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches);
    h.dataset.theme = dark ? 'night' : 'light';
    h.dataset.contrast = String(!!prefs.contrast);
    h.dataset.large = String(!!prefs.largeText);
    h.dataset.motion = String(!prefs.reducedMotion);
  }
  const status = () => {
    const s = store.status();
    return `<p class="status" role="status">${esc(s.message || 'Progress is saved on this device.')} ${offlineReady ? 'Available offline.' : ''}</p>`;
  };
  // Only a completed durable write may be described as saved on this device;
  // session, conflict and protected modes keep edits in memory for export.
  const durable = () => {
    const s = store.status();
    return s.mode === 'saved' && !s.dirty;
  };
  const shell = (content) =>
    `<style>${css}</style><main tabindex="-1"${busy ? ' aria-busy="true"' : ''}><header><a class="back" href="#/quiet">← Quiet Wing</a><span class="eyebrow">A room for trying things</span><h1>Eclipse Lab</h1><p class="intro">Five little experiments in suns, moons and the space between.</p></header>${status()}${content}${backupPanel()}</main>`;
  function backupPanel() {
    return `<section class="backup"><h2>Your lab notebook</h2>${p ? `<div data-draft-notices>${draftNotice()}</div>` : ''}<p>Export a Lab backup to keep your progress and saved feedback elsewhere. The regular Cabinet combined backup does not include it.</p><div class="actions"><button data-action="export">Export lab backup</button><label class="filebutton">Review lab backup<input type="file" data-file accept="application/json,.json"></label><button data-action="recovery">Download recovery copy</button></div>${restoring ? '<p class="notice" role="status">Restoring backup…</p>' : preview ? `<div class="notice"><p>Backup contains ${preview.count} experiment runs. Restoring replaces the current lab shelf and keeps a recovery copy.</p><button data-action="restore">Confirm restore</button><button data-action="cancel-restore">Cancel</button></div>` : ''}</section>`;
  }
  function lobby() {
    const runs = store.snapshot().runs;
    const level = (x) => {
      const saved = runs[idOf(x)];
      const done = !!saved && check(saved.puzzle, saved.cells).complete;
      return `<a href="#/quiet/eclipse/${x.id}" class="${done ? 'completed' : ''}" aria-label="${esc(x.title)}, ${x.mode === 'mirror' ? 'two boards, ' : ''}${x.size} by ${x.size}${done ? ', solved' : ''}">${x.level}${done ? ' ✓' : ''}</a>`;
    };
    const levelList = (label, levels) =>
      `<div class="level-list" role="group" aria-label="${esc(label)}">${levels.map(level).join('')}</div>`;
    return `<section class="lobby">${draftNotice()}<div class="section-head"><span class="eyebrow">The experiments</span><h2>Choose a table</h2><p>Each collection has eight provisional levels. Try a larger sky, or connect two boards in Mirror Ledger.</p></div><div class="cards">${Object.entries(
      MODES,
    )
      .map(([key, m], i) => {
        const levels = PUZZLES.filter((x) => x.mode === key);
        const picker =
          key === 'mirror'
            ? `<p class="note">Provisional tiers based on the Lab’s hint path.</p>${MIRROR_TIERS.map(
                (tier) =>
                  `<h4>${esc(tier.label)}</h4>${levelList(
                    tier.label,
                    levels.filter((x) => tier.levels.includes(x.id)),
                  )}`,
              ).join('')}`
            : levelList(m.title + ' levels', levels);
        return `<article class="card"><div class="card-number">0${i + 1} <span>✦</span></div><h3>${esc(m.title)}</h3><p>${esc(m.description)}</p><ul>${m.rules.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${['harbour', 'switchback'].includes(key) ? '<p class="note">Triples and repeated lines are allowed.</p>' : ''}${picker}</article>`;
      })
      .join('')}</div></section>`;
  }
  function clues() {
    const n = p.size,
      out = [];
    for (let i = 0; i < p.givens.length / n; i++) {
      const cells = Array.from({ length: n }, (_, j) => i * n + j);
      out.push({
        cells,
        text: `${p.mode === 'mirror' ? `Board ${i < n ? 'A' : 'B'}, ` : ''}Row ${(i % n) + 1}: ${p.rowTargets[i % n]} suns${p.mode === 'switchback' ? `, ${p.rowChanges[i]} changes` : ''}`,
      });
    }
    for (let i = 0; i < p.givens.length / n; i++) {
      const cells = Array.from(
        { length: n },
        (_, j) => Math.floor(i / n) * n * n + j * n + (i % n),
      );
      out.push({
        cells,
        text: `${p.mode === 'mirror' ? `Board ${i < n ? 'A' : 'B'}, ` : ''}Column ${(i % n) + 1}: ${p.colTargets[i % n]} suns${p.mode === 'switchback' ? `, ${p.colChanges[i]} changes` : ''}`,
      });
    }
    for (const [i, l] of p.links.entries())
      out.push({
        cells: [l.a, l.b],
        text: `${p.mode === 'mirror' ? `Link ${i + 1}: ` : ''}${address(l.a)} and ${address(l.b)}: ${l.relation}`,
      });
    for (const w of p.windows)
      out.push({ cells: w.cells, text: `Window at ${address(w.cells[0])}: ${w.suns} suns` });
    return out;
  }
  function address(i) {
    return `${p.mode === 'mirror' ? `Board ${i < 16 ? 'A' : 'B'}, ` : ''}row ${(Math.floor(i / p.size) % p.size) + 1}, column ${(i % p.size) + 1}`;
  }
  function overlays() {
    const n = p.size;
    return (
      p.links
        .map((l) => {
          const a = l.a,
            b = l.b,
            ax = (a % n) + 0.5,
            ay = Math.floor(a / n) + 0.5,
            bx = (b % n) + 0.5,
            by = Math.floor(b / n) + 0.5;
          return `<span class="edge" style="left:${((ax + bx) * 50) / n}%;top:${((ay + by) * 50) / n}%" aria-hidden="true">${l.relation === 'same' ? '=' : '≠'}</span>`;
        })
        .join('') +
      p.windows
        .map(
          (w) =>
            `<span class="window-mark" style="left:${(((w.cells[0] % n) + 1) * 100) / n}%;top:${((Math.floor(w.cells[0] / n) + 1) * 100) / n}%" aria-hidden="true">W${w.suns}</span>`,
        )
        .join('')
    );
  }
  function board() {
    const mirror = p.mode === 'mirror',
      N = p.size * p.size;
    const boards = Array.from({ length: mirror ? 2 : 1 }, (_, b) => {
      const name = `Board ${b ? 'B' : 'A'}`;
      const cells = run.cells
        .slice(b * N, (b + 1) * N)
        .map((v, j) => {
          const i = b * N + j;
          const links = mirror
            ? p.links.flatMap((l, k) =>
                l.a === i || l.b === i ? [{ number: k + 1, relation: l.relation }] : [],
              )
            : [];
          const label = mirror
            ? address(i)
            : `Row ${Math.floor(i / p.size) + 1}, column ${(i % p.size) + 1}`;
          return `<button class="cell ${p.givens[i] !== -1 ? 'fixed' : ''} ${highlight.includes(i) ? 'highlight' : ''}" data-cell="${i}" tabindex="${i === selected ? 0 : -1}" aria-label="${label}, ${valueName(v)}${p.givens[i] !== -1 ? ', fixed' : ''}${links.map((l) => `, link ${l.number} ${l.relation}`).join('')}">${v === 1 ? '☀' : v === 0 ? '☾' : '<span class="empty">·</span>'}${links.length ? `<span class="link-numbers" aria-hidden="true">${links.map((l) => `${l.number}${l.relation === 'same' ? '=' : '≠'}`).join(' ')}</span>` : ''}</button>`;
        })
        .join('');
      return `<div class="board-wrap">${mirror ? `<h3>${name}</h3>` : ''}<div class="board" role="group" aria-label="${mirror ? name : `${esc(p.title)} board`}" style="--n:${p.size}">${cells}${mirror ? '' : `<div class="overlays">${overlays()}</div>`}</div></div>`;
    }).join('');
    return mirror ? `<div class="mirror-boards">${boards}</div>` : boards;
  }
  function feedback() {
    const d = draftFor();
    const params = new URLSearchParams({
      title: `Eclipse Lab feedback: ${p.title}`,
      body: feedbackText(p, run),
    });
    const share = `https://github.com/Chris0Jeky/Alibi/issues/new?${params}`;
    return `<section class="feedback"><span class="eyebrow">Your impressions</span><h2>Help shape this room</h2><p>${durable() ? 'Ratings and notes save on this device. Sharing them is optional.' : 'Ratings and notes are not saved on this device in this session. Export a lab backup to keep them. Sharing them is optional.'}</p><fieldset><legend>Enjoyment</legend><div class="rating">${[1, 2, 3, 4, 5].map((x) => `<label><input type="radio" name="rating" value="${x}" ${d.rating === x ? 'checked' : ''}> ${x}</label>`).join('')}</div></fieldset><label>Difficulty <select data-difficulty><option value="">Choose an impression</option><option value="gentle" ${d.difficulty === 'gentle' ? 'selected' : ''}>Gentle</option><option value="just-right" ${d.difficulty === 'just-right' ? 'selected' : ''}>Just right</option><option value="tough" ${d.difficulty === 'tough' ? 'selected' : ''}>Tough</option></select></label><label>Notes <textarea data-feedback maxlength="2000" rows="4">${esc(d.feedback)}</textarea></label><p class="small">${d.dirty ? 'Unsaved draft. Save or discard before updating or exporting.' : 'Optional. You can change this later.'}</p><div class="actions"><button data-action="save-feedback">Save feedback</button><button data-action="discard-feedback">Discard draft</button></div><p class="small">${durable() ? 'Saved feedback stays on this device.' : 'Saved feedback is not stored on this device. Export a lab backup to keep it.'} ${canSendFeedback() ? 'Review it in the feedback composer, then press Send to share it with the maintainer.' : 'To send it, review and submit a GitHub issue (GitHub sign-in required).'}</p>${canSendFeedback() ? `<button data-action="send-feedback" ${d.dirty ? 'disabled' : ''}>Review and send saved feedback</button><p class="small">Save or discard any draft first. Sends only the experiment details, rating, difficulty impression and note shown for review, plus app version, screen and device type. No board or history.</p><p class="feedback-message" role="status" aria-live="polite">${esc(feedbackMessage)}</p>` : ''}<a href="${esc(share)}" target="_blank" rel="noopener noreferrer">Share feedback on GitHub</a></section>`;
  }
  function play() {
    const m = MODES[p.mode],
      list = PUZZLES.filter((x) => x.mode === p.mode),
      ix = list.findIndex((x) => x.id === p.id);
    return `<section class="play"><a href="#/quiet/eclipse">← All experiments</a><div class="play-heading"><div><span class="eyebrow">${esc(m.title)} · ${p.size} × ${p.size}</span><h2>${esc(p.title)}</h2><p>${esc(p.lesson)}</p></div><nav class="level-nav" aria-label="Levels">${ix > 0 ? `<a href="#/quiet/eclipse/${list[ix - 1].id}">← Previous</a>` : ''}${ix < list.length - 1 ? `<a href="#/quiet/eclipse/${list[ix + 1].id}">Next →</a>` : ''}</nav></div><div class="play-grid ${p.mode === 'mirror' ? 'mirror' : ''}"><div><div class="toolbar" role="group" aria-label="Choose a symbol">${[
      [1, '☀ Sun'],
      [0, '☾ Moon'],
      [-1, 'Clear'],
    ]
      .map(([v, t]) => `<button data-brush="${v}" aria-pressed="${brush === v}">${t}</button>`)
      .join(
        '',
      )}</div>${board()}<p class="small">Choose a symbol, then select a cell. Arrow keys move; S, M and Backspace mark. Enter or Space cycles.${p.mode === 'mirror' ? ' B switches boards at the same position; link numbers show = same or ≠ opposite.' : ''}</p><div class="actions"><button data-action="preview-linked">Preview linked group</button><button data-action="linked">Fill linked group</button><button data-action="undo" ${!run.undo.length ? 'disabled' : ''}>Undo</button><button data-action="redo" ${!run.redo.length ? 'disabled' : ''}>Redo</button><button data-action="restart">Restart</button></div><div class="actions"><button data-action="check">Check</button><button data-action="hint">Hint</button></div><p class="message" role="status" aria-live="polite">${esc(message)}</p></div><aside class="clue-panel"><h3>Rules &amp; clue lens</h3><ul>${m.rules.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${['harbour', 'switchback'].includes(p.mode) ? '<p><strong>Triples and repeated lines are allowed.</strong></p>' : ''}<p>Choose a clue to outline its cells.</p><div class="clues">${clues()
      .map((c, i) => `<button data-clue="${i}">${esc(c.text)}</button>`)
      .join('')}</div></aside></div>${feedback()}</section>`;
  }
  function render() {
    if (disposed) return;
    const focused = root.activeElement;
    let selector = null;
    if (focused) {
      for (const attr of [
        'data-cell',
        'data-brush',
        'data-action',
        'data-clue',
        'data-difficulty',
        'data-feedback',
        'data-file',
        'href',
      ]) {
        if (focused.hasAttribute(attr)) {
          selector = `[${attr}="${CSS.escape(focused.getAttribute(attr))}"]`;
          break;
        }
      }
      if (!selector && focused.matches('[name="rating"]'))
        selector = `[name="rating"][value="${CSS.escape(focused.value)}"]`;
      if (!selector && focused.matches('main')) selector = 'main';
    }
    const range =
      focused && typeof focused.selectionStart === 'number'
        ? [focused.selectionStart, focused.selectionEnd]
        : null;
    root.innerHTML = shell(p ? play() : lobby());
    let replacement = selector && root.querySelector(selector);
    if (selector && (!replacement || replacement.disabled))
      replacement = root.querySelector(`[data-cell="${selected}"]`) || root.querySelector('main');
    if (replacement) {
      replacement.focus({ preventScroll: true });
      if (range && typeof replacement.setSelectionRange === 'function')
        replacement.setSelectionRange(...range);
    }
    setPreferences(prefs);
  }
  async function save(next) {
    if (busy) return false;
    busy = true;
    message = 'Saving…';
    render();
    try {
      next.updatedAt = new Date().toISOString();
      pending = store.saveRun(next);
      await pending;
      run = next;
      return true;
    } catch (e) {
      message = `Edit refused: ${e.message}`;
      return false;
    } finally {
      busy = false;
    }
  }
  function mark(cell, value, linked = false) {
    return enqueue(async () => {
      if (!p) return;
      selected = cell;
      const result = applyMark(p, run.cells, { cell, value, linked });
      if (!result.ok) {
        message = result.message;
        render();
        return;
      }
      if (result.cells.every((x, i) => x === run.cells[i])) {
        message = 'No change.';
        render();
        return;
      }
      const next = {
        ...run,
        cells: result.cells,
        undo: [...run.undo, run.cells].slice(-40),
        redo: [],
      };
      if (await save(next)) {
        message = linked ? 'Linked group filled as one move.' : '';
        highlight = linked ? component(p, cell).map((x) => x.cell) : [];
      }
      render();
    });
  }
  function history(kind) {
    return enqueue(async () => {
      if (!run[kind].length) return;
      const source = run[kind],
        other = kind === 'undo' ? 'redo' : 'undo';
      const next = {
        ...run,
        cells: source.at(-1),
        [kind]: source.slice(0, -1),
        [other]: [...run[other], run.cells].slice(-40),
      };
      if (await save(next)) message = kind === 'undo' ? 'Move undone.' : 'Move restored.';
      render();
    });
  }
  async function route() {
    await drainTurn();
    await store.flush().catch(() => {});
    await drainTurn();
    if (disposed) return;
    const found = selectPuzzle();
    if (found?.id !== p?.id) {
      // No await between draining and this bump: clicks queued during the
      // flush above were drained against the old puzzle, and anything queued
      // from now on belongs to the puzzle rendered below.
      routeGeneration++;
      p = found;
      run = p ? store.getRun(p) : null;
      if (run) p = run.puzzle;
      selected = 0;
      highlight = [];
      message = '';
      feedbackMessage = '';
      preview = null;
      reviewGeneration++;
    }
    render();
  }
  function onInput(e) {
    if (!p) return;
    let field, value;
    if (e.target.matches('[name="rating"]')) [field, value] = ['rating', Number(e.target.value)];
    else if (e.target.matches('[data-difficulty]'))
      [field, value] = ['difficulty', e.target.value || null];
    else if (e.target.matches('[data-feedback]')) [field, value] = ['feedback', e.target.value];
    else return;
    const d = draftFor();
    const wasDirty = d.dirty;
    d[field] = value;
    d.edited.add(field);
    d.dirty = true;
    if (!wasDirty) {
      const notices = root.querySelector('[data-draft-notices]');
      if (notices) notices.innerHTML = draftNotice();
    }
    feedbackMessage = '';
    const feedbackStatus = root.querySelector('.feedback-message');
    if (feedbackStatus) feedbackStatus.textContent = '';
    const send = root.querySelector('[data-action="send-feedback"]');
    if (send) send.disabled = true;
    const small = root.querySelector('.feedback .small');
    if (small) small.textContent = 'Unsaved draft. Save or discard before updating or exporting.';
  }
  async function onClick(e) {
    const cell = e.target.closest('[data-cell]');
    if (cell) {
      await mark(Number(cell.dataset.cell), brush);
      return;
    }
    const b = e.target.closest('[data-brush]');
    if (b) {
      brush = Number(b.dataset.brush);
      render();
      return;
    }
    const clue = e.target.closest('[data-clue]');
    if (clue) {
      highlight = clues()[Number(clue.dataset.clue)].cells;
      message = 'Clue cells outlined.';
      render();
      return;
    }
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'preview-linked') {
      try {
        highlight = component(p, selected).map((x) => x.cell);
        message = 'Linked group outlined; choose Fill linked group to apply the selected symbol.';
      } catch (err) {
        message = err.message;
      }
      render();
    } else if (action === 'linked') {
      try {
        highlight = component(p, selected).map((x) => x.cell);
        await mark(selected, brush, true);
      } catch (err) {
        message = err.message;
        render();
      }
    } else if (action === 'undo' || action === 'redo') await history(action);
    else if (action === 'restart') {
      await enqueue(async () => {
        if (!run || !confirm('Restart this level? You can undo the restart.')) return;
        const next = {
          ...run,
          cells: [...p.givens],
          undo: [...run.undo, run.cells].slice(-40),
          redo: [],
        };
        if (await save(next)) message = 'Level restarted.';
        render();
      });
    } else if (action === 'check') {
      const result = check(p, run.cells);
      highlight = [...new Set(result.issues.flatMap((x) => x.cells))];
      message = result.complete
        ? 'Solved! All clues are satisfied.'
        : result.issues.length
          ? result.issues[0].message
          : 'No conflicts found so far.';
      render();
    } else if (action === 'hint') {
      const h = hint(p, run.cells);
      highlight = h ? [h.cell] : [];
      message = h
        ? `${h.reason} Try ${valueName(h.value)} at ${address(h.cell)}.`
        : 'No local hint is available here. Check for conflicts or review the clues.';
      render();
    } else if (action === 'save-feedback') {
      // Capture the fields the player asked to save now. Edits typed while an
      // earlier save is still pending stay an unsaved draft.
      const chosen = draftFor(),
        snapshot = {
          rating: chosen.rating,
          difficulty: chosen.difficulty,
          feedback: chosen.feedback,
        };
      await enqueue(async () => {
        const d = draftFor(),
          next = { ...run, ...snapshot };
        if (await save(next)) {
          for (const field of d.edited) if (d[field] === next[field]) d.edited.delete(field);
          d.dirty = d.edited.size > 0;
          message = d.dirty
            ? durable()
              ? 'Earlier feedback saved; your newer edits are still a draft.'
              : 'Earlier feedback is kept in this session only; your newer edits are still a draft. Export your lab backup to keep it.'
            : durable()
              ? 'Feedback saved locally.'
              : 'Feedback kept in this session only. Export your lab backup to keep it.';
        }
        render();
      });
    } else if (action === 'send-feedback') {
      const draft = draftFor();
      if (draft.dirty) return;
      const key = idOf(p),
        hash = location.hash,
        saved = run,
        opener = e.target.closest('[data-action]'),
        here = () => !disposed && p && idOf(p) === key && location.hash === hash,
        current = () => here() && run === saved && draftFor() === draft && !draft.dirty,
        tell = (text) => {
          feedbackMessage = text;
          const status = root.querySelector('.feedback-message');
          if (status) status.textContent = text;
        };
      let opened = false;
      opener.disabled = true;
      tell('Opening feedback for review. Nothing has been sent.');
      try {
        opened = await reviewFeedback(p, saved, opener, current);
        if (here())
          tell(opened ? '' : 'Feedback changed. Save or discard your draft, then try again.');
      } catch (err) {
        if (here()) tell(err.message || 'Feedback could not open. Try again.');
      } finally {
        if (opener.isConnected) {
          opener.disabled = !here() || draftFor().dirty;
          if (
            !opened &&
            !opener.disabled &&
            (document.activeElement === document.body || document.activeElement === root.host) &&
            (!root.activeElement || root.activeElement === opener)
          )
            opener.focus();
        }
      }
    } else if (action === 'discard-feedback') {
      drafts.delete(idOf(p));
      message = 'Feedback draft discarded.';
      render();
    } else if (action === 'export') {
      try {
        flushDrafts();
        download('eclipse-lab-backup.json', store.exportData());
        store.markExported();
        message = 'Lab backup downloaded.';
      } catch (err) {
        message = err.message;
        alert(err.message);
      }
      render();
    } else if (action === 'recovery') {
      try {
        const data = store.recoveryData();
        if (!data) throw Error('No recovery copy is available.');
        download('eclipse-lab-recovery.json', data);
      } catch (err) {
        alert(err.message);
      }
    } else if (action === 'cancel-restore') {
      if (restoring) return;
      preview = null;
      reviewGeneration++;
      render();
    } else if (action === 'restore') {
      // Capture the reviewed backup and claim it synchronously, so a second
      // Confirm click (even in the same task) cannot queue a duplicate. The
      // claim is consumed on success and failure alike: a failed restore
      // never retries automatically; the user reviews a backup again.
      const chosen = preview;
      if (!chosen || pendingRestore) return;
      pendingRestore = chosen;
      restoring = true;
      render();
      await enqueue(async () => {
        try {
          if (busy || preview !== chosen) return;
          busy = true;
          try {
            flushDrafts();
            pending = chosen.restore();
            await pending;
            preview = null;
            run = p ? store.getRun(p) : null;
            if (run) p = run.puzzle;
            message = 'Lab backup restored. A recovery copy was kept.';
          } catch (err) {
            message = err.message;
            alert(err.message);
          } finally {
            restoring = false;
            busy = false;
          }
          render();
        } finally {
          pendingRestore = null;
        }
      }).finally(() => {
        // The queued task is skipped after dispose or a route change; clear the
        // pending visual state without touching a replacement route's render.
        if (pendingRestore !== chosen) return;
        pendingRestore = null;
        if (restoring) {
          restoring = false;
          render();
        }
      });
    }
  }
  async function onChange(e) {
    onInput(e);
    if (!e.target.matches('[data-file]') || busy) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const generation = ++reviewGeneration,
      hash = location.hash,
      currentReview = () => !disposed && generation === reviewGeneration && hash === location.hash;
    if (preview) {
      preview = null;
      render();
    }
    try {
      if (file.size > 6 * 1024 * 1024) throw Error('Choose a lab backup smaller than 6 MB.');
      const raw = await file.text();
      if (!currentReview()) return;
      const reviewed = await store.reviewBackup(raw);
      if (!currentReview()) return;
      preview = reviewed;
      message = '';
      render();
    } catch (err) {
      if (!currentReview()) return;
      preview = null;
      message = err.message;
      alert(err.message);
      render();
    }
  }
  function onKey(e) {
    const el = e.target.closest('[data-cell]');
    if (!el || e.ctrlKey || e.metaKey || e.altKey) return;
    const i = Number(el.dataset.cell),
      n = p.size;
    let next = i;
    if (e.key === 'ArrowLeft' && i % n > 0) next--;
    else if (e.key === 'ArrowRight' && i % n < n - 1) next++;
    else if (e.key === 'ArrowUp' && i % (n * n) >= n) next -= n;
    else if (e.key === 'ArrowDown' && i % (n * n) < n * (n - 1)) next += n;
    else if (p.mode === 'mirror' && e.key.toLowerCase() === 'b') next = (i + 16) % 32;
    else if (e.key.toLowerCase() === 's') {
      e.preventDefault();
      mark(i, 1);
      return;
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      mark(i, 0);
      return;
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      mark(i, -1);
      return;
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      mark(i, run.cells[i] === -1 ? 1 : run.cells[i] === 1 ? 0 : -1);
      return;
    } else return;
    e.preventDefault();
    selected = next;
    root
      .querySelectorAll('[data-cell]')
      .forEach((x) => (x.tabIndex = Number(x.dataset.cell) === next ? 0 : -1));
    root.querySelector(`[data-cell="${next}"]`)?.focus();
  }
  const onFocus = (e) => {
    const el = e.target.closest('[data-cell]');
    if (el) selected = Number(el.dataset.cell);
  };
  root.addEventListener('focusin', onFocus);
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', onKey);
  route();
  return {
    route,
    async flush() {
      await drainTurn();
      flushDrafts();
      await drainTurn();
      await store.flush();
    },
    dispose() {
      disposed = true;
      root.removeEventListener('focusin', onFocus);
      root.removeEventListener('click', onClick);
      root.removeEventListener('input', onInput);
      root.removeEventListener('change', onChange);
      root.removeEventListener('keydown', onKey);
      root.innerHTML = '';
    },
    setPreferences,
    focusDestination() {
      const target = root.querySelector(`[data-cell="${selected}"]`) || root.querySelector('main');
      target?.focus();
      return !!target;
    },
    refreshOffline(value) {
      offlineReady = !!value;
      render();
    },
  };
}
