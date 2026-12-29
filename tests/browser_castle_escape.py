"""Experimental Castle escape rooms through real controls on the built origin (#467, #469, #470, #471)."""
import json
import os
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get('ALIBI_URL', 'http://127.0.0.1:8797/').split('#')[0]
OUT = ROOT / 'test-results/castle-escape'
VIEWPORTS = [(320, 740), (844, 390)]
ROOM = json.loads((ROOT / 'content/escape-rooms/tidekeeper-workshop.json').read_text())
OTHER = json.loads((ROOT / 'content/escape-rooms/counterweight-loft.json').read_text())
ESCAPE = '#/quiet/castle/case/escape'
SCOPE = f"{ROOM['id']}@{ROOM['revision']}"
ANSWERS = {a['id']: a.get('answer') for a in ROOM['actions']}
# The shortest winning path of the declared model, as object/action pairs.
PATH = [('locker', 'open-cabinet'), ('locker', 'take-handle'), ('lifting-gear', 'install-handle'),
        ('instrument', 'calibrate'), ('lifting-gear', 'notch-middle'), ('lifting-gear', 'route-lift'),
        ('service-gate', 'raise-gate')]


def read(page, key='chapter-one'):
    return page.evaluate('''async key => {
      const db = await new Promise((resolve,reject) => { const r=indexedDB.open('alibi-castle-v1',1); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error); });
      try { return await new Promise((resolve,reject) => { const tx=db.transaction('records'); const r=tx.objectStore('records').get(key); r.onsuccess=()=>resolve(r.result ?? null); tx.onerror=()=>reject(tx.error); }); }
      finally { db.close(); }
    }''', key)


def flush(page):
    return page.evaluate('() => AlibiCastle.flush().then(() => "ok", e => e.message)')


def import_data(page, data):
    page.locator('#castle-import').set_input_files({'name': 'castle.json', 'mimeType': 'application/json', 'buffer': json.dumps(data).encode()})


def exercise_recovery(page, context, main, room_url):
    complete = page.evaluate('() => AlibiCastle.exportBackup()')
    completed_room = complete['state']['escapeRooms'][ROOM['id']]
    stale = context.new_page()
    try:
        stale.goto(room_url)
        expect(stale.get_by_role('heading', name='Room complete')).to_be_visible()
        main.get_by_role('button', name='Restart room').click()
        page.locator('#castle-dialog').get_by_role('button', name='Restart room').click()
        assert flush(page) == 'ok'
        reset = read(page)
        stale.locator('[data-do="escape-undo"]').click()
        assert 'Another tab changed' in flush(stale)
        assert read(page) == reset
        recovered_stale = stale.evaluate('() => AlibiCastle.exportBackup()')
        assert recovered_stale['state']['escapeRooms'][ROOM['id']]['trail'] == completed_room['trail'][:-1]
    finally:
        stale.close()

    page.evaluate('location.hash = "#/quiet/castle/journal"')
    dialog = page.locator('#castle-dialog')
    import_data(page, complete)
    expect(dialog).to_contain_text('Escape room saves: 1')
    dialog.locator('.close').click()
    assert read(page) == reset

    import_data(page, complete)
    dialog.get_by_role('button', name='Merge discoveries').click()
    expect(dialog).to_contain_text('Escape room saves differ')
    dialog.locator('.close').click()
    assert read(page) == reset

    import_data(page, complete)
    dialog.get_by_role('button', name='Replace notebook').click()
    expect(dialog).to_contain_text('Replace this castle notebook?')
    page.evaluate('''() => {
      window.escapeOriginalValidation = AlibiValidateImport;
      window.AlibiValidateImport = async message => {
        if (message.type === 'castle-restore') await new Promise(resolve => { window.releaseEscapeRestore = resolve; });
        return window.escapeOriginalValidation(message);
      };
    }''')
    dialog.locator('[data-do="restore-confirm"]').click()
    page.wait_for_function('() => typeof window.releaseEscapeRestore === "function"')
    page.evaluate('(hash) => { location.hash = hash; }', room_url.split('#', 1)[1])
    expect(main.locator('h1')).to_have_text(ROOM['title'])
    main.get_by_role('button', name='Restart room').click()
    expect(page.locator('#castle-live')).to_have_text('Wait for the Castle notebook restore to finish.')
    assert read(page) == reset
    page.evaluate('window.releaseEscapeRestore()')
    expect(main.get_by_role('heading', name='Room complete')).to_be_visible()
    page.evaluate('() => { window.AlibiValidateImport = window.escapeOriginalValidation; }')
    restored = read(page)
    assert restored['state']['escapeRooms'][ROOM['id']] == completed_room
    assert read(page, 'pre-restore-chapter-one')['state'] == reset['state']

    page.evaluate('location.hash = "#/quiet/castle/journal"')
    bad = json.loads(json.dumps(complete))
    bad['state']['escapeRooms'][ROOM['id']]['revision'] += 1
    import_data(page, bad)
    expect(dialog).to_contain_text('Unknown or invalid escape room progress')
    assert read(page) == restored
    dialog.locator('.close').click()

    # Emulate an unknown room revision already stored by a newer build.
    future = {**restored, 'state': bad['state']}
    page.evaluate('''async value => {
      const db = await new Promise(resolve => { const r=indexedDB.open('alibi-castle-v1',1); r.onsuccess=()=>resolve(r.result); });
      try { await new Promise((resolve, reject) => {
        const tx = db.transaction('records','readwrite'); tx.oncomplete=resolve; tx.onabort=reject;
        tx.objectStore('records').put(value,'chapter-one');
      }); } finally { db.close(); }
    }''', future)
    page.reload()
    page.wait_for_function('() => globalThis.AlibiCastle?.diagnostics().mode === "protected"')
    assert read(page) == future
    assert page.evaluate('() => AlibiCastle.exportBackup()')['preservedRecord'] == future


