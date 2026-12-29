// Experimental escape rooms inside the Castle (#467). Built as its own lazily imported module so
// the Castle script never carries room sources. The Castle notebook owns persistence (#467).
import { createEscapeHost, roomMarkup, inspectorMarkup } from './escape-room.mjs';
import { escape, button } from './html.mjs';
import pins from '../../content/escape-room-pins.json' with { type: 'json' };

const BASE = '#/quiet/castle/case/escape';
const NOTICE = 'Experimental. Untimed. Escape progress is included in Castle notebook exports.';

// One host per loaded module, so navigation retains visit tokens across mounts.
export function createEscapePlayer(rooms) {
  const host = createEscapeHost(rooms);
  return (options) => mount(rooms, host, options);
}

// The Castle owns the route, dialog (show/close) and focus return; this owns only its controls.
function mount(rooms, host, { root, store, save, show, close }) {
  const shadow = root.getRootNode();
  const abort = new AbortController();
  const routeHash = location.hash;
  const id = routeHash.split('/')[5];
  const source = rooms.find((r) => r.id === id);
  const story = () => store.state.preferences.story !== false;
  let token,
    drafts,
    hints,
    inspecting = null,
    message = '',
    offline = '',
    mainKey,
    shownInspector;
  const view = () => host.view(story());
  const $ = (selector) => root.querySelector(selector);
  const fieldFor = (handle, scope) =>
    scope?.querySelector(`[data-escape-answer="${CSS.escape(handle)}"]`);
  const current = () => !abort.signal.aborted && root.isConnected && location.hash === routeHash;
  const actionIndex = (handle) =>
    source.actions.findIndex((a) => handle.endsWith(`/${a.object}/${a.id}`));
  const offered = (handle) =>
    view().objects.some((o) => o.actions.some((a) => a.handle === handle));
  const editable = () => !store.restoring && store.mode !== 'protected';

  function hydrate() {
    const record = store.state.escapeRooms?.[id];
    if (record && (record.revision !== source?.revision || record.sha !== pins[id]))
      throw Error('Unknown escape room revision. Original notebook preserved.');
    token = host.enter(source?.id, record?.trail ?? null);
    drafts = { ...record?.drafts };
    hints = { ...record?.hints };
  }
  function retain() {
    const next = structuredClone(store.state);
    (next.escapeRooms ||= {})[id] = {
      revision: source.revision,
      sha: pins[id],
      trail: host.snapshot(token),
      drafts: { ...drafts },
      hints: { ...hints },
    };
    next.revision++;
    try {
      save(next).then((ok) => {
        if (!ok && current())
          say(store.error || 'Export the Castle notebook to keep this session.');
      });
      return true;
    } catch (error) {
      hydrate();
      say(error.message);
      draw();
      return false;
    }
  }
  async function cacheRoom() {
    try {
      if (!(await globalThis.AlibiCastle.cachePack())) throw Error('Castle pack unavailable.');
      if (!current()) return;
      const cache = await caches.open(
        `alibi-castle-pack-${globalThis.ALIBI_QUIET_CONFIG.castle.build}`,
      );
      if (!(await cache.match(import.meta.url)))
        await cache.add(
          new Request(import.meta.url, {
            signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
          }),
        );
      offline = ' Available offline.';
    } catch {
      offline = ' Offline copy unavailable.';
    }
    if (current()) $('[data-escape-offline]').textContent = offline;
  }

  // Castle marks nav links by view, which would name the case; this route is the escape link.
  function markNav() {
    for (const a of shadow.querySelectorAll('header nav a'))
      if (a.hash === BASE) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
  }
  function say(text) {
    message = text;
    const live = shadow.querySelector('#castle-live');
    if (live) live.textContent = text;
    for (const status of shadow.querySelectorAll('[data-escape-status]')) status.textContent = text;
  }
  function list() {
    return `<section class="page escape-player"><p class="eyebrow">Experimental · escape rooms</p><h1 tabindex="-1">Escape rooms</h1><p>${NOTICE}<span data-escape-offline>${offline}</span></p><p>Six original fictional rooms, separate from Wrenmere Chapter I. Every object and action is a labelled button. Difficulty has not been calibrated with players.</p><ul class="escape-rooms">${rooms
      .map(
        (r) =>
          `<li><a href="${BASE}/${escape(r.id)}">${escape(r.title)}</a> <small>${store.state.escapeRooms?.[r.id] ? 'Progress retained' : 'Not started'}</small></li>`,
      )
      .join('')}</ul></section>`;
  }
  function roomPage(v) {
    const text = story() ? 'storyOn' : 'storyOff';
    return `<section class="page escape-player"><p class="eyebrow">Experimental escape room · revision ${escape(source.revision)}</p><h1 tabindex="-1">${escape(v.title)}</h1><p>${NOTICE}<span data-escape-offline>${offline}</span></p><p>${escape(source.intro[text])}</p><p class="status" role="status" aria-live="polite" data-escape-status>${escape(message)}</p>${v.won ? `<h2>Room complete</h2><p>${escape(source.ending[text])}</p>` : '<p class="small">Open an object to inspect it or ask for a hint.</p>'}${roomMarkup(v)}<div class="actions">${button('Undo', 'escape-undo', '', `data-escape-route="${token}"${v.undoDepth ? '' : ' disabled'}`)}${button('Restart room', 'escape-restart', '', `data-escape-route="${token}"`)}<a href="${BASE}">All escape rooms</a></div></section>`;
  }
  function inspector(v, objectId) {
    const body = inspectorMarkup(v, objectId, (handle) => hints[actionIndex(handle)] || 0);
    if (!body) return '';
    const reveal = button(
      'Reveal all steps',
      'escape-reveal',
      objectId,
      `data-escape-route="${token}" aria-describedby="escape-warning"`,
    );
    return `${body}<p class="small" role="status" data-escape-status data-escape-inspect="${escape(objectId)}">${escape(message)}</p>
      <details class="source"><summary>Worked solution for this room</summary>
      <p id="escape-warning">This gives away the whole room, including later clues and answers.</p>${reveal}</details>`;
  }
  function restoreDrafts() {
    for (const input of shadow.querySelectorAll('[data-escape-answer]')) {
      const value = drafts[actionIndex(input.dataset.escapeAnswer)] || '';
      if (input.value !== value) input.value = value;
    }
  }
  function putCaret(field, start, end, direction) {
    if (start != null) field.setSelectionRange(start, end ?? start, direction || 'none');
  }
  // Redraw both representations, then put focus back on the equivalent control when it remains.
  function draw(focus) {
    if (!current()) return;
    const active = shadow.activeElement;
    const editing = active?.dataset?.escapeAnswer
      ? [
          active.dataset.escapeAnswer,
          !!active.closest('dialog'),
          active.selectionStart,
          active.selectionEnd,
          active.selectionDirection,
        ]
      : null;
    const v = source && view();
    const markup = `<style>.escape-player .escape-rooms{list-style:none;padding:0}.escape-player li a,.escape-player .actions a{display:inline-flex;align-items:center;min-height:44px}.escape-player label{display:grid;gap:8px}.escape-player .status:empty{display:none}
      .escape-player,dialog{overflow-wrap:anywhere}
      .escape-player button,dialog button{max-width:100%}
      .escape-player h1,.escape-player h3,dialog h2{hyphens:auto}
      dialog h2{display:flow-root;min-width:min(100%,5em);padding-right:0}
      dialog .escape-help{color:#f1d59d;background:transparent;border-color:transparent;text-decoration:underline;text-underline-offset:4px}
      dialog .escape-help:hover{background:#284845}
      dialog .escape-step{flex-basis:100%;margin:0;scroll-margin:14px}
      dialog .escape-step p{margin:0 0 8px}
      dialog .escape-step strong{color:#f1d59d}
      dialog [data-escape-inspect]:empty{display:none}
      dialog .row label{min-width:0}
    </style>${v ? roomPage(v) : list()}`;
    const key = v ? JSON.stringify([token, story(), v]) : list();
    if (key !== mainKey) {
      root.innerHTML = markup;
      mainKey = key;
    } else {
      // Status and offline updates are applied in place so an active edit is not rebuilt.
      for (const status of root.querySelectorAll('[data-escape-status]'))
        status.textContent = message;
      const offlineStatus = $('[data-escape-offline]');
      if (offlineStatus) offlineStatus.textContent = offline;
    }
    markNav();
    const dialog = shadow.querySelector('dialog');
    if (inspecting && v) {
      const body = inspector(v, inspecting);
      const o = v.objects.find((entry) => entry.id === inspecting);
      if (!body) {
        // The object is no longer visible, so its controls are gone; Castle returns focus to main.
        inspecting = null;
        close();
      } else if (dialog?.open) {
        // Leave an unchanged inspector DOM alone so focus, caret and IME composition survive.
        if (
          shownInspector !== body ||
          !dialog.querySelector(`[data-escape-inspect="${CSS.escape(inspecting)}"]`)
        ) {
          show(o.n, body);
          shownInspector = body;
        }
      }
    }
    restoreDrafts();
    const scope = inspecting && dialog?.open ? dialog : root;
    const target =
      focus &&
      [...scope.querySelectorAll('[data-do]')].find(
        (el) => el.dataset.do === focus.do && el.dataset.value === focus.value && !el.disabled,
      );
    if (target) {
      target.focus({ preventScroll: true });
      target.closest('.escape-step')?.scrollIntoView({ block: 'nearest' });
    } else if (focus && scope === root)
      // The action is no longer offered: fall back to its object, then the room heading.
      (
        $(
          `[data-do="escape-object"][data-value="${CSS.escape(focus.value.split('/')[1] || '')}"]`,
        ) || $('h1')
      )?.focus({ preventScroll: true });
    else if (!focus && editing) {
      // An unrelated redraw rebuilt the field: return focus and its selection to the new one.
      const field = fieldFor(editing[0], editing[1] ? (dialog?.open ? dialog : null) : root);
      if (field && field !== active) {
        field.focus({ preventScroll: true });
        putCaret(field, editing[2], editing[3], editing[4]);
      }
    }
  }
  function act(target) {
    const { escapeRoute: route, value: handle } = target.dataset;
    const input = target.closest('li')?.querySelector('[data-escape-answer]');
    const before = input
      ? [input.selectionStart, input.selectionEnd, input.selectionDirection]
      : [];
    const result = host.act(route, handle, input ? input.value : null);
    if (result.ok) {
      delete drafts[actionIndex(handle)];
      if (!retain()) return;
    }
    say(result.ok && view().won ? 'Room complete.' : result.message);
    draw(result.ok || !input ? { do: 'escape-act', value: handle } : undefined);
    // A rejected answer keeps its draft; return the keyboard to the active dialog's field.
    if (!result.ok && input) {
      const dialog = shadow.querySelector('dialog');
      const field = fieldFor(handle, inspecting && dialog?.open ? dialog : root);
      if (field) {
        field.focus({ preventScroll: true });
        putCaret(field, before[0], before[1], before[2]);
      }
    }
  }
  function click(event) {
    const target = event.target.closest?.('[data-do]');
    const name = target?.dataset.do;
    if (!name?.startsWith('escape-') || !current()) return;
    // Every control names the visit that rendered it; a stale one is refused by the host.
    if (target.dataset.escapeRoute !== String(token)) {
      say('That is not available here now. Room unchanged.');
      return;
    }
    const value = target.dataset.value;
    if (name === 'escape-back') {
      target.closest('li')?.querySelector('input, [data-do="escape-act"]')?.focus();
      return;
    }
    if (name === 'escape-reveal') {
      if (value !== inspecting || !target.closest('dialog[open] details[open]')) return;
      const obj = view().objects.find((o) => o.id === value);
      if (!obj) return;
      const back = button(
        `Back to ${escape(obj.n)}`,
        'escape-object',
        value,
        `data-escape-route="${token}"`,
      );
      show(
        'Worked solution',
        `<p>${escape(source.solution[story() ? 'storyOn' : 'storyOff'])}</p>${back}`,
      );
      return;
    }
    if (name !== 'escape-object' && !editable()) {
      say(store.error || 'Wait for the Castle notebook restore to finish.');
      return;
    }
    // Castle remembers the focused opener. WebKit taps can leave focus on the page.
    if ((name === 'escape-object' || name === 'escape-restart') && root.contains(target))
      target.focus({ preventScroll: true });
    if (name === 'escape-object') {
      inspecting = value;
      message = '';
      const v = view();
      const body = inspector(v, value);
      if (body) {
        show(v.objects.find((o) => o.id === value).n, body);
        shownInspector = body;
      }
      restoreDrafts();
    } else if (name === 'escape-act') act(target);
    else if (name === 'escape-hint') {
      if (!offered(value)) return;
      const index = actionIndex(value);
      if (hints[index] === 3) return;
      hints[index] = (hints[index] || 0) + 1;
      if (!retain()) return;
      say('Hint shown. The room is unchanged.');
      draw({ do: hints[index] === 3 ? 'escape-back' : 'escape-hint', value });
    } else if (name === 'escape-undo') {
      if (host.undo(token)) {
        if (!retain()) return;
        say('Last action undone.');
      } else say('Nothing to undo.');
      draw({ do: 'escape-undo', value: '' });
      if (!$('[data-do="escape-undo"]:not(:disabled)')) $('h1').focus();
    } else if (name === 'escape-restart') {
      show(
        'Restart this room?',
        `<p>This clears this room's actions, answers in progress, hints and undo history. Other rooms are unchanged.</p>${button('Restart room', 'escape-restart-confirm', '', `data-escape-route="${token}"`)}`,
      );
    } else if (name === 'escape-restart-confirm') {
      host.restart(token);
      drafts = {};
      hints = {};
      if (!retain()) return;
      say('Room restarted.');
      inspecting = null;
      close();
      draw();
      $('h1').focus();
    }
  }
  function input(event) {
    const { escapeAnswer: handle, escapeRoute } = event.target.dataset || {};
    if (!handle || escapeRoute !== String(token) || !current() || !offered(handle)) return;
    const index = actionIndex(handle);
    if (!source.actions[index]?.input) return;
    if (!editable()) {
      event.target.value = drafts[index] || '';
      say(store.error || 'Wait for the Castle notebook restore to finish.');
      return;
    }
    const text = event.target.value.slice(0, 64);
    if ((drafts[index] || '') === text) return;
    if (text) drafts[index] = text;
    else delete drafts[index];
    retain();
  }
  function key(event) {
    if (
      event.key !== 'Enter' ||
      event.isComposing ||
      event.keyCode === 229 ||
      !event.target.dataset?.escapeAnswer
    )
      return;
    event.preventDefault();
    event.target.closest('li')?.querySelector('[data-do="escape-act"]')?.click();
  }
  const options = { signal: abort.signal };
  shadow.addEventListener('click', click, options);
  shadow.addEventListener('input', input, options);
  shadow.addEventListener('keydown', key, options);
  // Castle closes its dialog through its own close(); forget the inspected object when it does.
  shadow.querySelector('dialog')?.addEventListener(
    'close',
    () => {
      inspecting = null;
      markNav();
    },
    options,
  );
  hydrate();
  let restoring = store.restoring;
  const unsubscribe = store.subscribe(() => {
    if (store.restoring) restoring = true;
    else if (restoring && current()) {
      restoring = false;
      hydrate();
      draw();
    }
  });
  draw();
  cacheRoom();
  return {
    refresh: () => draw(),
    dispose() {
      abort.abort();
      unsubscribe();
      token = null;
    },
  };
}
