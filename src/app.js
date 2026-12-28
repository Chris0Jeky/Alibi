/* Alibi's device-local application shell. Engines and storage have no UI dependencies. */
(async function () {
  'use strict';
  const C = globalThis.AlibiCore,
    X = C.extras,
    E = C.registry,
    U = globalThis.AlibiUI,
    M = U.data,
    icon = U.icon,
    art = U.art,
    cfg = globalThis.ALIBI_CONFIG,
    platform = globalThis.AlibiPlatform,
    starter = globalThis.ALIBI_CATALOG,
    // Listing-only official entries; their definitions arrive in a precached chunk.
    deferred = globalThis.ALIBI_DEFERRED,
    books = globalThis.ALIBI_CASEBOOKS;
  const $ = (s) => document.querySelector(s),
    queryAll = (s) => document.querySelectorAll(s),
    byId = (s) => document.getElementById(s),
    focusCell = (i) => byId('cell-' + i)?.focus({ preventScroll: true }),
    esc = (v) =>
      String(v ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
      ),
    range = C.range;
  const B = (label, action, ic = '', cls = '', attrs = '') =>
    `<button class="btn ${cls}" data-action="${action}" ${attrs}>${ic ? icon(ic) : ''}${label}</button>`;
  const round = (action, ic, label, attrs = '') =>
    `<button class="round" data-action="${action}" aria-label="${esc(label)}" title="${esc(label)}" ${attrs}>${icon(ic)}</button>`;
  const tool = (label, action, ic = '', pressed = null, attrs = '') =>
    `<button class="tool ${pressed ? 'active' : ''}" data-action="${action}" ${pressed === null ? '' : `aria-pressed="${!!pressed}"`} ${attrs}>${ic ? icon(ic) : ''}${label}</button>`;
  const store = await new AlibiStorage.Store().init();
  let settings = {
    theme: 'light',
    timer: false,
    sound: false,
    haptics: false,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    contrast: false,
    largeText: false,
    autoCross: true,
  };
  let prefs = { seen: [], favorites: [] },
    packs = [starter],
    records = new Map(),
    revs = new Map(),
    // Immutable JSON keeps full-row restore checks without another object tree.
    acked = new Map(),
    queue = Promise.resolve(),
    pendingSaves = 0,
    saveError = '',
    storageFatal = '',
    quarantined = 0,
    current = null,
    rehearsal = null,
    route = { page: 'home', id: '', book: '' },
    privacyLoad = '',
    routeFocusSerial = 0,
    routeFocusRequests = new Map(),
    practising = false,
    selectedCell = 0,
    bridgeAnchor = null,
    selectedPerson = null,
    sceneMarkMode = 'cycle',
    pencil = false,
    brush = 1,
    paused = false,
    checking = false,
    bad = false,
    feedback = '',
    reviewing = false,
    evidenceTab = 'clues',
    dossierTab = 0,
    trailValue = 1,
    zoomed = false,
    accuseChoice = null,
    sessionSeconds = 0,
    library = { venue: '', search: '', group: 'all', difficulty: 'all', status: 'all', limit: 24 },
    workTab = 'scene',
    draft = null,
    draftVerified = false,
    draftComparison = null,
    draftConflict = null,
    draftAudit = null,
    draftUndo = [],
    draftRedo = [],
    draftNameEdit = null,
    draftShowSolution = false,
    draftMode = 'room',
    draftPaint = 0,
    draftObject = 'plant',
    draftBusy = false,
    draftEpoch = 0,
    makerEpoch = 0,
    pendingDraft = null,
    draftSave,
    draftRev = 0,
    draftStale = null,
    pendingBackup = null,
    pendingPackRemoval = null,
    restoreBusy = false,
    backupPickerBusy = false,
    backupPickerSerial = 0,
    installEvent = null,
    registration = null,
    offlineReady = !!globalThis.ALIBI_BUILD_TARGET,
    waitingUpdate = false,
    updateRequested = false,
    toastTimer = null,
    lesson = null,
    dialogOpener = null,
    hintAction = null,
    drag = null,
    lastPointerAt = 0,
    routeSerial = 0,
    table = null,
    rendering = false;
  let caseReturn = null,
    origin = null,
    returning = null,
    makerFields = {
      title: 'An unexpected guest',
      setting: 'A house after dark',
      story:
        'Five people stayed after dinner. Only four heard the clock strike midnight. Reconstruct their positions and find who shared the victim’s room.',
      names: 'Iris, Theo, Mina, Otto, Evelyn',
      seed: String(Math.floor(Math.random() * 99999) + 1),
    };
  function keyFor(p) {
    return p.id + '@' + p.revision;
  }
  function all() {
    return packs.flatMap((p) => p.puzzles);
  }
  function find(id) {
    return all().find((p) => p.id === id);
  }
  function rec(p) {
    return p ? records.get(keyFor(p)) : undefined;
  }
  function solved(r) {
    return !!(r?.firstCompletedAt || r?.completedAt);
  }
  function activeRun(r) {
    return !!r?.moves && !solved(r);
  }
  function activeRecords() {
    return [...records.values()]
      .filter(activeRun)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  const { validSettings, validateRun, validateBackup } = AlibiBackupValidation(C, starter);
  store.validateRun = validateRun;
  function isCurrentCompletion(run, puzzle) {
    try {
      const projected = globalThis.AlibiClub?.projected?.(puzzle, run.state)?.state || run.state;
      return !!E[puzzle.type].complete(puzzle, projected);
    } catch {
      return false;
    }
  }
  async function readCommittedRuns() {
    if (storageFatal || saveError || store.mode === 'session')
      throw Error('Saved progress is unavailable.');
    await enqueueSave();
    await queue;
    if (storageFatal || saveError || pendingSaves) throw Error('Saved progress is not settled.');
    return (await store.getAll('runs')).map((run) => C.clone(run));
  }
  function openPractice(puzzleId, roomId) {
    const binding = globalThis.AlibiCastlePractice?.roomFor?.(roomId);
    let puzzle = null;
    if (typeof puzzleId === 'string') {
      const [id, revision] = puzzleId.split('@');
      puzzle = starter.puzzles.find(
        (candidate) =>
          candidate.id === id && (!revision || candidate.revision === Number(revision)),
      );
    }
    if (!binding || !puzzle || puzzle.type !== binding.family) return false;
    caseReturn = {
      puzzleKey: keyFor(puzzle),
      roomId: binding.roomId,
      label: binding.label,
      target: binding.implemented
        ? `#/quiet/castle/room/${encodeURIComponent(binding.roomId)}`
        : '#/quiet/castle/directory',
    };
    navigate('play', keyFor(puzzle));
    return true;
  }
  const practice = globalThis.AlibiCastlePractice?.create?.({
    catalogue: starter,
    readRuns: readCommittedRuns,
    validateRun,
    isCurrentCompletion,
    onOpen: openPractice,
  });
  const channel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('alibi-saves') : null;
  let packReady = false,
    packSync = false,
    packDirty = false;
  channel?.addEventListener('message', (e) => {
    if (store.mode !== 'indexeddb') return;
    if (!['pack-removed', 'pack-added'].includes(e.data?.type)) return;
    packDirty = true;
    if (packReady) syncPacks();
  });
  try {
    if (store.fatal) throw Error(store.problem);
    settings = { ...settings, ...validSettings(await store.get('meta', 'settings')) };
    const pr = await store.get('meta', 'preferences');
    if (pr) {
      if (Array.isArray(pr.seen)) prefs.seen = pr.seen.filter((t) => C.TYPES.includes(t));
      if (Array.isArray(pr.favorites))
        prefs.favorites = pr.favorites
          .filter((s) => typeof s === 'string' && s.length < 90)
          .slice(0, 3000);
    }
    const installed = await readPackCatalogue();
    packs = installed.packs;
    quarantined += installed.rejected;
    for (const r of await store.getAll('runs'))
      try {
        validateRun(r);
        records.set(r.key, r);
        revs.set(r.key, r.rev);
        acked.set(r.key, JSON.stringify(r));
      } catch {
        quarantined++;
      }
    if ((store.damaged.runs || []).length + (store.damaged.packs || []).length)
      throw Error('A saved record is damaged. Export browser data before resetting anything.');
    const d = await store.get('meta', 'workshop-draft');
    draftRev = AlibiStorage.draftRevision(d);
    if (d) {
      try {
        draft = C.validateSceneDraft(d.puzzle);
        draftVerified = false;
      } catch {
        quarantined++;
      }
    }
  } catch (e) {
    storageFatal = e.message;
  }
  packReady = true;
  syncPacks();
  function theme() {
    const dark =
      settings.theme === 'night' ||
      (settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'night' : 'light';
    document.documentElement.dataset.reduced = settings.reducedMotion;
    document.documentElement.dataset.contrast = settings.contrast;
    document.documentElement.dataset.large = settings.largeText;
    globalThis.AlibiActivities?.setPreferences?.(settings);
    platform.feedback.setPreferences(settings);
  }
  theme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', theme);
  function toast(message, error = false) {
    clearTimeout(toastTimer);
    $('#toasts').innerHTML = `<div class="toast ${error ? 'error' : ''}">${esc(message)}</div>`;
    toastTimer = setTimeout(() => ($('#toasts').innerHTML = ''), 5500);
  }
  function closeDialog() {
    stagedCabinet = null;
    const d = $('#dialog');
    if (d.open) d.close();
    lesson = null;
  }
  function dialog(title, body, actions = [], cls = '') {
    stagedCabinet = null;
    const d = $('#dialog'),
      previous = d.contains(document.activeElement) ? document.activeElement : null;
    if (!d.open) dialogOpener = document.activeElement;
    d.className = cls;
    d.innerHTML = `<button class="dialog-close" data-action="close-dialog" aria-label="Close">${icon('close')}</button><h2 id="dialog-title" tabindex="-1">${esc(title)}</h2>${body}<div class="dialog-actions">${actions.map((a) => B(a.label, a.action, a.icon || '', `${a.secondary ? 'secondary' : ''} ${a.danger ? 'danger' : ''} ${a.solo ? 'solo' : ''}`, a.attrs || '')).join('')}</div>`;
    if (!d.open) d.showModal();
    // A lesson step replaces its controls. Keep a matching control when possible;
    // otherwise start at the heading rather than leaving focus on the document.
    const next =
      previous &&
      [...d.querySelectorAll('button, input, select, textarea')].find((el) =>
        previous.id
          ? el.id === previous.id
          : previous.dataset.action &&
            Object.entries(previous.dataset).every(([key, value]) => el.dataset[key] === value),
      );
    (next || $('#dialog-title')).focus({ preventScroll: true });
  }
  function revealPlayBoard() {
    if (
      !current ||
      !matchMedia('(max-width: 600px), (max-width: 1000px) and (max-height: 500px)').matches
    )
      return;
    const card = $('.board-card'),
      board = $('.board-wrap'),
      nav = $('.mobile-nav'),
      bottom =
        nav && getComputedStyle(nav).position === 'fixed'
          ? nav.getBoundingClientRect().top
          : innerHeight;
    if (card && board && board.getBoundingClientRect().bottom > bottom)
      window.scrollTo({ top: scrollY + card.getBoundingClientRect().top - 8, behavior: 'instant' });
  }
  function navigate(page, id = '', book = '') {
    if (page === 'library' && !id) {
      library = { venue: '' };
      clearFilters();
    }
    const h = `#/${page}${id ? '/' + encodeURIComponent(id) : ''}${book ? '?book=' + encodeURIComponent(book) : ''}`;
    const focusSerial = ++routeFocusSerial;
    if (location.hash === h) loadRoute(focusSerial);
    else {
      routeFocusRequests.set(h, focusSerial);
      location.hash = h;
    }
  }
  function requestLinkFocus(e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
      return;
    const link = e
      .composedPath()
      .find(
        (node) => node instanceof HTMLAnchorElement && node.getAttribute('href')?.startsWith('#/'),
      );
    if (!link || link.target || link.hasAttribute('download')) return;
    const hash = link.hash;
    if (!hash.startsWith('#/')) return;
    const focusSerial = ++routeFocusSerial;
    if (location.hash === hash) {
      e.preventDefault();
      loadRoute(focusSerial).catch((error) => toast(error.message, true));
    } else routeFocusRequests.set(hash, focusSerial);
  }
  function getRun(p) {
    const key = keyFor(p);
    if (records.has(key)) return records.get(key);
    if (deferred?.has(p)) throw Error('Puzzle definition is not loaded.');
    const r = newRun(p);
    records.set(key, r);
    revs.set(key, 0);
    return r;
  }
  function newRun(p) {
    return {
      schemaVersion: 1,
      key: keyFor(p),
      rev: 0,
      puzzle: C.clone(p),
      state: E[p.type].initial(p),
      undo: [],
      redo: [],
      moves: 0,
      hints: 0,
      elapsed: 0,
      completedAt: null,
      firstCompletedAt: null,
      updatedAt: new Date().toISOString(),
      note: '',
    };
  }
  function temporaryProgress() {
    return store.mode !== 'indexeddb';
  }
  function progressStorageLabel() {
    return store.mode === 'local'
      ? 'Puzzle progress is read-only here; settings still save'
      : store.mode === 'session'
        ? 'Session only'
        : 'Saved on this device';
  }
  function saveLabel() {
    return `<span id="save-state" class="save-state ${saveError ? 'error' : ''}">${icon(saveError ? 'flag' : store.mode !== 'indexeddb' ? 'device' : 'check')}${esc(saveError ? 'Not saved' : pendingSaves ? 'Saving…' : progressStorageLabel())}</span>`;
  }
  function setSaveLabel() {
    const el = $('#save-state');
    if (el) el.outerHTML = saveLabel();
  }
  function enqueueSave() {
    if (!current || current.rehearsal || storageFatal || saveError) return queue;
    current.elapsed = sessionSeconds;
    const snapshot = C.clone(current);
    pendingSaves++;
    const el = $('#save-state');
    if (el) el.textContent = 'Saving…';
    queue = queue.then(async () => {
      try {
        if (saveError) return;
        const saved = await store.saveRun(snapshot, revs.get(snapshot.key) || 0);
        revs.set(snapshot.key, saved.rev);
        acked.set(snapshot.key, JSON.stringify(saved));
        const local = records.get(snapshot.key);
        if (local) {
          local.rev = saved.rev;
          local.updatedAt = saved.updatedAt;
        }
        channel?.postMessage({ type: 'saved', key: snapshot.key, rev: saved.rev });
      } catch (e) {
        saveError = e.message;
        render();
        toast(e.message, true);
      } finally {
        pendingSaves--;
        setSaveLabel();
      }
    });
    return queue;
  }
  function savePreferences() {
    if (current?.rehearsal) return Promise.resolve();
    return store
      .put('meta', 'preferences', C.clone(prefs))
      .catch((e) => toast('Preferences could not be saved: ' + e.message, true));
  }
  const staleDraft =
    'Draft changed in another tab. Export draft keeps this copy; full backup has the saved draft. Reload to save.';
  channel?.addEventListener('message', async (e) => {
    if (e.data?.type === 'draft') {
      if (e.data.rev > draftRev && !draftStale) {
        draftStale = Error(staleDraft);
        render();
      }
      return;
    }
    if (e.data?.type === 'restored') {
      // Keep an existing stale error: a rejected draftSave holds it, and backup matches it by identity.
      draftStale ||= Error(staleDraft);
      saveError =
        'Progress was restored in another tab. Export this session or reload before playing.';
      render();
      return;
    }
    if (e.data?.type === 'saved') {
      if (e.data.key === current?.key && current.rehearsal) return;
      if (e.data.key === current?.key && e.data.rev > (revs.get(current.key) || 0)) {
        saveError =
          'This puzzle changed in another tab. Export this session or reload its latest save.';
        render();
        return;
      }
      const r = await store.get('runs', e.data.key);
      if (saveError) return;
      if (r) {
        try {
          validateRun(r);
          if (r.key === current?.key) {
            if (r.rev > (revs.get(current.key) || 0)) {
              saveError =
                'This puzzle changed in another tab. Export this session or reload its latest save.';
              render();
            }
            return;
          }
          records.set(r.key, r);
          revs.set(r.key, r.rev);
          acked.set(r.key, JSON.stringify(r));
          if (!current || current.completedAt) {
            render();
            const dialogNext = $('#dialog[open] [data-action="next"]')?.lastChild;
            if (dialogNext && current && !route.book && !current.rehearsal)
              dialogNext.textContent = nextLabel();
          }
        } catch {}
      }
    }
  });
  function difficulty(level, p) {
    p = p || current?.puzzle;
    const at = C.DIFFICULTIES.indexOf(level);
    const curationDifficulty = globalThis.AlibiCuration?.difficulty,
      curationLabel = typeof curationDifficulty === 'function' ? curationDifficulty(p) : '',
      label = curationLabel
        ? `${curationLabel}${p?.difficultyStatus && !curationLabel.includes('·') ? ` · ${p.difficultyStatus}` : ''}`
        : `${level}${p?.difficultyStatus ? ` · ${p.difficultyStatus}` : p?.id?.startsWith('curated-') ? ' · provisional' : ''}`;
    return `<span class="difficulty"><span class="bars" aria-hidden="true">${range(
      C.DIFFICULTIES.length,
    )
      .map((i) => `<i class="${i <= at ? 'on' : ''}"></i>`)
      .join('')}</span>${esc(label)}</span>`;
  }
  function timing(p) {
    const curationTiming = globalThis.AlibiCuration?.timing,
      value = typeof curationTiming === 'function' ? curationTiming(p) : p?.minutes;
    return Number.isInteger(value) && value > 0 ? `${value} min` : '';
  }
  function puzzleMeta(p) {
    return [timing(p), p.type === 'witness' ? '' : `${p.size} × ${p.size}`]
      .filter(Boolean)
      .join(' · ');
  }
  function time(sec) {
    sec = Math.floor(sec);
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function progress(p, r) {
    if (!r) return 0;
    if (solved(r)) return 100;
    const s = r.state,
      n = p.size,
      N = n * n;
    let v = 0;
    if (p.type === 'bridges')
      v =
        C.bridges.counts(C.bridges.graph(p), s.cells).filter((v, i) => v === p.islands[i].count)
          .length / p.islands.length;
    else if (p.type === 'scene') v = Object.keys(s.placements).length / n;
    else if (p.type === 'dossier')
      v = X.dossierAssignments(p, s).filter((v) => v >= 0).length / (2 * n);
    else if (p.type === 'witness')
      v = s.marks.filter((v) => v >= 0).length / (p.statements.length + 1);
    else if (p.type === 'nonogram')
      v =
        s.cells.filter((v) => v === 1).length /
        Math.max(
          1,
          p.rowClues.flat().reduce((a, b) => a + b, 0),
        );
    else if (p.type === 'tents') v = s.cells.filter((v) => v === 1).length / p.trees.length;
    else if (p.type === 'lightup')
      v = X.litCells(p, s).size / p.walls.filter((v) => v === -2).length;
    else if (p.type === 'aquarium')
      v =
        X.aquariumCells(p, s).reduce((a, b) => a + b, 0) /
        Math.max(
          1,
          p.rowTargets.reduce((a, b) => a + b, 0),
        );
    else if (p.type === 'network') v = X.networkInfo(p, s).connected.size / N;
    else v = s.cells.filter((v) => (p.type === 'binary' ? v >= 0 : v > 0)).length / N;
    return Math.max(0, Math.min(95, Math.round(v * 100)));
  }
  function navItem(label, ic, page, id = '', count = '') {
    const active =
      route.page === page &&
      (page === 'library'
        ? route.id === id
        : page === 'quiet'
          ? id
            ? route.id === id
            : route.id !== 'castle'
          : true);
    const name =
      count === ''
        ? label
        : typeof count === 'number'
          ? `${label}, ${count} ${page === 'casebooks' ? 'casebooks' : 'puzzles'}`
          : `${label}, ${String(count).toLowerCase()}`;
    return `<button aria-label="${esc(name)}" class="nav-item ${active ? 'active' : ''}" data-action="navigate" data-page="${page}" data-id="${id}" ${active ? 'aria-current="page"' : ''}>${icon(ic)}<span>${esc(label)}</span>${count !== '' ? `<span class="count">${count}</span>` : active ? '<span class="dot"></span>' : ''}</button>`;
  }
  function sidebar() {
    return `<aside class="sidebar"><button class="brand" data-action="navigate" data-page="home" aria-label="Alibi home"><span class="wordmark">alibi<i>:</i></span><small>A little room to think</small></button><nav aria-label="Main navigation">${navItem('Your desk', 'home', 'home')}${navItem('The puzzle collection', 'library', 'library', '', all().length)}${navItem('Mystery casebooks', 'book', 'casebooks', '', books.length)}${navItem('The games room', 'table', 'salon')}${navItem('Club journal', 'heart', 'club')}${navItem('The quiet wing', 'quiet', 'quiet')}${navItem('Wrenmere Castle', 'castle', 'quiet', 'castle')}<div class="nav-section">Find your kind of puzzle</div><div class="nav-types">${['bridges', 'scene', 'dossier', 'witness', 'nonogram', 'lightup', 'tents', 'aquarium', 'network', 'trail', 'sudoku', 'binary', 'futoshiki'].map((t) => navItem(M[t].title, M[t].icon, 'library', t, all().filter((p) => p.type === t).length)).join('')}</div></nav><div class="sidebar-bottom">${navItem('Your journal', 'journal', 'journal')}${navItem('The workshop', 'workshop', 'workshop')}${navItem('Eclipse Lab', 'binary', 'quiet', 'eclipse')}${navItem('Timeline Desk', 'search', 'quiet', 'timeline', 'Experimental')}${navItem('Settings & saves', 'settings', 'settings')}<div class="sidebar-foot"><div class="row"><span class="dot"></span>${offlineReady ? 'Ready to play offline' : 'No account. No hurry.'}</div>Original puzzles. Yours to explore.</div></div></aside>`;
  }
  function mobileNav() {
    // The play screen docks its own tools instead (playPageInner).
    if (route.page === 'play' && current) return '';
    return `<nav class="mobile-nav" aria-label="Mobile navigation">${[
      ['home', 'home', 'Your desk'],
      ['library', 'library', 'Puzzles'],
      ['casebooks', 'book', 'Casebooks'],
      ['salon', 'table', 'Games room'],
      // The wing replaces a Settings tab that duplicated the top bar's always-visible Settings.
      ['quiet', 'quiet', 'The quiet wing'],
      ['quiet', 'castle', 'Castle', 'castle'],
    ]
      .map(([p, ic, label, id = '']) => {
        const active = route.page === p && (!id || route.id === id);
        const shortLabel =
          { home: 'Desk', casebooks: 'Cases', salon: 'Games', quiet: 'Wing' }[p + id] || label;
        return `<button aria-label="${label}" class="${active ? 'active' : ''}" data-action="navigate" data-page="${p}" data-id="${id}" ${active ? 'aria-current="page"' : ''}>${icon(ic)}<span>${shortLabel}</span></button>`;
      })
      .join('')}</nav>`;
  }
  function footer() {
    return `<footer class="footer"><span>alibi: &nbsp; A little room to think.</span><span class="footer-links"><button data-action="navigate" data-page="changelog">What’s new</button><button data-action="navigate" data-page="about">About</button><button data-action="navigate" data-page="privacy">Privacy & credits</button><button data-action="feedback-report">Report a puzzle issue</button><span>v${esc(cfg.version)}</span></span></footer>`;
  }
  // The three looks cover every page but the games room, the Quiet Wing and the castle, which have
  // rooms of their own (owner decision, 25 December 2026).
  const dressed = () => !/^(salon|lab|quiet)$/.test(route.page);
  function shell(content) {
    const label =
      route.page === 'play'
        ? M[current?.puzzle.type]?.title
        : {
            home: 'Your desk',
            library: route.id ? M[route.id]?.title : 'The puzzle collection',
            casebooks: books.find((b) => b.id === route.id)?.title || 'Mystery casebooks',
            journal: 'Your journal',
            workshop: 'The workshop',
            settings: 'Settings & saves',
            privacy: 'Privacy & credits',
            about: 'About Alibi',
            login: 'No accounts here',
            changelog: 'What’s new',
            salon: 'The games room',
            lab: 'The living atlas',
            club: 'Club journal',
          }[route.page] || 'Your desk';
    return `<div class="shell ${route.page === 'play' ? 'playing' : ''} ${dressed() ? 'dressed' : ''}">${sidebar()}<div class="main-wrap"><header class="topbar"><button class="mobile-brand" data-action="navigate" data-page="home" aria-label="Alibi home"><span class="wordmark">alibi<i>:</i></span></button><div class="breadcrumb">The puzzle club <span>/</span><strong>${esc(label)}</strong></div><div class="top-actions"><span class="device-status">${icon(offlineReady ? 'check' : 'device')}${offlineReady ? 'Offline ready' : store.mode === 'session' ? 'This session only' : 'On this device'}</span>${round('club-zen', 'moon', 'Toggle Zen mode')}${round('install', 'download', 'Install Alibi')}${round('navigate', 'settings', 'Settings', 'data-page="settings"')}</div></header>${updateRequested ? `<div class="banner" role="status"><span>Saving your place for the update. Controls are paused until it loads.</span></div>` : waitingUpdate ? `<div class="banner"><span>A new version is ready. Save your place before switching.</span>${B('Save & update', 'apply-update', 'refresh', 'small')}</div>` : ''}${saveError || storageFatal ? `<div class="banner warn"><span>${esc(storageFatal || saveError)}</span><div class="row">${B('Export backup', 'export', 'download', 'small secondary')}${B('Reload', 'reload', 'refresh', 'small secondary')}</div></div>` : ''}${quarantined ? `<div class="banner warn"><span>${quarantined} stored record${quarantined === 1 ? ' needs' : 's need'} attention. They have not been deleted. Export your data before making changes.</span>${B('Export raw backup', 'export', 'download', 'small secondary')}</div>` : ''}${legacyBanner()}${route.page === 'play' ? '' : globalThis.AlibiTheatre.bar()}<main id="main" class="main" tabindex="-1">${content}${footer()}</main></div>${mobileNav()}</div>`;
  }
  function openAttrs(p, book = '') {
    return `data-id="${esc(keyFor(p))}" ${book ? `data-book="${esc(book)}"` : ''}`;
  }
  function puzzleCard(p) {
    const r = rec(p),
      inProgress = activeRun(r),
      fav = prefs.favorites.includes(p.id),
      openID = route.page === 'library' ? ` id="library-card-${esc(keyFor(p))}"` : '';
    const collection = AlibiCuration.collections.find((c) => c.id === AlibiCuration.get(p)?.venue);
    const collectionCover = AlibiCuration.cover?.(p),
      status = inProgress ? 'In progress' : solved(r) ? 'Solved' : 'Not started',
      name = [p.title, M[p.type].title, p.difficulty, puzzleMeta(p), status].join(', ');
    return `<article class="puzzle-card"><button class="fav ${fav ? 'active' : ''}" data-action="favorite" data-id="${esc(p.id)}" aria-label="${fav ? 'Remove' : 'Add'} ${esc(p.title)} ${fav ? 'from' : 'to'} favorites" aria-pressed="${fav}">${icon('heart')}</button><button${openID} class="card-open" aria-label="${esc(name)}" data-action="open" ${openAttrs(p)}><div class="card-art" aria-hidden="true" data-family="${esc(p.type)}">${AlibiUI.art(
      p.type,
      p,
      [...p.id].reduce((n, c) => n + c.charCodeAt(0), 0),
      inProgress ? r.state : null,
    )}<span class="card-family-symbol">${icon(M[p.type].icon)}</span>${inProgress ? '<span class="badge">In progress</span>' : solved(r) ? `<span class="badge">${icon('check')} Solved</span>` : ''}</div><div class="card-body"><div class="card-family">${esc(M[p.type].title)}</div><h3>${esc(p.title)}</h3><div class="card-meta">${difficulty(p.difficulty, p)}<span>${puzzleMeta(p)}</span></div>${collection ? `<span class="collection-stamp">${collectionCover ? `<img src="${esc(collectionCover)}" width="28" height="28" alt="" loading="lazy">` : ''}<span>${esc(collection.title)}</span></span>` : ''}</div></button></article>`;
  }
  function bookCard(b, i) {
    const count = b.chapters.filter((c) => solved(rec(find(c.id)))).length,
      units = b.format === 'anthology' ? 'records' : 'chapters';
    return `<button class="book-card" data-action="navigate" data-page="casebooks" data-id="${b.id}"><div class="book-cover">${caseArt(b.id)}<span class="book-number">CASE FILE / 0${i + 1}</span></div><div class="book-info"><h3>${esc(b.title)}</h3><p>${esc(b.tagline)}</p><div class="book-progress">${b.chapters.map((c) => `<i class="${solved(rec(find(c.id))) ? 'done' : ''}"></i>`).join('')}<span>${count} / ${b.chapters.length} ${units}</span></div></div></button>`;
  }
  function caseArt(id, eager = false) {
    const source = globalThis.ALIBI_MEDIA?.[books.find((b) => b.id === id)?.artwork || id];
    return source
      ? `<img class="case-art" src="${esc(source)}" width="1536" height="1024" alt="" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`
      : art(books.find((b) => b.id === id)?.icon || 'scene');
  }
  function familyCard(t) {
    const m = M[t],
      ps = all().filter((p) => p.type === t);
    return `<button class="family-card ${m.color}" data-action="navigate" data-page="library" data-id="${t}"><span class="family-icon">${icon(m.icon)}</span><span class="family-count">${ps.length} puzzles</span><h3>${m.title}</h3><p>${m.line}</p></button>`;
  }
  function home() {
    return AlibiClub.home();
  }
  // Filters belong to one family page, so another family starts clear (M2). Resetting keeps
  // the current view and collection (m4).
  function clearFilters(type = library.type) {
    library = {
      ...library,
      type,
      search: '',
      group: 'all',
      difficulty: 'all',
      status: 'all',
      technique: '',
      limit: 24,
    };
  }
  // Walks puzzles in slices under the 50 ms long-task line, yielding between them, then draws the
  // finished list. Leaving the page, a new walk or clearing the technique drops a stale one (#896).
  const walkedPuzzles = new WeakSet();
  let walkRun = 0;
  async function walkTechniques(todo) {
    const run = ++walkRun,
      serial = routeSerial,
      rule = library.technique;
    for (let i = 0; i < todo.length;) {
      for (const end = performance.now() + 8; i < todo.length && performance.now() < end; i++) {
        C.insights.techniques(todo[i]);
        walkedPuzzles.add(todo[i]);
      }
      // setTimeout, not scheduler.yield(): its continuation outranks the hashchange that cancels us.
      await new Promise((r) => setTimeout(r));
      if (run !== walkRun || library.technique !== rule) return;
      if (serial !== routeSerial) return void (library.technique = '');
    }
    render();
  }
  let appendLibraryPage;
  function libraryPage() {
    const type = route.id,
      m = M[type];
    if (library.type !== type) clearFilters(type);
    if (
      !type &&
      !library.search &&
      library.status === 'all' &&
      !library.venue &&
      library.group === 'all' &&
      library.difficulty === 'all' &&
      !library.browseAll
    )
      return `<div class="page-head"><div><div class="eyebrow">FIND YOUR NEXT FAVOURITE</div><h1>The puzzle collection.</h1><p>Choose a game, then a puzzle. All are available from the start.</p></div>${B('Browse all puzzles', 'browse-all', 'library', 'secondary', 'id="library-browse-all" data-focus-fallback="main"')}</div><div class="family-grid">${C.TYPES.map(familyCard).join('')}</div><section class="club-news"><div class="news-heading"><div><span class="eyebrow">OR CHOOSE A SETTING</span><h2>Four places to follow your curiosity.</h2><p>Standalone puzzles in illustrated collections.</p></div></div>${AlibiCuration.collectionCards('', true)}</section>`;
    let ps = all().filter(
      (p) =>
        (!type || p.type === type) &&
        (!library.venue || AlibiCuration.get(p)?.venue === library.venue) &&
        (library.group === 'all' || M[p.type].group === library.group) &&
        (library.difficulty === 'all' || p.difficulty === library.difficulty),
    );
    if (library.search.trim()) {
      const q = library.search.toLowerCase().trim();
      ps = ps.filter((p) =>
        `${p.title} ${p.subtitle} ${M[p.type].title} ${M[p.type].tag}`.toLowerCase().includes(q),
      );
    }
    ps = ps.filter((p) => {
      const r = rec(p);
      return (
        library.status === 'all' ||
        (library.status === 'new' && !r?.moves && !solved(r)) ||
        (library.status === 'started' && activeRun(r)) ||
        (library.status === 'solved' && solved(r)) ||
        (library.status === 'favorites' && prefs.favorites.includes(p.id))
      );
    });
    // Practise a technique (#835): set only from the completed record, so the reasoning
    // chunk is loaded. The walk is memoised per puzzle and runs in yielding slices (#896); until
    // the family has been walked the page says so instead of freezing the tap.
    let finding = false;
    if (library.technique && C.insights) {
      const todo = ps.filter((p) => !deferred?.has(p) && !walkedPuzzles.has(p));
      if (todo.length) {
        finding = true;
        ps = [];
        walkTechniques(todo);
      } else
        ps = ps.filter(
          (p) =>
            !deferred?.has(p) &&
            C.insights.techniques(p).some(([rule]) => rule === library.technique),
        );
    }
    const filterAttrs = (id) => `id="library-${id}" data-focus-fallback="library-filter-status"`,
      catalog = packs,
      favorites = prefs.favorites,
      cards = (from) => ps.slice(from, library.limit).map(puzzleCard).join(''),
      more = () =>
        ps.length > library.limit
          ? `<div class="show-more">${B(`Show ${Math.min(24, ps.length - library.limit)} more puzzles`, 'show-more', 'arrow', 'secondary', filterAttrs('show-more'))}</div>`
          : '';
    // Keep mounted cards (including their focus and decoded previews) when paging.
    // A cross-tab pack update or unsettled favorite invalidates this filtered snapshot.
    appendLibraryPage = (from, button) => {
      if (catalog !== packs || favorites !== prefs.favorites) return render();
      const footer = button.parentElement;
      footer.previousElementSibling.insertAdjacentHTML('beforeend', cards(from));
      footer.outerHTML = more();
    };
    return `<div class="page-head"><div><div class="eyebrow">${m ? m.tag : 'Pick something that catches your eye'}</div><h1>${m ? esc(m.title) + '.' : 'The puzzle collection.'}</h1><p>${m ? esc(m.line) : 'Mysteries, numbers and visual logic. Every puzzle is open from the start.'}</p></div>${B(m ? 'All puzzles' : 'Your favorites', m ? 'navigate' : 'favorites-filter', m ? 'back' : 'heart', 'secondary', m ? 'data-page="library"' : '')}</div>${m ? `<div class="family-intro">${icon(m.icon)}<p>${esc(m.goal)}</p>${B('Learn to play', 'lesson', 'book', 'secondary small', `data-type="${type}"`)}</div>` : ''}${m ? AlibiAtmosphere.family(type) : ''}${AlibiCuration.collectionPicker(library.venue)}<div class="filters"><div class="filter-top"><div class="search-field">${icon('search')}<input id="library-search" type="search" placeholder="Search titles, types or settings…" aria-label="Search puzzles" value="${esc(library.search)}"></div><select id="difficulty-filter" aria-label="Difficulty"><option value="all">Every difficulty</option>${C.DIFFICULTIES.map((d) => `<option ${library.difficulty === d ? 'selected' : ''}>${d}</option>`).join('')}</select><select id="status-filter" aria-label="Progress filter">${[
      ['all', 'All puzzles'],
      ['new', 'Not started'],
      ['started', 'In progress'],
      ['solved', 'Solved'],
      ['favorites', 'Favorites'],
    ]
      .map(
        ([v, l]) => `<option value="${v}" ${library.status === v ? 'selected' : ''}>${l}</option>`,
      )
      .join('')}</select>${
      !type
        ? `<select id="family-filter" aria-label="Puzzle type"><option value="">Every puzzle type</option>${Object.entries(
            M,
          )
            .map(([t, d]) => `<option value="${t}">${d.title}</option>`)
            .join('')}</select>`
        : ''
    }</div>${
      !type
        ? `<div class="chips" aria-label="Puzzle collections">${[
            ['all', 'Everything', 'library'],
            ['mystery', 'Mystery & deduction', 'scene'],
            ['visual', 'Visual & spatial', 'nonogram'],
            ['classic', 'Numbers & patterns', 'sudoku'],
          ]
            .map(
              ([g, l, ic]) =>
                `<button id="library-filter-${g}" class="chip ${library.group === g ? 'active' : ''}" data-action="group-filter" data-value="${g}" aria-pressed="${library.group === g}">${icon(ic)}${l}</button>`,
            )
            .join('')}</div>`
        : ''
    }<div id="library-filter-status" class="filter-meta" tabindex="-1"><span>${finding ? `Finding puzzles that use ${esc(library.technique)}…` : `${ps.length} puzzle${ps.length === 1 ? '' : 's'}${library.technique ? ` whose hints use ${esc(library.technique)}` : ''}${ps.length ? ` · ${m ? 'Choose a level below.' : 'No locked levels. Follow your curiosity.'}` : ''}`}</span>${B('Reset filters', 'reset-filters', '', 'ghost small', filterAttrs('reset-filters'))}</div></div><div class="puzzle-grid">${ps.length ? cards(0) : finding ? '' : `<div class="empty"><h2>No matches just yet.</h2><p>Try a different title, ${m ? 'difficulty' : 'puzzle type'} or progress filter.</p>${B('Reset filters', 'reset-filters', 'refresh', 'secondary', filterAttrs('clear-filters'))}</div>`}</div>${more()}<p class="cover-note">Difficulty and time labels are estimates. Previews show saved marks or decorative art, never solutions.</p>`;
  }
  function casebooksPage() {
    const b = books.find((b) => b.id === route.id);
    if (!b)
      return `<div class="page-head"><div><div class="eyebrow">A longer thread to follow</div><h1>Mystery casebooks.</h1><p>Stormbound lights, silent houses and midnight departures. Open a file to follow the evidence.</p></div></div>${globalThis.AlibiAtmosphere.family('bridges')}<div class="book-grid full-books">${books.map(bookCard).join('')}</div><div class="club-note">${icon('book')}<div><h3>Every part of a casebook is yours to open.</h3><p>A file with chapters tells one story, best read in order. Standalone records open in any order.</p></div></div>`;
    const done = b.chapters.filter((c) => solved(rec(find(c.id)))).length,
      next = b.chapters.find((c) => !solved(rec(find(c.id)))) || b.chapters[0],
      nextPuzzle = next ? find(next.id) : undefined,
      nextAttrs = nextPuzzle ? openAttrs(nextPuzzle, b.id) : 'disabled',
      anthology = b.format === 'anthology',
      units = anthology ? 'records' : 'chapters';
    const chapterTimes = b.chapters.map((c) => find(c.id)).map(timing),
      caseTime = chapterTimes.every(Boolean)
        ? `${chapterTimes.reduce((sum, label) => sum + Number.parseInt(label, 10), 0)} minute estimate`
        : '';
    return `${B('All casebooks', 'navigate', 'back', 'ghost small', 'data-page="casebooks"')}<div class="case-header cinematic-case"><div class="case-illustration">${caseArt(b.id, true)}</div><div class="case-opening"><div class="eyebrow">${esc(b.setting)}</div><h1>${esc(b.title)}.</h1><p>${esc(b.intro)}</p>${B(done === b.chapters.length ? 'Revisit the casebook' : done ? (anthology ? 'Continue to the next record' : 'Continue the casebook') : anthology ? 'Open the first record' : 'Open the first chapter', 'open', 'arrow', 'cream', nextAttrs)}<span class="case-duration">${b.chapters.length} ${units}${caseTime ? ` · ${caseTime}` : ''}</span></div></div>${b.cast?.length ? `<section class="cast-file"><div><div class="eyebrow">PEOPLE IN THE FILE</div><h2>Everyone has a place.</h2></div><div class="cast-list">${b.cast.map((person) => `<div class="cast-person"><span class="cast-initial" aria-hidden="true">${esc(person.name.slice(0, 1))}</span><div><strong>${esc(person.name)}</strong><small>${esc(person.role)}</small></div></div>`).join('')}</div></section>` : ''}<div class="section-head"><h2>${anthology ? 'The records.' : 'The case file.'}</h2><span class="tag">${done} / ${b.chapters.length} ${units} complete</span></div><div class="chapter-list">${b.chapters
      .map((c, i) => {
        const p = find(c.id),
          finished = solved(rec(p));
        if (!p)
          return `<article class="chapter-entry"><div class="chapter" aria-disabled="true"><span class="chapter-num">${String(i + 1).padStart(2, '0')}</span><span class="chapter-copy"><small>Unavailable in this collection</small><strong>${esc(c.name)}</strong><span>${esc(c.brief)}</span></span></div></article>`;
        return `<article class="chapter-entry ${finished ? 'finished' : ''}"><button class="chapter" data-action="open" ${openAttrs(p, b.id)}><span class="chapter-num">${finished ? icon('check') : String(i + 1).padStart(2, '0')}</span><span class="chapter-copy"><small>${esc(c.time || M[p.type].title)}${timing(p) ? ` · ${timing(p)}` : ''}</small><strong>${esc(c.name)}</strong><span>${esc(c.brief)}</span></span>${icon('arrow')}</button>${finished && c.revelation ? `<div class="chapter-revelation"><span class="eyebrow">EVIDENCE ESTABLISHED</span><p>${esc(c.revelation)}</p></div>` : ''}</article>`;
      })
      .join(
        '',
      )}</div>${done === b.chapters.length ? `<div class="case-ending"><div class="eyebrow">${anthology ? 'Anthology complete' : 'Casebook complete'}</div><h2>${anthology ? 'The records are filed.' : 'The file is in order.'}</h2><p>${esc(b.ending)}</p>${B('Choose another casebook', 'navigate', 'arrow', 'ghost', 'data-page="casebooks"')}</div>` : ''}`;
  }
  function chapterAtmosphere(p) {
    const b = books.find((book) => book.id === route.book),
      c = b?.chapters.find((chapter) => chapter.id === p.id);
    const media = globalThis.ALIBI_MEDIA;
    if (c)
      return `<section class="chapter-atmosphere"><img src="${esc(media[b.artwork || b.id])}" alt="" width="1536" height="1024"><div><span class="eyebrow">${esc(b.title)} / ${String(b.chapters.indexOf(c) + 1).padStart(2, '0')}</span><p>${esc(c.brief)}</p></div></section>`;
    if (p.type === 'bridges')
      return `<section class="chapter-atmosphere cartography"><img src="${esc(media.cartographer)}" alt="" width="1536" height="1024"><div><span class="eyebrow">THE CARTOGRAPHER’S DESK</span><p>${esc(p.story || 'Every crossing brings the islands a little closer.')}</p></div></section>`;
    return '';
  }
  function practiceReturnBanner(p) {
    if (current?.rehearsal)
      return `<div class="info-note practice-return" role="status"><span>Rehearsal · nothing is saved</span></div>`;
    if (!caseReturn || !p || caseReturn.puzzleKey !== keyFor(p)) return '';
    return `<div class="info-note practice-return" role="status"><span>Practice shelf · ${esc(caseReturn.label)}</span></div>`;
  }
  function storyPage() {
    const book = books.find((b) => b.id === route.book),
      chapter = book?.chapters.find((c) => c.id === route.id.split('@')[0]);
    if (!chapter)
      return `<div class="empty"><h1>Choose a casebook.</h1>${B('Casebooks', 'navigate', 'book', '', 'data-page="casebooks"')}</div>`;
    const puzzle = find(chapter.id);
    if (!puzzle)
      return `<div class="empty"><h1>This chapter is unavailable.</h1><p>Its puzzle is not in this collection. Your other progress is unchanged.</p>${B('Back to case file', 'navigate', 'back', 'secondary', `data-page="casebooks" data-id="${esc(book.id)}"`)}</div>`;
    const done = solved(rec(puzzle)),
      finished = book.chapters.every((c) => solved(rec(find(c.id)))),
      index = book.chapters.indexOf(chapter),
      anthology = book.format === 'anthology',
      unit = anthology ? 'RECORD' : 'CHAPTER',
      completionLabel = anthology ? 'ANTHOLOGY COMPLETE' : 'EPILOGUE',
      completionTitle = anthology ? 'The records are filed.' : 'The file is in order.',
      formatNote = anthology
        ? '<p class="story-format-note">Standalone record: open in any order; solved records stay in the case file.</p>'
        : '',
      completedText = anthology
        ? 'This record is complete. The solved evidence stays in the anthology file.'
        : 'Record complete. Your discovery stays in the case file.';
    return `<article class="story-page">${B('Back to case file', 'navigate', 'back', 'secondary', `data-page="casebooks" data-id="${esc(book.id)}"`)}<div class="case-illustration">${caseArt(book.id, true)}</div><div class="eyebrow">${esc(book.title)} · ${finished ? completionLabel : `${unit} ${index + 1} OF ${book.chapters.length}`}</div><h1>${esc(finished ? completionTitle : chapter.name)}</h1>${formatNote}${!done && index === 0 ? `<p>${esc(book.intro)}</p>` : ''}<p>${esc(done ? chapter.revelation || completedText : chapter.brief)}</p>${finished ? `<p>${esc(book.ending)}</p>` : ''}<div class="story-actions">${finished ? B('Choose another casebook', 'navigate', 'arrow', '', 'data-page="casebooks"') : done ? B(anthology ? 'Continue to the next record' : 'Continue the story', 'story-next', 'arrow') : B('Continue to puzzle', 'story-play', 'arrow', '', openAttrs(puzzle, book.id))}${done ? B('Revisit this puzzle', 'story-play', 'book', 'secondary', openAttrs(puzzle, book.id)) : ''}</div></article>`;
  }
  function chapterReveal(p) {
    const b = books.find((book) => book.id === route.book),
      c = b?.chapters.find((chapter) => chapter.id === p.id);
    return c?.revelation
      ? `<div class="chapter-reveal"><img src="${esc(globalThis.ALIBI_MEDIA.evidence)}" alt="" width="1536" height="1024"><div><span class="eyebrow">A NEW PIECE OF EVIDENCE</span><p>${esc(c.revelation)}</p></div></div>`
      : '';
  }
  function journalPage() {
    const rs = [...records.values()],
      complete = rs.filter(solved),
      ongoing = activeRecords(),
      fav = all().filter((p) => prefs.favorites.includes(p.id));
    return `<div class="page-head"><div><div class="eyebrow">The little discoveries add up</div><h1>Your journal.</h1><p>No leagues: just puzzles enjoyed and threads left open. <a href="#/club">Club journal →</a></p></div>${B('Back up progress', 'export', 'download', 'secondary')}</div><div class="stat-grid"><div class="stat-card"><strong>${new Set(complete.map((r) => r.puzzle.id)).size}</strong><span>Puzzles solved</span></div><div class="stat-card"><strong>${ongoing.length}</strong><span>In progress</span></div><div class="stat-card"><strong>${new Set(complete.map((r) => r.puzzle.type)).size} <small>/ ${C.TYPES.length}</small></strong><span>Game types explored</span></div><div class="stat-card"><strong>${books.filter((b) => b.chapters.every((c) => solved(rec(find(c.id))))).length}</strong><span>Casebooks completed</span></div></div>${ongoing.length ? `<div class="section-head"><h2>Pick up the thread.</h2><span class="tag">Most recently played first</span></div><div class="puzzle-grid">${ongoing.map((r) => puzzleCard(r.puzzle)).join('')}</div>` : complete.length ? '' : `<div class="empty"><h2>A fresh page.</h2><p>Start a puzzle; your unfinished boards and notes will be here.</p>${B('Find a puzzle', 'navigate', 'arrow', '', 'data-page="library"')}</div>`}${fav.length ? `<div class="section-head"><h2>Saved for a quieter moment.</h2></div><div class="puzzle-grid">${fav.map(puzzleCard).join('')}</div>` : ''}<div class="section-head"><h2>Your collection, explored.</h2></div><div class="family-grid">${Object.entries(
      M,
    )
      .map(([t, m]) => {
        const total = all().filter((p) => p.type === t).length,
          done = new Set(complete.filter((r) => r.puzzle.type === t).map((r) => r.puzzle.id)).size;
        return `<button class="family-card ${m.color}" data-action="navigate" data-page="library" data-id="${t}"><span class="family-icon">${icon(m.icon)}</span><h3>${m.title}</h3><div class="journal-meter"><div style="width:${Math.min(100, (done / Math.max(1, total)) * 100)}%"></div></div><p>${done} / ${total} solved</p></button>`;
      })
      .join('')}</div>${
      complete.length
        ? `<div class="section-head"><h2>The solved pile.</h2></div><div class="puzzle-grid">${complete
            .slice()
            .reverse()
            .map((r) => puzzleCard(r.puzzle))
            .join('')}</div>`
        : ''
    }`;
  }
  function toggle(key, label, note) {
    return `<div class="setting-row"><label for="setting-${key}">${label}<small>${note}</small></label><input type="checkbox" id="setting-${key}" data-setting="${key}" ${settings[key] ? 'checked' : ''}></div>`;
  }
  function settingsPage() {
    return `<div class="page-head"><div><div class="eyebrow">Make yourself comfortable</div><h1>Your space.</h1></div>${B('The workshop', 'navigate', 'workshop', 'secondary', 'data-page="workshop"')}</div><div class="settings-grid"><section class="panel"><h2>A comfortable desk.</h2><div class="setting-row"><label for="theme-select">Appearance<small>Choose paper, evening, or your device preference.</small></label><select id="theme-select"><option value="light" ${settings.theme === 'light' ? 'selected' : ''}>Paper</option><option value="night" ${settings.theme === 'night' ? 'selected' : ''}>Evening</option><option value="system" ${settings.theme === 'system' ? 'selected' : ''}>System</option></select></div><div class="setting-row look-row"><span>Look<small>The room around every page and puzzle. The games room, the Quiet Wing and the castle keep their own.</small></span><div id="looks-slot">${globalThis.AlibiLooks?.() || ''}</div></div>${toggle('contrast', 'Stronger contrast', 'Darker borders and more distinct text.')}${toggle('largeText', 'Larger clue text', 'More readable evidence and instructions.')}${toggle('reducedMotion', 'Reduce motion', 'Remove decorative transitions and animation.')}${toggle('timer', 'Show the timer', 'Optional. Time never affects a result.')}${toggle('sound', 'Soft interaction sounds', 'Synthesised locally. No audio downloads.')}${toggle('haptics', 'Light haptics', 'A small tap on supported devices.')}${AlibiClub.assistBar()}<p class="fine">Mint-dotted marks are derived, not saved as manual notes. Changing their premise removes them.</p></section><section class="panel"><h2>Beta and privacy choices.</h2><p>The Beta button reopens what the hosted site may collect.</p><div id="usage-sharing-slot"><p class="fine usage-fallback">While the Beta notice shows at the top of the page, choose there.</p></div>${B('What is collected', 'navigate', 'arrow', 'ghost small', 'data-page="privacy"')}</section><section class="panel"><h2>Cabinet, Club, Quiet Wing and castle.</h2><p>Export these four saves together; the manifest lists included sections and read failures. Restore each separately, with a recovery copy. Export challenge replays from each challenge. Eclipse Lab and Timeline Desk have their own backups and feedback exports.</p><div class="row actions">${B('Export cabinet, Club, Wing & castle', 'export-all', 'download')}${B('Review combined backup', 'import-all', 'upload', 'secondary')}${B('Quiet Wing recovery', 'navigate', 'refresh', 'secondary', 'id="quiet-recovery" data-page="quiet" data-id="realm"')}</div><input id="all-backup-input" type="file" accept="application/json,.json" hidden></section><section class="panel"><h2>Games-room progress.</h2><div class="row actions">${B('Export Club save', 'club-export', 'download')}${B('Restore Club save', 'club-import', 'upload', 'secondary')}${B('Club recovery copy', 'club-recovery', 'refresh', 'secondary')}${B('Club journal', 'navigate', 'book', 'ghost', 'data-page="club"')}</div></section><section class="panel"><h2>Your progress is yours.</h2><p>Boards and notes stay on this device. Keep exported backups when moving devices.</p>${store.mode === 'local' ? `<p>${store.legacyRunEntries().length ? 'Existing Cabinet saves can be read and exported. ' : ''}Export any edit before reloading.</p>` : ''}<div class="data-list"><div><span>Save storage</span><strong>${store.mode === 'indexeddb' ? 'IndexedDB · device-local' : progressStorageLabel()}</strong></div><div><span>Saved puzzles</span><strong>${records.size}</strong></div><div><span>Favorite puzzles</span><strong>${prefs.favorites.length}</strong></div><div><span>Custom packs</span><strong>${packs.length - 1}</strong></div></div><div class="row actions">${B('Export backup', 'export', 'download')}${B('Restore backup', 'import-backup', 'upload', 'secondary')}</div><div class="row actions">${B('Protect local storage', 'persist', 'lock', 'ghost small')}${B('Recovery copy', 'recovery', 'refresh', 'ghost small')}</div><p class="fine" style="margin:16px 0 0">Clearing site data, switching profiles or website addresses, or losing the device can lose progress. Keep a backup elsewhere. Storage protection does not create a cloud backup.</p></section><section class="panel"><h2>Make it feel like an app.</h2><p>On Android, open the HTTPS site and choose Install from the browser menu.</p><div class="data-list"><div><span>Offline files</span><strong>${offlineReady ? 'Ready' : cfg.standalone ? 'Local preview only' : 'Preparing / not ready'}</strong></div><div><span>Display</span><strong>${matchMedia('(display-mode: standalone)').matches ? 'Installed app' : 'Browser tab'}</strong></div><div><span>Version</span><strong>${esc(cfg.version)} · ${esc(cfg.build.slice(0, 8))}</strong></div><div><span>Updates</span><strong>${waitingUpdate ? 'Ready to install' : 'None waiting'}</strong></div></div><div class="row actions">${B('Install Alibi', 'install', 'download')}${B('Check for updates', 'check-update', 'refresh', 'secondary')}</div><p class="fine" style="margin-top:16px">${cfg.standalone ? 'This file is a preview. Use the hosted site for installation, offline caching and updates.' : 'Wait for “Offline ready”, then try reopening in airplane mode. Your browser controls storage availability.'}</p></section><section class="panel"><h2>A cabinet that can grow.</h2><p>${starter.puzzles.length} starter puzzles, ${C.TYPES.length} families and ${books.length} casebooks, including three continuous investigations. Draft scenes, edit clues, verify solutions and share packs in the workshop.</p><div class="row actions">${B('Open the workshop', 'navigate', 'workshop', '', 'data-page="workshop"')}${B('Replay a lesson', 'choose-lesson', 'book', 'secondary')}</div><div class="divider"></div><h3>Something not behaving as expected?</h3><p style="font-size:11px;margin-top:9px">Export a report with the puzzle ID, version and board. Review it before sharing; nothing is sent automatically.</p><div class="row actions">${B('Create issue report', 'feedback-report', 'flag', 'ghost small')}${B('Privacy & credits', 'navigate', 'arrow', 'ghost small', 'data-page="privacy"')}</div></section></div>`;
  }
  // Cold copy is a precached chunk (#825); a failed load waits for Retry instead of looping on render.
  function coldPage(part, title) {
    const copy = globalThis.AlibiPrivacyCopy;
    if (copy) return copy[part](B);
    if (!privacyLoad) {
      privacyLoad = 'loading';
      const s = document.createElement('script');
      s.src = cfg.privacy;
      s.onload = s.onerror = () => {
        privacyLoad = globalThis.AlibiPrivacyCopy ? 'ready' : 'failed';
        if (privacyLoad === 'failed') s.remove();
        if (route.page === 'privacy' || (route.page === 'workshop' && workTab === 'guide'))
          render();
      };
      document.head.append(s);
    }
    return `<div class="privacy-copy"><h1>${title}</h1>${privacyLoad === 'failed' ? `<p role="alert">This page could not load.</p><div class="row actions">${B('Retry', 'privacy-retry', 'refresh', 'secondary')}${B('Reload Alibi', 'reload', 'refresh', 'secondary')}</div>` : '<p role="status">Opening the small print…</p>'}</div>`;
  }

  function aboutPage() {
    return `<div class="privacy-copy"><div class="eyebrow">A little room to think</div><h1>About Alibi.</h1><p>Thirteen puzzle families, illustrated casebooks and lessons. Play offline; progress stays in this browser.</p><div class="data-list"><div><span>Version</span><strong>${esc(cfg.version)} · ${esc(cfg.build.slice(0, 8))}</strong></div><div><span>Source</span><strong><a href="https://github.com/Chris0Jeky/Alibi" target="_blank" rel="noopener noreferrer">Chris0Jeky/Alibi</a></strong></div></div><p>Original stories and art, familiar rules. Find credits and support below.</p><div class="row actions">${B('Privacy & credits', 'navigate', 'arrow', 'secondary', 'data-page="privacy"')}${B('What’s new', 'navigate', 'star', 'secondary', 'data-page="changelog"')}${B('Back to your desk', 'navigate', 'back', 'secondary', 'data-page="home"')}</div></div>`;
  }
  function loginPage() {
    return `<div class="privacy-copy"><div class="eyebrow">No sign-in required</div><h1>No accounts here.</h1><p>Play without an account. Puzzles, notes and settings stay in this browser. There is no cloud save.</p><p>Moving devices? Export your saves in Settings, then restore them on the new device.</p><div class="row actions">${B('Settings & saves', 'navigate', 'settings', '', 'data-page="settings"')}${B('Privacy & credits', 'navigate', 'arrow', 'secondary', 'data-page="privacy"')}${B('Back to your desk', 'navigate', 'back', 'secondary', 'data-page="home"')}</div></div>`;
  }
  function token(person, p, small = false) {
    return `<span class="person-token person-${person.color} ${person.id === p.victim ? 'victim' : ''}" aria-hidden="true">${person.id === p.victim ? icon('close') : esc(person.name.slice(0, 1))}</span>`;
  }
  function peoplePalette(p, s) {
    return `<div class="people-palette" aria-label="Choose a person">${p.people.map((person) => `<button class="person-btn person-${person.color} ${selectedPerson === person.id ? 'active' : ''}" data-action="person" data-id="${person.id}" aria-pressed="${selectedPerson === person.id}" title="${esc(person.name)} · ${esc(person.role)}">${token(person, p)}<span class="person-name">${esc(person.name)}</span><small>${person.id === p.victim ? 'Victim' : s.placements[person.id] === undefined ? 'Not placed' : C.at(s.placements[person.id], p.size)}</small>${s.placements[person.id] !== undefined ? `<span class="placed">${icon('check')}</span>` : ''}</button>`).join('')}</div>`;
  }
  function columnLetter(i) {
    return String.fromCharCode(65 + i);
  }
  function boardCell(p, s, i, errors, analysis) {
    const n = p.size,
      r = Math.floor(i / n),
      c = i % n,
      t = p.type;
    let content = '',
      cls = 'cell',
      style = '',
      disabled = false,
      extra = '';
    if (r === 0) cls += ' top-edge';
    if (c === 0) cls += ' left-edge';
    if (r === n - 1) cls += ' bottom-edge';
    if (c === n - 1) cls += ' right-edge';
    if (errors.has(i)) cls += ' error';
    let label = `Row ${r + 1}, column ${columnLetter(c)}`;
    if (t === 'scene') {
      const room = p.rooms[i],
        person = p.people.find((w) => s.placements[w.id] === i),
        obj = p.objects.find((o) => o.cell === i),
        ex = (s.notes[selectedPerson] || []).includes(i),
        candidates = p.people.filter(
          (person) =>
            s.placements[person.id] === undefined && s.candidates?.[i]?.includes(person.id),
        ),
        exclusions = p.people.filter((person) => s.notes[person.id]?.includes(i)),
        crossed = s.crosses?.includes(i);
      cls += ' scene-cell';
      style = `background:var(--room-${room});`;
      if (c === 0 || p.rooms[i - 1] !== room) cls += ' left-edge';
      if (r === 0 || p.rooms[i - n] !== room) cls += ' top-edge';
      if (c === n - 1 || p.rooms[i + 1] !== room) cls += ' right-edge';
      if (r === n - 1 || p.rooms[i + n] !== room) cls += ' bottom-edge';
      if (person?.id === selectedPerson) cls += ' selected';
      label += `, ${p.roomNames[room]}, ${obj ? 'blocked by ' + obj.name : person ? person.name : ex ? 'excluded for selected person' : 'empty'}`;
      content = `<span class="room-code">${columnLetter(room)}</span>${obj ? icon(obj.kind, 'furniture') : person ? token(person, p) : ex ? '<span class="excluded">×</span>' : ''}`;
      if (!obj && !person) {
        content = `<span class="room-code">${columnLetter(room)}</span>${crossed ? '<span class="excluded">×</span>' : ''}<span class="scene-candidates">${candidates.map((person) => `<span>${esc(person.name[0])}</span>`).join('')}${exclusions.map((person) => `<span>${esc(person.name[0])}×</span>`).join('')}</span>`;
      }
      if (crossed) label += ', board cross';
      if (candidates.length)
        label += ', candidates: ' + candidates.map((person) => person.name).join(', ');
      if (exclusions.length)
        label += ', excluded: ' + exclusions.map((person) => person.name).join(', ');
      disabled = !!obj;
    } else if (t === 'sudoku' || t === 'futoshiki' || t === 'trail') {
      const val = s.cells[i],
        given = !!p.givens[i];
      if (given) cls += ' given';
      if (i === selectedCell) cls += ' selected';
      if (t === 'sudoku' || t === 'futoshiki') {
        if (i !== selectedCell && (r === Math.floor(selectedCell / n) || c === selectedCell % n))
          cls += ' peer';
        if (val && val === s.cells[selectedCell] && i !== selectedCell) cls += ' same-value';
      }
      if (t === 'sudoku') {
        if ((c + 1) % p.boxCols === 0) cls += ' right-edge';
        if ((r + 1) % p.boxRows === 0) cls += ' bottom-edge';
      }
      if (t === 'trail') {
        cls += ' trail-cell';
        if (val === 1) cls += ' start';
        if (val === n * n) cls += ' finish';
        if (c < n - 1 && val && s.cells[i + 1] && Math.abs(val - s.cells[i + 1]) === 1)
          content += '<i class="trail-connector horizontal"></i>';
        if (r < n - 1 && val && s.cells[i + n] && Math.abs(val - s.cells[i + n]) === 1)
          content += '<i class="trail-connector vertical"></i>';
      }
      if (val) content += `<span class="value">${val}</span>`;
      else if (s.notes[i]?.length)
        content += `<span class="notes-grid">${range(9)
          .map((k) => `<span>${s.notes[i].includes(k + 1) ? k + 1 : ''}</span>`)
          .join('')}</span>`;
      if (given) content += '<i class="given-mark" aria-hidden="true"></i>';
      label += `, ${val || 'empty'}${given ? ', fixed clue' : ''}`;
      if (given) extra += ' aria-readonly="true"';
      if (t === 'futoshiki')
        for (const q of p.inequalities)
          if (Math.min(q.a, q.b) === i) {
            const other = Math.max(q.a, q.b),
              sign = q.a === i ? q.op : q.op === '<' ? '>' : '<';
            content += `<span class="ineq ${other === i + n ? 'vertical' : ''}" aria-hidden="true">${esc(sign)}</span>`;
            label += `, ${q.a === i ? (q.op === '<' ? 'less than' : 'greater than') : q.op === '<' ? 'greater than' : 'less than'} neighbouring cell ${C.at(other, n)}`;
          }
    } else if (t === 'binary') {
      const v = s.cells[i],
        given = p.givens[i] !== -1;
      cls += ` binary-cell ${v === 0 ? 'sun-cell' : v === 1 ? 'moon-cell' : ''}`;
      if (given) cls += ' given';
      if (i === selectedCell) cls += ' selected';
      content = v === 0 ? icon('sun') : v === 1 ? icon('moon') : '';
      if (given) content += '<i class="given-mark"></i>';
      label += `, ${v === 0 ? 'sun' : v === 1 ? 'moon' : 'empty'}${given ? ', fixed clue' : ''}`;
    } else if (t === 'nonogram') {
      const v = s.cells[i];
      cls += ` nono-cell paint-cell ${v === 1 ? 'filled' : ''}`;
      content = v === 0 ? '<span class="cross">×</span>' : '';
      label += `, ${v === 1 ? 'filled' : v === 0 ? 'crossed out' : 'unknown'}`;
      extra += ` aria-describedby="nono-r-${r + 1} nono-c-${columnLetter(c)}"`;
      if ((c + 1) % 5 === 0) cls += ' right-edge';
      if ((r + 1) % 5 === 0) cls += ' bottom-edge';
    } else if (t === 'lightup') {
      const w = p.walls[i],
        lit = analysis.has(i);
      if (w !== -2) {
        cls += ' light-wall';
        content = w >= 0 ? w : '';
        disabled = true;
        label += `, ${w >= 0 ? 'wall needing ' + w + ' adjacent lanterns' : 'wall'}`;
      } else {
        cls +=
          ' light-floor paint-cell' + (lit ? ' lit' : '') + (s.cells[i] === 1 ? ' lantern' : '');
        content =
          s.cells[i] === 1
            ? icon('lightup')
            : s.cells[i] === 0
              ? '<span class="cross">×</span>'
              : '';
        label += `, ${s.cells[i] === 1 ? 'lantern' : s.cells[i] === 0 ? 'no lantern' : 'empty'}, ${lit ? 'lit' : 'unlit'}`;
      }
    } else if (t === 'tents') {
      if (p.trees.includes(i)) {
        cls += ' tent-tree';
        content = icon('tree');
        disabled = true;
        label += ', tree';
      } else {
        cls +=
          ' tent-cell paint-cell' + (s.cells[i] === 1 ? ' tent' : s.cells[i] === 0 ? ' grass' : '');
        content = s.cells[i] === 1 ? icon('tents') : s.cells[i] === 0 ? icon('grass') : '';
        label += `, ${s.cells[i] === 1 ? 'tent' : s.cells[i] === 0 ? 'grass' : 'unknown'}`;
      }
    } else if (t === 'aquarium') {
      const tank = p.tanks[i],
        wet = analysis,
        iswet = wet[i];
      cls += ' water-cell' + (iswet ? ' wet' : '');
      if (iswet && (r === 0 || p.tanks[i - n] !== tank || !wet[i - n])) cls += ' waterline';
      if (c === 0 || p.tanks[i - 1] !== tank) cls += ' left-edge';
      if (r === 0 || p.tanks[i - n] !== tank) cls += ' top-edge';
      if (c === n - 1 || p.tanks[i + 1] !== tank) cls += ' right-edge';
      if (r === n - 1 || p.tanks[i + n] !== tank) cls += ' bottom-edge';
      content = `<span class="tank-code">${columnLetter(tank)}</span>${iswet && i % 3 === 0 ? '<i class="bubble"></i>' : ''}`;
      label += `, tank ${columnLetter(tank)}, ${iswet ? 'water' : 'dry'}`;
    } else if (t === 'network') {
      const info = analysis,
        mask = info.masks[i],
        live = info.connected.has(i);
      cls += ' network-cell' + (live ? ' live' : '');
      if (i === selectedCell) cls += ' selected';
      const lines = X.bits
        .map((b, d) =>
          mask & b
            ? `<path class="pipe" d="M50 50L${[50, 104, 50, -4][d]} ${[-4, 50, 104, 50][d]}"/>`
            : '',
        )
        .join('');
      content = `<svg class="pipe-art" viewBox="0 0 100 100" aria-hidden="true">${lines}<circle class="pipe-center" cx="50" cy="50" r="7"/>${i === p.source ? '<circle class="source-halo" cx="50" cy="50" r="17"/>' : ''}</svg>`;
      if (p.locked.includes(i)) {
        disabled = true;
        content += '<span class="locked-corner">●</span>';
      }
      label += `, connectors ${X.bits
        .map((b, d) => (mask & b ? ['north', 'east', 'south', 'west'][d] : ''))
        .filter(Boolean)
        .join(
          ', ',
        )}, ${live ? 'connected to source' : 'not connected'}${i === p.source ? ', source' : ''}`;
    }
    return `<button id="cell-${i}" class="${cls}" data-action="cell" data-cell="${i}" aria-label="${esc(label)}" ${disabled ? 'disabled' : ''} ${extra} style="${style}" tabindex="${!disabled && i === selectedCell ? '0' : '-1'}">${content}</button>`;
  }
  function enabledCell(p, i) {
    if (p.type === 'bridges') return p.islands.some((island) => island.cell === i);
    if (p.type === 'scene') return !p.objects.some((o) => o.cell === i);
    if (p.type === 'lightup') return p.walls[i] === -2;
    if (p.type === 'tents') return !p.trees.includes(i);
    if (p.type === 'network') return !p.locked.includes(i);
    return true;
  }
  // In play the legend stands beside the board's frame, not inside it: a phone puts the keys between them.
  // `play` is true on the play page, whose legend has its own box, and 'held' for a redraw of the
  // board alone while a line is drawn.
  function board(p, s, play) {
    if (p.type === 'bridges') return bridgesBoard(p, s);
    if (p.type === 'witness') return witnessBoard(p, s);
    if (p.type === 'dossier') return dossierBoard(p, s);
    const n = p.size,
      N = n * n,
      analysis =
        p.type === 'lightup'
          ? X.litCells(p, s)
          : p.type === 'aquarium'
            ? X.aquariumCells(p, s)
            : p.type === 'network'
              ? X.networkInfo(p, s)
              : null,
      errs = checking ? new Set(E[p.type].validate(p, s).flatMap((e) => e.cells || [])) : new Set();
    let heads = '',
      rows = '',
      cw = 28,
      ch = 23,
      counts = null,
      metLines = null;
    if (p.type === 'nonogram') {
      cw = Math.max(34, Math.max(...p.rowClues.map((c) => c.length)) * 13 + 10);
      ch = Math.max(35, Math.max(...p.colClues.map((c) => c.length)) * 16 + 7);
      metLines = clueSuffixes(p, s);
    }
    if (['tents', 'aquarium'].includes(p.type))
      counts = X.lineCounts(p, p.type === 'aquarium' ? analysis : s.cells);
    // Both axes expose the same clue semantics; use one renderer so the
    // full board and a held-frame board can never disagree on a header.
    function header(axis, i) {
      const coordinate = axis ? columnLetter(i) : i + 1,
        name = (axis ? 'Column ' : 'Row ') + coordinate;
      if (metLines) {
        const values = (axis ? p.colClues : p.rowClues)[i],
          suffix = metLines[axis][i];
        return `<div class="nono-clue ${axis ? 'col ' : ''}${suffix ? 'met' : ''}" role="group" id="nono-${axis ? 'c' : 'r'}-${coordinate}" aria-label="${name} clues ${values.join(', ')}${suffix}">${values.map((v) => `<span aria-hidden=true>${v}</span>`).join('')}</div>`;
      }
      if (!counts) return `<div class="axis">${coordinate}</div>`;
      const count = (axis ? counts.cols : counts.rows)[i],
        target = (axis ? p.colTargets : p.rowTargets)[i];
      return `<div class="axis target ${count === target ? 'met' : count > target ? 'over' : ''}" data-clue-axis="${axis}" data-clue-line="${i}" aria-label="${name}: ${count} of ${target}">${target}</div>`;
    }
    heads =
      '<div></div>' +
      range(n)
        .map((c) => header(1, c))
        .join('');
    for (let r = 0; r < n; r++) {
      rows += header(0, r);
      for (let c = 0; c < n; c++) rows += boardCell(p, s, r * n + c, errs, analysis);
    }
    const pan =
      n > 9 && zoomed
        ? `<div class="toolrow" aria-label="Pan large board">${['Left', 'Right', 'Up', 'Down']
            .map((direction, i) =>
              B(
                direction,
                'board-pan',
                '',
                'secondary small',
                `data-value="${i % 2 ? 1 : -1}" ${i > 1 ? 'data-axis="y" ' : ''}aria-label="Move view ${direction.toLowerCase()}"`,
              ),
            )
            .join('')}</div>`
        : '';
    return `${pan}<div class="board-scroll ${n > 9 ? 'large-grid' : ''} ${zoomed ? 'zoomed' : ''}" data-scroll-key="board"><div class="grid-shell ${p.type === 'scene' ? 'scene-shell' : p.type === 'nonogram' ? 'nono-shell' : ''}" style="--n:${n};--clue-width:${cw}px;--clue-height:${ch}px" role="group" aria-label="${esc(M[p.type].title)} puzzle board">${heads}${rows}</div></div>${zoomed ? '<p class="control-note">Larger squares. Pan from margins or buttons.</p>' : ''}${play === true && p.type !== 'scene' ? '</div><div class="board-key">' : ''}${play === 'held' ? '' : boardLegend(p, s, analysis)}`;
  }
  function boardLegend(p, s, analysis) {
    if (p.type === 'scene')
      return `<div class="room-legend">${p.roomNames.map((name, i) => `<span class="room-label"><i style="background:var(--room-${i})">${columnLetter(i)}</i>${esc(name)}</span>`).join('')}</div><div class="counter-line"><span><strong>${Object.keys(s.placements).length} / ${p.size}</strong> placed</span><span>One per row/column</span></div>`;
    if (p.type === 'network') {
      const info = analysis;
      return `<div class="counter-line"><span><strong>${info.connected.size} / ${p.size ** 2}</strong> connected</span><span><strong>${info.open.length}</strong> open ends</span></div>`;
    }
    if (p.type === 'lightup')
      return `<div class="counter-line"><span><strong>${analysis.size} / ${p.walls.filter((w) => w === -2).length}</strong> lit</span><span>Beams may cross</span></div>`;
    if (p.type === 'aquarium')
      return '<div class="board-legend">Letters are tanks · Edge numbers = water</div>';
    if (p.type === 'tents')
      return `<div class="counter-line"><span><strong>${s.cells.filter((v) => v === 1).length} / ${p.trees.length}</strong> placed</span><span>No touching, even diagonally</span></div>`;
    if (p.type === 'nonogram')
      return '<div class="board-legend"><span class="row"><i class="tiny-square"></i> Filled</span><span>× Empty</span><span>Blank = undecided</span></div>';
    if (p.type === 'trail')
      return `<div class="counter-line"><span><strong>${s.cells.filter((v) => v > 0).length} / ${p.size ** 2}</strong> placed</span><span>Consecutive pairs share an edge</span></div>`;
    return `<div class="board-legend"><span class="row"><i class="tiny-square fixed"></i> Printed clue</span><span class="row"><i class="tiny-square"></i> Your entry</span><span>${p.type === 'futoshiki' ? 'Pointed end = smaller' : p.type === 'binary' ? 'Sun → moon → blank' : 'Pencil mode'}</span></div>`;
  }
  function bridgesBoard(p, s) {
    const g = C.bridges.graph(p),
      totals = C.bridges.counts(g, s.cells),
      n = p.size;
    const anchor = p.islands.findIndex((island) => island.cell === bridgeAnchor);
    const neighbours = new Set(
      anchor < 0
        ? []
        : g.incident[anchor].map((j) => (g.edges[j].a === anchor ? g.edges[j].b : g.edges[j].a)),
    );
    const lines = g.edges
      .map((e, i) => {
        if (!s.cells[i]) return '';
        const a = g.xy[e.a],
          b = g.xy[e.b];
        return (s.cells[i] === 2 ? [-7, 7] : [0])
          .map(
            (offset) =>
              `<line x1="${(a.x + 0.5) * 100 + (e.horizontal ? 0 : offset)}" y1="${(a.y + 0.5) * 100 + (e.horizontal ? offset : 0)}" x2="${(b.x + 0.5) * 100 + (e.horizontal ? 0 : offset)}" y2="${(b.y + 0.5) * 100 + (e.horizontal ? offset : 0)}"/>`,
          )
          .join('');
      })
      .join('');
    return `<div class="board-scroll ${zoomed ? 'zoomed' : ''}" data-scroll-key="bridges"><div class="bridge-map ${n > 7 ? 'close' : ''}" style="--islands-size:${n}" role="group" aria-label="Tidal bridges puzzle board"><svg viewBox="0 0 ${n * 100} ${n * 100}" aria-hidden="true" class="bridge-lines">${lines}</svg>${p.islands.map((island, i) => `<button id="cell-${island.cell}" class="cell island ${bridgeAnchor === island.cell ? 'anchored' : ''} ${neighbours.has(i) ? 'reachable' : ''} ${totals[i] === island.count ? 'satisfied' : totals[i] > island.count ? 'over' : ''}" style="left:${((g.xy[i].x + 0.5) / n) * 100}%;top:${((g.xy[i].y + 0.5) / n) * 100}%" data-action="cell" data-cell="${island.cell}" tabindex="${selectedCell === island.cell ? 0 : -1}" aria-pressed="${bridgeAnchor === island.cell}" aria-label="Island ${C.bridges.coordinate(p, i)}, needs ${island.count} bridges, has ${totals[i]}${bridgeAnchor === island.cell ? ', selected' : ''}"><strong>${island.count}</strong><small>${C.bridges.coordinate(p, i)}</small>${totals[i] === island.count ? '<span class="island-check" aria-hidden="true">✓</span>' : ''}</button>`).join('')}</div></div><p class="bridge-prompt" role="status">${current?.completedAt ? 'Every island is connected.' : anchor < 0 ? 'Choose an island to begin a connection.' : `From ${C.bridges.coordinate(p, anchor)}: choose a highlighted neighbour.`}</p><div class="counter-line"><span><strong>${totals.filter((v, i) => v === p.islands[i].count).length} / ${p.islands.length}</strong> island counts satisfied</span><span>One connected network</span></div>`;
  }
  function dossierBoard(p, s) {
    const n = p.size,
      a = X.dossierAssignments(p, s);
    return `<div class="dossier-tabs" role="group" aria-label="Evidence categories">${p.categories.map((cat, k) => `<button class="chip ${dossierTab === k ? 'active' : ''}" data-action="dossier-tab" data-value="${k}" aria-pressed="${dossierTab === k}">${esc(cat.name)}${a.slice(k * n, (k + 1) * n).every((v) => v >= 0) ? ' ✓' : ''}</button>`).join('')}</div><div class="logic-table" role="group" aria-label="People and ${esc(p.categories[dossierTab].name)} logic grid"><div></div>${p.categories[dossierTab].values.map((v) => `<div class="logic-col">${esc(v)}</div>`).join('')}${range(
      n,
    )
      .map(
        (r) =>
          `<div class="logic-row"><span class="initial">${esc(p.people[r][0])}</span>${esc(p.people[r])}</div>${range(
            n,
          )
            .map((c) => {
              const i = dossierTab * n * n + r * n + c,
                v = s.marks[i];
              return `<button id="mark-${i}" class="logic-cell ${v === 1 ? 'yes' : v === 0 ? 'no' : ''}" data-action="mark" data-cell="${i}" aria-label="${esc(p.people[r])}, ${esc(p.categories[dossierTab].values[c])}, ${v === 1 ? 'yes' : v === 0 ? 'no' : 'unknown'}">${v === 1 ? icon('check') : v === 0 ? '×' : ''}</button>`;
            })
            .join('')}`,
      )
      .join(
        '',
      )}</div><div class="logic-summary">${p.people.map((name, i) => `<div><strong>${esc(name)}</strong><span>${esc(p.categories[0].name)} ${esc(a[i] >= 0 ? p.categories[0].values[a[i]] : 'unknown')} · ${esc(p.categories[1].name)} ${esc(a[n + i] >= 0 ? p.categories[1].values[a[n + i]] : 'unknown')}</span></div>`).join('')}</div>`;
  }
  function witnessBoard(p, s) {
    // Once solved, each account says whether it was true. The player's own notes stay as they are.
    const verdict = (cl) =>
      current.completedAt && s.accused !== null
        ? ` <b class="verdict">${X.truth(cl, s.accused) ? 'True' : 'False'}</b>`
        : '';
    return `<div class="witness-rule"><strong>Exactly ${p.trueCount} ${p.trueCount === 1 ? 'statement is' : 'statements are'} true.</strong><span>The other ${p.statements.length - p.trueCount} ${p.statements.length - p.trueCount === 1 ? 'is' : 'are'} false. One person ${esc(X.witnessAction(p))}.</span></div><div class="statement-list">${p.statements.map((cl, i) => `<div class="statement"><div><div class="speaker">Account ${i + 1} · ${esc(cl.speaker)}${verdict(cl)}</div><p>“${esc(X.witnessText(p, cl))}”</p></div><button id="mark-${i}" class="truth-mark ${s.marks[i] === 1 ? 'true' : s.marks[i] === 0 ? 'false' : ''}" data-action="mark" data-cell="${i}" aria-label="Mark account ${i + 1}, currently ${s.marks[i] === 1 ? 'true' : s.marks[i] === 0 ? 'false' : 'unknown'}" title="Cycle true, false, unknown">${s.marks[i] === 1 ? 'T' : s.marks[i] === 0 ? 'F' : '?'}</button></div>`).join('')}</div><p class="control-note"><span class="kb">The left and right arrows move between accounts.</span></p>`;
  }
  function clueSuffixes(p, s) {
    const n = p.size,
      met = (line, clue) => (C.equal(C.runs(line), clue) ? ' (satisfied)' : '');
    return [
      p.rowClues.map((clue, r) => met(s.cells.slice(r * n, (r + 1) * n), clue)),
      p.colClues.map((clue, c) =>
        met(
          range(n).map((r) => s.cells[r * n + c]),
          clue,
        ),
      ),
    ];
  }
  function readClues(p) {
    const r = Math.floor(selectedCell / p.size),
      c = selectedCell % p.size,
      met = clueSuffixes(p, current.state);
    toast(
      `Row ${r + 1} clue: ${p.rowClues[r].join(' ')}${met[0][r]}. Column ${columnLetter(c)} clue: ${p.colClues[c].join(' ')}${met[1][c]}.`,
    );
  }
  function controls(p, s) {
    const t = p.type;
    let content = '';
    if (t === 'bridges')
      return `<div class="toolrow">${tool('Clear selection', 'erase', 'close', null, bridgeAnchor === null ? 'disabled' : '')}</div><p class="control-note">Repeat a pair: one bridge → two → none.<span class="kb"> Arrow keys move between islands; Enter selects. Delete cancels the selection.</span></p>`;
    if (t === 'sudoku' || t === 'futoshiki') {
      content = `<div class="numberpad" style="--keys:${p.size > 6 ? 5 : p.size}">${range(p.size)
        .map((i) => {
          const count = s.cells.filter((value) => value === i + 1).length;
          const placed = count === p.size;
          return `<button class="number-key ${placed ? 'digit-placed' : ''}" data-action="value" data-value="${i + 1}" aria-label="${pencil ? 'Pencil note' : 'Enter'} ${i + 1}, ${count} of ${p.size} placed">${i + 1}${placed ? '<small aria-hidden="true">✓</small>' : ''}</button>`;
        })
        .join(
          '',
        )}</div><div class="toolrow">${tool(pencil ? 'Cell notes: on' : 'Cell notes: off', 'pencil', 'pencil', pencil)}${tool('Erase', 'erase', 'erase')}</div><p class="control-note">${pencil ? 'Notes: select an empty square, then tap numbers to toggle candidates.' : 'Select a square and number; turn on Cell notes to try candidates.'} A tick means all ${p.size} copies are placed, not that they are correct.<span class="kb"> Keyboard: 1–${p.size}, N for notes, Delete to erase.</span></p>`;
    } else if (t === 'scene')
      content = `<div class="toolrow" aria-label="Scene marking mode">${[
        ['cycle', 'Tap cycle'],
        ['place', 'Place people'],
        ['candidate', 'Letter notes'],
        ['exclude', 'Person exclusions'],
        ['board-cross', 'Board X'],
      ]
        .map(([mode, label]) =>
          tool(
            label,
            'scene-mode',
            mode === 'place' ? 'scene' : 'pencil',
            sceneMarkMode === mode,
            `data-value="${mode}"`,
          ),
        )
        .join(
          '',
        )}${tool('Remove selected', 'erase', 'erase')}${tool('Square actions', 'scene-cell-menu', 'pencil')}${tool('Person actions', 'scene-person-menu', 'scene')}</div><p class="control-note">Notes return when a person moves. Hold a square or name for tools, or use the buttons.</p>`;
    else if (t === 'binary')
      content = `<div class="toolrow">${tool('Sun', 'symbol', 'sun', brush === 0, 'data-value="0"')}${tool('Moon', 'symbol', 'moon', brush === 1, 'data-value="1"')}${tool('Cycle', 'symbol', 'refresh', brush === 'cycle', 'data-value="cycle"')}${tool('Erase', 'symbol', 'erase', brush === -1, 'data-value="-1"')}</div><p class="control-note">${brush === 'cycle' ? 'Tap a square: sun → moon → blank.' : 'The selected symbol is a brush. Tap a square to place it.'} Printed symbols cannot change.</p>`;
    else if (['nonogram', 'tents', 'lightup'].includes(t)) {
      const fill = t === 'tents' ? 'Tent' : t === 'lightup' ? 'Lantern' : 'Fill',
        mark = t === 'tents' ? 'Grass' : 'Cross';
      content = `<div class="toolrow">${tool(fill, 'brush', t === 'tents' ? 'tents' : t === 'lightup' ? 'lightup' : 'nonogram', brush === 1, 'data-value="1"')}${tool(mark, 'brush', t === 'tents' ? 'grass' : 'close', brush === 0, 'data-value="0"')}${tool('Erase', 'brush', 'erase', brush === -1, 'data-value="-1"')}</div><p class="control-note">Tap or drag to ${brush === 1 ? fill.toLowerCase() : brush === 0 ? mark.toLowerCase() : 'erase'}. Tap a mark again to clear it; scroll outside the board.${t === 'nonogram' ? '<span class="kb"> Right-click adds a cross. C reads clues.</span>' : ''}</p>`;
    } else if (t === 'aquarium')
      content = `<div class="toolrow">${tool('Set waterline', 'brush', 'aquarium', brush === 1, 'data-value="1"')}${tool('Drain tank', 'brush', 'erase', brush === 0, 'data-value="0"')}</div><p class="control-note">Tap a height to fill down; tap the top water row to lower it.</p>`;
    else if (t === 'network')
      content = `<div class="toolrow">${tool('Turn left', 'turn-left', 'undo')}${tool('Turn right', 'turn-right', 'redo')}</div><p class="control-note kb">Right-click or Shift+Enter turns anticlockwise. Arrows move selection.</p>`;
    else if (t === 'dossier')
      content = `<div class="toolrow">${tool('Yes', 'brush', 'check', brush === 1, 'data-value="1"')}${tool('No', 'brush', 'close', brush === 0, 'data-value="0"')}${tool('Cycle', 'brush', 'refresh', brush === 'cycle', 'data-value="cycle"')}${tool('Erase', 'brush', 'erase', brush === -1, 'data-value="-1"')}</div><p class="control-note">${AlibiClub.assistance() === 'tidy' ? 'A ✓ projects reversible exclusions. Mint dots mark automatic notes.' : 'Automatic exclusions are off.'} Use both category tabs.<span class="kb"> Arrow keys move between marks.</span></p>`;
    else if (t === 'trail')
      content = `<div class="numberpad trail-pad" data-scroll-key="trail-keys">${range(p.size ** 2)
        .map(
          (i) =>
            `<button class="number-key ${trailValue === i + 1 ? 'active' : ''} ${s.cells.includes(i + 1) ? 'used' : ''}" data-action="trail-value" data-value="${i + 1}" ${p.givens.includes(i + 1) ? 'disabled' : ''} aria-label="Choose ${i + 1}${s.cells.includes(i + 1) ? ', already placed' : ''}">${i + 1}</button>`,
        )
        .join(
          '',
        )}</div><div class="toolrow">${tool(brush === -1 ? 'Erasing' : 'Next: ' + trailValue, 'trail-mode', brush === -1 ? 'erase' : 'trail', brush !== -1)}${tool('Erase', 'brush', 'erase', brush === -1, 'data-value="-1"')}</div><p class="control-note">Choose a number and square; the next unused number is selected automatically.</p>`;
    if (t === 'nonogram') {
      const tidy = AlibiClub.assistance() === 'tidy';
      content += `<div class="toolrow">${tool('Read clues', 'read-clues', '', null, 'aria-keyshortcuts="C"')}${tool('Auto-cross completed lines: ' + (tidy ? 'on' : 'off'), 'club-assist', 'check', tidy, `data-value="${tidy ? 'off' : 'tidy'}"`)}</div><p class="control-note">Follows Tidy mode: completed rows and columns are crossed when their runs match clues. Edit squares to clear automatic marks; manual crosses stay.</p>`;
    }
    return `<div class="controls">${content}</div>`;
  }
  // The scene/Alibi-file clue list; print = ' print-only' renders a screen-hidden copy for the Notes and Rules tabs (#866).
  function clueList(p, s, print = '') {
    return `<div class="evidence-list${print}">${p.clues.map((cl, i) => `<button class="clue ${s.clueMarks.includes(i) ? 'marked' : ''}" data-action="clue" data-index="${i}" aria-pressed="${s.clueMarks.includes(i)}"><span class="checkbox">${s.clueMarks.includes(i) ? icon('check') : ''}</span><span class="clue-text"><span class="clue-num">${String(i + 1).padStart(2, '0')}.</span>${esc(p.type === 'scene' ? C.clueText(p, cl) : X.dossierClue(p, cl))}</span></button>`).join('')}</div>`;
  }
  function evidence(p, s) {
    const hasClues = ['scene', 'dossier'].includes(p.type);
    let content = '';
    if (evidenceTab === 'notes') {
      content = `<h2>Your working notes.</h2><p style="margin-bottom:15px">Thoughts and possibilities, saved with this puzzle.</p><label class="sr-only" for="play-notes">Personal puzzle notes</label><textarea class="notes-box" id="play-notes" maxlength="5000" placeholder="What do you know so far?">${esc(current.note)}</textarea><p class="evidence-foot">${temporaryProgress() ? 'Kept in this tab with the board.' : 'Saved on this device with the board.'} ${current.note.length} / 5,000 characters.</p>`;
    } else if (evidenceTab === 'rules') {
      content = `<h2>How it works.</h2><p>${esc(M[p.type].gesture)}</p><div class="guide-rules">${M[p.type].rules.map((r) => `<div class="guide-rule">${esc(r)}</div>`).join('')}</div><div class="guide-tip"><strong>A good starting point</strong><br>${esc(M[p.type].tip)}</div><div style="margin-top:18px">${B('Try the mini lesson', 'lesson', 'book', 'secondary wide', `data-type="${p.type}"`)}</div>`;
    } else if (hasClues) {
      content = `<div class="eyebrow">${esc(p.subtitle)}</div><h2>${p.type === 'scene' ? 'The evidence.' : 'The case notes.'}</h2><div class="case-intro">${esc(p.story)}</div><div class="row between" style="margin-bottom:12px"><h3 style="font-size:11px">${p.clues.length} reliable clues</h3><span class="tag" style="font-size:10px">Every clue is true</span></div>${clueList(p, s)}<p class="evidence-foot">Check clues as notes; this does not verify your answer.</p>`;
    } else {
      content = `<div class="eyebrow">${esc(M[p.type].tag)}</div><h2>${p.type === 'witness' ? 'The case file.' : 'A place to start.'}</h2>${p.story ? `<div class="case-intro">${esc(p.story)}</div>` : ''}<p>${esc(M[p.type].goal)}</p><div class="guide-tip"><strong>Your first deduction</strong><br>${esc(M[p.type].tip)}</div><div class="guide-rules">${M[
        p.type
      ].rules
        .slice(0, 2)
        .map((r) => `<div class="guide-rule">${esc(r)}</div>`)
        .join(
          '',
        )}</div><div style="margin-top:18px">${B('See the full rules', 'evidence-tab', 'book', 'secondary wide', 'data-value="rules"')}</div>${!prefs.seen.includes(p.type) ? B('Try a mini lesson', 'lesson', 'arrow', 'ghost wide', `data-type="${p.type}"`) : ''}`;
    }
    // #866: the printed sheet needs the clues whichever tab is open; the copy is screen-hidden.
    if (hasClues && (evidenceTab === 'notes' || evidenceTab === 'rules'))
      content += `<h2 class="print-only">${p.type === 'scene' ? 'The evidence.' : 'The case notes.'}</h2><div class="case-intro print-only">${esc(p.story)}</div>${clueList(p, s, ' print-only')}`;
    return `<div class="evidence-card"><div class="evidence-tabs" role="tablist" aria-label="Puzzle information">${[
      ['clues', hasClues ? 'Evidence' : 'Guide'],
      ['notes', 'My notes'],
      ['rules', 'Rules'],
    ]
      .map(
        ([v, l]) =>
          `<button class="evidence-tab ${evidenceTab === v ? 'active' : ''}" role="tab" aria-selected="${evidenceTab === v}" data-action="evidence-tab" data-value="${v}">${l}</button>`,
      )
      .join('')}</div><div class="evidence-body" role="tabpanel">${content}</div></div>`;
  }
  function quickPanel(tab = 'clues') {
    if (!current) return;
    const p = current.puzzle,
      has = ['scene', 'dossier'].includes(p.type);
    let body = '';
    if (tab === 'notes')
      body = `<p>Notes stay with the puzzle while you leave the board.</p><label for="quick-notes">Your working notes</label><textarea id="quick-notes" class="notes-box" maxlength="5000" placeholder="What do you know so far?">${esc(current.note)}</textarea>`;
    else if (has)
      body = `<p>${esc(p.story)}</p><div class="evidence-list">${p.clues.map((cl, i) => `<button class="clue ${current.state.clueMarks.includes(i) ? 'marked' : ''}" data-action="quick-clue" data-index="${i}" aria-pressed="${current.state.clueMarks.includes(i)}"><span class="checkbox">${current.state.clueMarks.includes(i) ? icon('check') : ''}</span><span class="clue-text"><span class="clue-num">${i + 1}.</span>${esc(p.type === 'scene' ? C.clueText(p, cl) : X.dossierClue(p, cl))}</span></button>`).join('')}</div><p class="fine">Check clues as notes; this does not verify your answer.</p>`;
    else
      body = `<p>${esc(M[p.type].goal)}</p><div class="guide-rules">${M[p.type].rules.map((r) => `<div class="guide-rule">${esc(r)}</div>`).join('')}</div><div class="guide-tip">${esc(M[p.type].tip)}</div>`;
    dialog(
      tab === 'notes'
        ? 'My working notes.'
        : has
          ? 'Keep the evidence close.'
          : 'The rules, at a glance.',
      body,
      [{ label: 'Back to the board', action: 'close-dialog', icon: 'back' }],
      'quick-sheet',
    );
  }
  // A complete scene, or both complete dossier grids, leave only the final question (M3).
  function concluding(p, s) {
    return p.type === 'scene'
      ? C.sceneComplete(p, s)
      : p.type === 'dossier' && X.dossierReady(p, s);
  }
  function accusation(p, s) {
    if (!['scene', 'dossier', 'witness'].includes(p.type)) return '';
    if (p.type === 'dossier') p = { ...p, question: X.dossierQuestion(p) };
    if (p.type !== 'witness' && !concluding(p, s))
      return `<div class="locked-question">${icon('lock')}${p.type === 'scene' ? 'Fit every person and clue to unlock your accusation.' : 'Complete both category grids before answering the final question.'}</div>`;
    const people =
      p.type === 'scene'
        ? p.people.filter((x) => x.id !== p.victim).map((x) => ({ id: x.id, name: x.name }))
        : p.people.map((name, id) => ({ name, id }));
    return `<section class="accusation"><div class="eyebrow">${p.type === 'witness' ? 'Test your conclusion' : 'The final deduction'}</div><h3>${esc(p.question || (p.type === 'scene' ? 'Who was alone with the victim?' : `Who ${X.witnessAction(p)}?`))}</h3><p>${p.questionContext ? esc(p.questionContext) : p.type === 'scene' ? 'Only one suspect shares the victim’s room. Select them, then make your accusation.' : p.type === 'dossier' ? `The evidence links the theft to whoever carried the ${esc(p.categories[1].values[p.targetItem])}.` : typeof p.action === 'string' && p.action.trim() ? `Choose the only candidate who ${esc(X.witnessAction(p))}; your T/F notes do not affect your answer.` : `Which of these ${people.length} people makes the count come out right? Your T/F notes do not affect your answer.`}</p><div class="accuse-options">${people.map((person) => B(esc(person.name), 'choose-accuse', '', 'secondary ' + (String(accuseChoice) === String(person.id) ? 'active' : ''), `data-id="${esc(person.id)}" aria-pressed="${String(accuseChoice) === String(person.id)}"`)).join('')}</div><div style="margin-top:13px">${B(p.type === 'witness' || p.questionContext ? 'Submit conclusion' : 'Make accusation', 'submit-accuse', 'check', '', accuseChoice === null ? 'disabled' : '')}</div></section>`;
  }
  // The lamplit table (src/table.js) is an optional chunk; without it a scene keeps the page below.
  // So are the looks (src/looks.js), which are worth a shorter wait.
  const chunks = {};
  function chunk(url, name, ms) {
    if (!url || globalThis[name]) return;
    return Promise.race([
      (chunks[name] ||= new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = url;
        s.onload = s.onerror = () => {
          s.remove();
          resolve((chunks[name] = null));
        };
        document.head.append(s);
      })),
      new Promise((resolve) => setTimeout(resolve, ms)),
    ]);
  }
  // Asked for at once and waited for once, so a slow file holds back only the first page.
  const firstLook = chunk(cfg.looks, 'AlibiLooks', 1500);
  // A sealed puzzle (src/envelope.js): one that came from a friend, or a solved one to send on.
  async function envelope(job, done, paper) {
    const from = routeSerial;
    await chunk(cfg.envelope, 'AlibiEnvelope', 4000);
    // Another puzzle may be open by now; it asks for itself.
    if (from !== routeSerial) return;
    // The table says when to skip the show; for the ordinary page it is said here.
    if (paper)
      document.documentElement.classList.toggle(
        'tb-plain',
        settings.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches,
      );
    (globalThis.AlibiEnvelope || done)(job, current.puzzle, done, paper);
  }
  // The board as it first lies, with nothing chosen or checked: the paper in the envelope.
  function blankBoard() {
    const p = current.puzzle,
      was = [selectedCell, checking, zoomed, bridgeAnchor, dossierTab];
    [selectedCell, checking, zoomed, bridgeAnchor, dossierTab] = [-1, false, false, null, 0];
    const html = board(p, E[p.type].initial(p)).replace(/ (id|data-scroll-key)="[^"]*"/g, '');
    [selectedCell, checking, zoomed, bridgeAnchor, dossierTab] = was;
    return html;
  }
  // Behind an unopened envelope the page is unseen, takes no tap or key, and its clock waits.
  function veil(on) {
    const app = $('#app');
    app.inert = on;
    app.style.opacity = on ? 0 : '';
  }
  // One way back: every control names and opens the place this puzzle was opened from.
  function backLabel() {
    const places = { home: 'your desk', journal: 'your journal', workshop: 'the workshop' };
    return `Back to ${current.rehearsal ? 'the editor' : caseReturn ? 'Wrenmere' : route.book ? 'casebook' : places[origin?.page] || 'collection'}`;
  }
  function playPageInner() {
    if (!current)
      return `<h1 role="status">Opening puzzle…</h1>${B('Back', 'back-to-collection', '', 'secondary')}`;
    const p = current.puzzle,
      s = AlibiClub.projected(p, current.state).state,
      m = M[p.type],
      name = p.people?.find?.((x) => x.id === selectedPerson)?.name,
      placement = concluding(p, s)
        ? '<strong>Everything fits.</strong> Now answer the final question below.'
        : p.type === 'scene'
          ? sceneMarkMode === 'cycle'
            ? `<strong>${esc(name)}</strong> is selected. Repeat taps: place → note → exclusion → X.`
            : sceneMarkMode === 'board-cross'
              ? 'Tap an empty square to add or remove a board X.'
              : sceneMarkMode === 'candidate'
                ? `Mark possible squares for <strong>${esc(name)}</strong>.`
                : pencil
                  ? `Rule out squares for <strong>${esc(name)}</strong>.`
                  : `<strong>${esc(name)}</strong> is selected. Tap an empty square to place them.`
          : p.type === 'trail'
            ? brush === -1
              ? 'Tap an editable number to erase it.'
              : `Place <strong>${trailValue}</strong> in a square. The next unused number follows automatically.`
            : esc(m.gesture);
    const done = current.completedAt,
      asking = !done && (p.type === 'witness' || concluding(p, s)),
      reply = feedback
        ? `<div class="feedback ${bad ? 'error' : ''}" role="status">${esc(feedback)}</div>`
        : '',
      timer = settings.timer ? `<span id="timer">${time(sessionSeconds)}</span>` : '',
      save = current.rehearsal
        ? '<span class="save-state">Rehearsal · not saved</span>'
        : saveLabel(),
      ending = current.rehearsal
        ? 'Rehearsal complete. Nothing was saved.'
        : current.hints
          ? `${current.hints} reveal${current.hints === 1 ? '' : 's'} used. Curiosity counts more than perfection.`
          : temporaryProgress()
            ? 'Solved without a reveal. Export a backup to keep this session.'
            : 'Solved without a reveal. Progress is saved.',
      next = current.rehearsal
        ? backLabel()
        : route.book
          ? 'Continue the casebook'
          : nextLabel(m.title),
      more = `${globalThis.AlibiLooks?.() || ''}${B('Restart puzzle', 'restart', 'refresh', 'ghost small')}${AlibiCuration.get(p) ? B('Curator notes', 'curation-notes', 'book', 'ghost small') : ''}`,
      context = `<details class="play-context" data-disclosure-key="play-context"><summary id="play-context-summary">Story, room &amp; assistance</summary>${chapterAtmosphere(p)}${AlibiClub.assistBar()}${AlibiTheatre.bar()}</details>`,
      page = table?.view({
        run: current,
        after: done && !route.book && !current.rehearsal && nextFamilyPuzzle(),
        back: backLabel(),
        banner: practiceReturnBanner(p),
        reveal: chapterReveal(p),
        act,
        undo,
        envelope,
        checking,
        context,
        difficulty,
        ending,
        locked: locked(),
        more,
        conclusion: conclusion(p),
        paused,
        render,
        reply,
        save: timer + save,
      });
    if (page) return page;
    return `${practiceReturnBanner(p)}<div class="play-head"><button id="play-back" class="round back-btn" data-action="back-to-collection" aria-label="${backLabel()}" title="${backLabel()}">${icon('back')}</button><div class="play-title"><div class="eyebrow">${esc(m.title)} ${route.book ? '· Casebook chapter' : ''}</div><h1>${esc(p.title)}</h1><div class="row">${difficulty(p.difficulty)}<span>${p.type === 'witness' ? p.statements.length + ' accounts' : p.size + ' × ' + p.size}</span>${timer}${save}<span class="print-only">${esc(p.id)} · revision ${p.revision}</span></div></div>${round('lesson', 'book', 'How to play', `id="play-help" data-type="${p.type}"`)}</div><div class="player-grid"><div class="board-column"><section class="board-card">${paused ? '<div inert>' : ''}<div class="board-heading"><div class="eyebrow">${p.type === 'scene' ? 'Reconstruct the scene' : p.type === 'dossier' ? 'Connect the evidence' : p.type === 'witness' ? 'Compare the accounts' : 'Your puzzle board'}</div><div class="row" style="gap:5px">${!['dossier', 'witness'].includes(p.type) ? round('zoom', 'zoom', zoomed ? 'Use normal board size' : 'Enlarge board', `id="play-zoom" aria-pressed="${zoomed}"`) : ''}${round('pause', 'pause', 'Pause and hide the board', 'id="play-pause"')}</div></div><div class="board-wrap">${board(p, s, true)}</div>${p.type === 'scene' ? peoplePalette(p, s) : ''}${asking ? '' : reply}${done ? `<div class="board-instruction">${icon('check')}<span><strong>${solvedTitle(p)}</strong> Revisit your work or choose an option below.</span></div>` : `<div class="board-instruction">${icon(m.icon)}<span>${placement}</span></div>`}${done ? '' : controls(p, s)}<div class="main-tools mobile-nav" role="group" aria-label="Puzzle tools">${done ? '' : tool(['scene', 'dossier'].includes(p.type) ? 'Evidence' : 'Guide', 'quick-panel', 'dossier', null, 'data-value="clues"') + tool('My notes', 'quick-panel', 'pencil', null, 'data-value="notes"')}${tool('Undo', 'undo', 'undo', null, current.undo.length ? '' : 'disabled')}${tool('Redo', 'redo', 'redo', null, current.redo.length ? '' : 'disabled')}${done ? B(next, 'next', 'arrow') : tool('Hint', 'hint', 'lightup') + tool('Check', 'check', 'check')}</div>${paused ? `</div><div class="paused-cover">${icon('pause')}<h2>Take your time.</h2><p>${temporaryProgress() ? 'Your place is kept in this tab.' : 'Your place is saved on this device.'} There is no rush.</p>${B('Return to the puzzle', 'pause', 'play')}</div>` : ''}</section>${done ? `<div class="play-end"><p>${ending}</p>${B('Review the record', 'review-record', 'book', 'secondary')}</div>` : paused ? '' : accusation(p, s)}${asking && !paused ? reply : ''}<div class="play-secondary">${more}</div></div><aside class="evidence-column"${p.type === 'dossier' ? ` data-scroll-key="${esc(p.id)}-${evidenceTab}"` : ''}>${context}${evidence(p, s)}<div class="info-note">${icon('device')}<span>${current.rehearsal ? 'A rehearsal keeps nothing; your draft stays in the editor.' : store.mode === 'local' ? 'Existing saves are read-only. Export any edit before reloading.' : store.mode === 'session' ? 'This browser is keeping progress only in this tab. Export a backup before closing it.' : 'Progress saves as you play. No lives, no penalties, and no need to finish in one sitting.'}</span></div></aside></div>`;
  }
  function workshopPage() {
    return `<div class="page-head"><div><div class="eyebrow">Made to make room for more</div><h1>The workshop.</h1><p>Create scenes or import collections. Export custom content to share it. Try the experiments: <a href="#/quiet/eclipse">Eclipse Lab</a> · <a href="#/quiet/timeline">Timeline Desk</a></p></div></div><div class="chips workshop-tabs">${[
      ['scene', 'Scene maker', 'scene'],
      ['packs', 'Puzzle packs', 'dossier'],
      ['guide', 'Authoring guide', 'book'],
    ]
      .map(
        ([v, l, ic]) =>
          `<button class="chip ${workTab === v ? 'active' : ''}" data-action="work-tab" data-value="${v}">${icon(ic)}${l}</button>`,
      )
      .join(
        '',
      )}</div>${workTab === 'scene' ? sceneMaker() : workTab === 'packs' ? packDesk() : authorGuide()}`;
  }
  function sceneMaker() {
    return `<div class="workshop-grid"><section class="panel"><h2>A story of your own.</h2><p>Generate a solver-checked draft, then edit its rooms, furniture and clues.</p><form id="scene-form"><div class="form-grid"><div class="field"><label for="draft-title">Case title</label><input id="draft-title" name="title" maxlength="90" value="${esc(makerFields.title)}" required></div><div class="field"><label for="draft-setting">Setting</label><input id="draft-setting" name="setting" maxlength="120" value="${esc(makerFields.setting)}" required></div><div class="field full"><label for="draft-story">Opening story</label><textarea id="draft-story" name="story" maxlength="1200" required>${esc(makerFields.story)}</textarea></div><div class="field full"><label for="draft-names">Five names, separated by commas</label><input id="draft-names" name="names" value="${esc(makerFields.names)}" required><span class="fine">The last person is the victim.</span></div><div class="field"><label for="draft-seed">Puzzle seed</label><input id="draft-seed" name="seed" type="number" min="1" max="2147483647" value="${esc(makerFields.seed)}" required></div><div class="field" style="align-self:end"><button type="submit" class="btn wide" ${draftBusy ? 'disabled' : ''}>${draftBusy ? '<span class="spinner"></span>' : icon('star')} Generate draft</button></div></div></form><div class="row actions">${B('Import draft', 'import-draft', 'upload', 'secondary small', draftBusy ? 'disabled' : '')}</div></section><section class="panel"><h2>From idea to playable.</h2><div class="workshop-step"><i>1</i><span><strong>Name the case.</strong> Set the scene, people and seed.</span></div><div class="workshop-step"><i>2</i><span><strong>Shape the floor plan.</strong> Paint rooms, move furniture and revise clues.</span></div><div class="workshop-step"><i>3</i><span><strong>Check the logic.</strong> Verify that the edited rules still allow exactly one solution.</span></div><div class="workshop-step"><i>4</i><span><strong>Play or share.</strong> Add it locally, or export a JSON pack for another player.</span></div><div class="verification"><strong>A useful boundary</strong><br>The generator makes a mechanical draft, not a finished mystery. Playtesting judges clue quality, story and difficulty.</div><div class="docs-card"><h3>Already have a puzzle pack?</h3><p>Any supported puzzle family can be imported as data. Packs cannot execute code or fetch remote assets.</p>${B('Open the pack desk', 'work-tab', 'upload', 'secondary small', 'data-value="packs"')}</div></section></div>${draft ? draftEditor() : ''}`;
  }
  function draftEditor() {
    const p = draft;
    return `<section class="panel draft-editor"><div class="row between wrap" style="margin-bottom:16px"><div><div class="eyebrow">Visual scene editor</div><h2>${esc(p.title)}</h2></div><span class="badge ${draftVerified ? '' : 'amber'}">${draftVerified ? 'One unique solution verified' : 'Edited draft · recheck required'}</span></div><div class="row wrap" role="group" aria-label="Draft history">${B('Undo', 'undo-draft', 'undo', 'secondary small', `id="undo-draft" data-focus-fallback="redo-draft" ${draftUndo.length ? '' : 'disabled'}`)}${B('Redo', 'redo-draft', 'redo', 'secondary small', `id="redo-draft" data-focus-fallback="undo-draft" ${draftRedo.length ? '' : 'disabled'}`)}</div><p class="fine">Keep up to 50 edits with Undo and Redo until you generate a new draft or reload.</p><div class="draft-editor-grid"><div><div class="chips">${[
      ['room', 'Paint rooms'],
      ['furniture', 'Place furniture'],
    ]
      .map(
        ([v, l]) =>
          `<button class="chip ${draftMode === v ? 'active' : ''}" data-action="draft-mode" data-value="${v}">${l}</button>`,
      )
      .join('')}</div><div class="row wrap" style="margin-top:13px">${
      draftMode === 'room'
        ? p.roomNames
            .map(
              (name, i) =>
                `<button class="chip ${draftPaint === i ? 'active' : ''}" data-action="draft-paint" data-value="${i}">${columnLetter(i)} · ${esc(name)}</button>`,
            )
            .join('')
        : `<select id="draft-object" aria-label="Furniture">${[
            ['plant', 'Plant'],
            ['table', 'Table'],
            ['piano', 'Piano'],
            ['shelf', 'Bookshelf'],
            ['lamp', 'Lamp'],
            ['none', 'Remove furniture'],
          ]
            .map(
              ([v, l]) =>
                `<option value="${v}" ${draftObject === v ? 'selected' : ''}>${l}</option>`,
            )
            .join('')}</select>`
    }</div><div class="draft-board" aria-label="Editable floor plan">${range(25)
      .map((i) => {
        const o = p.objects.find((o) => o.cell === i),
          who =
            draftShowSolution && (draftVerified || !blankSolution(p))
              ? p.people.find((x) => p.solution[x.id] === i)
              : null;
        return `<button class="draft-cell" data-action="draft-cell" data-cell="${i}" aria-label="Edit row ${Math.floor(i / 5) + 1}, column ${columnLetter(i % 5)}, room ${esc(p.roomNames[p.rooms[i]])}" style="background:var(--room-${p.rooms[i]})"><span class="draft-room">${columnLetter(p.rooms[i])}</span>${who ? token(who, p) : o ? icon(o.kind) : ''}</button>`;
      })
      .join(
        '',
      )}</div><div class="row wrap">${B(draftShowSolution ? 'Hide author solution' : 'Show author solution', 'draft-solution', 'eye', 'secondary small', !draftVerified && blankSolution(p) ? 'disabled' : '')}</div><p class="fine" style="margin-top:12px">Edit squares with room letters or colours. Reverify changes; the shown solution is last verified.</p><div class="form-grid" style="margin-top:17px">${p.roomNames.map((name, i) => `<div class="field"><label for="room-name-${i}">Room ${columnLetter(i)}</label><input id="room-name-${i}" value="${esc(name)}" data-room-name="${i}" maxlength="40"></div>`).join('')}</div></div><div><h3 style="margin-bottom:12px">${p.clues.length} clues in this draft</h3><div class="draft-clues" data-scroll-key="draft-clues">${p.clues.map((cl, i) => `<div class="draft-clue"><span>${i + 1}. ${esc(C.clueText(p, cl))}</span>${round('remove-draft-clue', 'close', `Remove clue ${i + 1}`, `data-index="${i}"`)}</div>`).join('')}</div><form id="clue-form" class="clue-builder"><div class="eyebrow">Add a clue</div><div class="row"><select name="who" id="clue-who" aria-label="Person">${p.people.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><select name="kind" id="clue-kind" aria-label="Clue relation">${[
      ['room', 'Was in room'],
      ['notRoom', 'Not in room'],
      ['row', 'Was in row'],
      ['col', 'Was in column'],
      ['edge', 'On an outside edge'],
      ['notEdge', 'Not on an edge'],
      ['left', 'Left of person'],
      ['above', 'Above person'],
      ['sameRoom', 'Same room as'],
      ['differentRoom', 'Different room from'],
    ]
      .map(([v, l]) => `<option value="${v}">${l}</option>`)
      .join(
        '',
      )}</select><select name="value" id="clue-value" aria-label="Clue value">${p.roomNames.map((v, i) => `<option value="${i}">${esc(v)}</option>`).join('')}</select><button type="submit" class="btn small secondary">Add clue</button></div></form>${draftStale ? `<p class="verification warn" role="alert">${esc(draftStale.message)}</p>` : ''}<div class="verification ${draftVerified ? '' : 'warn'}" id="draft-verification" role="status">${draftBusy ? '<span class="spinner"></span> Checking all possible arrangements…' : draftVerified ? 'Verified: these rules produce exactly one solution. Add the puzzle locally, or export it as a pack.' : draftComparison ? 'At least two arrangements fit. Compare them below before revising a clue.' : draftConflict ? 'No arrangement fits. See below.' : 'The draft has not been verified since the last change. Check its logic before publishing.'}</div><div class="row actions">${B('Verify the logic', 'verify-draft', 'check', '', draftBusy ? 'disabled' : '')}${B('Add & play', 'add-draft', 'play', 'secondary', !draftVerified || draftBusy ? 'disabled' : '')}${B('Rehearse', 'rehearse-draft', 'play', 'secondary', !draftVerified || draftBusy ? 'disabled' : '')}${B('Export pack', 'export-draft', 'download', 'secondary', !draftVerified || draftBusy ? 'disabled' : '')}${B('Audit clues', 'audit-draft', '', 'secondary small', !draftVerified || draftBusy ? 'disabled' : '')}${B('Export draft', 'export-scene-draft', 'download', 'secondary small', draftBusy ? 'disabled' : '')}</div><p class="fine" style="margin-top:15px">Multiple solutions? Add a clue. None? Revise a clue. Keep furniture consistent with “next to”.</p></div></div>${draftComparisonView()}${draftConflictView()}${draftAuditView()}</section>`;
  }
  function clueLinks(list) {
    return `<ul class="draft-comparison-text">${list.map((i) => `<li>${B(`Clue ${i + 1}`, 'focus-draft-clue', '', 'ghost small', `data-index="${i}"`)} ${esc(C.clueText(draft, draft.clues[i]))}</li>`).join('')}</ul>`;
  }
  function draftConflictView() {
    if (!draftConflict) return '';
    return `<section id="draft-conflict" class="draft-comparison" tabindex="-1" aria-labelledby="draft-conflict-title"><h3 id="draft-conflict-title">${draftConflict.length ? `${draftConflict.length > 1 ? 'These clues cannot all hold' : 'This clue cannot hold'} with this floor plan` : 'No arrangement fits this floor plan, even without clues'}</h3>${clueLinks(draftConflict)}</section>`;
  }
  function draftAuditView() {
    if (!draftAudit) return '';
    return `<section id="draft-audit" class="draft-comparison" tabindex="-1" aria-labelledby="draft-audit-title"><h3 id="draft-audit-title">${draftAudit.length ? 'Each of these clues can be removed on its own and one arrangement still fits. Removing several at once may not keep it unique.' : 'Every clue is needed: removing any one of them allows another arrangement.'}</h3>${draftAudit.length ? clueLinks(draftAudit) : ''}</section>`;
  }
  function draftComparisonView() {
    if (!draftComparison) return '';
    const [a, b] = draftComparison,
      changed = (person) => a[person.id] !== b[person.id],
      position = (cell) =>
        `row ${Math.floor(cell / 5) + 1}, column ${columnLetter(cell % 5)} (${esc(draft.roomNames[draft.rooms[cell]])})`;
    return `<section id="draft-comparison" class="draft-comparison" tabindex="-1" aria-labelledby="draft-comparison-title"><h3 id="draft-comparison-title">At least two arrangements fit</h3><p>Both fit the clues; more may exist. Double borders mark different positions. Revise a clue, then verify again.</p><div class="draft-editor-grid">${draftComparison
      .map(
        (solution, index) =>
          `<figure><figcaption>Arrangement ${index ? 'B' : 'A'}</figcaption><div class="draft-board" aria-hidden="true">${range(
            25,
          )
            .map((cell) => {
              const who = draft.people.find((p) => solution[p.id] === cell),
                object = draft.objects.find((o) => o.cell === cell);
              return `<span class="draft-cell ${who && changed(who) ? 'draft-difference' : ''}" style="background:var(--room-${draft.rooms[cell]})"><span class="draft-room">${columnLetter(draft.rooms[cell])}</span>${who ? token(who, draft) : object ? icon(object.kind) : ''}</span>`;
            })
            .join('')}</div></figure>`,
      )
      .join('')}</div><ul class="draft-comparison-text">${draft.people
      .map(
        (person) =>
          `<li><strong>${esc(person.name)}${changed(person) ? ' — changed' : ' — same in both'}:</strong> ${changed(person) ? `Arrangement A: ${position(a[person.id])}; Arrangement B: ${position(b[person.id])}.` : `${position(a[person.id])}.`}</li>`,
      )
      .join('')}</ul></section>`;
  }
  const packAdvice = 'Export and remove packs to add more.';
  function packWarning(text) {
    return `<p class="notice pack-limit" role="status">${text}</p>`;
  }
  function packDesk() {
    const total = all().length,
      custom = total - starter.puzzles.length;
    return `<div class="workshop-grid"><section class="panel"><h2>Bring another collection.</h2><p>Import a JSON puzzle pack. The browser checks the format, rules and uniqueness in a background worker before adding anything.</p><div class="drop-zone">${icon('upload')}<p>A data-only pack for any supported puzzle family.</p>${B('Choose a JSON pack', 'import-pack', 'upload')}</div><p class="fine">Maximum 3 MB, 150 puzzles per pack. Imports cannot overwrite an existing puzzle ID. Validation is bounded and aborts safely if a pack is too expensive to check.</p><div class="row actions">${B('Export all starter examples', 'export-template', 'download', 'secondary')}${B('Authoring guide', 'work-tab', 'book', 'ghost', 'data-value="guide"')}</div></section><section class="panel"><h2>On your workbench.</h2><p>Installed custom packs stay local. To share one, export it and give the JSON file to another player.</p><div class="library-summary"><div class="mini-stat"><strong>${C.TYPES.length}</strong><small>Supported engines</small></div><div class="mini-stat"><strong>${packs.length - 1}</strong><small>Custom packs</small></div><div class="mini-stat"><strong>${custom}</strong><small>Custom puzzles</small></div></div><div id="pack-list">${total > 3000 ? packWarning(`${total} total (${custom} custom) exceed the 3,000-puzzle import limit. Packs stay playable; ${packAdvice}`) : ''}${
      packs
        .slice(1)
        .map(
          (p) =>
            `<div class="pack-row">${icon('dossier')}<div><strong>${esc(p.title)}</strong><small>${p.puzzles.length} puzzles · v${p.version}</small></div>${B('Export', 'export-pack', 'download', 'secondary small', `data-id="${esc(p.id)}"`)}${B('Remove', 'remove-pack', '', 'ghost small', `data-id="${esc(p.id)}" aria-label="Remove ${esc(p.title)}"`)}</div>`,
        )
        .join('') || '<div class="verification">No custom packs yet. Create or import one.</div>'
    }</div></section></div>`;
  }
  function authorGuide() {
    return coldPage('guide', 'The authoring guide.');
  }
  function render() {
    if (
      route.page === 'salon' &&
      route.id === 'blockcabinet' &&
      globalThis.AlibiBlockMotion?.suppressClubRender?.()
    )
      return;
    appendLibraryPage = null;
    globalThis.AlibiUsageSlot?.(true);
    if (route.page === 'quiet') {
      if (!document.getElementById('quiet-host')) {
        $('#app').innerHTML =
          '<div id="quiet-update"></div><div id="quiet-host"><p style="padding:24px">Opening activity…</p></div>';
        AlibiDelivery.observe();
        AlibiClub.afterRender(route);
        byId('zen-exit')?.remove();
      }
      byId('quiet-update').innerHTML =
        AlibiTheatre.bar(true) +
        (updateRequested
          ? `<div class="banner" role="status"><span>Saving your place for the update. Controls are paused until it loads.</span></div>`
          : waitingUpdate
            ? `<div class="banner"><span>A new version is ready.</span>${B('Save & update', 'apply-update', 'refresh', 'small')}</div>`
            : '');
      AlibiTheatre.attach(route);
      {
        const quietHost = byId('quiet-host');
        if (quietHost) quietHost.inert = updateRequested;
      }
      return;
    }
    if (rendering) return;
    rendering = true;
    const active = document.activeElement,
      focusID = active?.closest('.paused-cover') ? 'play-pause' : active?.id,
      focusFallbackID =
        active?.dataset.focusFallback ||
        (active?.classList.contains('card-open') && 'library-filter-status'),
      focusAction = !focusID && active?.dataset?.action ? active.dataset.action : '',
      focusHasValue = !!focusAction && 'value' in active.dataset,
      focusValue = focusHasValue ? active.dataset.value : '',
      focusDataId = focusAction && active.dataset.id ? active.dataset.id : '',
      focusSelector = focusAction
        ? `[data-action="${CSS.escape(focusAction)}"]${
            focusHasValue ? `[data-value="${CSS.escape(focusValue)}"]` : ''
          }${focusDataId ? `[data-id="${CSS.escape(focusDataId)}"]` : ''}`
        : '',
      focusMatchIndex = focusSelector ? [...queryAll(focusSelector)].indexOf(active) : -1,
      selection = ['INPUT', 'TEXTAREA'].includes(active?.tagName)
        ? [active.selectionStart, active.selectionEnd]
        : null,
      scroll = [...queryAll('[data-scroll-key]')].map((el) => [
        el.dataset.scrollKey,
        el.scrollLeft,
        el.scrollTop,
      ]),
      disclosures = [...queryAll('details[data-disclosure-key]')].map((el) => [
        el.dataset.disclosureKey,
        el.open,
      ]),
      covered = !!$('.paused-cover'),
      sy = window.scrollY;
    let usedFocusFallback = false;
    const isFocusTarget = (el) =>
      el &&
      !el.hidden &&
      !el.disabled &&
      el.getAttribute('aria-hidden') !== 'true' &&
      el.getClientRects().length;
    try {
      const views = {
        home,
        library: libraryPage,
        casebooks: casebooksPage,
        story: storyPage,
        journal: journalPage,
        settings: settingsPage,
        workshop: workshopPage,
        privacy: () => coldPage('privacy', 'Privacy & credits.'),
        about: aboutPage,
        login: loginPage,
        changelog: () => globalThis.AlibiUpdates.page(),
        play: playPageInner,
        salon: () => AlibiClub.roomPage(route.id),
        club: () => AlibiClub.profile(),
        lab: () => AlibiClub.labPage(),
      };
      $('#app').innerHTML = shell((views[route.page] || home)());
      globalThis.AlibiUsageSlot?.();
      globalThis.AlibiVoices?.(current, records);
      // The table offers this itself.
      if (current?.completedAt && !current.rehearsal && !$('.tb'))
        envelope('solved', () => {}, blankBoard);
      {
        const mainEl = document.getElementById('main');
        if (mainEl) mainEl.inert = updateRequested;
      }
      for (const [key, open] of disclosures) {
        const el = $(`details[data-disclosure-key="${key}"]`);
        if (el) el.open = open;
      }
      theme();
      AlibiClub.afterRender(route);
      AlibiTheatre.attach(route, current?.puzzle);
      AlibiDelivery.observe();
      if (current)
        AlibiClub.decorateAssist(
          current.puzzle,
          current.state,
          selectedCell,
          selectedPerson,
          pencil,
        );
      for (const [key, x, y] of scroll) {
        const el = $(`[data-scroll-key="${key}"]`);
        if (el) {
          el.scrollLeft = x;
          el.scrollTop = y;
        }
      }
      if (focusID || focusMatchIndex >= 0) {
        const el = focusID
          ? document.getElementById(focusID)
          : document.querySelectorAll(focusSelector)[focusMatchIndex];
        if (isFocusTarget(el)) {
          el.focus({ preventScroll: true });
          if (
            focusID &&
            selection &&
            typeof el.setSelectionRange === 'function' &&
            selection[0] !== null
          )
            try {
              el.setSelectionRange(...selection);
            } catch {}
        } else {
          const fallback = document.getElementById(focusFallbackID) || $('#main');
          if (isFocusTarget(fallback)) {
            fallback.focus();
            usedFocusFallback = true;
          }
        }
      }
      // Once the pause is on screen, a side tab used during it keeps its focus and its place.
      if (paused && (!covered || focusID === 'play-pause'))
        $('.paused-cover button')?.focus({ preventScroll: true });
      if (!usedFocusFallback && window.scrollY !== sy)
        window.scrollTo({ top: sy, behavior: 'instant' });
      if (paused && !covered)
        $('.paused-cover button')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } finally {
      rendering = false;
    }
  }
  function feedbackSound() {
    try {
      platform.feedback.emit('place')?.catch?.(() => {});
    } catch {
      /* Optional device feedback cannot interrupt a validated move or its save. */
    }
    if (!settings.sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const a = feedbackSound.context || (feedbackSound.context = new AC());
      a.resume()?.catch?.(() => {});
      const o = a.createOscillator(),
        g = a.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(590, a.currentTime);
      o.frequency.exponentialRampToValueAtTime(410, a.currentTime + 0.065);
      g.gain.setValueAtTime(0.018, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.07);
      o.connect(g);
      g.connect(a.destination);
      o.start();
      o.stop(a.currentTime + 0.075);
    } catch {}
  }
  // A rehearsal never writes, so a save problem cannot stop it.
  function locked() {
    return !current?.rehearsal && (storageFatal || saveError);
  }
  function blocked() {
    if (!current || paused || updateRequested || restoreBusy) return true;
    if (locked()) {
      toast('Export this session or reload before making more changes.', true);
      return true;
    }
    if (current.completedAt) {
      toast('Solved. Restart or undo to review a step.');
      return true;
    }
    return false;
  }
  const solvedTitle = (p) =>
    ['scene', 'dossier', 'witness'].includes(p.type) ? 'Case closed.' : 'Puzzle solved.';
  // A casebook chapter names its place in the book; only the last one closes the case (M5).
  function conclusion(p) {
    const b = books.find((x) => x.id === route.book),
      i = b ? b.chapters.findIndex((c) => c.id === p.id) : -1,
      left = b?.chapters.some((c) => !solved(rec(find(c.id)))),
      unit = b?.format === 'anthology' ? 'Record' : 'Chapter';
    return [
      left && i >= 0 ? `${unit} ${i + 1} of ${b.chapters.length} complete.` : solvedTitle(p),
      current.rehearsal
        ? 'Back to the editor'
        : b
          ? left
            ? `Next ${unit.toLowerCase()}`
            : 'Read the ending'
          : nextLabel(),
    ];
  }
  function completion() {
    if (!current) return;
    const p = current.puzzle;
    if (
      E[p.type].complete(p, AlibiClub.projected(p, current.state).state) &&
      !current.completedAt
    ) {
      current.completedAt = new Date().toISOString();
      current.firstCompletedAt = current.firstCompletedAt || current.completedAt;
      try {
        globalThis.AlibiJourney?.(current, 'puzzle.completed', sessionSeconds);
      } catch {}
      try {
        AlibiTheatre.moment('complete');
      } catch {}
      paused = false;
      render();
      // The table tells the ending in its own panel.
      if (table) return;
      let explanation = 'All constraints fit. Board and notes stay in your journal.',
        culprit;
      if (p.type === 'scene') {
        const id = C.murderer(p, current.state),
          who = p.people.find((x) => x.id === id),
          room = p.roomNames[p.rooms[current.state.placements[p.victim]]];
        culprit = who.name;
        explanation = `${who.name} was the only other person in the ${room} with ${p.people.find((x) => x.id === p.victim).name}. Every person and clue fits the reconstructed scene. The floor plan establishes who shared a room; the case narrative explains what that means.`;
      } else if (p.type === 'dossier') {
        const a = X.dossierAssignments(p, current.state),
          who = p.people[a.slice(p.size).indexOf(p.targetItem)];
        culprit = who;
        explanation = `${who} carried the ${p.categories[1].values[p.targetItem]}. Both category grids fit every clue.`;
      } else if (p.type === 'witness') {
        const who = p.people[current.state.accused],
          trues = p.statements
            .map((cl, i) => (X.truth(cl, current.state.accused) ? i + 1 : null))
            .filter((v) => v !== null);
        culprit = who;
        explanation =
          typeof p.action === 'string' && p.action.trim()
            ? `${who} is the only candidate who ${X.witnessAction(p)}. Exactly ${p.trueCount} statement${p.trueCount === 1 ? ' is' : 's are'} true; account${trues.length === 1 ? '' : 's'} ${trues.join(', ')} ${trues.length === 1 ? 'is' : 'are'} true.`
            : `${who} is the only candidate who makes exactly ${p.trueCount} statement${p.trueCount === 1 ? '' : 's'} true. The true account${trues.length === 1 ? ' is' : 's are'} ${trues.join(', ')}.`;
      }
      const [title, next] = conclusion(p);
      dialog(
        title,
        `<div class="success-icon">${icon('check')}</div><p>${esc(explanation)}</p>${chapterReveal(p)}<div class="success-facts"><div><strong>${current.moves}</strong><small>Move${current.moves === 1 ? '' : 's'} made</small></div><div><strong>${current.hints}</strong><small>Reveal${current.hints === 1 ? '' : 's'} used</small></div><div><strong>${solved(current) ? '✓' : ''}</strong><small>${current.rehearsal ? 'Not saved' : `<a href="#/journal">${temporaryProgress() ? 'In this session’s journal' : 'Saved in your journal'}</a>`}</small></div></div>`,
        [
          {
            label: next,
            action: 'next',
            icon: 'arrow',
          },
          { label: 'Review the record', action: 'review-record', secondary: true },
        ],
      );
      // How it ends (src/ending.js) is an optional chunk; the dialog says it all without it.
      try {
        globalThis.AlibiEnding?.(
          p,
          culprit,
          !route.book && !current.rehearsal && (() => current && nextFamilyPuzzle()),
        );
      } catch {}
    }
  }
  function commit(next, { reveal = false, history = true } = {}) {
    if (updateRequested || restoreBusy || !current || C.equal(next, current.state)) return false;
    try {
      globalThis.AlibiJourney?.(current);
    } catch {}
    reviewing = false;
    if (history) {
      current.undo.push(C.clone(current.state));
      current.undo = current.undo.slice(-80);
      current.redo = [];
    }
    current.state = next;
    current.moves++;
    if (reveal) current.hints++;
    checking = false;
    feedback = '';
    current.completedAt = null;
    feedbackSound();
    completion();
    enqueueSave();
    render();
    return true;
  }
  function act(action, opts = {}) {
    if (blocked()) return false;
    const p = current.puzzle,
      s = current.state;
    if (AlibiClub.assistance() !== 'off' && !action.pencil) {
      let why = '';
      if (action.type === 'set' && action.value >= 0)
        why = AlibiAssist.reason(p, s, action.cell, action.value);
      if (action.type === 'place' && s.placements[action.who] !== action.cell)
        why = AlibiAssist.reason(p, s, action.cell, null, action.who);
      if (
        action.type === 'cycle-mark' &&
        s.placements[action.who] !== action.cell &&
        E.scene.reduce(p, s, action).placements[action.who] === action.cell
      )
        why = AlibiAssist.reason(p, s, action.cell, null, action.who);
      if (p.type === 'dossier' && action.type === 'mark' && action.value === 1) {
        const projection = AlibiClub.projected(p, s);
        why = projection.derived[action.cell] || '';
      }
      if (why) {
        toast(why);
        return false;
      }
    }
    const was = concluding(p, AlibiClub.projected(p, s).state);
    if (!commit(E[p.type].reduce(p, s, { ...action, auto: false }), opts)) return false;
    // The last placement reveals the conclusion panel below the tools; bring it into view.
    if (!was && concluding(p, AlibiClub.projected(p, current.state).state))
      $('.accusation')?.scrollIntoView({ block: 'center' });
    return true;
  }
  function sceneMenu(kind) {
    if (current?.puzzle.type !== 'scene' || blocked()) return;
    const person = current.puzzle.people.find((w) => w.id === selectedPerson);
    if (kind === 'person') {
      dialog(
        person.name + ': marking tools',
        '<p>Choose a tool, then tap a square. These choices are also below the board.</p>',
        [
          ['cycle', 'Tap cycle'],
          ['place', 'Place people'],
          ['candidate', 'Letter notes'],
          ['exclude', 'Person exclusions'],
          ['board-cross', 'Board X'],
        ].map(([value, label]) => ({
          label,
          action: 'scene-mode',
          attrs: `data-value="${value}"`,
        })),
      );
    } else {
      dialog(
        'Square actions',
        `<p>Row ${Math.floor(selectedCell / current.puzzle.size) + 1}, column ${columnLetter(selectedCell % current.puzzle.size)}. Clearing is reversible with Undo.</p>`,
        [
          {
            label: 'Clear ' + esc(person.name) + ' here',
            action: 'scene-clear-marks',
            attrs: 'data-value="selected"',
          },
          {
            label: 'Clear everything here',
            action: 'scene-clear-marks',
            attrs: 'data-value="all"',
            secondary: true,
          },
        ],
      );
    }
  }
  function nextTrail(s, p) {
    return (
      range(p.size ** 2)
        .map((i) => i + 1)
        .find((v) => !s.cells.includes(v) && !p.givens.includes(v)) || 1
    );
  }
  function onCell(index, reverse = false) {
    if (blocked()) return;
    const p = current.puzzle,
      s = current.state;
    if (!Number.isInteger(index) || index < 0 || index >= p.size ** 2 || !enabledCell(p, index))
      return;
    selectedCell = index;
    const t = p.type;
    if (t === 'bridges') {
      const from = bridgeAnchor;
      if (from === index) bridgeAnchor = null;
      else if (from === null) bridgeAnchor = index;
      else {
        const action = { type: 'connect', from, to: index, reverse };
        const next = E.bridges.reduce(p, s, action);
        if (next !== s) {
          bridgeAnchor = null;
          commit(next);
        } else {
          bridgeAnchor = index;
          toast('Choose the nearest island in the same row or column.');
        }
      }
      render();
      focusCell(index);
      return;
    }
    if (t === 'scene') {
      const occupant = p.people.find((w) => s.placements[w.id] === index);
      if (sceneMarkMode === 'cycle') {
        if (occupant && occupant.id !== selectedPerson) {
          selectedPerson = occupant.id;
          render();
          toast(occupant.name + ' selected. Tap again to make a letter note.');
        } else act({ type: 'cycle-mark', who: selectedPerson, cell: index });
        focusCell(index);
        return;
      }
      if (occupant && (sceneMarkMode !== 'place' || pencil)) {
        toast('Choose an empty square for working notes.');
        return;
      }
      if (sceneMarkMode === 'candidate' || sceneMarkMode === 'board-cross') {
        act({ type: sceneMarkMode, who: selectedPerson, cell: index });
        return;
      }
      if (pencil) {
        act({ type: 'exclude', who: selectedPerson, cell: index });
        return;
      }
      if (occupant && occupant.id !== selectedPerson) {
        selectedPerson = occupant.id;
        render();
        toast(occupant.name + ' selected. Tap an empty square to move them.');
        return;
      }
      const person = selectedPerson;
      if (act({ type: 'place', who: person, cell: index })) {
        const unplaced = p.people.find(
          (w) => current.state.placements[w.id] === undefined && w.id !== person,
        );
        if (current.state.placements[person] !== undefined && unplaced)
          selectedPerson = unplaced.id;
        render();
      }
      return;
    }
    if (t === 'sudoku' || t === 'futoshiki') {
      render();
      focusCell(index);
      return;
    }
    if (t === 'binary') {
      const v = reverse
        ? 0
        : brush === 'cycle'
          ? ((s.cells[index] + 2) % 3) - 1
          : s.cells[index] === brush
            ? -1
            : brush;
      act({ type: 'set', cell: index, value: v });
      return;
    }
    if (['nonogram', 'lightup', 'tents'].includes(t)) {
      const value = reverse ? 0 : s.cells[index] === brush ? -1 : brush;
      act({ type: 'set', cell: index, value });
      return;
    }
    if (t === 'aquarium') {
      const tank = p.tanks[index],
        rs = X.tankRows(p)[tank],
        level = rs.indexOf(Math.floor(index / p.size)) + 1,
        value = brush === 0 || reverse ? 0 : s.levels[tank] === level ? level - 1 : level;
      act({ type: 'level', tank, value });
      return;
    }
    if (t === 'network') {
      act({ type: 'rotate', cell: index, reverse });
      return;
    }
    if (t === 'trail') {
      if (act({ type: 'set', cell: index, value: brush === -1 ? 0 : trailValue })) {
        trailValue = nextTrail(current.state, p);
        render();
      }
      return;
    }
  }
  function erase() {
    if (blocked()) return;
    const p = current.puzzle;
    if (p.type === 'bridges') {
      bridgeAnchor = null;
      render();
      return;
    }
    if (p.type === 'scene') {
      const cell = current.state.placements[selectedPerson];
      if (cell !== undefined) act({ type: 'clear', cell });
      else toast('That person has not been placed yet.');
    } else if (p.type === 'sudoku' || p.type === 'futoshiki' || p.type === 'trail')
      act({ type: 'set', cell: selectedCell, value: 0 });
    else if (['nonogram', 'binary', 'lightup', 'tents'].includes(p.type))
      act({ type: 'set', cell: selectedCell, value: -1 });
  }
  function checkBoard() {
    if (!current || paused) return;
    checking = true;
    const p = current.puzzle,
      s = current.state,
      issues = E[p.type].validate(p, s),
      k = p.type === 'scene' && C.murderer(p, s);
    // Witness and dossier engines report a wrong conclusion; a complete scene has one culprit (m10).
    if (k && s.accused != null && s.accused !== k)
      issues.push({ message: 'That suspect was not alone with the victim.' });
    bad = issues.length > 0;
    if (issues.length) {
      globalThis.AlibiJourney?.(current, 'puzzle.failed', sessionSeconds);
      feedback =
        issues[0].message +
        (issues.length > 1 ? ` (${issues.length} rule conflicts to revisit.)` : '');
    } else if (E[p.type].complete(p, current.state)) feedback = 'Solved. Every rule is satisfied.';
    else if (p.type === 'scene' && C.sceneComplete(p, current.state))
      feedback = 'Every placement fits. Now identify the suspect in the victim’s room.';
    else if (p.type === 'dossier' && X.dossierReady(p, current.state))
      feedback = 'Both grids fit the clues. Use the final evidence to answer the final question.';
    else
      feedback =
        'No current rule conflicts found. This does not guarantee every entry is correct; the puzzle is not complete yet.';
    render();
    $('.feedback')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
  async function loadReasoning() {
    if (!current || paused) return null;
    const run = current,
      state = run.state,
      modal = $('#dialog'),
      contents = modal.firstChild,
      open = modal.open;
    const same = () =>
      current === run &&
      run.state === state &&
      !paused &&
      modal.firstChild === contents &&
      modal.open === open &&
      !byId('tb-past'); // a hint for now would sit over an earlier move
    try {
      const insights = await C.loadInsights();
      return same() ? insights : null;
    } catch (error) {
      if (same()) toast(error.message);
      return null;
    }
  }
  async function showHint() {
    if (!current || paused) return;
    globalThis.AlibiJourney?.(current, 'hint.requested');
    // A solved board has nothing to reveal; say so instead of offering a reveal (m9).
    if (current.completedAt && blocked()) return;
    const reasoning = await loadReasoning();
    if (!reasoning) return;
    const until = performance.now() + 2500,
      hint = reasoning.hint(current.puzzle, current.state, until);
    if (current.puzzle.type === 'dossier' && hint?.cells.length) {
      dossierTab = Math.floor(hint.cells[0] / current.puzzle.size ** 2);
      render();
    }
    if (current.puzzle.type === 'aquarium') {
      queryAll('.hint-focus').forEach((el) => el.classList.remove('hint-focus'));
      for (const i of hint?.cells || []) byId(`cell-${i}`)?.classList.add('hint-focus');
      for (const { axis, line } of hint?.clues || [])
        document
          .querySelector(`[data-clue-axis="${axis}"][data-clue-line="${line}"]`)
          ?.classList.add('hint-focus');
    }
    // At the last step nothing is left to place, only a name to choose.
    const reveal = !hint || C.hint(current.puzzle, current.state).action;
    const explanation =
      hint?.tank !== undefined
        ? 'Uses public clues only; waterlines stay your choice. The tank and clues stay marked until you close the hint.'
        : hint
          ? 'Uses clues and your board, not the stored answer. If an entry is wrong, revisit it first.'
          : (performance.now() > until
              ? 'This board takes Hint too long.'
              : 'If every entry is right, Hint can prove nothing more in short steps.') +
            ' Reveal one step, and it usually goes on. Above is a general strategy, not a check against the hidden answer.';
    dialog(
      hint ? 'Follow the reasoning.' : 'A small nudge.',
      `<div class="hint-box">${hint ? `<div class="deduction-title">${esc(hint.rule)}</div>${/^Revisit/.test(hint.rule) ? esc(hint.message) : `<details class="hint-step"><summary>Show the step</summary>${esc(hint.message)}</details>`}` : esc(M[current.puzzle.type].tip)}</div><p>${explanation}</p>${reveal ? '<p class="fine">Reveals place one answer-based step and count without penalty.</p>' : ''}`,
      [
        { label: 'Keep thinking', action: 'close-dialog', secondary: true },
        ...(reveal ? [{ label: 'Reveal one step', action: 'reveal-confirm', icon: 'eye' }] : []),
      ],
    );
    if (hint) reasoning.walk($('#dialog .hint-box'), current.puzzle, hint);
  }
  function revealConfirm() {
    if (!current) return;
    const h = C.hint(current.puzzle, current.state);
    hintAction = h.action;
    dialog(
      'Reveal one step?',
      `<p>${esc(h.message)}</p><p class="fine">Uses the stored solution. Confirm to place or correct one entry; this adds one reveal.</p>`,
      [
        { label: 'Not yet', action: 'close-dialog', secondary: true },
        ...(h.action ? [{ label: 'Place this step', action: 'reveal-apply', icon: 'eye' }] : []),
      ],
    );
  }
  async function reviewRecord() {
    if (!current?.completedAt) return;
    const reasoning = await loadReasoning();
    if (!reasoning) return;
    const rows = reasoning.recap(current.puzzle, current.state),
      used = reasoning.techniques?.(current.puzzle) || [];
    dialog(
      'The completed record.',
      `<p>${esc(current.puzzle.title)}</p><ul class="debrief-list">${rows.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>${used.length ? `<p class="fine">Hint techniques here; choose one to practise elsewhere.</p><div class="row wrap">${used.map(([rule, n]) => B(`${esc(rule)} (${n})`, 'practise', '', 'ghost small', `data-value="${esc(rule)}"`)).join('')}</div>` : ''}`,
      [
        {
          label: current.rehearsal
            ? 'Back to the editor'
            : route.book
              ? 'Read the next page'
              : nextLabel(),
          action: 'next',
          icon: 'arrow',
        },
        { label: 'Back to my board', action: 'close-dialog', secondary: true },
      ],
    );
  }
  function applyReveal() {
    if (!current || !hintAction) return;
    closeDialog();
    if (blocked()) return;
    let next;
    if (current.puzzle.type === 'network') {
      next = C.clone(current.state);
      next.rotations[hintAction.cell] = current.puzzle.solution[hintAction.cell];
    } else
      next = E[current.puzzle.type].reduce(current.puzzle, current.state, {
        ...hintAction,
        auto: false,
      });
    commit(next, { reveal: true });
    if (current.puzzle.type === 'trail') trailValue = nextTrail(current.state, current.puzzle);
    render();
  }
  function undo(redo = false, steps = 1) {
    if (!current || paused || locked() || updateRequested || restoreBusy) return;
    const from = redo ? current.redo : current.undo,
      to = redo ? current.undo : current.redo;
    if (!from.length) return;
    const wasSolved = !!current.completedAt;
    for (; steps-- && from.length; current.state = from.pop()) to.push(C.clone(current.state));
    current.completedAt = null;
    feedback = '';
    checking = false;
    accuseChoice = null;
    if (current.puzzle.type === 'trail') trailValue = nextTrail(current.state, current.puzzle);
    completion();
    // Undo after a failure reopens the retry. Touching a solved board on either side of the
    // step only reviews it, re-derived here so route re-entry cannot turn a review into a solve.
    if (wasSolved || current.completedAt) reviewing = true;
    else if (!reviewing) globalThis.AlibiJourney?.(current);
    enqueueSave();
    render();
  }
  // The next unsolved chapter after this one, wrapping to an earlier gap.
  function nextChapter(b, id) {
    const open = (c) => !solved(rec(find(c.id)));
    return (
      b.chapters.slice(b.chapters.findIndex((c) => c.id === id) + 1).find(open) ||
      b.chapters.find(open)
    );
  }
  function nextLabel(title) {
    return nextFamilyPuzzle()
      ? title
        ? `Another ${title.toLowerCase().replace(/^([^&]*)s$/, '$1')} puzzle`
        : 'Another puzzle'
      : 'View family list';
  }
  function nextFamilyPuzzle() {
    const p = C.pickNext(
      all(),
      current.puzzle.id,
      (p) => solved(rec(p)),
      (p) => activeRun(rec(p)),
      globalThis.AlibiFeel?.(current.puzzle.id),
    );
    return p && !solved(rec(p)) ? p : null;
  }
  function nextPuzzle() {
    closeDialog();
    if (current?.rehearsal) return navigate('workshop');
    if (current && route.book) {
      // Straight to the next chapter's page; a finished book opens its ending (M5).
      const b = books.find((x) => x.id === route.book),
        n = b && nextChapter(b, current.puzzle.id),
        p = n && find(n.id);
      if (n && !p) {
        toast('The next chapter definition is missing.', true);
        navigate('casebooks', route.book);
        return;
      }
      navigate('story', keyFor(p || current.puzzle), route.book);
      return;
    }
    if (!current) {
      navigate('library');
      return;
    }
    const p = nextFamilyPuzzle();
    if (p) navigate('play', keyFor(p));
    else navigate('library', current.puzzle.type);
  }
  function startLesson(type, automatic = false) {
    if (!M[type]) return;
    lesson = { type, step: 0, done: false, marks: [], selected: false, automatic };
    renderLesson();
  }
  function renderLesson() {
    if (!lesson) return;
    const l = lesson,
      m = M[l.type];
    if (l.step === 0) {
      dialog(
        m.title + '.',
        `<div class="dialog-eyebrow">${m.tag} · A short hands-on lesson</div><div class="lesson-art">${art(l.type)}</div><p>${esc(m.goal)}</p><div class="lesson-rules">${m.rules
          .filter((_, i) => m.first.includes(i))
          .map((r) => `<div class="guide-rule">${esc(r)}</div>`)
          .join(
            '',
          )}</div><div class="hint-box">${esc(m.gesture)}</div><p class="fine">Replay from the puzzle’s How to play button.</p>`,
        [
          { label: 'Try a tiny example', action: 'lesson-example', icon: 'arrow' },
          { label: 'Start playing', action: 'lesson-finish', secondary: true },
        ],
      );
      return;
    }
    const lc = (i, content, cls = '', attrs = '') =>
      `<button class="lesson-cell ${cls}" data-action="lesson-tap" data-cell="${i}" title="Square ${i + 1} ${cls}" ${attrs}>${content}</button>`;
    let demo = '';
    if (l.type === 'scene')
      demo = `<div class="lesson-options">${B('Iris', 'lesson-person', 'scene', l.selected ? '' : 'secondary')}</div><div class="lesson-grid" style="--cols:3">${range(
        9,
      )
        .map((i) =>
          lc(
            i,
            l.done && i === 5 ? 'I' : C.at(i, 3),
            i === 5 ? (l.done ? 'correct' : 'target') : '',
          ),
        )
        .join('')}</div>`;
    if (l.type === 'dossier')
      demo = `<div class="lesson-text">Columns: Study · Hall · Kitchen<br>Rows: Iris · Theo · Mina</div><div class="lesson-grid" style="--cols:3">${range(
        9,
      )
        .map((i) =>
          lc(
            i,
            l.done ? (i === 0 ? '✓' : [1, 2, 3, 6].includes(i) ? '×' : '') : '',
            i === 0 ? (l.done ? 'correct' : 'target') : '',
          ),
        )
        .join('')}</div>`;
    if (l.type === 'sudoku' || l.type === 'futoshiki') {
      const vals = l.type === 'sudoku' ? [1, 2, 3, l.done ? 4 : '?'] : [1, 2, l.done ? 3 : '?', 4];
      demo = `<div class="lesson-grid" style="--cols:4">${vals.map((v, i) => `<span class="lesson-cell ${v === '?' ? 'target' : ''}">${v}</span>`).join('')}</div>${l.type === 'futoshiki' ? '<div class="lesson-text">2 &lt; □ &lt; 4</div>' : ''}<div class="lesson-options">${range(
        4,
      )
        .map((i) => B(String(i + 1), 'lesson-tap', '', 'secondary', `data-cell="${i + 1}"`))
        .join('')}</div>`;
    }
    if (l.type === 'bridges')
      demo = `<div class="bridge-lesson"><span>2</span><strong>${l.done ? '══' : '?'}</strong><span>2</span></div><div class="lesson-options">${[1, 2].map((v) => B(v + (v === 1 ? ' bridge' : ' bridges'), 'lesson-tap', '', 'secondary', `data-cell="${v}"`)).join('')}</div>`;
    if (l.type === 'binary')
      demo = `<div class="lesson-grid" style="--cols:3"><span class="lesson-cell">${icon('sun')}</span><span class="lesson-cell">${icon('sun')}</span><span class="lesson-cell target">${l.done ? icon('moon') : '?'}</span></div><div class="lesson-options">${B('Sun', 'lesson-tap', 'sun', 'secondary', 'data-cell="0"')}${B('Moon', 'lesson-tap', 'moon', 'secondary', 'data-cell="1"')}</div>`;
    if (l.type === 'nonogram')
      demo = `<div class="lesson-text"><strong>Row clue: 4</strong></div><div class="lesson-grid" style="--cols:5">${range(
        5,
      )
        .map((i) =>
          lc(
            i,
            i === 0 ? '×' : '',
            l.marks.includes(i) ? 'painted' : i ? 'target' : '',
            i === 0 ? 'disabled' : '',
          ),
        )
        .join('')}</div>`;
    if (l.type === 'witness')
      demo =
        '<div class="lesson-statement">“Iris took it.”</div><div class="lesson-statement">“Iris did not take it.”</div><div class="lesson-statement">“Theo took it.”</div><div class="lesson-options">' +
        ['Iris', 'Theo', 'Mina']
          .map((name, i) =>
            B(name, 'lesson-tap', '', l.done && i === 1 ? '' : 'secondary', `data-cell="${i}"`),
          )
          .join('') +
        '</div>';
    if (l.type === 'lightup')
      demo = `<div class="lesson-grid" style="--cols:5">${range(5)
        .map((i) =>
          lc(
            i,
            l.done && i === 0 ? icon('lightup') : '',
            l.done ? 'correct' : i === 0 ? 'target' : '',
          ),
        )
        .join('')}</div>`;
    if (l.type === 'tents')
      demo = `<div class="lesson-text">Row totals: 1, 0, 0</div><div class="lesson-grid" style="--cols:3">${range(
        9,
      )
        .map((i) =>
          lc(
            i,
            i === 4 ? icon('tree') : l.done && i === 1 ? icon('tents') : '',
            i === 1 ? (l.done ? 'correct' : 'target') : '',
            i === 4 ? 'disabled' : '',
          ),
        )
        .join('')}</div>`;
    if (l.type === 'aquarium')
      demo = `<div class="lesson-grid boxed" style="--cols:2;gap:0;max-width:160px">${range(6)
        .map((i) =>
          lc(
            i,
            i >= 2 && i < 4 ? 'Tap here' : '',
            l.done && i >= 2 ? 'wet' : i >= 2 && i < 4 ? 'target' : '',
          ),
        )
        .join('')}</div>`;
    if (l.type === 'network')
      demo = `<div class="lesson-grid" style="--cols:3">${range(3)
        .map((i) =>
          lc(
            i,
            `<svg viewBox="0 0 60 60" width="45" height="45" aria-hidden="true"><path d="${i === 1 && !l.done ? 'M30 0v60' : 'M0 30h60'}" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>`,
            i === 1 ? (l.done ? 'correct' : 'target') : '',
          ),
        )
        .join('')}</div>`;
    if (l.type === 'trail')
      demo = `<div class="lesson-grid" style="--cols:3">${range(3)
        .map((i) =>
          lc(
            i,
            i === 1 ? (l.done ? '2' : '?') : i + 1,
            i === 1 ? (l.done ? 'correct' : 'target') : '',
          ),
        )
        .join('')}</div>`;
    dialog(
      'Try it once.',
      `<div class="dialog-eyebrow">${m.title} · A miniature example</div><p>${esc(m.lesson)}</p><div class="lesson-demo">${demo}${l.done ? `<div class="lesson-success" role="status">${icon('check')} ${esc(m.lessonNote)}</div>` : '<div class="lesson-text">This example does not change your puzzle.</div>'}</div><div class="lesson-progress"><i class="on"></i><i class="${l.done ? 'on' : ''}"></i></div>`,
      [
        {
          label: l.done ? 'Ready to play' : 'Skip example',
          action: 'lesson-finish',
          icon: l.done ? 'arrow' : '',
          secondary: !l.done,
        },
        { label: 'Back to introduction', action: 'lesson-intro', secondary: true },
      ],
    );
  }
  function lessonTap(i) {
    if (!lesson || lesson.done) return;
    const l = lesson,
      t = l.type;
    let correct = false;
    if (t === 'scene') {
      if (!l.selected) {
        toast('Choose Iris before placing her.');
        return;
      }
      correct = i === 5;
    } else if (t === 'dossier') correct = i === 0;
    else if (t === 'bridges') correct = i === 2;
    else if (t === 'sudoku') correct = i === 4;
    else if (t === 'futoshiki') correct = i === 3;
    else if (t === 'binary' || t === 'witness' || t === 'tents' || t === 'network' || t === 'trail')
      correct = i === 1;
    else if (t === 'lightup') correct = i === 0;
    else if (t === 'aquarium') correct = i === 2 || i === 3;
    else if (t === 'nonogram') {
      if (i >= 1 && i <= 4 && !l.marks.includes(i)) l.marks.push(i);
      correct = l.marks.length === 4;
      if (!correct) {
        renderLesson();
        return;
      }
    }
    if (correct) {
      l.done = true;
      feedbackSound();
      renderLesson();
    } else toast('Not quite. Compare that choice with the rule in the example.');
  }
  async function lessonFinish() {
    if (!lesson) return;
    const finished = lesson,
      serial = routeSerial,
      t = finished.type;
    prefs.seen = [...new Set([...prefs.seen, t])];
    await savePreferences();
    if (lesson !== finished || routeSerial !== serial) return;
    closeDialog();
    if (current?.puzzle.type === t) {
      render();
      revealPlayBoard();
      return;
    }
    const ps = all().filter((p) => p.type === t),
      p = ps.find((p) => !solved(rec(p))) || ps[0];
    if (p) navigate('play', keyFor(p));
  }
  function download(name, data, mime = 'application/json') {
    const blob = new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], {
        type: mime,
      }),
      url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  async function cabinetBackup() {
    await enqueueSave();
    await queue;
    // A stale draft must not block the runs' only export; the device's stored draft is kept.
    await Promise.resolve(draftSave).catch((e) => {
      if (e !== draftStale) throw e;
    });
    const data = await store.export();
    const deviceByKey = new Map(data.runs.map((r) => [r.key, r]));
    const divergentByKey = new Map();
    for (const [key, record] of records) {
      const local = C.clone(record);
      if (key === current?.key && !current.rehearsal) local.elapsed = sessionSeconds;
      const persisted = deviceByKey.get(key);
      const baseline = acked.get(key);
      if (persisted && baseline && JSON.stringify(local) === baseline) continue;
      // Restores preserve revisions, so the full acknowledged row must still match.
      if (!persisted || (baseline && JSON.stringify(persisted) === baseline))
        deviceByKey.set(key, local);
      else divergentByKey.set(key, local);
    }
    data.runs = [...deviceByKey.values()];
    // IndexedDB is the record of installed packs; a tab that has not seen another tab's removal must
    // not write the removed pack back into the backup. Memory adds packs only in session mode.
    if (store.mode !== 'indexeddb')
      data.packs = [
        ...new Map([...data.packs, ...packs.slice(1)].map((p) => [p.id, C.clone(p)])).values(),
      ];
    data.settings = C.clone(settings);
    data.preferences = C.clone(prefs);
    data.applicationVersion = cfg.version;
    return {
      data,
      session: divergentByKey.size
        ? {
            ...data,
            runs: [...new Map([...deviceByKey, ...divergentByKey]).values()],
          }
        : null,
    };
  }
  async function exportBackup() {
    const { data, session } = await cabinetBackup();
    offerCabinetCopies(data, session, `alibi-backup-${new Date().toISOString().slice(0, 10)}.json`);
    if (!session)
      toast(
        data.damaged?.packRows?.length
          ? 'Damaged pack rows were exported for manual recovery.'
          : 'Backup exported. Keep a copy outside this browser.',
      );
  }
  async function exportLegacy() {
    download('alibi-legacy-browser-data.json', {
      format: 'alibi-legacy-browser-data',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      entries: store.legacySnapshot(),
    });
    toast('Browser data exported unchanged.');
  }
  function legacyBanner() {
    const count = store.legacyRunEntries().length;
    if (!count && !store.legacyProblem) return '';
    const detail =
      store.mode === 'indexeddb'
        ? 'They have not been migrated.'
        : `${store.mode === 'local' ? 'Cabinet reads these saves as read-only.' : 'These are not used for this session.'} Raw export includes unreadable records.`;
    return `<div class="banner warn"><span>${store.legacyProblem ? esc(store.legacyProblem) + ' Try exporting again.' : `${count} ${store.mode === 'indexeddb' ? 'older ' : ''}browser record${count === 1 ? '' : 's'} found. ${detail}`}</span>${B('Export older browser data', 'export-legacy', 'download', 'small secondary')}</div>`;
  }
  let stagedAll = null;
  let stagedCabinet = null;
  function offerCabinetCopies(data, session, filename) {
    stagedCabinet = null;
    if (!session) {
      download(filename, data);
      return;
    }
    dialog(
      'Keep both copies',
      '<p>Device progress and session edits differ. Download both backups.</p>',
      [
        { label: 'Device backup', action: 'download-device-copy' },
        {
          label: 'Cabinet session backup',
          action: 'download-session-copy',
          secondary: true,
        },
        { label: 'Close', action: 'close-dialog', secondary: true },
      ],
    );
    stagedCabinet = C.clone([data, session, filename]);
  }
  async function exportAll() {
    const { data: cabinet, session: cabinetSession } = await cabinetBackup();
    const warnings = [];
    if (cabinet.damaged?.packRows?.length)
      warnings.push('Damaged pack rows are included for manual recovery, not automatic restore.');
    await AlibiClub.flush().catch((e) =>
      warnings.push('Club save could not be flushed: ' + e.message),
    );
    let quiet = null,
      raw = null;
    try {
      if (globalThis.navigator?.onLine === false) throw Error('Quiet Wing is unavailable offline.');
      await AlibiActivities.load();
      if (AlibiActivities.diagnostics().kind === 'quiet' && globalThis.QWApp) {
        await globalThis.QWApp.flush();
        quiet = globalThis.QWApp.state;
      } else quiet = globalThis.QWRetainedState;
      if (!quiet && globalThis.QWStore) {
        quiet = (await QWStore.open()).saved;
        raw = await QWStore.raw();
      } else if (globalThis.QWStore) raw = await QWStore.raw();
      if (quiet && !raw && globalThis.QWStore) raw = await QWStore.raw();
      if (!quiet) throw Error('No committed Quiet Wing save is available.');
    } catch (e) {
      quiet = null;
      raw = null;
      warnings.push(
        'Quiet Wing was not included: ' + e.message + ' Export it separately when available.',
      );
    }
    const sections = { cabinet, club: AlibiClub.diagnostics().state },
      manifest = ['cabinet', 'club'];
    if (quiet) {
      sections.quiet = { kind: 'alibi-quiet-wing-backup', schema: 1, state: C.clone(quiet) };
      manifest.push('quiet');
    }
    try {
      await AlibiActivities.loadCastle();
      sections.castle = await globalThis.AlibiCastle.exportBackup();
      manifest.push('castle');
    } catch (error) {
      warnings.push(
        'Castle was not included: ' + error.message + ' Export the castle notebook separately.',
      );
    }
    if (cabinetSession) warnings.push('Cabinet session edits are separate.');
    const combined = {
      format: 'alibi-all-saves',
      schema: 1,
      applicationVersion: cfg.version,
      exportedAt: new Date().toISOString(),
      manifest,
      scope: 'Device-local sections. Restore separately; no cross-database transaction.',
      sections,
      ...(raw ? { recovery: { quiet: raw } } : {}),
      warnings: [
        ...warnings,
        saveError,
        AlibiClub.diagnostics().saveError,
        globalThis.QWStore?.info().blocked
          ? 'Quiet Wing has protected stored data. Keep the raw recovery section.'
          : '',
      ].filter(Boolean),
    };
    offerCabinetCopies(combined, cabinetSession, 'alibi-all-saves.json');
    const exported = manifest
      .map(
        (section) =>
          ({ cabinet: 'Cabinet', club: 'Club', quiet: 'Quiet Wing', castle: 'Castle' })[section],
      )
      .join(', ');
    if (!cabinetSession)
      toast(
        `${exported} exported. ${warnings.length ? warnings.join(' ') : 'Challenge replays remain separate.'}`,
        warnings.length > 0,
      );
  }
  async function stageAll(file) {
    const serial = routeSerial;
    try {
      if (file.size > 20 * 1024 * 1024) throw Error('Combined backup exceeds 20 MB.');
      const data = await inWorker({ type: 'combined-backup', text: await file.text() });
      if (serial !== routeSerial) return;
      stagedAll = data;
      dialog(
        'Choose a section to restore',
        `<p>All sections passed validation; nothing is restored. Review each separately. Each keeps a recovery copy, and later failure cannot undo earlier restores. Keep this file and reopen it after a cabinet restore reloads Alibi.</p>${Array.isArray(data.warnings) && data.warnings.length ? `<p class="notice">Warnings: ${data.warnings.map((warning) => esc(warning)).join(' ')}</p>` : ''}`,
        [
          { label: 'Review cabinet restore', action: 'all-cabinet' },
          { label: 'Review Club restore', action: 'all-club' },
          ...(data.sections.quiet
            ? [{ label: 'Review Quiet Wing restore', action: 'all-quiet' }]
            : []),
          ...(data.sections.castle
            ? [{ label: 'Review castle restore', action: 'all-castle' }]
            : []),
          { label: 'Cancel', action: 'close-dialog', secondary: true },
        ],
      );
    } catch (e) {
      if (serial === routeSerial) throw e;
    }
  }
  async function importBackupFromPicker() {
    if (backupPickerBusy) return;
    backupPickerBusy = true;
    const serial = routeSerial;
    let token = null;
    try {
      try {
        const operation = (stage) => ({
          operationId: `cabinet-restore-${stage}-${(++backupPickerSerial).toString(36)}`,
          timeoutMs: 30000,
        });
        const fail = (code, reading = false) => {
          if (serial !== routeSerial) return;
          toast(
            code === 'cancelled'
              ? 'No backup was selected. Nothing was changed.'
              : code === 'protected'
                ? 'That backup is larger than 16 MB. Choose a smaller backup.'
                : reading
                  ? 'The selected backup could not be read. Choose a JSON backup file.'
                  : 'The backup picker could not finish. Try again from Restore backup.',
            code !== 'cancelled',
          );
        };
        const picked = await platform.documents.pickBackup(operation('pick'));
        if (!picked?.ok) {
          fail(picked?.code);
          return;
        }
        token = picked.value;
        if (serial !== routeSerial) return;
        if (typeof token !== 'string' || !token) {
          fail('invalid');
          return;
        }
        const read = await platform.documents.readLimited(
          token,
          16 * 1024 * 1024,
          operation('read'),
        );
        if (serial !== routeSerial) return;
        if (!read?.ok) {
          fail(read?.code, true);
          return;
        }
        if (typeof read.value !== 'string') {
          fail('invalid', true);
          return;
        }
        await importBackup(
          new File([read.value], 'alibi-backup.json', { type: 'application/json' }),
          serial,
        );
      } finally {
        try {
          if (token) await platform.documents.release(token);
        } catch {
          /* Cleanup must not replace the picker or import failure. */
        }
        backupPickerBusy = false;
      }
    } catch (e) {
      if (serial === routeSerial) throw e;
    }
  }
  async function importBackup(file, serial = routeSerial) {
    try {
      if (file.size > 16 * 1024 * 1024) throw Error('Backup exceeds the 16 MB safety limit.');
      const data = await inWorker({ type: 'cabinet-backup', text: await file.text() });
      if (serial !== routeSerial) return;
      pendingBackup = data;
      const conflicts = pendingBackup.runs.filter((r) => records.has(r.key)).length;
      dialog(
        'Restore your progress.',
        `<p>Backup: ${pendingBackup.runs.length} saved puzzles, ${pendingBackup.packs.length} custom packs. Already saved: ${conflicts}.</p>${pendingBackup.packs.length ? packWarning(`Restores can exceed 3,000 puzzles. ${packAdvice}`) : ''}<p><strong>Add missing only</strong> keeps current data and adds missing records. <strong>Replace</strong> replaces all progress and packs with this backup.</p><p class="fine">Both are atomic and save a recovery copy; export first.</p>`,
        [
          { label: 'Add missing only', action: 'restore-merge', icon: 'upload' },
          { label: 'Replace device data', action: 'restore-replace', danger: true },
          { label: 'Export current progress', action: 'export', secondary: true },
          { label: 'Cancel', action: 'close-dialog', secondary: true },
        ],
      );
    } catch (e) {
      if (serial === routeSerial) throw e;
    }
  }
  async function restoreBackup(replace = false) {
    if (restoreBusy || !pendingBackup) return;
    restoreBusy = true;
    try {
      if (store.mode !== 'indexeddb')
        throw Error(
          'Safe restoration requires IndexedDB. Open the deployed app in a normal browser, then restore.',
        );
      // Quiesce this tab's own writers, then flush, so only a real other-tab write can conflict.
      clearTimeout(noteTimer);
      await enqueueSave();
      await queue;
      if (saveError)
        throw Error('The latest progress has not been saved. Export it before restoring.');
      let b = pendingBackup,
        expected;
      if (!replace) {
        const raw = await store.export(),
          runs = new Map(raw.runs.map((r) => [r.key, r])),
          combinedPacks = new Map(raw.packs.map((p) => [p.id, p]));
        expected = raw;
        // Export omits damaged drafts, but the transaction must still compare their stored bytes.
        if (raw.damaged?.meta?.includes('workshop-draft'))
          expected = { ...raw, workshopDraft: await store.get('meta', 'workshop-draft') };
        for (const r of b.runs) if (!runs.has(r.key)) runs.set(r.key, r);
        for (const p of b.packs) {
          if (combinedPacks.has(p.id)) {
            if (!C.equal(combinedPacks.get(p.id), p))
              throw Error(
                'A pack with this ID differs on this device. Export it and resolve the pack version before merging.',
              );
          } else combinedPacks.set(p.id, p);
        }
        b = await inWorker({
          type: 'cabinet-backup',
          value: {
            ...b,
            runs: [...runs.values()],
            packs: [...combinedPacks.values()],
            settings: raw.settings,
            preferences: raw.preferences,
          },
        });
      }
      const result = await store.restore(b, expected);
      pendingBackup = null;
      channel?.postMessage({ type: 'restored' });
      if (result?.note) {
        dialog('Progress restored.', `<p>${esc(result.note)}</p><p>Reload Alibi to continue.</p>`, [
          { label: 'Download recovery copy', action: 'recovery' },
          { label: 'Reload Alibi', action: 'reload' },
        ]);
        $('#dialog').onclose = () => {
          if (!$('#dialog').open) location.reload();
        };
      } else {
        closeDialog();
        location.reload();
      }
    } finally {
      restoreBusy = false;
    }
  }
  async function inWorker(
    message,
    source = globalThis.ALIBI_WORKER_SOURCE,
    // Club saves are checked with the engines the site already keeps as a file of their own.
    asset = [globalThis.ALIBI_CLUB_CONFIG?.engine, globalThis.ALIBI_WORKER_URL],
  ) {
    const { load } = globalThis.AlibiValidatorLoader || {},
      workerText = source || (await Promise.all([asset].flat().map((url) => load(url)))).join('\n');
    return new Promise((resolve, reject) => {
      if (!window.Worker) throw Error('This browser does not support background validation.');
      const blob = new Blob([workerText], { type: 'text/javascript' }),
        url = URL.createObjectURL(blob),
        w = new Worker(url);
      let settled = false;
      const stop = () => {
        w.terminate();
        URL.revokeObjectURL(url);
        clearTimeout(timer);
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        stop();
        reject(
          Error(
            'Validation reached its 25-second safety limit. Use a smaller pack or simpler puzzle.',
          ),
        );
      }, 25000);
      w.onmessage = (e) => {
        if (settled) return;
        settled = true;
        stop();
        e.data.ok ? resolve(e.data.value) : reject(Error(e.data.error));
      };
      w.onerror = (e) => {
        if (settled) return;
        settled = true;
        stop();
        reject(Error(e.message || 'The validation worker could not start.'));
      };
      w.postMessage(message);
    });
  }
  async function installPack(p) {
    p = await store.addPack(p, starter);
    packs.push(p);
    if (store.mode === 'indexeddb') channel?.postMessage({ type: 'pack-added', id: p.id });
    packDirty = true;
    syncPacks();
    render();
    toast(`${p.puzzles.length} puzzle${p.puzzles.length === 1 ? '' : 's'} added.`);
  }
  async function syncPacks() {
    if (!packReady || packSync || store.mode !== 'indexeddb') return;
    packSync = true;
    while (packDirty) {
      packDirty = false;
      try {
        const installed = await readPackCatalogue();
        packs = installed.packs;
        if (installed.rejected) toast('A stored pack needs attention. Export your data.', true);
        const list = $('#pack-list');
        if (!list) {
          if ($('#library-search')) render();
          else toast('Collection changed in another tab. Reopen to refresh.');
          continue;
        }
        const focused = list.contains(document.activeElement) ? document.activeElement : null,
          action = focused?.dataset.action,
          selectedId = focused?.dataset.id,
          temp = document.createElement('div');
        temp.innerHTML = packDesk();
        list.replaceWith(temp.querySelector('#pack-list'));
        const stats = queryAll('.library-summary .mini-stat strong');
        if (stats.length === 3) {
          stats[1].textContent = packs.length - 1;
          stats[2].textContent = all().length - starter.puzzles.length;
        }
        if (focused)
          (
            [...queryAll('#pack-list [data-action]')].find(
              (x) => x.dataset.action === action && x.dataset.id === selectedId,
            ) || $('[data-action="import-pack"]')
          )?.focus();
      } catch {
        toast('This pack changed in another tab. Reload before continuing.', true);
      }
    }
    packSync = false;
  }
  // Startup and cross-tab refresh both rebuild from storage order. A rejected row must
  // reserve neither its pack ID nor any valid puzzle IDs preceding the collision.
  async function readPackCatalogue() {
    const rows = await store.getAll('packs');
    const accepted = [starter],
      packIds = new Set([starter.id]);
    const puzzleIds = new Set(rows.length ? starter.puzzles.map((puzzle) => puzzle.id) : []);
    let rejected = 0;
    for (const row of rows) {
      try {
        const safe = C.validatePack(row, false);
        // validatePack rejects duplicate IDs within the row; these sets cover earlier rows.
        if (packIds.has(safe.id) || safe.puzzles.some((puzzle) => puzzleIds.has(puzzle.id))) {
          rejected++;
          continue;
        }
        packIds.add(safe.id);
        for (const puzzle of safe.puzzles) puzzleIds.add(puzzle.id);
        accepted.push(safe);
      } catch {
        rejected++;
      }
    }
    return { packs: accepted, rejected };
  }
  async function importPack(file) {
    if (file.size > 3 * 1024 * 1024) throw Error('Pack exceeds 3 MB.');
    let data = null;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw Error('Choose a readable JSON pack.');
    }
    dialog(
      'Checking the collection.',
      `<div class="busy"><span class="spinner"></span>Validating definitions and unique solutions…</div><p style="margin-top:17px">Nothing installs until validation finishes. You may close this message.</p>`,
    );
    const startedSerial = routeSerial;
    const p = await inWorker({ type: 'pack', pack: data });
    await installPack(p);
    if (routeSerial !== startedSerial) {
      toast(`'${p.title}' is ready in your collection.`);
      return;
    }
    closeDialog();
    dialog(
      'A new collection is ready.',
      `<p><strong>${esc(p.title)}</strong> adds ${p.puzzles.length} verified puzzle${p.puzzles.length === 1 ? '' : 's'} to this device.</p>`,
      [
        {
          label: 'Play the first puzzle',
          action: 'open',
          icon: 'play',
          attrs: openAttrs(p.puzzles[0]),
        },
        { label: 'Keep browsing', action: 'close-dialog', secondary: true },
      ],
    );
  }
  function draftPack() {
    return {
      schemaVersion: 1,
      id: ('pack-' + draft.id).slice(0, 63),
      version: 1,
      title: draft.title,
      author: 'Local author',
      puzzles: [draft],
    };
  }
  async function saveDraft() {
    if (!draft) return;
    const puzzle = draft,
      epoch = draftEpoch,
      serial = routeSerial,
      wasStale = draftStale;
    // Compare-and-swap against the revision this tab loaded or wrote. After a conflict nothing
    // is written until reload, and a backup refuses the unsaved draft.
    draftSave = draftStale
      ? Promise.reject(draftStale)
      : store.saveDraft({ puzzle }, draftRev).then(
          (saved) => {
            draftRev = saved.rev;
            channel?.postMessage({ type: 'draft', rev: draftRev });
          },
          (e) => {
            throw e?.name === 'ConflictError' ? (draftStale ||= Error(staleDraft)) : e;
          },
        );
    await draftSave.catch((e) => {
      if (!wasStale && puzzle === draft && epoch === draftEpoch && serial === routeSerial) {
        toast(e.message, true);
        if (draftStale) render();
      }
    });
  }
  function recordDraft(before, name = null) {
    if (C.equal(before, draft)) return false;
    if (name === null || draftNameEdit?.name !== name) {
      draftUndo.push(before);
      const evicted = draftUndo.length > 50 ? draftUndo.shift() : null;
      draftNameEdit = name === null ? null : { name, evicted };
    }
    if (name !== null && C.equal(draftUndo.at(-1), draft)) {
      draftUndo.pop();
      if (draftNameEdit.evicted) draftUndo.unshift(draftNameEdit.evicted);
      draftNameEdit = null;
    }
    draftRedo = [];
    dirtyDraft();
    return true;
  }
  function dirtyDraft() {
    draftEpoch++;
    draftVerified = false;
    draftComparison = draftConflict = draftAudit = null;
    saveDraft();
  }
  function undoDraft(redo = false) {
    const from = redo ? draftRedo : draftUndo,
      to = redo ? draftUndo : draftRedo;
    if (!draft || !from.length) return;
    to.push(C.clone(draft));
    draft = from.pop();
    draftNameEdit = null;
    dirtyDraft();
    render();
  }
  async function generateDraft(form) {
    if (draftBusy) return;
    const f = new FormData(form),
      names = String(f.get('names'))
        .split(',')
        .map((s) => s.trim()),
      seed = Number(f.get('seed'));
    if (names.length !== 5 || names.some((n) => !n || n.length > 30) || new Set(names).size !== 5)
      throw Error('Enter five distinct names, each 1–30 characters.');
    if (!Number.isInteger(seed) || seed < 1 || seed > 2147483647)
      throw Error('Use an integer seed from 1 to 2,147,483,647.');
    const options = {
      title: String(f.get('title')).trim(),
      setting: String(f.get('setting')).trim(),
      story: String(f.get('story')).trim(),
      names,
      seed,
    };
    const startedEpoch = draftEpoch,
      startedMaker = makerEpoch,
      stale = () => startedEpoch !== draftEpoch || startedMaker !== makerEpoch;
    draftBusy = true;
    draftVerified = false;
    draftComparison = draftConflict = draftAudit = null;
    render();
    try {
      const result = await inWorker({ type: 'generate', options });
      if (stale()) return;
      const before = draft;
      draft = C.validateDefinition(result);
      draft.authorSeed = seed;
      // Undo brings back the draft this replaced.
      if (before && draftUndo.push(C.clone(before)) > 50) draftUndo.shift();
      draftRedo = [];
      draftNameEdit = null;
      draftVerified = true;
      draftShowSolution = false;
      await saveDraft();
      if (stale()) return;
    } catch (e) {
      if (stale()) return;
      throw e;
    } finally {
      draftBusy = false;
      render();
    }
    $('.draft-editor')?.scrollIntoView({
      behavior: settings.reducedMotion ? 'instant' : 'smooth',
      block: 'start',
    });
  }
  // Sorted, unique, in-range clue indices.
  const badClues = (c) =>
    !Array.isArray(c) ||
    c.some((x, i) => !Number.isInteger(x) || x < 0 || x >= draft.clues.length || x <= c[i - 1]);
  async function verifyDraft() {
    if (!draft || draftBusy) return;
    const startedEpoch = draftEpoch;
    draftBusy = true;
    draftVerified = false;
    draftComparison = draftConflict = draftAudit = null;
    render();
    try {
      const result = await inWorker({ type: 'draft', puzzle: draft });
      if (startedEpoch !== draftEpoch) return;
      const why = result?.diagnosis,
        c = why?.clues;
      if (why !== undefined) {
        if (
          !Array.isArray(result.solutions) ||
          result.solutions.length ||
          (why?.kind !== 'layout' && (why?.kind !== 'clues' || !c?.length || badClues(c)))
        )
          throw Error('The draft check returned an invalid result. Verify again.');
        draftConflict = why.kind === 'clues' ? c : [];
        return;
      }
      if (!Array.isArray(result?.solutions) || ![1, 2].includes(result.solutions.length))
        throw Error('The draft check returned an invalid result. Verify again.');
      const checked = result.solutions.map((solution) => {
        const p = C.validateSceneDraft({ ...draft, solution });
        if (!C.sceneComplete(p, { placements: p.solution }))
          throw Error('The draft check returned an invalid arrangement. Verify again.');
        return p;
      });
      if (checked.length === 2) {
        if (draft.people.every(({ id }) => checked[0].solution[id] === checked[1].solution[id]))
          throw Error('The draft check returned duplicate arrangements. Verify again.');
        draftComparison = checked.map((p) => p.solution);
        draftShowSolution = false;
        toast('At least two arrangements fit. Compare them below, then revise a clue.');
        return;
      }
      draft = C.validateDefinition(checked[0]);
      draftVerified = true;
      await saveDraft();
      if (startedEpoch !== draftEpoch) return;
      toast('Verified. Exactly one arrangement satisfies these clues.');
    } catch (e) {
      if (startedEpoch !== draftEpoch) return;
      draftVerified = false;
      throw e;
    } finally {
      draftBusy = false;
      render();
      $('#draft-comparison, #draft-conflict')?.focus();
    }
  }
  async function auditDraft() {
    if (!draft || draftBusy || !draftVerified) return;
    const startedEpoch = draftEpoch;
    draftBusy = true;
    draftAudit = null;
    render();
    try {
      const result = await inWorker({ type: 'audit', puzzle: draft }),
        r = result?.redundant;
      if (startedEpoch !== draftEpoch) return;
      if (badClues(r)) throw Error('The clue audit returned an invalid result. Run it again.');
      draftAudit = r;
    } catch (e) {
      if (startedEpoch !== draftEpoch) return;
      throw e;
    } finally {
      draftBusy = false;
      render();
      $('#draft-audit')?.focus();
    }
  }
  // Placeholder answer of an imported draft: person i on square i (keep in sync with the worker).
  const blankSolution = (p) => p.people.every((x, i) => p.solution[x.id] === i);
  async function importDraft(file) {
    if (draftBusy) return;
    if (file.size > 256 * 1024) throw Error('Draft file exceeds the 256 KiB import limit.');
    const epoch = draftEpoch,
      next = await inWorker({ type: 'scene-draft-import', text: await file.text() });
    if (epoch !== draftEpoch) return;
    pendingDraft = { next, epoch };
    if (!draft) return applyDraftImport();
    dialog(
      'Replace your draft?',
      `<p>Replace <strong>${esc(draft.title)}</strong> with <strong>${esc(next.title)}</strong>? The new draft is unverified. Undo brings the old one back.</p>`,
      [
        { label: 'Replace draft', action: 'replace-draft', danger: true },
        { label: 'Keep my draft', action: 'close-dialog', secondary: true },
      ],
    );
  }
  function applyDraftImport() {
    const { next, epoch } = pendingDraft || {},
      before = draft && C.clone(draft);
    pendingDraft = null;
    if (!next) return;
    if (epoch !== draftEpoch) return toast('Your draft changed. Import the file again.', true);
    draft = next;
    draftShowSolution = false;
    before ? recordDraft(before) : dirtyDraft();
    render();
    toast('Draft imported. Verify its logic next.');
  }
  // Room names are patched in place: a render when the field blurs swallows the click or Tab that caused it (#885).
  function showRoomNames() {
    const n = draft.roomNames,
      badge = $('.draft-editor .badge'),
      menu = $('#clue-value'),
      chosen = menu?.value;
    badge.className = 'badge amber';
    badge.textContent = 'Edited draft · recheck required';
    for (const b of queryAll('[data-action="draft-paint"]'))
      b.textContent = `${columnLetter(+b.dataset.value)} · ${n[b.dataset.value]}`;
    for (const b of queryAll('button.draft-cell'))
      b.setAttribute(
        'aria-label',
        b
          .getAttribute('aria-label')
          .replace(/room .*$/, () => `room ${n[draft.rooms[b.dataset.cell]]}`),
      );
    document
      .querySelectorAll('.draft-clue > span:first-child')
      .forEach((s, i) => (s.textContent = `${i + 1}. ${C.clueText(draft, draft.clues[i])}`));
    if (menu) {
      clueValues();
      menu.value = chosen;
    }
  }
  function clueValues() {
    if (!draft) return;
    const kind = $('#clue-kind')?.value,
      select = $('#clue-value');
    if (!select) return;
    if (['edge', 'notEdge'].includes(kind)) {
      select.hidden = true;
      return;
    }
    select.hidden = false;
    select.innerHTML = ['left', 'above', 'sameRoom', 'differentRoom'].includes(kind)
      ? draft.people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')
      : ['row', 'col'].includes(kind)
        ? range(5)
            .map(
              (i) =>
                `<option value="${i}">${kind === 'row' ? 'Row ' + (i + 1) : 'Column ' + columnLetter(i)}</option>`,
            )
            .join('')
        : draft.roomNames.map((v, i) => `<option value="${i}">${esc(v)}</option>`).join('');
  }
  function addClue(form) {
    if (!draft) return;
    const f = new FormData(form),
      kind = f.get('kind'),
      who = f.get('who'),
      value = f.get('value'),
      cl = { kind, who };
    if (['left', 'above', 'sameRoom', 'differentRoom'].includes(kind)) {
      if (value === who) throw Error('Choose two different people for a relational clue.');
      cl.other = value;
    } else if (!['edge', 'notEdge'].includes(kind)) cl.value = Number(value);
    if (draft.clues.length >= 40) throw Error('A scene supports at most 40 clues.');
    C.validateSceneClue(cl, draft);
    if (draft.clues.some((c) => C.equal(c, cl))) throw Error('That clue is already present.');
    const before = C.clone(draft);
    draft.clues.push(cl);
    recordDraft(before);
    render();
  }
  async function install() {
    if (cfg.standalone) {
      dialog(
        'Install the published version.',
        `<p>This local preview plays here; installation and offline updates require the Cloudflare upload build.</p><p>Publish the ZIP, open its permanent HTTPS address on Android, then choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p><p class="fine">Export first; each website address has a separate save.</p>`,
        [
          { label: 'Got it', action: 'close-dialog' },
          { label: 'Export progress', action: 'export', secondary: true },
        ],
      );
      return;
    }
    if (installEvent) {
      await installEvent.prompt();
      await installEvent.userChoice;
      installEvent = null;
      return;
    }
    dialog(
      'Keep Alibi on your home screen.',
      `<p><strong>Android:</strong> Open this address in an install-capable browser, then choose <strong>Install app</strong> or <strong>Add to Home screen</strong> from its menu.</p><p><strong>iPhone or iPad:</strong> Open it in Safari, tap Share, then Add to Home Screen. Support and wording vary.</p><p class="fine">Wait for “Offline ready”; test in airplane mode. Installation is not a cloud backup.</p>`,
      [
        { label: 'Got it', action: 'close-dialog' },
        {
          label: 'Settings & saves',
          action: 'navigate',
          attrs: 'data-page="settings"',
          secondary: true,
        },
      ],
    );
  }
  function issueReport() {
    const p = current?.puzzle;
    dialog(
      'Create a puzzle issue report.',
      `<p>Exports app/browser details${p ? `, plus the definition and board for <strong>${esc(p.title)}</strong>` : ''}. Personal notes are excluded.</p><p>Nothing is sent. Review the file before attaching it to <a href="https://github.com/Chris0Jeky/Alibi/issues" target="_blank" rel="noopener noreferrer">GitHub Issues</a>; remove personal information.</p>${p ? '<p class="fine">Includes the stored solution; do not open while solving.</p>' : ''}`,
      [
        { label: 'Export report', action: 'export-issue', icon: 'download' },
        { label: 'Cancel', action: 'close-dialog', secondary: true },
      ],
    );
  }
  function pauseForUpdate(paused) {
    updateRequested = paused;
    AlibiClub.pauseForUpdate(paused);
    render();
  }
  async function handleAction(el, e) {
    if (updateRequested) return;
    const a = el.dataset.action,
      v = el.dataset.value,
      id = el.dataset.id;
    if (a.startsWith('club-')) return AlibiClub.action(el, e);
    switch (a) {
      case 'navigate':
        closeDialog();
        navigate(el.dataset.page || 'home', id || '');
        break;
      case 'open':
        closeDialog();
        navigate(el.dataset.book ? 'story' : 'play', id, el.dataset.book || '');
        break;
      case 'story-play':
        navigate('play', id, el.dataset.book || '');
        break;
      case 'story-next': {
        const book = books.find((b) => b.id === route.book);
        const next = book && nextChapter(book, route.id.split('@')[0]);
        const nextPuzzle = next ? find(next.id) : undefined;
        if (nextPuzzle) navigate('story', keyFor(nextPuzzle), book.id);
        else navigate('casebooks', book?.id || '');
        break;
      }
      case 'back-to-collection':
        if (current?.rehearsal) navigate('workshop');
        else if (caseReturn) {
          const { target, puzzleKey } = caseReturn;
          document.documentElement.dataset.f = puzzleKey;
          document.documentElement.dataset.ft = target;
          caseReturn = null;
          location.hash = target;
        } else if (route.book) navigate('casebooks', route.book);
        else if (origin) {
          returning = origin;
          routeFocusRequests.set(origin.hash, ++routeFocusSerial);
          location.hash = origin.hash;
        } else navigate('library', current?.puzzle.type || '');
        break;
      case 'favorite':
        prefs.favorites = prefs.favorites.includes(id)
          ? prefs.favorites.filter((x) => x !== id)
          : [...prefs.favorites, id];
        await savePreferences();
        render();
        break;
      case 'group-filter':
        library.group = v;
        library.limit = 24;
        render();
        break;
      case 'favorites-filter':
        library.status = 'favorites';
        render();
        break;
      case 'browse-all':
        library.browseAll = true;
        render();
        break;
      case 'reset-filters':
        clearFilters();
        render();
        break;
      case 'show-more': {
        const firstNewIndex = library.limit;
        library.limit += 24;
        appendLibraryPage(firstNewIndex, el);
        queryAll('.puzzle-card [data-action="open"]')[firstNewIndex]?.focus();
        break;
      }
      case 'person':
        selectedPerson = id;
        render();
        break;
      case 'cell':
        if (
          e?.detail &&
          Date.now() - lastPointerAt < 450 &&
          ['nonogram', 'lightup', 'tents'].includes(current?.puzzle.type)
        )
          break;
        onCell(Number(el.dataset.cell), !!e?.shiftKey && current?.puzzle.type === 'network');
        break;
      case 'value':
        if (current) act({ type: 'set', cell: selectedCell, value: Number(v), pencil });
        break;
      case 'pencil':
        if (paused) break;
        pencil = !pencil;
        if (current?.puzzle.type === 'scene') sceneMarkMode = pencil ? 'exclude' : 'place';
        render();
        break;
      case 'scene-person-menu':
        sceneMenu('person');
        break;
      case 'scene-cell-menu':
        sceneMenu('cell');
        break;
      case 'scene-clear-marks':
        if (!blocked()) {
          closeDialog();
          act({ type: 'clear-marks', who: selectedPerson, cell: selectedCell, all: v === 'all' });
          focusCell(selectedCell);
        }
        break;
      case 'scene-mode':
        closeDialog();
        sceneMarkMode = v;
        pencil = v === 'exclude';
        render();
        break;
      case 'erase':
        erase();
        break;
      case 'read-clues':
        if (current?.puzzle.type === 'nonogram' && !paused) readClues(current.puzzle);
        break;
      case 'symbol':
      case 'brush':
        brush = v === 'cycle' ? 'cycle' : Number(v);
        render();
        break;
      case 'dossier-tab':
        dossierTab = Number(v);
        render();
        break;
      case 'mark':
        if (blocked()) break;
        {
          const i = Number(el.dataset.cell),
            s = current.state,
            type = current.puzzle.type,
            value =
              type === 'witness' || brush === 'cycle'
                ? s.marks[i] === -1
                  ? 1
                  : s.marks[i] === 1
                    ? 0
                    : -1
                : s.marks[i] === brush
                  ? -1
                  : brush;
          act({ type: 'mark', cell: i, value, auto: false });
        }
        break;
      case 'clue':
        if (current && !paused) {
          const n = Number(el.dataset.index);
          act({ type: 'clue', index: n });
        }
        break;
      case 'trail-value':
        trailValue = Number(v);
        brush = 1;
        render();
        break;
      case 'trail-mode':
        brush = 1;
        render();
        break;
      case 'turn-left':
        onCell(selectedCell, true);
        break;
      case 'turn-right':
        onCell(selectedCell, false);
        break;
      case 'quick-panel':
        quickPanel(v);
        break;
      case 'quick-clue':
        if (current && !paused && !current.completedAt) {
          act({ type: 'clue', index: Number(el.dataset.index) });
          quickPanel('clues');
        }
        break;
      case 'evidence-tab':
        evidenceTab = v;
        render();
        break;
      case 'undo':
        undo(false);
        break;
      case 'redo':
        undo(true);
        break;
      case 'check':
        checkBoard();
        break;
      case 'hint':
        showHint();
        break;
      case 'release-jump': {
        const entry = byId('release-' + v);
        entry?.focus({ preventScroll: true });
        entry?.scrollIntoView({ behavior: 'instant', block: 'start' });
        break;
      }
      case 'discover-collection':
        navigate('library');
        library.venue = v || '';
        library.browseAll = true;
        break;
      case 'curation-venue':
        library.venue = v || '';
        library.limit = 24;
        render();
        break;
      case 'curation-notes':
        if (current && AlibiCuration.get(current.puzzle))
          dialog('Curator notes.', AlibiCuration.notes(current.puzzle, !!current.completedAt), [
            { label: 'Back to puzzle', action: 'close-dialog' },
          ]);
        break;
      case 'review-record':
        reviewRecord();
        break;
      case 'reveal-confirm':
        revealConfirm();
        break;
      case 'reveal-apply':
        applyReveal();
        break;
      case 'zoom':
        zoomed = !zoomed;
        render();
        break;
      case 'board-pan': {
        const scroller = $('[data-scroll-key="board"]');
        if (scroller) {
          const vertical = el.dataset.axis === 'y';
          scroller[vertical ? 'scrollTop' : 'scrollLeft'] +=
            Number(v) * (vertical ? scroller.clientHeight : scroller.clientWidth) * 0.75;
        }
        break;
      }
      case 'pause':
        paused = !paused;
        enqueueSave();
        render();
        break;
      case 'choose-accuse':
        accuseChoice = current?.puzzle.type === 'scene' ? id : Number(id);
        render();
        break;
      case 'submit-accuse':
        // The table asks and submits in one tap.
        if (current && (accuseChoice = v ?? accuseChoice) !== null) {
          act({ type: 'accuse', who: accuseChoice });
          if (!current.completedAt) checkBoard();
        }
        break;
      case 'restart':
        dialog(
          'Start this puzzle again?',
          `<p>This clears this board, pencil marks, notes and undo history. Your journal keeps any previous solved achievement for the puzzle.</p><p class="fine">Other puzzles and custom packs are not affected.</p>`,
          [
            { label: 'Keep my place', action: 'close-dialog', secondary: true },
            { label: 'Restart this puzzle', action: 'restart-confirm', danger: true },
          ],
        );
        break;
      case 'restart-confirm':
        if (current) {
          closeDialog();
          if (locked()) break;
          current.firstCompletedAt = current.firstCompletedAt || current.completedAt;
          AlibiTheatre.moment('complete');
          current.state = E[current.puzzle.type].initial(current.puzzle);
          current.undo = [];
          current.redo = [];
          current.moves = 0;
          current.hints = 0;
          current.elapsed = 0;
          current.note = '';
          current.completedAt = null;
          reviewing = false;
          globalThis.AlibiJourney?.(current, 'puzzle.abandoned');
          sessionSeconds = 0;
          feedback = '';
          checking = false;
          paused = false;
          accuseChoice = null;
          selectedPerson = current.puzzle.people?.[0]?.id || null;
          if (current.puzzle.type === 'trail')
            trailValue = nextTrail(current.state, current.puzzle);
          enqueueSave();
          render();
        }
        break;
      case 'next':
        caseReturn = null;
        nextPuzzle();
        break;
      case 'practise': {
        const type = current.puzzle.type,
          serial = routeSerial;
        closeDialog();
        // The walk caches per revision, so let deferred definitions arrive before it runs.
        // Leaving the page meanwhile cancels the jump.
        await deferred?.ensure().catch(() => 0);
        if (serial !== routeSerial) break;
        clearFilters(type);
        library.venue = '';
        library.technique = v;
        practising = true;
        navigate('library', type);
        break;
      }
      case 'lesson':
        startLesson(el.dataset.type || current?.puzzle.type);
        break;
      case 'choose-lesson':
        dialog(
          'Choose a little lesson.',
          `<p>Every game has a miniature interactive example.</p><div class="family-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:9px">${Object.entries(
            M,
          )
            .map(
              ([t, m]) =>
                `<button class="family-card" data-action="lesson" data-type="${t}"><span class="family-icon">${icon(m.icon)}</span><h3>${m.title}</h3></button>`,
            )
            .join('')}</div>`,
        );
        break;
      case 'lesson-example':
        if (lesson) {
          lesson.step = 1;
          renderLesson();
        }
        break;
      case 'lesson-intro':
        if (lesson) {
          lesson.step = 0;
          renderLesson();
        }
        break;
      case 'lesson-person':
        if (lesson) {
          lesson.selected = true;
          renderLesson();
        }
        break;
      case 'lesson-tap':
        lessonTap(Number(el.dataset.cell));
        break;
      case 'lesson-finish':
        await lessonFinish();
        break;
      case 'close-dialog': {
        const wasLesson = !!lesson;
        if (lesson) {
          prefs.seen = [...new Set([...prefs.seen, lesson.type])];
          savePreferences();
        }
        closeDialog();
        if (wasLesson) revealPlayBoard();
        break;
      }
      case 'install':
        await install();
        break;
      case 'export':
        await exportBackup();
        break;
      case 'export-legacy':
        await exportLegacy();
        break;
      case 'export-all':
        await exportAll();
        break;
      case 'download-device-copy':
        if (stagedCabinet) download(stagedCabinet[2], stagedCabinet[0]);
        break;
      case 'download-session-copy':
        if (stagedCabinet) download('alibi-cabinet-session.json', stagedCabinet[1]);
        break;
      case 'import-all':
        $('#all-backup-input').value = '';
        $('#all-backup-input').onchange = (e) => {
          if (e.target.files[0]) stageAll(e.target.files[0]).catch((e) => toast(e.message, true));
        };
        $('#all-backup-input').click();
        break;
      case 'all-cabinet':
        if (stagedAll)
          await importBackup(
            new File([JSON.stringify(stagedAll.sections.cabinet)], 'cabinet.json'),
          );
        break;
      case 'all-club':
        if (stagedAll) await AlibiClub.reviewBackup(stagedAll.sections.club);
        break;
      case 'all-castle':
        if (stagedAll?.sections.castle) {
          await AlibiActivities.loadCastle();
          closeDialog();
          await globalThis.AlibiCastle.prepareImport(stagedAll.sections.castle);
        }
        break;
      case 'all-quiet':
        if (stagedAll?.sections.quiet) {
          window.QWPendingImport = new File(
            [JSON.stringify(stagedAll.sections.quiet)],
            'quiet.json',
          );
          closeDialog();
          navigate('quiet', 'realm');
        }
        break;
      case 'import-backup':
        if (platform.capabilities().userDocuments) await importBackupFromPicker();
        else $('#backup-input').click();
        break;
      case 'restore-merge':
        await restoreBackup(false);
        break;
      case 'restore-replace':
        dialog(
          'Replace all device progress?',
          `<p>This will use the backup instead of the progress and packs currently on this device. A pre-restore copy is kept inside the database; an exported copy is safer still.</p>`,
          [
            { label: 'Cancel', action: 'close-dialog', secondary: true },
            { label: 'Replace with backup', action: 'restore-replace-confirm', danger: true },
          ],
        );
        break;
      case 'restore-replace-confirm':
        await restoreBackup(true);
        break;
      case 'recovery':
        {
          const data = await store.get('meta', 'pre-restore-backup');
          if (data) download('alibi-pre-restore-recovery.json', data);
          else toast('No restore has been performed on this device yet.');
        }
        break;
      case 'persist':
        {
          const granted = await navigator.storage?.persist?.();
          toast(
            granted
              ? 'Persistent storage granted. Still keep an exported backup.'
              : 'This browser did not grant persistence. Regular backups are still available.',
          );
        }
        break;
      case 'check-update':
        if (registration) {
          await registration.update();
          waitingUpdate = !!registration.waiting;
          render();
          toast(
            waitingUpdate
              ? 'A new version is ready. Use Save & update.'
              : 'No waiting update found.',
          );
        } else
          toast(
            cfg.standalone
              ? 'Updates are available in the deployed version, not this preview.'
              : 'Offline setup is not ready. Reload online and try again.',
          );
        break;
      case 'apply-update':
        endPaint();
        pauseForUpdate(true);
        try {
          await AlibiActivities.flush();
          await AlibiClub.flush();
          if (AlibiClub.diagnostics().saveError)
            throw Error('Export or resolve the Club save problem before updating.');
          await enqueueSave();
          await queue;
          if (saveError)
            throw Error('The latest progress has not been saved. Export it before updating.');
          if (updateRequested && registration?.waiting) {
            registration.waiting.postMessage({ type: 'ACTIVATE' });
          } else {
            pauseForUpdate(false);
          }
        } catch (e) {
          pauseForUpdate(false);
          throw e;
        }
        break;
      case 'reload':
        location.reload();
        break;
      case 'privacy-retry':
        privacyLoad = '';
        render();
        break;
      case 'work-tab':
        workTab = v;
        render();
        break;
      case 'import-pack':
        $('#pack-input').click();
        break;
      case 'export-template':
        download('alibi-twelve-engine-examples.json', {
          schemaVersion: 1,
          id: 'my-first-pack',
          version: 1,
          title: 'Rename puzzle IDs before importing',
          author: 'Your name',
          puzzles: C.TYPES.map((t) => C.clone(starter.puzzles.find((p) => p.type === t))),
        });
        toast('Examples exported. Give copied puzzles unique IDs before importing.');
        break;
      case 'export-pack':
        {
          const p = packs.find((p) => p.id === id);
          if (p) download(p.id + '.json', p);
        }
        break;
      case 'remove-pack':
        {
          const p = packs.slice(1).find((p) => p.id === id);
          if (p) {
            pendingPackRemoval = C.clone(p);
            dialog(
              `Remove ${p.title}?`,
              `<p>Remove ${p.puzzles.length} puzzle${p.puzzles.length === 1 ? '' : 's'}? Saved progress for them is kept. You can add this pack again.</p>`,
              [
                { label: 'Keep it', action: 'close-dialog', secondary: true },
                {
                  label: 'Remove pack',
                  action: 'remove-pack-confirm',
                  danger: true,
                  attrs: `data-id="${esc(p.id)}"`,
                },
              ],
            );
          }
        }
        break;
      case 'remove-pack-confirm':
        const confirmed = pendingPackRemoval;
        pendingPackRemoval = null;
        if (!confirmed || confirmed.id !== id) break;
        await store.removePack(id, confirmed);
        if (store.mode === 'indexeddb') channel?.postMessage({ type: 'pack-removed', id });
        packDirty = true;
        syncPacks();
        packs = packs.filter((p) => p.id !== id);
        closeDialog();
        render();
        ($('.pack-row [data-action="remove-pack"]') || $('[data-action="import-pack"]'))?.focus();
        toast('Pack removed; saved progress kept.');
        break;
      case 'draft-mode':
        draftMode = v;
        render();
        break;
      case 'draft-paint':
        draftPaint = Number(v);
        render();
        break;
      case 'draft-cell':
        if (draft) {
          const i = Number(el.dataset.cell),
            before = C.clone(draft);
          if (draftMode === 'room')
            draft.rooms[i] = draftPaint = Math.min(draftPaint, draft.roomNames.length - 1);
          else {
            const old = draft.objects.find((o) => o.cell === i);
            if (old ? old.kind === draftObject : draftObject === 'none') break;
            if (old && draft.clues.some((c) => c.kind === 'near' && c.value === i)) {
              toast(
                'A “next to” clue refers to that furniture. Remove the clue before moving it.',
                true,
              );
              break;
            }
            if (!old && draftObject !== 'none' && draft.objects.length >= 12)
              throw Error('At most 12 furniture squares are supported.');
            draft.objects = draft.objects.filter((o) => o.cell !== i);
            if (draftObject !== 'none') {
              draft.objects.push({
                cell: i,
                kind: draftObject,
                name: draftObject === 'shelf' ? 'bookshelf' : draftObject,
              });
            }
          }
          recordDraft(before);
          render();
        }
        break;
      case 'draft-solution':
        draftShowSolution = !draftShowSolution;
        render();
        break;
      case 'remove-draft-clue':
        if (draft?.clues[Number(el.dataset.index)]) {
          const before = C.clone(draft);
          draft.clues.splice(Number(el.dataset.index), 1);
          recordDraft(before);
          render();
        }
        break;
      case 'focus-draft-clue':
        $(`[data-action="remove-draft-clue"][data-index="${el.dataset.index}"]`)?.focus();
        break;
      case 'undo-draft':
      case 'redo-draft':
        undoDraft(a === 'redo-draft');
        break;
      case 'verify-draft':
        await verifyDraft();
        break;
      case 'audit-draft':
        await auditDraft();
        break;
      case 'add-draft':
        if (draft && draftVerified) {
          const p = draftPack();
          await installPack(p);
          navigate('play', keyFor(draft));
        }
        break;
      case 'rehearse-draft':
        if (draft && draftVerified && !draftBusy) {
          rehearsal = { ...newRun(draft), rehearsal: true };
          navigate('play', rehearsal.key);
        }
        break;
      case 'export-draft':
        if (draft && draftVerified) download(draft.id + '.json', draftPack());
        break;
      case 'export-scene-draft':
        if (draft && !draftBusy) {
          const d = C.clone(draft);
          delete d.solution; // A shared draft never carries its answer, nor the seed that regenerates it.
          delete d.authorSeed;
          download(draft.id + '.draft.json', { format: 'alibi-scene-draft', schema: 1, draft: d });
        }
        break;
      case 'import-draft':
        $('#draft-input').click();
        break;
      case 'replace-draft':
        closeDialog();
        applyDraftImport();
        break;
      case 'feedback-report':
        issueReport();
        break;
      case 'export-issue':
        download('alibi-issue-report.json', {
          format: 'alibi-issue-report',
          version: cfg.version,
          build: cfg.build,
          createdAt: new Date().toISOString(),
          userAgent: navigator.userAgent,
          storage: store.mode,
          offlineReady,
          puzzle: current?.puzzle || null,
          state: current?.state || null,
          note: 'Describe what happened and what you expected here. Personal puzzle notes are not included.',
        });
        closeDialog();
        toast('Report exported. Review it before sharing.');
        break;
    }
  }
  let sceneHold = null,
    sceneHoldClickUntil = 0;
  function cancelSceneHold() {
    if (sceneHold) clearTimeout(sceneHold.timer);
    sceneHold = null;
  }
  document.addEventListener('pointerdown', (e) => {
    cancelSceneHold();
    sceneHoldClickUntil = 0;
    const el = e.target.closest('[data-action="person"], .scene-cell[data-cell]');
    if (
      !el ||
      el.disabled ||
      e.button !== 0 ||
      current?.puzzle.type !== 'scene' ||
      $('#dialog').open ||
      blocked()
    )
      return;
    const key = current.key;
    sceneHold = {
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(() => {
        sceneHold = null;
        if (current?.key !== key || route.page !== 'play' || $('#dialog').open || blocked()) return;
        sceneHoldClickUntil = Date.now() + 1000;
        if (el.dataset.action === 'person') selectedPerson = el.dataset.id;
        else selectedCell = Number(el.dataset.cell);
        render();
        sceneMenu(el.dataset.action === 'person' ? 'person' : 'cell');
      }, 550),
    };
  });
  document.addEventListener('pointermove', (e) => {
    if (sceneHold && Math.hypot(e.clientX - sceneHold.x, e.clientY - sceneHold.y) > 10)
      cancelSceneHold();
  });
  for (const event of ['pointerup', 'pointercancel', 'scroll'])
    document.addEventListener(event, cancelSceneHold, true);
  window.addEventListener('blur', cancelSceneHold);
  document.addEventListener('click', (e) => {
    if (
      e.detail &&
      Date.now() < sceneHoldClickUntil &&
      e.target.closest('[data-action="person"], .scene-cell[data-cell]')
    ) {
      e.preventDefault();
      return;
    }
    const skip = e.target.closest('.skip-link');
    if (skip) {
      e.preventDefault();
      if (route.page === 'quiet') AlibiActivities.focusDestination();
      else $('#main')?.focus();
      return;
    }
    requestLinkFocus(e);
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    handleAction(el, e).catch((err) => {
      if ($('#dialog').open && !lesson) closeDialog();
      toast(err.message || 'That action could not finish.', true);
    });
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id === 'scene-form') {
      e.preventDefault();
      generateDraft(e.target).catch((err) => toast(err.message, true));
    }
    if (e.target.id === 'clue-form') {
      e.preventDefault();
      try {
        addClue(e.target);
      } catch (err) {
        toast(err.message, true);
      }
    }
  });
  let noteTimer = null;
  document.addEventListener('input', (e) => {
    if (updateRequested) return;
    const el = e.target;
    if (el.closest('#scene-form') && el.name) {
      makerFields[el.name] = el.value;
      // Only a pending Generate reads these fields; Verify and Audit keep running.
      makerEpoch++;
    } else if (el.id === 'library-search') {
      library.search = el.value;
      library.limit = 24;
      render();
    } else if ((el.id === 'play-notes' || el.id === 'quick-notes') && current) {
      if (restoreBusy || locked()) {
        el.value = current.note;
        toast('Export this session or reload before making more changes.', true);
        return;
      }
      current.note = el.value.slice(0, 5000);
      clearTimeout(noteTimer);
      noteTimer = setTimeout(enqueueSave, 180);
    } else if (el.dataset.roomName !== undefined && draft) {
      const value = el.value.trim();
      if (value) {
        const before = C.clone(draft);
        draft.roomNames[Number(el.dataset.roomName)] = value;
        if (!recordDraft(before, el)) return;
        $('#draft-comparison, #draft-conflict, #draft-audit')?.remove();
        $('[data-action="undo-draft"]').disabled = !draftUndo.length;
        $('[data-action="redo-draft"]').disabled = !draftRedo.length;
        $('#draft-verification').textContent = 'The draft changed. Verify its logic again.';
        for (const button of queryAll(
          '[data-action="add-draft"], [data-action="rehearse-draft"], [data-action="export-draft"], [data-action="audit-draft"]',
        ))
          button.disabled = true;
        showRoomNames();
      }
    }
  });
  document.addEventListener('focusout', (e) => {
    if (e.target.dataset.roomName !== undefined) draftNameEdit = null;
  });
  document.addEventListener('change', async (e) => {
    if (updateRequested) return;
    const el = e.target;
    try {
      if (el.dataset.setting) {
        settings[el.dataset.setting] = el.checked;
        await store.put('meta', 'settings', settings);
        theme();
        render();
        if (el.dataset.setting === 'sound' && settings.sound) feedbackSound();
      } else if (el.id === 'theme-select') {
        settings.theme = el.value;
        await store.put('meta', 'settings', settings);
        theme();
        render();
      } else if (el.id === 'difficulty-filter') {
        library.difficulty = el.value;
        library.limit = 24;
        render();
      } else if (el.id === 'status-filter') {
        library.status = el.value;
        library.limit = 24;
        render();
      } else if (el.id === 'family-filter') {
        // Choosing a type narrows Browse all, so its other filters carry over.
        library.group = 'all';
        library.type = el.value;
        navigate('library', el.value);
      } else if (el.id === 'draft-object') draftObject = el.value;
      else if (el.id === 'clue-kind') clueValues();
      else if (el.dataset.roomName !== undefined && draft)
        el.value = draft.roomNames[el.dataset.roomName];
      else if (el.id === 'pack-input' && el.files[0]) {
        await importPack(el.files[0]);
        el.value = '';
      } else if (el.id === 'draft-input' && el.files[0]) {
        await importDraft(el.files[0]);
        el.value = '';
      } else if (el.id === 'backup-input' && el.files[0]) {
        await importBackup(el.files[0]);
        el.value = '';
      }
    } catch (err) {
      if (!lesson) closeDialog();
      toast(err.message, true);
      if (el.type === 'file') el.value = '';
    }
  });
  // A drag stroke is one undo step. The same brush is used throughout the stroke.
  function paintTo(i) {
    if (locked() || paused || updateRequested || restoreBusy) return;
    if (!drag || !current || drag.key !== current.key || drag.visited.has(i)) return;
    drag.visited.add(i);
    if (AlibiClub.assistance() !== 'off' && drag.value === 1) {
      const why = AlibiAssist.reason(current.puzzle, current.state, i, 1);
      if (why) {
        toast(why);
        return;
      }
    }
    const next = E[current.puzzle.type].reduce(current.puzzle, current.state, {
      type: 'set',
      cell: i,
      value: drag.value,
    });
    if (!C.equal(next, current.state)) {
      current.state = next;
      selectedCell = i;
      checking = false;
      feedback = '';
      if (!drag.frame) {
        const stroke = drag;
        stroke.frame = requestAnimationFrame(() => {
          stroke.frame = 0;
          if (drag !== stroke) return;
          const wrap = stroke.preview,
            view = wrap?.querySelector('.board-scroll');
          if (
            view &&
            wrap.isConnected &&
            current?.key === stroke.key &&
            !current.completedAt &&
            !paused &&
            !restoreBusy &&
            !updateRequested &&
            !locked() &&
            !checking &&
            !feedback &&
            !wrap.closest('[inert]') &&
            AlibiClub.assistance() === 'off'
          ) {
            // Plain Nonogram: cell, roving-tabstop and clue semantics all come
            // from the real board renderer. The final commit/rollback still
            // renders the complete page. Other panels need no preview update.
            // A larger board keeps its place, and a focused square or pan button its focus.
            const buttons = () => [...wrap.querySelectorAll('button')],
              focused = buttons().indexOf(document.activeElement),
              { scrollLeft, scrollTop } = view;
            wrap.innerHTML = board(current.puzzle, current.state, 'held');
            wrap.querySelector('.board-scroll').scrollTo({
              left: scrollLeft,
              top: scrollTop,
              behavior: 'instant',
            });
            buttons()[focused]?.focus({ preventScroll: true });
          } else render();
        });
      }
    }
  }
  function endPaint() {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.frame) cancelAnimationFrame(d.frame);
    lastPointerAt = Date.now();
    if (!current || d.key !== current.key) return;
    if (locked() || updateRequested || restoreBusy) {
      if (!C.equal(current.state, d.before)) {
        current.state = d.before;
        render();
      }
      return;
    }
    if (C.equal(current.state, d.before)) return;
    try {
      globalThis.AlibiJourney?.(current);
    } catch {}
    reviewing = false;
    current.undo.push(d.before);
    current.undo = current.undo.slice(-80);
    current.redo = [];
    current.moves++;
    current.completedAt = null;
    feedbackSound();
    completion();
    enqueueSave();
    render();
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      const el = e.target.closest('.paint-cell[data-cell]');
      if (
        !el ||
        el.disabled ||
        $('#dialog').open ||
        ![0, 2].includes(e.button) ||
        !current ||
        blocked()
      )
        return;
      e.preventDefault();
      const i = Number(el.dataset.cell),
        value =
          e.button === 2
            ? current.state.cells[i] === 0
              ? -1
              : 0
            : current.state.cells[i] === brush
              ? -1
              : brush;
      drag = {
        key: current.key,
        before: C.clone(current.state),
        value,
        visited: new Set(),
        // A replaced board, previous validation/feedback, or assist overlay
        // needs the normal render path, not a partially refreshed page.
        preview:
          current.puzzle.type === 'nonogram' &&
          !checking &&
          !feedback &&
          AlibiClub.assistance() === 'off'
            ? el.closest('.board-wrap')
            : null,
      };
      lastPointerAt = Date.now();
      paintTo(i);
    },
    { passive: false },
  );
  document.addEventListener(
    'pointermove',
    (e) => {
      if (!drag) return;
      e.preventDefault();
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.paint-cell[data-cell]');
      if (el && !el.disabled) paintTo(Number(el.dataset.cell));
    },
    { passive: false },
  );
  document.addEventListener('pointerup', endPaint);
  document.addEventListener('pointercancel', endPaint);
  document.addEventListener('contextmenu', (e) => {
    const el = e.target.closest('[data-action="cell"]');
    if (!el || el.disabled) return;
    e.preventDefault();
    if (
      ['nonogram', 'lightup', 'tents'].includes(current?.puzzle.type) &&
      Date.now() - lastPointerAt < 450
    )
      return;
    onCell(Number(el.dataset.cell), true);
  });
  document.addEventListener(
    'keydown',
    (e) => {
      // A held Enter turns Cell notes, a number key, board size, pause, a clue, or a favorite on, then each repeat would turn it off.
      if (
        e.repeat &&
        e.key === 'Enter' &&
        e.target?.closest?.(
          '[data-action="pencil"], [data-action="value"], #play-zoom, [data-action="pause"], [data-action="clue"], [data-action="quick-clue"], [data-action="favorite"]',
        )
      )
        e.preventDefault();
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (updateRequested) return;
    if (e.defaultPrevented) return;
    if (
      !current ||
      $('#dialog').open ||
      $('#app').inert ||
      ['INPUT', 'TEXTAREA', 'SELECT', 'SUMMARY'].includes(e.target.tagName)
    )
      return;
    const p = current.puzzle;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo(e.shiftKey);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      undo(true);
      return;
    }
    // Number, arrow, and pencil shortcuts must not swallow Ctrl, Cmd, or Alt.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.toLowerCase() === 'n' && ['scene', 'sudoku', 'futoshiki'].includes(p.type)) {
      if (paused) return;
      // A held N turns notes on, then each repeat would turn them off.
      if (e.repeat) return;
      e.preventDefault();
      pencil = !pencil;
      if (p.type === 'scene') sceneMarkMode = pencil ? 'exclude' : 'place';
      render();
      return;
    }
    if (e.key === 'Escape') {
      // A held Escape closes a dialog, then its repeat would land on the board.
      if (e.repeat) return;
      paused = !paused;
      enqueueSave();
      render();
      return;
    }
    if (paused) return;
    if (p.type === 'nonogram' && e.key.toLowerCase() === 'c') {
      if (e.repeat) return;
      e.preventDefault();
      readClues(p);
      return;
    }
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -p.size, ArrowDown: p.size }[e.key];
    if (d && !['dossier', 'witness'].includes(p.type)) {
      e.preventDefault();
      let next = selectedCell + d;
      if (p.type === 'bridges') {
        const x = selectedCell % p.size,
          y = Math.floor(selectedCell / p.size),
          horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight',
          candidates = p.islands
            .map(({ cell }) => ({ cell, x: cell % p.size, y: Math.floor(cell / p.size) }))
            .filter(({ x: ix, y: iy }) =>
              horizontal
                ? iy === y && (d < 0 ? ix < x : ix > x)
                : ix === x && (d < 0 ? iy < y : iy > y),
            )
            .sort((a, b) =>
              d < 0 ? (horizontal ? b.x - a.x : b.y - a.y) : horizontal ? a.x - b.x : a.y - b.y,
            );
        next = candidates[0]?.cell ?? selectedCell;
      } else {
        while (next >= 0 && next < p.size ** 2 && !enabledCell(p, next)) next += d;
      }
      if (next >= 0 && next < p.size ** 2) selectedCell = next;
      render();
      focusCell(selectedCell);
      // Clear of the sticky tools and the phone dock.
      byId('cell-' + selectedCell)?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      return;
    }
    if (d && ['dossier', 'witness'].includes(p.type)) {
      const active = document.activeElement;
      if (active?.dataset?.action !== 'mark') return;
      const cell = Number(active.dataset.cell);
      if (!Number.isInteger(cell)) return;
      const dossier = p.type === 'dossier';
      if (!dossier && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      let next = -1;
      if (dossier) {
        const n = p.size,
          local = cell - dossierTab * n * n;
        if (local < 0 || local >= n * n) return;
        const r =
            Math.floor(local / n) + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0),
          c = (local % n) + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0);
        if (r < 0 || r >= n || c < 0 || c >= n) return;
        next = dossierTab * n * n + r * n + c;
      } else {
        next = cell + (e.key === 'ArrowRight' ? 1 : -1);
        if (next < 0 || next >= p.statements.length) return;
      }
      const target = byId('mark-' + next);
      if (!target) return;
      target.focus();
      target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      return;
    }
    if (['Backspace', 'Delete'].includes(e.key)) {
      e.preventDefault();
      erase();
      return;
    }
    if (p.type === 'scene' && /^[1-5]$/.test(e.key)) {
      selectedPerson = p.people[Number(e.key) - 1]?.id || selectedPerson;
      render();
    }
    if (
      ['sudoku', 'futoshiki'].includes(p.type) &&
      /^[1-9]$/.test(e.key) &&
      Number(e.key) <= p.size
    ) {
      e.preventDefault();
      // A held digit adds a cell note, then each repeat would remove it.
      if (e.repeat) return;
      act({ type: 'set', cell: selectedCell, value: Number(e.key), pencil });
    }
    if (p.type === 'binary' && /^[01]$/.test(e.key)) {
      e.preventDefault();
      act({ type: 'set', cell: selectedCell, value: Number(e.key) });
    }
    if (e.key === 'Enter' && e.shiftKey && p.type === 'network') {
      e.preventDefault();
      onCell(selectedCell, true);
    }
  });
  $('#dialog').addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const d = e.currentTarget,
      stops = [
        ...d.querySelectorAll('button, summary, a[href], input, select, textarea, [tabindex]'),
      ].filter(
        (el) =>
          el.tabIndex >= 0 &&
          !el.disabled &&
          el.getClientRects().length &&
          getComputedStyle(el).visibility !== 'hidden',
      ),
      first = stops[0],
      last = stops[stops.length - 1],
      active = document.activeElement;
    if (!stops.includes(active) || (e.shiftKey ? active === first : active === last)) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  });
  $('#dialog').addEventListener('close', () => {
    if ($('#dialog').open) return;
    stagedCabinet = null;
    const active = document.activeElement,
      needsFocus =
        !active ||
        active === document.body ||
        active === document.documentElement ||
        $('#dialog').contains(active),
      target = dialogOpener?.isConnected ? dialogOpener : byId(dialogOpener?.id),
      fallback = target?.getClientRects().length && !target.disabled ? target : $('#main');
    dialogOpener = null;
    if (needsFocus) fallback?.focus({ preventScroll: true });
  });
  $('#dialog').addEventListener('cancel', (e) => {
    if (lesson) {
      e.preventDefault();
      prefs.seen = [...new Set([...prefs.seen, lesson.type])];
      savePreferences();
      closeDialog();
      revealPlayBoard();
    }
  });
  async function loadRoute(focusSerial = 0) {
    draftEpoch++;
    draftConflict = draftAudit = null;
    const serial = ++routeSerial,
      closedDialog = $('#dialog').open;
    // A route owns its modal. Invalidate it before awaiting an old puzzle save.
    // This is not lesson completion: a route change must not mark a lesson seen.
    dialogOpener = null;
    closeDialog();
    const focusTarget = document.documentElement.dataset.ft;
    if (!focusTarget || focusTarget !== location.hash) {
      delete document.documentElement.dataset.f;
      delete document.documentElement.dataset.ft;
    }
    bridgeAnchor = null;
    endPaint();
    clearTimeout(noteTimer);
    await enqueueSave();
    if (serial !== routeSerial) return;
    const raw = location.hash.replace(/^#\/?/, ''),
      [path, query] = raw.split('?'),
      bits = path.split('/');
    let id = '';
    try {
      id = decodeURIComponent(bits[1] || '');
    } catch {}
    const back = returning;
    returning = null;
    if (bits[0] === 'play' && route.page !== 'play')
      // A directly opened puzzle has no shelf to return to; its family list stands in.
      origin =
        route.hash && /^(home|library|journal|workshop)$/.test(route.page)
          ? { ...route, y: scrollY }
          : null;
    route = {
      hash: location.hash || '#/home',
      page: bits[0] || 'home',
      id,
      book: new URLSearchParams(query || '').get('book') || '',
    };
    if (
      !'home library play casebooks story journal settings workshop privacy about login changelog salon lab club quiet'
        .split(' ')
        .includes(route.page)
    )
      route.page = 'home';
    if (route.page !== 'play') caseReturn = null;
    // Any route but the rehearsal's own drops it; it was never stored.
    const rehearsed = rehearsal && (route.page !== 'play' || rehearsal.key !== id);
    if (rehearsed) rehearsal = null;
    if (route.page === 'library' && route.id && !M[route.id]) route.id = '';
    current = null;
    // A look that failed is asked for again, and on the site nothing waits for it.
    if (dressed()) chunk(cfg.looks, 'AlibiLooks', 0);
    const look = dressed() && firstLook;
    // Only now: until here the board behind an unopened envelope could still be played.
    if ($('#app').inert) veil(false);
    if (route.page !== 'quiet') await AlibiActivities.leave();
    if (serial !== routeSerial) return;
    let late;
    if (route.page === 'play') {
      const [pid, revision] = id.split('@'),
        catalog = find(pid),
        pinned = records.get(pid + '@' + (revision ? Number(revision) : catalog?.revision))?.puzzle;
      // A saved run carries its own definition; a new run waits for the deferred chunk.
      if (!pinned && deferred?.has(catalog)) {
        render();
        await deferred.ensure().catch(() => 0);
        if (serial !== routeSerial) return;
        late = deferred.has(catalog);
      }
      const re = rehearsal?.key === id,
        p = re
          ? rehearsal.puzzle
          : pinned ||
            (catalog && !late && (!revision || catalog.revision === Number(revision))
              ? catalog
              : null) ||
            (!revision ? [...records.values()].find((r) => r.puzzle.id === pid)?.puzzle : null);
      if (p) {
        const scene = p.type === 'scene',
          wait = setTimeout(() => serial === routeSerial && render(), 300);
        await Promise.all([
          look,
          chunk(cfg.ending, 'AlibiEnding', 0),
          scene && chunk(cfg.table, 'AlibiTable', 4000),
        ]);
        clearTimeout(wait);
        if (serial !== routeSerial) return;
        table = scene ? globalThis.AlibiTable : null;
        if (caseReturn && caseReturn.puzzleKey !== keyFor(p)) caseReturn = null;
        current = re ? rehearsal : getRun(p);
        sessionSeconds = current.elapsed;
        selectedCell = range(p.size ** 2).find((i) => enabledCell(p, i)) ?? 0;
        selectedPerson = (!table && p.people?.[0]?.id) || null;
        sceneMarkMode = 'cycle';
        pencil = false;
        brush = ['binary', 'dossier'].includes(p.type) ? 'cycle' : 1;
        paused = false;
        checking = false;
        reviewing = false;
        feedback = '';
        evidenceTab = 'clues';
        dossierTab = 0;
        // A laptop shows a large picture whole, with squares of a good size.
        zoomed =
          p.size > 9 &&
          !matchMedia(
            '(min-height: 501px) and (min-width: 1251px), (min-height: 501px) and (min-width: 801px) and (max-height: 1100px)',
          ).matches;
        accuseChoice = current.state.accused ?? null;
        trailValue = p.type === 'trail' ? nextTrail(current.state, p) : 1;
        if (!books.some((b) => b.id === route.book)) route.book = '';
      } else {
        caseReturn = null;
        route.page = 'library';
        route.hash = route.id = '';
        if (!late) toast('That puzzle revision is not in this collection.', true);
      }
    }
    await AlibiClub.onRoute(route);
    await look;
    if (serial !== routeSerial) return;
    render();
    if (late && !current)
      dialog(
        'This puzzle has not downloaded yet.',
        '<p>Check your connection and try again. Nothing was saved.</p>',
        [{ label: 'Retry', action: 'open', attrs: `data-id="${esc(id)}"` }],
      );
    if (route.page === 'quiet') {
      try {
        await AlibiActivities.enter(byId('quiet-host'), {
          preferences: settings,
          practice,
        });
      } catch (e) {
        const host = byId('quiet-host');
        if (host)
          (host.shadowRoot || host).innerHTML =
            `<p style="padding:24px">${esc(e.message)} <a href="#/home">Return to Alibi</a></p>`;
      }
    }
    if (serial !== routeSerial) return;
    window.scrollTo({ top: back?.hash === route.hash ? back.y : 0, behavior: 'instant' });
    if (rehearsed && route.page === 'workshop') $('.draft-editor')?.scrollIntoView();
    document.title = current ? `${current.puzzle.title} · Alibi` : 'Alibi · A little room to think';
    const learn = () => {
      if (
        current &&
        !current.rehearsal &&
        !prefs.seen.includes(current.puzzle.type) &&
        !storageFatal &&
        !saveError
      )
        // A case from a friend opens with its envelope, and the table says what to do.
        if (table && query === 'sealed' && !current.moves) {
          prefs.seen.push('scene');
          savePreferences();
        } else startLesson(current.puzzle.type, true);
      else revealPlayBoard();
    };
    // The table greets its own sealed case. A lesson, if due, follows the broken seal.
    if (query === 'sealed' && current && !table && !current.moves && !current.completedAt) {
      revealPlayBoard();
      veil(true);
      envelope(
        'open',
        () => {
          if (serial !== routeSerial) return;
          veil(false);
          $('#main').focus({ preventScroll: true });
          learn();
        },
        blankBoard,
      );
    } else learn();
    if ((closedDialog || (focusSerial && focusSerial === routeFocusSerial)) && !$('#dialog').open) {
      if (route.page !== 'quiet' || !AlibiActivities.focusDestination?.())
        $('#main')?.focus({ preventScroll: true });
    }
    // Practise (#835): land on the filtered count, which sits below the family art on a phone.
    if (practising && route.page === 'library') $('#library-filter-status')?.focus();
    practising = false;
  }
  window.addEventListener('hashchange', () => {
    const focusSerial = routeFocusRequests.get(location.hash) || 0;
    routeFocusRequests.delete(location.hash);
    loadRoute(focusSerial).catch((e) => toast(e.message, true));
  });
  setInterval(() => {
    if (
      current &&
      !paused &&
      !document.hidden &&
      !$('dialog[open]') &&
      !$('#app').inert &&
      !current.completedAt
    ) {
      sessionSeconds++;
      if ($('#timer')) $('#timer').textContent = time(sessionSeconds);
      if (sessionSeconds % 15 === 0) enqueueSave();
    }
  }, 1000);
  const platformLifecycle = await platform.subscribeLifecycle((event) => {
    if (event.kind === 'pause') {
      endPaint();
      enqueueSave();
      platform.feedback.suspend();
    } else if (event.kind === 'resume') platform.feedback.setPreferences(settings);
  });
  window.addEventListener('pagehide', (event) => {
    endPaint();
    enqueueSave();
    platform.feedback.suspend();
    if (!event.persisted) {
      platformLifecycle.dispose();
      platform.feedback.dispose();
    }
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
  });
  window.addEventListener('appinstalled', () =>
    toast('Alibi is installed. Your puzzles are ready on the home screen.'),
  );
  window.addEventListener('alibi-storage-change', () => {
    saveError = store.problem;
    render();
  });
  window.addEventListener('online', () =>
    toast('Back online. Your progress stayed on this device.'),
  );
  window.addEventListener('offline', () =>
    toast(
      offlineReady
        ? 'Offline, and ready to keep playing.'
        : 'This page can keep playing. Reopening may still need a connection.',
    ),
  );
  globalThis.AlibiValidateImport = inWorker;
  await AlibiClub.init({
    render,
    navigate,
    all,
    records: () => [...records.values()],
    activeRun,
    settings: () => settings,
    current: () => current,
    insights: loadReasoning,
    apply: act,
    toast,
    dialog,
  });
  await loadRoute();
  globalThis.AlibiDiagnostics = {
    version: cfg.version,
    storage: store.mode,
    puzzleCount: all().length,
    getCurrent: () => (current ? C.clone(current) : null),
    getPracticeSnapshot: () =>
      practice?.snapshot?.() || Promise.resolve({ rooms: {}, available: false }),
    getCounts: () => ({
      puzzles: all().length,
      types: C.TYPES.length,
      records: records.size,
      customPacks: packs.length - 1,
      quarantined,
    }),
    getStatus: () => ({
      saveError,
      offlineReady,
      waitingUpdate,
      mode: store.mode,
      pending: !!drag,
      pendingSaves,
    }),
  };
  globalThis.AlibiBootReady?.();
  if (
    !globalThis.ALIBI_BUILD_TARGET &&
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))
  ) {
    (async () => {
      try {
        registration = await navigator.serviceWorker.register('./sw.js', {
          updateViaCache: 'none',
        });
        // Drawing again takes the square from under a finger, and a first visit finishes this setup
        // while someone is already playing. A puzzle or a game shows it with its next move.
        function inspect() {
          const was = waitingUpdate;
          // The first version to arrive waits for a moment too, and is not an update.
          waitingUpdate = !!(registration.waiting && registration.active);
          offlineReady = !!registration.active || !!navigator.serviceWorker.controller;
          if (!/#.(play|salon)./.test(location.hash) || was !== waitingUpdate) render();
        }
        registration.addEventListener('updatefound', () => {
          const w = registration.installing;
          w?.addEventListener('statechange', () => {
            if (w.state === 'installed') inspect();
          });
        });
        navigator.serviceWorker.addEventListener('controllerchange', async () => {
          offlineReady = true;
          if (updateRequested) {
            try {
              await AlibiActivities.flush();
              await AlibiClub.flush();
              if (AlibiClub.diagnostics().saveError)
                throw Error('Export or resolve the Club save problem before updating.');
              await enqueueSave();
              await queue;
              if (saveError)
                throw Error('The latest progress has not been saved. Export it before updating.');
              if (!updateRequested) return;
              location.reload();
            } catch (e) {
              pauseForUpdate(false);
              toast(e.message || 'The update could not finish. Your progress is preserved.', true);
            }
          } else inspect();
        });
        await navigator.serviceWorker.ready;
        inspect();
      } catch (e) {
        console.warn('Offline setup:', e.message);
        toast('Offline setup did not finish. Online play and local saves still work.', true);
      }
    })();
  }
})().catch((error) => {
  console.error(error);
  const root = document.getElementById('app');
  if (root) {
    root.textContent = '';
    const box = document.createElement('div');
    box.className = 'boot';
    const h = document.createElement('h1');
    h.textContent = 'The cabinet could not open.';
    const p = document.createElement('p');
    p.textContent =
      'Your stored data has not been deliberately cleared. Reload the page or open the hosted app in a normal browser. Detail: ' +
      error.message;
    box.append(h, p);
    root.append(box);
  }
});