def focused(page):
    return page.locator('#quiet-host').evaluate(
        'host=>{const e=host.shadowRoot.activeElement;return e?[e.dataset.do||e.tagName,e.dataset.value||""]:null}')


def focused_field(page):
    return page.locator('#quiet-host').evaluate('''host => {
      const root = host.shadowRoot, dialog = root.querySelector('dialog'), active = root.activeElement;
      return {tag: active?.tagName || '', inDialog: !!dialog?.open && dialog.contains(active),
              answer: active?.dataset?.escapeAnswer || '', value: active?.value ?? null,
              start: active?.selectionStart ?? null, end: active?.selectionEnd ?? null};
    }''')


def handle(obj, action):
    return f'{SCOPE}/{obj}/{action}'


def act(page, scope, obj, action, use_enter=False):
    value = handle(obj, action)
    answer = ANSWERS[action]
    if answer is not None:
        field = scope.locator(f'[data-escape-answer="{value}"]')
        field.fill(answer)
        if use_enter:
            field.press('Enter')
            return
    scope.locator(f'[data-do="escape-act"][data-value="{value}"]').click()


def sizes(page, width):
    """Every control on the escape page and open dialog: accessible name and a 44px target."""
    bad = page.locator('#quiet-host').evaluate('''host => {
      const r = host.shadowRoot, dialog = r.querySelector('dialog');
      const scope = [...r.querySelectorAll('#castle-main button,#castle-main a,#castle-main input')];
      if (dialog.open) scope.push(...dialog.querySelectorAll('button,a,input,summary'));
      return scope.filter(el => {
        const box = el.getBoundingClientRect();
        const name = (el.getAttribute('aria-label') || el.textContent || el.closest('label')?.textContent || '').trim();
        return box.width < 44 || box.height < 44 || !name;
      }).map(el => el.outerHTML.slice(0, 120));
    }''')
    assert not bad, f'{width}: controls below 44px or unnamed: {bad}'
    enlarged_text(page, width)


def enlarged_text(page, width):
    """Simulate double text size in the current room and inspector without resizing the viewport."""
    spills = page.locator('#quiet-host').evaluate('''host => {
      const roots = [...host.shadowRoot.querySelectorAll('.escape-player, dialog[open]')];
      const nodes = roots.flatMap(root => [root, ...root.querySelectorAll('*')]);
      const title = host.shadowRoot.querySelector('.escape-player h1');
      const expected = 2 * parseFloat(getComputedStyle(title).fontSize);
      const sizes = nodes.map(el => [el, el.style.fontSize, parseFloat(getComputedStyle(el).fontSize)]);
      try {
        for (const [el, , px] of sizes) el.style.fontSize = (2 * px) + 'px';
        if (Math.abs(parseFloat(getComputedStyle(title).fontSize) - expected) > 0.1)
          throw new Error('Room title did not reach double text size');
        return nodes.filter(el => el.matches('.escape-player, dialog, .card, h1, h2, h3, button, li, summary')
          && el.scrollWidth > el.clientWidth + 1)
          .map(el => [el.tagName, el.textContent.trim().slice(0, 40), el.scrollWidth - el.clientWidth]);
      } finally {
        for (const [el, original] of sizes) el.style.fontSize = original;
      }
    }''')
    assert not spills, f'{width}: doubled text overflows by CSS pixels: {spills}'


