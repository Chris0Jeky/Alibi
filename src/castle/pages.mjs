import W from './content.mjs';
import * as E from './engine.mjs';
import * as Art from './art.mjs';
import { roomObjects } from './objects-runtime.mjs';
import { escape, button, link } from './html.mjs';
import { theoryBoard } from './investigation-view.mjs';
import { evidenceBoard } from './evidence-view.mjs';
import { atmosphere, nearby, nextThread, listed, go } from './exploration.mjs';
import { practicePanel } from './practice.mjs';
export function createPages({
  state,
  view,
  selected,
  era,
  mapZoom: zoomStep,
  search,
  filter,
  practiceSnapshot,
  inspectablesVisible = true,
}) {
  const room = () => W.rooms.find((r) => r.id === selected) || W.rooms[0];
  const solvedLabel = (r) => (r.puzzle === 'reveal' ? 'Chapter I complete' : 'Question solved');
  const practice = (r) =>
    practiceSnapshot?.rooms?.[r.id] ? practicePanel(r, practiceSnapshot) : '';
  function roomCard(r) {
    const status = E.roomStatus(state, r),
      done = E.solved(state, r);
    return `<article class="card"><span class="eyebrow">${escape(r.wing)}</span><h3>${escape(r.name)}</h3><p>${escape(r.line)}</p><div class="tag">${!r.implemented ? 'Planned room' : done ? solvedLabel(r) : status.open ? 'Open' : status.reason}</div>${r.implemented ? button(status.open ? 'Enter room' : 'Inspect the door', 'visit', r.id) : ''}${view === 'directory' ? practice(r) : ''}</article>`;
  }
  function rail(r) {
    const status = E.roomStatus(state, r),
      completed = E.solved(state, r);
    // A locked room offers the rooms that open it, never an Enter action.
    let action = status.open
      ? button('Enter room', 'visit', r.id, 'class="primary"')
      : `<div class="row">${go(status.via)}</div>`;
    if (view === 'room' && status.open)
      action =
        r.puzzle === 'rest'
          ? button('Open the guest book', 'rest', '', 'class="primary"')
          : r.puzzle === 'reveal'
            ? button('Read the margin', 'resolution', '', 'class="primary"')
            : button(
                completed ? 'Revisit the puzzle' : 'Inspect the puzzle',
                'puzzle',
                r.puzzle,
                'class="primary"',
              );
    return `<aside class="rail" aria-label="Selected room"><span class="eyebrow">${escape(r.wing)}</span><h2>${escape(r.name)}</h2><p>${escape(state.preferences.story ? r.line : atmosphere(r.id).ambience)}</p><div class="status">${completed ? solvedLabel(r) : status.open ? 'The door is open' : 'Locked. ' + escape(status.reason)}</div>${action}<p class="method">${escape(atmosphere(r.id).method)}</p><details><summary>About this visit</summary><p class="small">Ten points per first completion. Hints are available on every board. Replaying does not add points.</p><p class="small">${state.preferences.story ? 'The story concerns the fictional 1911 flood. You can turn it off in Preferences.' : 'You are browsing with story introductions hidden.'}</p></details><div class="row">${button('Read the invitation', 'invitation')}${button('View prologue', 'film')}</div></aside>`;
  }
  function mapPage() {
    const visible = W.rooms.filter(
        (r) => r.implemented && (r.id !== 'west-stair' || E.has(state, 'inference')),
      ),
      zoom = zoomStep * 25;
    return `<section class="scene-heading"><span class="eyebrow">A house of unfinished questions · Chapter I</span><h1>Wrenmere Castle</h1><p>Step through a door. Handle a question. Follow what the house has kept.</p>${E.has(state, 'inference') ? '<p class="status chapter-mark">✓ Chapter I complete</p>' : ''}</section><section class="thread-guide"><span class="eyebrow">A thread to follow</span>${nextThread(state)}</section><div class="layout"><section class="scene" aria-label="Castle grounds"><div class="scene-controls"><div class="row">${button('Today', 'era', 'today', `aria-pressed="${era === 'today'}"`)}${button('1911 survey', 'era', '1911', `aria-pressed="${era === '1911'}"`)}</div><div class="row"><input id="map-zoom" type="range" min="4" max="7" value="${zoomStep}" aria-label="Map zoom"><output class="map-zoom-status" aria-live="polite">${zoom}%</output>${button('Reset', 'map-reset', '', zoomStep === 4 ? 'disabled' : '')}</div>${link('All rooms', 'directory')}</div><div class="map-scroll" tabindex="0" role="region" aria-label="Estate map ${zoom}%"><div class="map-stage" style="width:${zoom}%;min-width:${140 * zoomStep}px">${Art.estate(era, E.has(state, 'inference'))}${visible
      .map((r) => {
        const done = E.solved(state, r),
          open = E.roomStatus(state, r).open;
        return button(
          String(r.number).padStart(2, '0') + (done ? '✓' : ''),
          'select',
          r.id,
          `class="pin${done ? ' completed' : open ? '' : ' locked'}" style="left:${r.x}%;top:${r.y}%" aria-label="${escape(r.name)}, ${done ? 'solved' : open ? 'open' : 'locked, clue required'}" aria-pressed="${selected === r.id}"`,
        );
      })
      .join(
        '',
      )}</div></div><p class="map-help small">Choose a door. Pan or zoom.</p></section>${rail(room())}</div><section class="page"><h2>The doors of Wrenmere</h2><div class="directory">${visible.map(roomCard).join('')}</div><details><summary>Survey description</summary><p>${era === '1911' ? 'The fictional 1911 survey draws a footpath toward the orchard. Compare the shape of the path with the present-day grounds; the Map Room contains the measurements needed for the question.' : 'The present-day grounds show the castle, glasshouse, gardens and river. The numbered doors are a guide to your visit.'}${E.has(state, 'inference') ? ' A newly marked passage links the study to the unrecorded stair. Its existence makes another route possible; it does not identify who used it.' : ''}</p></details></section>`;
  }
  function roomPage() {
    const r = room();
    const mood = atmosphere(r.id);
    const objects = roomObjects(r.id);
    return `<section class="scene-heading"><span class="eyebrow">${escape(r.wing)}</span><h1>${escape(r.name)}</h1><p>${escape(mood.ambience)}</p></section><div class="layout"><section class="scene transition" aria-label="${escape(r.name)} interior"><input id="show-inspectables" class="inspectable-toggle" type="checkbox"${inspectablesVisible ? ' checked' : ''}><label class="inspectable-toggle-label" for="show-inspectables">Show inspectable objects</label><div class="room-stage">${Art.interior(r, era)}${button('◇', 'room-puzzle', r.puzzle, `class="hotspot" style="left:${mood.puzzle[0]}%;top:${mood.puzzle[1]}%" aria-label="${r.puzzle === 'rest' ? 'Open the guest book' : r.puzzle === 'reveal' ? 'Read the margin' : 'Inspect the room question'}"`)}${objects.map((object) => button('+', 'object', object.id, `class="hotspot observation" style="left:${mood.object[0]}%;top:${mood.object[1]}%" aria-label="Observe ${escape(object.n)}"`)).join('')}</div><div class="scene-controls">${link('Return to the grounds', 'map')}${button('Notebook', 'notebook')}</div></section>${rail(r)}</div><section class="castle-objects" aria-label="Room details"><p>On a closer look<small>Optional observations. No points or hidden timer.</small></p>${roomObjects(
      r.id,
    )
      .map((object) => button(escape(object.n), 'object', object.id))
      .join('')}</section>${practice(r)}${nearby(r, state)}`;
  }
  function museumPage() {
    return `<section class="page"><span class="eyebrow">The Quiet Wing · handle → notice → learn → use</span><h1>The Museum of Questions</h1><p>Try the objects at the tables. Then help prepare the labels for reopening. Three carefully reviewed labels open Mara’s exhibition drawer.</p><figure class="museum-scene">${Art.interior(W.rooms.find((r) => r.id === 'museum'))}<figcaption>Questions We Share · The tables are open. You may handle the objects.</figcaption></figure><div class="directory">${W.exhibits.map((x, i) => `<article class="card"><div class="exhibit-diagram" aria-hidden="true">${['N ⟷ I ⟷ E', '4 · 9 · 2', '◆ ◇ ◆ ◇'][i]}</div><span class="eyebrow">${escape(x.era)}</span><h2>${escape(x.title)}</h2><p>${escape(x.summary)}</p><p class="tag">${E.has(state, x.puzzle) ? 'Object explored' : escape(x.method)}${state.labels[x.id] ? ' · Label reviewed' : ''}</p><div class="stack">${button('Try the object', 'puzzle', x.puzzle)}${button('Read its history', 'exhibit', x.id)}${button(state.labels[x.id] ? 'Revisit the label' : 'Review the museum label', 'label', x.id, E.has(state, x.puzzle) ? '' : 'disabled')}</div></article>`).join('')}</div><section class="card curator-drawer"><span class="eyebrow">Questions We Share</span><h2>Mara’s exhibition drawer</h2><p>${Object.keys(state.labels).length} / 3 labels reviewed. Complete an object investigation, then check what its label can honestly claim.</p>${button('Open the exhibition drawer', 'curator-drawer', '', Object.keys(state.labels).length === 3 ? 'class="primary"' : 'disabled')}</section><p class="small" style="margin-top:25px">Bridges or Lo Shu also opens the Map Room. These historical examples teach ways of thinking; they are not evidence for events in fictional Wrenmere.</p>${nearby(
      W.rooms.find((r) => r.id === 'museum'),
      state,
    )}</section>`;
  }
  function notebook() {
    return `<section class="page"><h1>Castle notebook</h1><div class="row">${button('Export castle save', 'export')}${button('Review castle backup', 'import')}${button('Export recovery copy', 'recovery')}</div><input id="castle-import" type="file" accept="application/json,.json" hidden><p class="small">This export contains Wrenmere Chapter I only. Settings can export the castle alongside Cabinet, Club and Quiet Wing; challenge replays remain separate. Review imports before merging or replacing. Each restore keeps a recovery copy.</p><label for="notes">Your notes</label><textarea id="notes" maxlength="12000" placeholder="What have you established? What still needs checking?">${escape(state.notes)}</textarea><p class="small" id="notes-count">${state.notes.length} / 12,000 characters</p>${
      state.preferences.story
        ? evidenceBoard(E.evidence(state))
        : '<h2>Collected records</h2><p>Story records are hidden. Turn the story back on in Preferences to read them.</p>'
    }${theoryBoard(state)}</section>`;
  }
  // Chapter I rooms first; planned rooms stay searchable under a collapsed later-chapters group.
  function results() {
    const rooms = W.rooms.filter(
        (r) =>
          listed(state, r) &&
          (filter === 'all' || r.wing === filter) &&
          `${r.name} ${r.line}`.toLowerCase().includes(search.toLowerCase()),
      ),
      now = rooms.filter((r) => r.implemented),
      later = rooms.filter((r) => !r.implemented);
    return `<p class="small" id="results-count">${now.length} rooms to visit${later.length ? ` · ${later.length} planned` : ''}</p><div class="directory">${now.map(roomCard).join('')}</div>${later.length ? `<details class="later-rooms"${search || filter !== 'all' ? ' open' : ''}><summary>Later chapters · ${later.length} planned rooms</summary><div class="directory">${later.map(roomCard).join('')}</div></details>` : ''}`;
  }
  function directory() {
    return `<section class="page"><h1>Room directory</h1><p>Chapter I rooms come first; some open as you solve questions. Planned rooms for later chapters are gathered at the end and cannot be entered yet.</p><div class="filters"><label>Find a room<input id="search" type="search" value="${escape(search)}"></label><label>Wing<select id="filter"><option value="all">Every wing</option>${[...new Set(W.rooms.map((r) => r.wing))].map((w) => `<option ${filter === w ? 'selected' : ''}>${escape(w)}</option>`).join('')}</select></label></div><div id="room-results">${results()}</div></section>`;
  }
  return { roomCard, mapPage, roomPage, museumPage, notebook, directory, results };
}
