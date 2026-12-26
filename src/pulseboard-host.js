// Host glue for the Pulseboard SDK v3 (observatory/pulseboard.js). The web build emits the SDK as its
// own hashed deferred asset outside the offline shell; the SDK owns consent, the Beta bar and delivery,
// and stays inert off the primary origin and in automated browsers. This file only:
// - keeps the persistent #pulseboard-slot (the SDK's [data-pulseboard-slot]) inside the Settings or
//   Privacy panel, so the collapsed Beta button renders inline there and never floats over a board;
// - releases the reserved top bar space when the SDK never ran (offline, blocked, Android);
// - reports hash routes through Pulseboard.route with the registered route names;
// - reports a bounded puzzle journey: aggregate counts plus Journeys events whose props are official
//   puzzle ids with their catalogue family and tier, and numbers only (never answers, boards, notes or
//   typed text). Imported and workshop puzzles are 'custom' with no family or tier.
// Every call is guarded, so the game is unchanged when window.Pulseboard is undefined or throws.
(function () {
  const g = globalThis;
  if (g.ALIBI_CONFIG?.standalone !== false || typeof document === 'undefined') return;
  // The statistics embed (0.11.3-0.14.0) kept its choice under other keys. An opt-out there becomes an
  // all-off SDK choice in the SDK's stored shape before the SDK loads; then every old key goes.
  // Where the browser cannot keep a choice (full or closed storage), nobody is counted: a "no" given on an
  // earlier visit would have been lost, and asking again is no answer. The SDK starts before settle() and
  // would ask for the region and count the landing view, so until settle() repeats the all-off choice the
  // browser itself says no: under Global Privacy Control the SDK sends nothing (#401).
  const V3 = 'pulseboard:consent:v3:alibi',
    OFF = { counts: false, diagnostics: false, journeys: false },
    record = (choice) =>
      JSON.stringify({ ...choice, decided: true, month: new Date().toISOString().slice(0, 7) }),
    write = (key, value) => {
      try {
        g.localStorage.setItem(key, value);
        return g.localStorage.getItem(key) === value;
      } catch {
        return false;
      }
    };
  let chosen = false, // the visitor's answer, given here or in the old embed, still waits to be stored
    refused = true,
    release = () => {};
  try {
    const ls = g.localStorage,
      old = [];
    for (let i = 0; i < ls.length; i++) {
      const key = ls.key(i);
      if (/^pulseboard:(statistics:v1:alibi|consent:v1:alibi:)/.test(key)) old.push(key);
    }
    if (ls.getItem(V3) !== null) refused = false;
    else {
      chosen = old.some((key) => {
        try {
          return JSON.parse(ls.getItem(key))?.allow === false;
        } catch {
          return false;
        }
      });
      // Without an answer to keep, try the room for one under another key of the same length.
      const key = chosen ? V3 : V3.replace('v3', 'v0');
      refused = !write(key, record(OFF));
      if (key !== V3) ls.removeItem(key);
    }
    chosen &&= refused;
    if (!chosen) for (const key of old) ls.removeItem(key);
  } catch {}
  if (refused)
    try {
      const nav = g.navigator;
      if (nav.globalPrivacyControl !== true) {
        Object.defineProperty(nav, 'globalPrivacyControl', { value: true, configurable: true });
        release = () => delete nav.globalPrivacyControl;
      }
    } catch {}
  // The SDK holds an answer it cannot store for this page only. An older answer must not outlive it, and
  // that one's room may be all it needs, so the old record goes first. Once an answer is stored, or another
  // tab says something newer, this page never writes again: that would undo a later "no".
  const keep = () => {
    if (!chosen) return true;
    try {
      const { counts, diagnostics, journeys, decided } = sdk().consent.get();
      if (!decided) return true;
      const now = record({ counts, diagnostics, journeys });
      if (g.localStorage.getItem(V3) !== now) {
        g.localStorage.removeItem(V3);
        if (!write(V3, now)) return false;
      }
      return !(chosen = false);
    } catch {
      return false;
    }
  };
  const tell = (message, tries = 40) => {
    // The app names its message line once it has read its saves, which can be after an early press.
    if (g.AlibiNotice) g.AlibiNotice(message, true);
    else if (tries) g.setTimeout?.(() => tell(message, tries - 1), 250);
  };
  // The SDK's own buttons, after the SDK has handled the press. A translated page puts its words in an
  // element inside the button. Under Global Privacy Control the SDK stores nothing, "Turn all off" included.
  document.addEventListener('click', (event) => {
    const button = event?.target?.closest?.('.pb-ok, .pb-save, .pb-off');
    if (!button) return;
    chosen = true;
    if (keep()) return;
    try {
      const { counts, diagnostics, journeys } = sdk().consent.get();
      tell(
        counts || diagnostics || journeys
          ? 'This browser could not save that choice, so it holds for this visit only.'
          : 'This browser could not save that choice. Nothing more is counted on this visit, but you may be asked again on the next.',
      );
    } catch {}
  });
  g.addEventListener('pagehide', keep);
  g.addEventListener('storage', (event) => {
    if (event?.key === V3 || event?.key === null) chosen = false;
  });
  g.addEventListener('pageshow', (event) => {
    if (event?.persisted) chosen = false;
  });
  const sdk = () => {
    const p = g.Pulseboard;
    return p && typeof p.track === 'function' && typeof p.count === 'function' ? p : null;
  };
  const routeOf = (hash) => {
    const [page = '', section = ''] = String(hash || '')
      .slice(2)
      .split(/[/?]/);
    return !page || page === 'home'
      ? 'home'
      : page === 'play' || page === 'story'
        ? 'puzzle'
        : page === 'quiet'
          ? section === 'castle'
            ? 'castle'
            : 'quiet-wing'
          : 'other';
  };
  // Only official catalogue ids leave the device; imported or workshop puzzles carry authored ids.
  // An official puzzle also names its catalogue family (type) and lower-cased tier (difficulty).
  let official;
  const puzzleId = (run) => {
    const id = run?.puzzle?.id;
    if (!official) {
      official = new Map();
      for (const p of g.ALIBI_CATALOG?.puzzles || [])
        if (typeof p?.id === 'string') official.set(p.id, p);
    }
    const p = typeof id === 'string' && official.get(id);
    return p
      ? { puzzle: id, family: p.type, tier: String(p.difficulty).toLowerCase() }
      : { puzzle: 'custom' };
  };
  const whole = (n) => (Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 864000) : 0);
  // One attempt opens on the first real board change and closes at most once: a conflicted check or a
  // committed completion. Repeated checks, undo/redo reviews and hints never open or close one. A restart
  // (puzzle.abandoned) drops the open attempt without emitting. A new run, a route change or a consent
  // change resets the local state; nothing is buffered while the SDK is absent or everything is off.
  let run, open, fails, hints, gate;
  const reset = () => ((open = null), (fails = hints = 0));
  reset();
  const emit = (p, event, props) => {
    let sent = false;
    try {
      sent = p.count(event) === true;
    } catch {}
    try {
      sent = p.track(event, props) === true || sent;
    } catch {}
    return sent;
  };
  g.AlibiJourney = (current, event, seconds) => {
    if (current?.rehearsal) return false; // a workshop rehearsal is never counted
    const p = sdk();
    let state = null;
    try {
      state = p?.consent?.get?.();
    } catch {}
    const key = state ? `${!!state.counts}${!!state.journeys}` : '';
    if (key !== gate) ((gate = key), reset());
    if (run !== current) ((run = current), reset());
    if (!p || !state || (!state.counts && !state.journeys)) return (reset(), false);
    if (event === 'puzzle.abandoned') return (reset(), true);
    if (event && !/^(puzzle\.(started|failed|completed)|hint\.requested)$/.test(event))
      return false;
    const puzzle = puzzleId(current);
    if (!event || event === 'puzzle.started') {
      if (open) return true;
      open = puzzle;
      emit(p, 'puzzle.started', puzzle);
      return true;
    }
    if (event === 'hint.requested') return emit(p, event, { ...puzzle, hint: ++hints });
    if (!open) return false;
    open = null;
    const time = whole(seconds);
    if (event === 'puzzle.failed')
      return emit(p, event, { ...puzzle, seconds: time, attempts: ++fails });
    const attempts = fails + 1;
    const used = hints;
    reset();
    return emit(p, event, { ...puzzle, seconds: time, hints: used, attempts });
  };
  // The SDK renders its Beta button into #pulseboard-slot. The app parks it on the body (hidden) before
  // replacing its content and moves it into #usage-sharing-slot after rendering Settings or Privacy.
  g.AlibiUsageSlot = (rescue) => {
    try {
      const el = document.getElementById?.('pulseboard-slot');
      if (!el) return false;
      const slot = rescue ? null : document.getElementById?.('usage-sharing-slot');
      if (slot) {
        if (el.parentElement !== slot) slot.prepend(el);
      } else if (el.parentElement !== document.body) document.body.append(el);
      el.hidden = !slot;
      return true;
    } catch {
      return false;
    }
  };
  g.addEventListener('hashchange', () => {
    reset();
    keep();
    try {
      sdk()?.route?.(routeOf(g.location?.hash));
    } catch {}
  });
  // The SDK (the next deferred script) records one landing view for <html data-pulseboard-route>,
  // read once at mount, so a deep link counts its real route instead of 'home'.
  try {
    document.documentElement.dataset.pulseboardRoute = routeOf(g.location?.hash);
  } catch {}
  // After every deferred script ran: nothing releases the reserved bar space if the SDK never loaded;
  // when the SDK shows its notice or Beta button, html[data-pulseboard-active] reveals the Settings
  // panel and its hint (hidden for Android, Sites, blocked or offline loads, where nothing shows).
  // This bundle is itself deferred (readyState 'interactive', SDK not yet run), so wait for
  // DOMContentLoaded, with load as a fallback; settle runs once.
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    if (refused) {
      try {
        sdk()?.consent?.set?.(OFF);
        // The SDK holds the choice now, so a later one in Settings counts again. It skipped its landing
        // route while blocked; with everything off, naming it sends nothing.
        release();
        sdk()?.route?.(routeOf(g.location?.hash));
      } catch {}
    }
    try {
      const bar = document.querySelector?.('[data-pulseboard-bar]');
      if (!sdk()) {
        if (bar) {
          bar.hidden = true;
          if (bar.style) bar.style.height = bar.style.minHeight = '0';
        }
        return;
      }
      if (bar?.children?.length || document.getElementById?.('pulseboard-slot')?.children?.length)
        document.documentElement.dataset.pulseboardActive = '';
    } catch {}
  };
  if (document.readyState === 'complete') settle();
  else {
    document.addEventListener('DOMContentLoaded', settle, { once: true });
    g.addEventListener('load', settle, { once: true });
  }
})();