def worked_solution(page, room, obj):
    """Revealing every step requires a second choice and never writes to the notebook."""
    dialog = page.locator('#castle-dialog')
    solution = room['solution']['storyOn']
    summary = dialog.locator('summary', has_text='Worked solution for this room')
    expect(summary).to_be_visible()
    reveal = dialog.get_by_role('button', name='Reveal all steps')
    expect(reveal).to_be_hidden()
    assert solution not in dialog.text_content()
    assert flush(page) == 'ok'
    saved = read(page)
    summary.press('Enter')
    expect(dialog).to_contain_text('including later clues')
    # Check every inspector control with the disclosure open, including the reveal button.
    sizes(page, page.viewport_size['width'])
    assert solution not in dialog.text_content()
    page.keyboard.press('Tab')
    expect(reveal).to_be_focused()
    page.keyboard.press('Enter')
    expect(dialog.get_by_text(solution, exact=True)).to_be_visible()
    sizes(page, page.viewport_size['width'])
    expect(page.locator('#castle-live')).not_to_contain_text(solution)
    dialog.get_by_role('button', name=f'Back to {obj}', exact=True).press('Enter')
    expect(dialog.get_by_role('heading', name=obj, exact=True)).to_be_visible()
    assert solution not in dialog.text_content()
    expect(reveal).to_be_hidden()
    assert flush(page) == 'ok'
    assert read(page) == saved


def other_room_paths():
    """Use the same bounded authoring model as the standalone anthology."""
    rooms = []
    for source in sorted((ROOT / 'content/escape-rooms').glob('*.json')):
        room = json.loads(source.read_text(encoding='utf-8'))
        if room['id'] == ROOM['id']:
            continue
        result = subprocess.run(
            ['node', 'tools/escape-authoring.cjs', str(source)], cwd=ROOT,
            capture_output=True, encoding='utf-8', check=True, timeout=10,
        )
        trace = json.loads(result.stdout)['model']['solution']
        assert trace, room['id']
        actions = {action['id']: action for action in room['actions']}
        rooms.append((room, [actions[action_id] for action_id in trace]))
    assert len(rooms) == 5
    return rooms


def complete_other_rooms(browser, errors, record):
    rooms = other_room_paths()
    for width, height in VIEWPORTS:
        # Keep completion coverage independent of the Tidekeeper notebook fixtures.
        # Use the existing portrait pass for touch and high contrast. Landscape keeps mouse input.
        touch = width == 320
        context = browser.new_context(
            viewport={'width': width, 'height': height}, has_touch=touch,
            forced_colors='active' if touch else 'none',
            reduced_motion='reduce' if touch else 'no-preference',
        )
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        try:
            page.goto(BASE + ESCAPE)
            main = page.locator('#castle-main')
            room_list = main.locator('.escape-rooms')
            expect(room_list.get_by_role('link')).to_have_count(len(rooms) + 1)
            for room, actions in rooms:
                title = room['title']
                room_list.get_by_role('link', name=title, exact=True).click()
                expect(main.get_by_role('heading', name=title, exact=True)).to_be_visible()
                complete = main.get_by_role('heading', name='Room complete', exact=True)
                expect(complete).to_have_count(0)
                objects = {obj['id']: obj['title'] for obj in room['objects']}
                if touch:
                    obj = objects[actions[0]['object']]
                    main.get_by_role('button', name=obj, exact=True).tap()
                    worked_solution(page, room, obj)
                    page.keyboard.press('Escape')
                    expect(main.get_by_role('button', name=obj, exact=True)).to_be_focused()
                else:
                    enlarged_text(page, width)
                if not touch and room['id'] == 'printmaker-cabinet':
                    # On a short screen this action and its method start below the fold.
                    main.get_by_role('button', name=objects['press'], exact=True).click()
                    dialog = page.locator('#castle-dialog')
                    for stage in range(1, 4):
                        dialog.get_by_role('button', name=f'Hint {stage} of 3 for Pull a proof').press('Enter')
                    back = dialog.get_by_role('button', name='Back to action for Pull a proof')
                    expect(back).to_be_focused()
                    expect(back).to_be_in_viewport()
                    expect(dialog.get_by_text('Method:', exact=False)).to_be_in_viewport()
                    expect(dialog.get_by_role('button', name='Hint 1 of 3 for Ink the roller')).to_be_visible()
                    back.press('Enter')
                    expect(dialog.get_by_role('button', name='Pull a proof', exact=True)).to_be_focused()
                    page.keyboard.press('Escape')
                    record(width, 'press hints follow the chosen action and keep its method in view')
                for step, action in enumerate(actions):
                    controls = main.get_by_role(
                        'list', name=f"Actions for {objects[action['object']]}", exact=True,
                    )
                    label = action['label']
                    if action['input']:
                        controls.get_by_role('textbox', name=label, exact=True).fill(action['answer'])
                        label = f'Try answer: {label}'
                    button = controls.get_by_role('button', name=label, exact=True)
                    if touch:
                        button.tap()
                    else:
                        button.click()
                    if step < len(actions) - 1:
                        expect(page.locator('#castle-live')).to_have_text('Done.')
                expect(complete).to_be_visible()
                expect(main.get_by_text(room['ending']['storyOn'], exact=True)).to_be_visible()
                expect(main.locator('[data-do="escape-act"]')).to_have_count(0)
                method = 'touch with forced colors and reduced motion' if touch else 'mouse'
                record(width, f'{title} completed through Castle controls ({len(actions)} actions, {method})')
                main.get_by_role('link', name='All escape rooms', exact=True).click()
        finally:
            context.close()


def run():
    OUT.mkdir(parents=True, exist_ok=True)
    report = {'passed': False, 'base': BASE, 'checks': [], 'errors': []}

    def record(width, message):
        report['checks'].append(f'{width}: {message}')
        print('PASS', report['checks'][-1], flush=True)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for width, height in VIEWPORTS:
                context = browser.new_context(viewport={'width': width, 'height': height})
                page = context.new_page()
                page.on('pageerror', lambda error: report['errors'].append(str(error)))
                page.goto(BASE + '#/quiet/castle/journal')
                expect(page.locator('#notes')).to_be_visible()
                page.locator('#notes').fill('Fictional pre-escape note.')
                assert flush(page) == 'ok'
                original = read(page)

                if width == 320:
                    page.evaluate('''() => {
                      window.escapeCacheAdd = Cache.prototype.add;
                      Cache.prototype.add = function (request) {
                        if (request.url.includes('/assets/escape/')) return Promise.reject(Error('test interrupted delivery'));
                        return window.escapeCacheAdd.call(this, request);
                      };
                    }''')
                page.get_by_role('link', name='Experimental escape rooms').click()
                main = page.locator('#castle-main')
                expect(main.locator('h1')).to_have_text('Escape rooms')
                expect(main).to_contain_text('Escape progress is included in Castle notebook exports')
                expect(main).to_contain_text('Untimed')
                expect(page.locator('header nav a[aria-current="page"]')).to_have_text('Experimental escape rooms')
                sizes(page, width)
                record(width, 'experimental entry opens the six-room list and identifies the notebook export')
                if width == 320:
                    expect(main.locator('[data-escape-offline]')).to_have_text('Offline copy unavailable.')
                    assert read(page) == original
                    page.evaluate('() => { Cache.prototype.add = window.escapeCacheAdd; }')
                    record(width, 'interrupted optional cache leaves the notebook untouched and retries on entry')

                main.get_by_role('link', name=ROOM['title']).click()
                expect(main.locator('h1')).to_have_text(ROOM['title'])
                expect(main.locator('.escape-inventory')).to_have_text('Nothing in hand.')
                sizes(page, width)

                # Inspector path: a wrong answer is a no-op that keeps the draft; help is opt-in.
                dialog = page.locator('#castle-dialog')
                # A rejected action without an answer field keeps focus on its own control.
                main.locator('[data-do="escape-object"][data-value="service-gate"]').click()
                expect(dialog).to_be_visible()
                gate = dialog.locator(f'[data-do="escape-act"][data-value="{handle("service-gate", "raise-gate")}"]')
                gate.click()
                expect(dialog).to_contain_text('The mechanism did not engage. Room unchanged; inspect the current setup.')
                assert focused(page) == ['escape-act', handle('service-gate', 'raise-gate')], focused(page)
                dialog.locator('.close').click()
                expect(dialog).to_be_hidden()
                assert focused(page) == ['escape-object', 'service-gate'], focused(page)
                main.locator('[data-do="escape-object"][data-value="locker"]').click()
                expect(dialog).to_be_visible()
                answer_handle = handle('locker', 'open-cabinet')
                field = dialog.locator(f'[data-escape-answer="{answer_handle}"]')
                field.fill('1111')
                field.evaluate('el => el.setSelectionRange(1, 3)')
                dialog.locator(f'[data-do="escape-act"][data-value="{answer_handle}"]').click()
                expect(dialog).to_contain_text('That answer does not fit. Room unchanged; your draft is kept.')
                expect(field).to_have_value('1111')
                expect(main.locator(f'[data-escape-answer="{answer_handle}"]')).to_have_value('1111')
                expect(main.locator('[data-escape-status]')).to_contain_text('That answer does not fit')
                expect(main.locator('[data-do="escape-undo"]')).to_be_disabled()
                assert focused_field(page) == {
                    'tag': 'INPUT', 'inDialog': True, 'answer': answer_handle, 'value': '1111',
                    'start': 1, 'end': 3,
                }, focused_field(page)
                # Enter commits IME composition rather than submitting the escape answer.
                composing = field.evaluate('''el => {
                  const event = new KeyboardEvent('keydown', {
                    key: 'Enter', bubbles: true, cancelable: true, isComposing: true,
                  });
                  el.dispatchEvent(event);
                  return event.defaultPrevented;
                }''')
                assert composing is False
                expect(field).to_have_value('1111')
                expect(main.locator('[data-do="escape-undo"]')).to_be_disabled()
                # An unchanged inspector redraw keeps the field node, draft and selection.
                field.evaluate('el => { el.dataset.kept = "yes"; el.setSelectionRange(2, 4); }')
                dialog.locator(f'[data-do="escape-act"][data-value="{answer_handle}"]').click()
                expect(dialog).to_contain_text('That answer does not fit. Room unchanged; your draft is kept.')
                assert field.evaluate('el => el.dataset.kept') == 'yes'
                assert focused_field(page) == {
                    'tag': 'INPUT', 'inDialog': True, 'answer': answer_handle, 'value': '1111',
                    'start': 2, 'end': 4,
                }, focused_field(page)
                dialog.get_by_role('button', name='Hint 1 of 3').click()
                expect(dialog).to_contain_text('Orientation:')
                expect(dialog.get_by_role('button', name='Hint 2 of 3')).to_be_visible()
                page.screenshot(path=str(OUT / f'inspector-{width}.png'))
                assert flush(page) == 'ok'
                room_url = page.url
                page.reload()
                expect(main.locator('h1')).to_have_text(ROOM['title'])
                main.locator('[data-do="escape-object"][data-value="locker"]').click()
                expect(field).to_have_value('1111')
                expect(dialog.get_by_role('button', name='Hint 2 of 3')).to_be_visible()
                record(width, 'wrong answer leaves gameplay unchanged; draft and opt-in hint survive reload')

                for stage in (2, 3):
                    dialog.get_by_role('button', name=f'Hint {stage} of 3 for Enter the four rack marks').press('Enter')
                back = dialog.get_by_role('button', name='Back to action for Enter the four rack marks')
                expect(back).to_be_focused()
                expect(back).to_be_in_viewport()
                expect(dialog.get_by_text('Method:', exact=False)).to_be_in_viewport()
                back.press('Enter')
                expect(field).to_be_focused()
                worked_solution(page, ROOM, 'Handle cabinet')
                expect(back).to_be_visible()
                expect(field).to_have_value('1111')
                expect(main.locator('[data-do="escape-undo"]')).to_be_disabled()
                record(width, 'keyboard hints stay in reach and the opt-in solution keeps the draft and history')

                # Enter submits from the keyboard; the inspector and list redraw together.
                act(page, dialog, 'locker', 'open-cabinet', use_enter=True)
                expect(dialog.locator(f'[data-do="escape-act"][data-value="{handle("locker", "take-handle")}"]')).to_be_visible()
                act(page, dialog, 'locker', 'take-handle')
                expect(dialog.locator('.escape-inventory')).to_have_text('In hand: handle')
                expect(main.locator('.escape-inventory')).to_have_text('In hand: handle')
                assert dialog.locator(f'[data-value="{handle("locker", "take-handle")}"]').count() == 0
                record(width, 'item moves cabinet to hand once; the pickup control disappears')

                dialog.locator('.close').click()
                expect(dialog).to_be_hidden()
                assert focused(page) == ['escape-object', 'locker'], focused(page)
                record(width, 'closing the inspector returns focus to its object')

                if width == 320:
                    assert flush(page) == 'ok'
                    expect(main.locator('[data-escape-offline]')).to_have_text('Available offline.')
                    page.wait_for_function('navigator.serviceWorker.controller !== null')
                    context.set_offline(True)
                    try:
                        page.reload()
                        expect(main.locator('.escape-inventory')).to_have_text('In hand: handle')
                        expect(main.locator('[data-do="escape-undo"]')).to_be_enabled()
                    finally:
                        context.set_offline(False)
                    record(width, 'warm offline reload restores inventory and Undo from IndexedDB')

                # A control left from before a route change is refused without changing the room.
                stale = main.locator(f'[data-do="escape-act"][data-value="{handle("lifting-gear", "install-handle")}"]')
                old_route = stale.get_attribute('data-escape-route')
                page.evaluate('([a,b]) => { location.hash = a; location.hash = b; location.hash = a; }',
                              [f"{ESCAPE}/{ROOM['id']}", f"{ESCAPE}/{OTHER['id']}"])
                expect(main.locator('h1')).to_have_text(ROOM['title'])
                expect(main.locator('.escape-inventory')).to_have_text('In hand: handle')
                fresh = main.locator(f'[data-do="escape-act"][data-value="{handle("lifting-gear", "install-handle")}"]')
                expect(fresh).not_to_have_attribute('data-escape-route', old_route)
                fresh.evaluate('(el, route) => { el.dataset.escapeRoute = route; el.click(); }', old_route)
                expect(page.locator('#castle-live')).to_have_text('That is not available here now. Room unchanged.')
                expect(main.locator('.escape-inventory')).to_have_text('In hand: handle')
                main.get_by_role('link', name='All escape rooms').click()
                main.get_by_role('link', name=OTHER['title']).click()
                expect(main.locator('h1')).to_have_text(OTHER['title'])
                expect(main.locator('.escape-inventory')).to_have_text('Nothing in hand.')
                page.go_back()
                page.go_back()
                expect(main.locator('h1')).to_have_text(ROOM['title'])
                expect(main.locator('.escape-inventory')).to_have_text('In hand: handle')
                record(width, 'A/B/A navigation keeps each room and refuses the earlier visit\'s control')

                # Undo restores the exact previous step; then finish through list controls only.
                main.locator('[data-do="escape-undo"]').click()
                expect(main.locator('.escape-inventory')).to_have_text('Nothing in hand.')
                act(page, main, 'locker', 'take-handle')
                for obj, action in PATH[2:]:
                    act(page, main, obj, action)
                expect(main.get_by_role('heading', name='Room complete')).to_be_visible()
                expect(page.locator('#castle-live')).to_have_text('Room complete.')
                assert main.locator('[data-do="escape-act"]').count() == 0
                sizes(page, width)
                page.screenshot(path=str(OUT / f'complete-{width}.png'), full_page=True)
                record(width, f"{ROOM['title']} completed through real list and inspector controls")

                assert flush(page) == 'ok'
                persisted = read(page)
                retained = {k: v for k, v in persisted['state'].items() if k not in ('escapeRooms', 'revision')}
                assert retained == {k: v for k, v in original['state'].items() if k != 'revision'}
                page.reload()
                expect(page.locator('#castle-main h1')).to_have_text(ROOM['title'])
                expect(main.get_by_role('heading', name='Room complete')).to_be_visible()
                assert read(page) == persisted
                record(width, 'completion survives reload without another write; Chapter I progress is identical')
                if width == 320:
                    exercise_recovery(page, context, main, room_url)
                    record(width, 'stale write, cancelled review, merge conflict, pending-restore navigation, recovery and future-save protection')
                assert not report['errors'], report['errors']
                context.close()
            complete_other_rooms(browser, report['errors'], record)
            assert not report['errors'], report['errors']
            browser.close()
        report['passed'] = True
    finally:
        (OUT / 'acceptance.json').write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    run()
