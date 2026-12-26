"""Actual Eclipse Lab controls, using an isolated loopback server and Chromium."""
import json
import os
import pathlib
import socket
import subprocess
import time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
CHROMIUM = os.environ.get('CHROMIUM_PATH')
PUZZLES = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', "import {PUZZLES} from './src/eclipse-lab/puzzles.mjs';console.log(JSON.stringify(PUZZLES))"], cwd=ROOT))

def verify_dirty_drafts(browser, url, width, out):
    """A draft on an earlier experiment remains discoverable and actionable."""
    with browser.new_context(viewport={'width': width, 'height': 900}, accept_downloads=True) as context:
        page = context.new_page()
        errors, alerts, downloads = [], [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: (alerts.append(dialog.message), dialog.accept()))
        page.on('download', lambda download: downloads.append(download.suggested_filename))
        page.goto(url + '#/quiet/eclipse', wait_until='domcontentloaded')
        page.get_by_role('heading', name='Eclipse Lab', exact=True).wait_for(timeout=30000)
        assert page.locator('.draft-notice').count() == 0

        page.locator('a[href="#/quiet/eclipse/constellation-02"]').click()
        page.get_by_role('heading', name='Constellation 2', exact=True).wait_for()
        page.locator('[data-feedback]').fill('A draft on Constellation 2')
        page.get_by_role('link', name='← All experiments').click()
        notice = page.locator('.lobby .draft-notice')
        notice.get_by_role('link', name='Constellation 2', exact=True).wait_for(timeout=3000)
        assert not notice.get_by_text('A draft on Constellation 2').count()

        # Navigate to another experiment using the normal picker. The earlier
        # draft remains discoverable in the notebook/export area.
        page.locator('.level-list a[href="#/quiet/eclipse/mirror-02"]').click()
        page.get_by_role('heading', name='Mirror 2', exact=True).wait_for()
        option = page.locator('.backup .draft-notice')
        assert option.get_by_role('link', name='Constellation 2', exact=True).is_visible()
        page.locator('[data-feedback]').fill('A separate Mirror draft')
        assert option.get_by_role('link', name='Mirror 2', exact=True).is_visible()
        page.get_by_role('button', name='Export lab backup', exact=True).click()
        option.get_by_role('link', name='Mirror 2', exact=True).wait_for()
        assert len(alerts) == 1 and 'Constellation 2' in alerts[0] and 'Mirror 2' in alerts[0]
        assert not downloads
        reason = page.evaluate("""async () => {
            try { await AlibiEclipse.flush(); return null; } catch (error) { return error.message; }
        }""")
        assert 'Constellation 2' in reason and 'Mirror 2' in reason

        # Both links survive moving to the lobby; keyboard activation returns
        # to the precise draft, which is not silently sent or discarded.
        page.get_by_role('link', name='← All experiments').click()
        notice.get_by_role('link', name='Mirror 2', exact=True).wait_for()
        assert notice.get_by_role('link').count() == 2
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=str(out / f'feedback-drafts-{width}.png'), full_page=True)
        notice.get_by_role('link', name='Constellation 2', exact=True).focus()
        page.keyboard.press('Enter')
        page.get_by_role('heading', name='Constellation 2', exact=True).wait_for()
        assert page.locator('[data-feedback]').input_value() == 'A draft on Constellation 2'
        page.get_by_role('button', name='Save feedback', exact=True).click()
        page.get_by_text('Feedback saved locally.', exact=True).wait_for()
        assert not option.get_by_role('link', name='Constellation 2', exact=True).count()
        option.get_by_role('link', name='Mirror 2', exact=True).click()
        page.get_by_role('heading', name='Mirror 2', exact=True).wait_for()
        assert page.locator('[data-feedback]').input_value() == 'A separate Mirror draft'
        page.get_by_role('button', name='Discard draft', exact=True).click()
        page.get_by_text('Feedback draft discarded.', exact=True).wait_for()
        assert page.locator('.draft-notice').count() == 0
        assert page.evaluate('async () => { await AlibiEclipse.flush(); return true; }')
        with page.expect_download() as receipt:
            page.get_by_role('button', name='Export lab backup', exact=True).click()
        backup = json.loads(pathlib.Path(receipt.value.path()).read_text(encoding='utf-8'))
        runs = backup['save']['runs']
        assert runs['constellation-02@1']['feedback'] == 'A draft on Constellation 2'
        assert all(run['feedback'] != 'A separate Mirror draft' for run in runs.values())
        assert not errors, errors


def run():
    server = None
    url = os.environ.get('ALIBI_URL')
    if not url:
        sock = socket.socket(); sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]; sock.close()
        server = subprocess.Popen(['node', 'tools/serve.cjs'], cwd=ROOT, env={**os.environ, 'PORT': str(port)}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        url = f'http://127.0.0.1:{port}/'
        for _ in range(100):
            try:
                with socket.create_connection(('127.0.0.1', port), timeout=.1): break
            except OSError: time.sleep(.05)
        else: raise RuntimeError('server did not start')
    out = ROOT / 'test-results' / 'eclipse-lab'; out.mkdir(parents=True, exist_ok=True)
    def worker_preview(page, backup):
        with page.expect_event('worker') as launched:
            page.locator('[data-file]').set_input_files({
                'name': 'backup.json',
                'mimeType': 'application/json',
                'buffer': json.dumps(backup).encode(),
            })
        assert launched.value.url.startswith('blob:')
        page.get_by_role('button', name='Confirm restore', exact=True).wait_for()

    def cancel_worker_preview(page, backup):
        worker_preview(page, backup)
        page.get_by_role('button', name='Cancel', exact=True).click()
        assert page.get_by_role('button', name='Confirm restore', exact=True).count() == 0

    def confirm_worker_restore(page, backup):
        worker_preview(page, backup)
        with page.expect_event('worker') as preparation:
            page.get_by_role('button', name='Confirm restore', exact=True).click()
        assert preparation.value.url.startswith('blob:')
        page.get_by_text('Restoring backup…', exact=True).wait_for(state='hidden')
        assert page.get_by_role('button', name='Confirm restore', exact=True).count() == 0

    def restore_delivery(page, backup):
        def download(name):
            with page.expect_download() as receipt:
                page.get_by_role('button', name=name, exact=True).click()
            return json.loads(pathlib.Path(receipt.value.path()).read_text(encoding='utf-8'))

        before = download('Export lab backup')['save']
        imported = json.loads(json.dumps(backup))
        next(iter(imported['save']['runs'].values()))['feedback'] = 'Imported in this delivery test'
        confirm_worker_restore(page, imported)
        page.reload()
        actual = download('Export lab backup')['save']
        assert actual == {**imported['save'], 'revision': before['revision'] + 1}
        recovery = download('Download recovery copy')
        assert recovery['save'] == before
        confirm_worker_restore(page, recovery)
        assert download('Export lab backup')['save'] == {**before, 'revision': actual['revision'] + 1}

    try:
      with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROMIUM, headless=True, args=['--no-sandbox'])
        for width in (320, 1280):
          verify_dirty_drafts(browser, url, width, out)
        for width in (320, 390, 1280):
          context = browser.new_context(viewport={'width': width, 'height': 900}, accept_downloads=True)
          page = context.new_page(); errors=[]; page.on('pageerror', lambda e: errors.append(str(e)))
          page.goto(url + '#/quiet/eclipse', wait_until='domcontentloaded')
          page.get_by_role('heading', name='Eclipse Lab', exact=True).wait_for(timeout=30000)
          assert page.locator('.card').count() == 5
          assert page.evaluate("AlibiActivities.diagnostics().kind === 'eclipse'")
          page.locator('.skip-link').focus(); page.keyboard.press('Enter')
          assert page.evaluate("document.activeElement.shadowRoot?.activeElement?.matches('main')"), 'lobby skip link reaches its content'
          assert page.evaluate("""() => { const s = getComputedStyle(document.activeElement.shadowRoot.activeElement); return s.outlineStyle === 'solid' && s.outlineWidth === '3px'; }"""), 'lobby main shows its focus'
          assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'overflow {width}'
          page.screenshot(path=str(out / f'lobby-{width}.png'), full_page=True)
          mirror_card = page.locator('.card').filter(has=page.get_by_role('heading', name='Mirror Ledger', exact=True))
          assert mirror_card.get_by_text('Provisional tiers based on the Lab’s hint path.', exact=True).is_visible()
          local = mirror_card.get_by_role('group', name='Local clues', exact=True)
          whole_pair = mirror_card.get_by_role('group', name='Whole-pair deductions', exact=True)
          assert local.is_visible() and whole_pair.is_visible()
          assert local.get_by_role('link').evaluate_all('(links) => links.map(link => link.hash)') == [
              f'#/quiet/eclipse/mirror-{i:02d}' for i in (1, 2, 3, 6, 7, 8)
          ]
          assert whole_pair.get_by_role('link').evaluate_all('(links) => links.map(link => link.hash)') == [
              '#/quiet/eclipse/mirror-04', '#/quiet/eclipse/mirror-05'
          ]
          whole_pair.get_by_role('link', name='Mirror 4, two boards, 4 by 4', exact=True).focus()
          page.keyboard.press('Enter')
          page.get_by_role('heading', name='Mirror 4', exact=True).wait_for()
          page.evaluate("location.hash = '#/quiet/eclipse'")
          mirror_card.get_by_role('group', name='Whole-pair deductions', exact=True).wait_for()
          for mode in ('constellation', 'eclipse', 'harbour', 'switchback', 'mirror'):
            p = next(p for p in PUZZLES if p['mode'] == mode and p['level'] == 1)
            page.evaluate("id => location.hash = '#/quiet/eclipse/' + id", p['id'])
            page.get_by_role('heading', name=p['title'], exact=True).wait_for()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'board overflow {width} {mode}'
            if mode == 'mirror':
              assert page.locator('.board').count() == 2
              assert page.locator('.cell').count() == 32
              assert min(page.locator('.cell').evaluate_all('(els) => els.map(e => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))')) >= 44
              a, b = page.locator('.board').evaluate_all('(els) => els.map(e => ({x: e.getBoundingClientRect().x, y: e.getBoundingClientRect().y}))')
              assert (a['y'] == b['y'] and a['x'] < b['x']) if width >= 600 else (a['x'] == b['x'] and a['y'] < b['y'])
              for j, link in enumerate(p['links']):
                for endpoint in (link['a'], link['b']):
                  cell = page.locator(f'[data-cell="{endpoint}"]')
                  assert f'link {j + 1} {link["relation"]}' in cell.get_attribute('aria-label')
                  assert str(j + 1) in cell.locator('.link-numbers').inner_text()
                page.get_by_role('button', name=f'Link {j + 1}:').click()
                assert page.locator('.cell.highlight').count() == 2
                assert all('highlight' in page.locator(f'[data-cell="{i}"]').get_attribute('class') for i in (link['a'], link['b']))
              page.locator('[data-cell="0"]').focus(); page.keyboard.press('b')
              assert page.locator('[data-cell="16"]').evaluate('(e) => e === e.getRootNode().activeElement')
              page.keyboard.press('ArrowUp')
              assert page.locator('[data-cell="16"]').evaluate('(e) => e === e.getRootNode().activeElement')
              page.keyboard.press('ArrowDown')
              assert page.locator('[data-cell="20"]').evaluate('(e) => e === e.getRootNode().activeElement')
              page.get_by_role('button', name='Hint', exact=True).click()
              assert 'Try ' in page.locator('.message').inner_text()
            if mode == 'constellation':
              page.locator('.skip-link').focus(); page.keyboard.press('Enter')
              assert page.locator('[data-cell="0"]').evaluate('(e) => e === e.getRootNode().activeElement'), 'skip link enters optional puzzle'
              assert min(page.locator('.rating label').evaluate_all('(els) => els.map(e => e.getBoundingClientRect().width)')) >= 44
              brush = page.locator('[data-brush="0"]'); brush.focus(); page.keyboard.press('Enter')
              assert page.locator('[data-brush="0"]').evaluate('(e) => e === e.getRootNode().activeElement')
              page.keyboard.press('Tab'); assert page.locator('[data-brush="-1"]').evaluate('(e) => e === e.getRootNode().activeElement')
              clue = page.locator('[data-clue="0"]'); clue.focus(); page.keyboard.press('Enter')
              assert page.locator('[data-clue="0"]').evaluate('(e) => e === e.getRootNode().activeElement')
              hint_button = page.get_by_role('button',name='Hint',exact=True); hint_button.focus(); page.keyboard.press('Enter')
              assert page.get_by_role('button',name='Hint',exact=True).evaluate('(e) => e === e.getRootNode().activeElement')
              page.locator('[data-cell="2"]').focus()
              page.locator('.skip-link').focus(); page.keyboard.press('Enter')
              assert page.locator('[data-cell="2"]').evaluate('(e) => e === e.getRootNode().activeElement'), 'skip link returns to the selected cell'
              page.get_by_role('button', name='Preview linked group').click()
              assert page.locator('.cell.highlight').count() == 2
              page.get_by_role('button', name='Fill linked group').click()
              page.get_by_text('Linked group filled as one move.', exact=True).wait_for()
              assert all('Empty' not in page.locator(f'[data-cell="{i}"]').get_attribute('aria-label') for i in (2,3))
              page.get_by_role('button', name='Undo', exact=True).click()
              page.get_by_text('Move undone.', exact=True).wait_for()
              assert page.locator('[data-cell="2"]').evaluate('(e) => e === e.getRootNode().activeElement'), 'last Undo retains keyboard focus on the selected cell'
              assert all('Empty' in page.locator(f'[data-cell="{i}"]').get_attribute('aria-label') for i in (2,3))
            for i, given in enumerate(p['givens']):
              if given != -1: continue
              page.locator(f'[data-brush="{p["solution"][i]}"]').click()
              cell=page.locator(f'[data-cell="{i}"]'); cell.click()
              page.locator(f'[data-cell="{i}"][aria-label*="{"Sun" if p["solution"][i] else "Moon"}"]').wait_for()
            page.get_by_role('button',name='Check',exact=True).click()
            assert 'Solved!' in page.locator('.message').inner_text(), mode
            if mode == 'mirror':
              page.get_by_role('button', name='Undo', exact=True).click()
              page.get_by_text('Move undone.', exact=True).wait_for()
              page.get_by_role('button', name='Redo', exact=True).click()
              page.get_by_text('Move restored.', exact=True).wait_for()
              page.reload(); page.get_by_role('heading', name=p['title'], exact=True).wait_for()
              page.get_by_role('button', name='Check', exact=True).click()
              assert 'Solved!' in page.locator('.message').inner_text()
              page.evaluate('scrollTo(0, 0)')
              page.screenshot(path=str(out / f'mirror-{width}.png'), full_page=True)
            if mode == 'constellation':
              page.get_by_role('button',name='Undo',exact=True).click()
              page.get_by_role('button',name='Redo',exact=True).click(); page.get_by_text('Move restored.', exact=True).wait_for()
              page.locator('[data-cell="0"]').focus(); page.keyboard.press('ArrowRight'); assert page.locator('[data-cell="1"]').evaluate('(e) => e === e.getRootNode().activeElement')
              page.locator('[data-clue="0"]').click(); assert page.locator('.cell.highlight').count() == p['size']
              page.evaluate('scrollTo(0, 0)')
              page.screenshot(path=str(out / f'board-{width}.png'), full_page=True)
          page.locator('[name="rating"][value="4"]').check(); page.locator('[data-difficulty]').select_option('just-right'); page.locator('[data-feedback]').fill('A lovely small challenge.')
          assert page.evaluate("async () => { try { await AlibiEclipse.flush(); return false } catch { return true } }")
          page.get_by_role('button',name='Save feedback',exact=True).click(); page.wait_for_timeout(100)
          from urllib.parse import urlparse, parse_qs
          share = page.get_by_role('link',name='Share feedback on GitHub')
          parsed = urlparse(share.get_attribute('href')); query=parse_qs(parsed.query)
          assert parsed.netloc == 'github.com' and parsed.path == '/Chris0Jeky/Alibi/issues/new'
          body=query['body'][0]; assert 'mirror-01' in body and 'just-right' in body and 'A lovely small challenge.' in body
          assert 'cells' not in body and 'recovery' not in body
          with page.expect_download() as download: page.get_by_role('button',name='Export lab backup',exact=True).click()
          backup=json.loads(pathlib.Path(download.value.path()).read_text()); assert any(r['rating']==4 and r['feedback']=='A lovely small challenge.' for r in backup['save']['runs'].values())
          page.reload(); page.get_by_role('heading',name='Mirror 1',exact=True).wait_for(timeout=30000); assert page.locator('[data-feedback]').input_value()=='A lovely small challenge.'
          page.on('dialog', lambda d: d.accept())
          page.locator('[data-file]').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{bad'})
          assert page.locator('[data-feedback]').input_value()=='A lovely small challenge.'
          page.locator('[data-feedback]').fill('Changed later')
          if width == 390:
              page.locator('[name="rating"][value="2"]').check()
              page.locator('[data-difficulty]').select_option('gentle')
          page.get_by_role('button',name='Save feedback',exact=True).click()
          page.get_by_text('Feedback saved locally.',exact=True).wait_for()
          page.locator('[data-file]').set_input_files({'name':'backup.json','mimeType':'application/json','buffer':json.dumps(backup).encode()})
          restore = page.get_by_role('button', name='Confirm restore', exact=True)
          if width == 390:
              holder = context.new_page()
              holder.goto(url + '404.html', wait_until='domcontentloaded')
              holder.evaluate("""() => {
                  window.eclipseLock = navigator.locks.request('alibi.eclipse.v1', () =>
                    new Promise(resolve => { window.releaseEclipseLock = resolve; }));
              }""")
              holder.wait_for_function("() => typeof window.releaseEclipseLock === 'function'")
              queued = """async () => (await navigator.locks.query()).pending.some(
                lock => lock.name === 'alibi.eclipse.v1')"""
              try:
                  page.evaluate("""() => {
                      const send = Worker.prototype.postMessage;
                      Worker.prototype.postMessage = function (message, ...args) {
                        if (message?.type !== 'prepare-restore') return send.call(this, message, ...args);
                        Worker.prototype.postMessage = send;
                        window.releaseRestorePreparation = () => send.call(this, message, ...args);
                      };
                  }""")
                  with page.expect_event('worker') as preparation:
                      restore.click()
                  assert preparation.value.url.startswith('blob:')
                  page.wait_for_function("() => typeof window.releaseRestorePreparation === 'function'")
                  progress = page.get_by_text('Restoring backup…', exact=True)
                  progress.wait_for()
                  assert page.get_by_role('button', name='Cancel', exact=True).count() == 0
                  assert page.get_by_role('button', name='Confirm restore', exact=True).count() == 0
                  page.evaluate("window.releaseRestorePreparation()")
                  page.wait_for_function(queued, timeout=8000)
                  assert progress.is_visible()
                  assert page.get_by_role('button', name='Cancel', exact=True).count() == 0
                  page.locator('[data-feedback]').fill('Only the note changed during restore')
                  assert page.evaluate(queued), 'note must be entered while the restore is waiting'
              finally:
                  holder.evaluate("async () => { window.releaseEclipseLock(); await window.eclipseLock; }")
                  holder.close()
          else:
              restore.click()
          page.get_by_text('Lab backup restored. A recovery copy was kept.',exact=True).wait_for()
          if width == 390:
              assert page.locator('[data-feedback]').input_value() == 'Only the note changed during restore'
              assert page.locator('[name="rating"][value="4"]').is_checked()
              assert page.locator('[data-difficulty]').input_value() == 'just-right'
              page.get_by_role('button', name='Save feedback', exact=True).click()
              page.get_by_text('Feedback saved locally.', exact=True).wait_for()
              page.reload()
              page.get_by_role('heading', name='Mirror 1', exact=True).wait_for(timeout=30000)
              assert page.locator('[data-feedback]').input_value() == 'Only the note changed during restore'
              assert page.locator('[name="rating"][value="4"]').is_checked()
              assert page.locator('[data-difficulty]').input_value() == 'just-right'
          else:
              assert page.locator('[data-feedback]').input_value()=='A lovely small challenge.'
          with page.expect_download() as recovery: page.get_by_role('button',name='Download recovery copy').click()
          recovered=json.loads(pathlib.Path(recovery.value.path()).read_text())
          assert any(r['feedback']=='Changed later' for r in recovered['save']['runs'].values())
          page.evaluate("location.hash = '#/quiet/eclipse'")
          page.get_by_role('link',name='Constellation 1, 4 by 4, solved',exact=True).wait_for()
          assert page.locator('.level-list a.completed').count() == 5
          page.evaluate("location.hash = '#/quiet/eclipse/eclipse-05'")
          page.get_by_role('heading',name='Eclipse 5',exact=True).wait_for()
          assert page.locator('.cell').count() == 36
          assert min(page.locator('.cell').evaluate_all('(els) => els.map(e => e.getBoundingClientRect().width)')) >= 44
          assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
          page.wait_for_function('navigator.serviceWorker.controller !== null', timeout=30000)
          assert page.evaluate('async () => await AlibiEclipse.cachePack()')
          context.set_offline(True)
          page.reload(); page.get_by_role('heading',name='Eclipse 5',exact=True).wait_for(timeout=30000)
          page.locator('[data-cell="0"]').focus(); page.keyboard.press('ArrowRight')
          assert page.locator('[data-cell="1"]').evaluate('(e) => e === e.getRootNode().activeElement')
          assert page.evaluate('AlibiActivities.diagnostics().kind') == 'eclipse'
          assert page.evaluate('AlibiActivities.diagnostics().offline')
          page.evaluate("location.hash = '#/quiet/eclipse/mirror-01'")
          page.get_by_role('heading', name='Mirror 1', exact=True).wait_for()
          page.get_by_role('button', name='Check', exact=True).click()
          assert 'Solved!' in page.locator('.message').inner_text()
          if width == 390:
              restore_delivery(page, backup)
          else:
              cancel_worker_preview(page, backup)
          context.set_offline(False)
          assert not errors, errors
          context.close()
        protected = browser.new_context(viewport={'width': 390, 'height': 900}, accept_downloads=True)
        protected.add_init_script("localStorage.setItem('alibi.eclipse.v1', '{future-version}')")
        page = protected.new_page(); page.goto(url + '#/quiet/eclipse/mirror-01')
        page.get_by_role('heading', name='Mirror 1', exact=True).wait_for(timeout=30000)
        assert 'preserved' in page.locator('.status').inner_text()
        page.locator('[data-cell="0"]').click()
        page.locator('[data-cell="0"][aria-label*="Sun"]').wait_for()
        assert page.evaluate("localStorage.getItem('alibi.eclipse.v1')") == '{future-version}'
        with page.expect_download() as download: page.get_by_role('button',name='Export lab backup',exact=True).click()
        data = json.loads(pathlib.Path(download.value.path()).read_text())
        assert data['recovery']['raw'] == '{future-version}'
        protected.close()
        session = browser.new_context(viewport={'width':390,'height':900}, accept_downloads=True)
        session.add_init_script("Object.defineProperty(navigator,'locks',{value:undefined})")
        page = session.new_page(); page.goto(url + '#/quiet/eclipse/constellation-01')
        page.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        page.locator('[data-cell="2"]').click(); page.locator('[data-cell="2"][aria-label*="Sun"]').wait_for()
        assert 'Export' in page.locator('.status').inner_text()
        page.locator('[data-feedback]').fill('Session-only note')
        page.get_by_role('button',name='Save feedback',exact=True).click()
        page.get_by_text('Feedback kept in this session only. Export your lab backup to keep it.',exact=True).wait_for()
        assert page.get_by_text('Feedback saved locally.',exact=True).count() == 0
        assert 'not stored on this device' in page.locator('.feedback').inner_text()
        assert page.evaluate("async () => { try { await AlibiEclipse.flush(); return false } catch { return true } }")
        with page.expect_download() as download: page.get_by_role('button',name='Export lab backup',exact=True).click()
        exported = json.loads(pathlib.Path(download.value.path()).read_text())
        assert any(r['feedback'] == 'Session-only note' for r in exported['save']['runs'].values())
        assert page.evaluate("async () => { try { await AlibiEclipse.flush(); return true } catch { return false } }")
        session.close()
        conflict = browser.new_context(viewport={'width':390,'height':900}, accept_downloads=True)
        first = conflict.new_page(); second = conflict.new_page()
        first.goto(url + '#/quiet/eclipse/constellation-01'); first.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        second.goto(url + '#/quiet/eclipse/constellation-01'); second.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        first.locator('[data-cell="2"]').click(); first.locator('[data-cell="2"][aria-label*="Sun"]').wait_for()
        second.locator('[data-cell="2"]').click()
        second.get_by_text('Another tab changed this lab save.',exact=False).wait_for()
        second.locator('[data-feedback]').fill('Conflict-tab note')
        second.get_by_role('button',name='Save feedback',exact=True).click()
        second.get_by_text('Feedback kept in this session only. Export your lab backup to keep it.',exact=True).wait_for()
        assert second.get_by_text('Feedback saved locally.',exact=True).count() == 0
        assert 'not stored on this device' in second.locator('.feedback').inner_text()
        with second.expect_download() as download: second.get_by_role('button',name='Export lab backup',exact=True).click()
        exported = json.loads(pathlib.Path(download.value.path()).read_text())
        assert any(r['feedback'] == 'Conflict-tab note' for r in exported['save']['runs'].values())
        first.reload(); first.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        assert 'Sun' in first.locator('[data-cell="2"]').get_attribute('aria-label')
        conflict.close()
        keys = browser.new_context(viewport={'width':390,'height':900})
        page = keys.new_page(); page.goto(url + '#/quiet/eclipse/constellation-01')
        page.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        puzzle_one = next(p for p in PUZZLES if p['id'] == 'constellation-01')
        open_cell = next(i for i, given in enumerate(puzzle_one['givens']) if given == -1)
        cell = page.locator(f'[data-cell="{open_cell}"]')
        for combo in ('Control+s','Meta+s','Alt+s','Control+m','Meta+m','Alt+m','Control+Backspace','Control+Delete','Alt+Delete'):
            cell.focus(); page.keyboard.press(combo)
            assert 'Empty' in cell.get_attribute('aria-label'), combo
        page.keyboard.press('s'); page.locator(f'[data-cell="{open_cell}"][aria-label*="Sun"]').wait_for()
        page.keyboard.press('m'); page.locator(f'[data-cell="{open_cell}"][aria-label*="Moon"]').wait_for()
        page.keyboard.press('Backspace'); page.locator(f'[data-cell="{open_cell}"][aria-label*="Empty"]').wait_for()
        page.evaluate("location.hash = '#/quiet/eclipse/mirror-01'")
        page.get_by_role('heading',name='Mirror 1',exact=True).wait_for(timeout=30000)
        page.locator('[data-cell="0"]').focus(); page.keyboard.press('Control+b'); page.keyboard.press('Alt+b'); page.keyboard.press('Meta+b')
        assert page.locator('[data-cell="0"]').evaluate('(e) => e === e.getRootNode().activeElement'), 'modified B keeps the focused board'
        page.keyboard.press('b')
        assert page.locator('[data-cell="16"]').evaluate('(e) => e === e.getRootNode().activeElement'), 'plain B switches boards'
        keys.close()
        delayed = browser.new_context(viewport={'width':390,'height':900})
        # Hold each save's lock request until the test releases it. The store's
        # 2s AbortSignal is stripped when the real request is finally made, so
        # slow polling can never turn the delayed save into a session fallback;
        # the flush/reload assertions below then prove durable persistence.
        delayed.add_init_script("""(() => {
          const orig = navigator.locks.request.bind(navigator.locks);
          window.__releaseSave = null;
          navigator.locks.request = (name, options, callback) => {
            if (name !== 'alibi.eclipse.v1' || typeof callback !== 'function')
              return orig(name, options, callback);
            const { signal, ...rest } = options || {};
            return new Promise((resolve, reject) => {
              window.__releaseSave = () => orig(name, rest, callback).then(resolve, reject);
            });
          };
        })();""")
        page = delayed.new_page(); pending_errors = []; page.on('pageerror', lambda e: pending_errors.append(str(e)))
        page.goto(url + '#/quiet/eclipse/constellation-01')
        page.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        page.locator('[data-cell="2"]').click()
        page.wait_for_function("() => typeof window.__releaseSave === 'function'", timeout=10000)
        page.get_by_text('Saving…',exact=True).wait_for()
        assert 'Empty' in page.locator('[data-cell="2"]').get_attribute('aria-label')
        page.locator('[data-cell="3"]').click()
        page.locator('[data-cell="2"]').focus(); page.keyboard.press('m')
        page.get_by_text('Saving…',exact=True).wait_for()
        def release_until(done):
            deadline = time.time() + 20
            while time.time() < deadline:
                page.evaluate("() => { const release = window.__releaseSave; if (typeof release === 'function') { window.__releaseSave = null; release(); } }")
                if done(): return
                time.sleep(0.1)
            raise AssertionError('delayed saves did not finish')
        release_until(lambda: 'Moon' in page.locator('[data-cell="2"]').get_attribute('aria-label') and 'Sun' in page.locator('[data-cell="3"]').get_attribute('aria-label') and page.get_by_text('Saving…',exact=True).count() == 0)
        assert page.locator('[data-cell="2"]').evaluate('(e) => e === e.getRootNode().activeElement'), 'keyboard focus survives the queued save'
        page.get_by_role('button',name='Undo',exact=True).click()
        release_until(lambda: page.locator('.message').inner_text() == 'Move undone.')
        assert 'Sun' in page.locator('[data-cell="2"]').get_attribute('aria-label')
        assert 'Sun' in page.locator('[data-cell="3"]').get_attribute('aria-label')
        page.get_by_role('button',name='Undo',exact=True).click()
        release_until(lambda: page.locator('[data-cell="3"]').get_attribute('aria-label').endswith('Empty') and page.locator('.message').inner_text() == 'Move undone.')
        assert 'Sun' in page.locator('[data-cell="2"]').get_attribute('aria-label')
        assert 'Empty' in page.locator('[data-cell="3"]').get_attribute('aria-label')
        assert page.evaluate("async () => { await AlibiEclipse.flush(); return true; }"), 'queued edits persisted durably, not via the session fallback'
        page.reload(); page.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        assert 'Progress is saved on this device.' in page.locator('.status').inner_text()
        assert 'Sun' in page.locator('[data-cell="2"]').get_attribute('aria-label')
        assert 'Empty' in page.locator('[data-cell="3"]').get_attribute('aria-label')
        # Feedback clicked during a held board save saves the fields present at
        # click time; edits typed while the save waits remain an unsaved draft.
        page.locator('[data-feedback]').fill('Note at click time')
        page.locator('[name="rating"][value="3"]').check()
        page.locator('[data-cell="4"]').click()
        page.wait_for_function("() => typeof window.__releaseSave === 'function'", timeout=10000)
        page.get_by_role('button', name='Save feedback', exact=True).click()
        page.locator('[data-feedback]').fill('Typed while the save waited')
        release_until(lambda: page.get_by_text('Earlier feedback saved; your newer edits are still a draft.', exact=True).count() == 1)
        assert page.locator('[data-feedback]').input_value() == 'Typed while the save waited'
        assert page.get_by_text('Unsaved draft. Save or discard before updating or exporting.', exact=True).count() == 1
        saved_feedback = page.evaluate("""() => {
          const saved = JSON.parse(localStorage.getItem('alibi.eclipse.v1'));
          return Object.values(saved.runs).find((run) => run.puzzle.id === 'constellation-01');
        }""")
        assert saved_feedback['feedback'] == 'Note at click time', saved_feedback
        assert saved_feedback['rating'] == 3, saved_feedback
        assert not pending_errors, pending_errors
        delayed.close()
        restarted = browser.new_context(viewport={'width':390,'height':900})
        page = restarted.new_page(); answers = []; choice = {'accept': False}
        def restart_dialog(dialog):
            answers.append(choice['accept'])
            if choice['accept']: dialog.accept()
            else: dialog.dismiss()
        page.on('dialog', restart_dialog)
        page.goto(url + '#/quiet/eclipse/constellation-01')
        page.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        open_cell = next(i for i, given in enumerate(puzzle_one['givens']) if given == -1)
        page.locator(f'[data-cell="{open_cell}"]').click()
        page.locator(f'[data-cell="{open_cell}"][aria-label*="Sun"]').wait_for()
        page.get_by_role('button',name='Restart',exact=True).click()
        deadline = time.time() + 10
        while not answers and time.time() < deadline: time.sleep(0.05)
        assert answers == [False]
        assert 'Sun' in page.locator(f'[data-cell="{open_cell}"]').get_attribute('aria-label')
        assert page.get_by_text('Level restarted.',exact=True).count() == 0
        choice['accept'] = True
        page.get_by_role('button',name='Restart',exact=True).click()
        page.get_by_text('Level restarted.',exact=True).wait_for()
        assert answers == [False, True]
        page.locator(f'[data-cell="{open_cell}"][aria-label*="Empty"]').wait_for()
        page.reload(); page.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        page.locator(f'[data-cell="{open_cell}"][aria-label*="Empty"]').wait_for()
        page.get_by_role('button',name='Undo',exact=True).click(); page.get_by_text('Move undone.',exact=True).wait_for()
        page.locator(f'[data-cell="{open_cell}"][aria-label*="Sun"]').wait_for()
        page.get_by_role('button',name='Redo',exact=True).click(); page.get_by_text('Move restored.',exact=True).wait_for()
        page.locator(f'[data-cell="{open_cell}"][aria-label*="Empty"]').wait_for()
        restarted.close()
        night = browser.new_context(viewport={'width':390,'height':900})
        page = night.new_page(); page.goto(url + '#/settings', wait_until='domcontentloaded')
        page.locator('#theme-select').wait_for(timeout=30000); page.locator('#theme-select').select_option('night')
        page.evaluate("location.hash = '#/quiet/eclipse'")
        page.get_by_role('heading',name='Eclipse Lab',exact=True).wait_for(timeout=30000)
        page.locator('.skip-link').focus(); page.keyboard.press('Enter')
        assert page.evaluate("document.activeElement.shadowRoot.host.dataset.theme === 'night'")
        assert page.evaluate("""() => { const s = getComputedStyle(document.activeElement.shadowRoot.activeElement); return s.outlineStyle === 'solid' && s.outlineColor === 'rgb(226, 190, 122)'; }"""), 'night lobby main shows its focus'
        night.close()
        race = browser.new_context(viewport={'width':390,'height':900})
        race.add_init_script("""(() => {
          const orig = navigator.locks.request.bind(navigator.locks);
          window.__releaseSave = null;
          navigator.locks.request = (name, options, callback) => {
            if (name !== 'alibi.eclipse.v1' || typeof callback !== 'function')
              return orig(name, options, callback);
            const { signal, ...rest } = options || {};
            return new Promise((resolve, reject) => {
              window.__releaseSave = () => orig(name, rest, callback).then(resolve, reject);
            });
          };
        })();""")
        page = race.new_page(); race_errors = []; page.on('pageerror', lambda e: race_errors.append(str(e)))
        page.goto(url + '#/quiet/eclipse/constellation-01')
        page.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        target_puzzle = next(p for p in PUZZLES if p['id'] == 'eclipse-01')
        open_cells = [i for i, given in enumerate(puzzle_one['givens']) if given == -1][:2]
        page.locator(f'[data-cell="{open_cells[0]}"]').click()
        page.wait_for_function("() => typeof window.__releaseSave === 'function'", timeout=10000)
        page.get_by_text('Saving…',exact=True).wait_for()
        page.evaluate("location.hash = '#/quiet/eclipse/eclipse-01'")
        page.locator(f'[data-cell="{open_cells[1]}"]').click()
        deadline = time.time() + 20
        while time.time() < deadline:
            page.evaluate("() => { const release = window.__releaseSave; if (typeof release === 'function') { window.__releaseSave = null; release(); } }")
            if page.get_by_role('heading',name=target_puzzle['title'],exact=True).count():
                break
            time.sleep(0.1)
        else:
            raise AssertionError('route did not finish after releasing the delayed saves')
        page.get_by_role('heading',name=target_puzzle['title'],exact=True).wait_for(timeout=10000)
        assert page.evaluate("async () => { await AlibiEclipse.flush(); return true; }"), 'global flush drains and resolves after navigation'
        page.evaluate("location.hash = '#/quiet/eclipse/constellation-01'")
        page.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        for index in open_cells:
            page.locator(f'[data-cell="{index}"][aria-label*="Sun"]').wait_for()
        page.evaluate("location.hash = '#/quiet/eclipse/eclipse-01'")
        page.get_by_role('heading',name=target_puzzle['title'],exact=True).wait_for(timeout=30000)
        initial = {1: 'Sun', 0: 'Moon', -1: 'Empty'}[target_puzzle['givens'][open_cells[1]]]
        assert page.locator(f'[data-cell="{open_cells[1]}"]').get_attribute('aria-label').endswith(f', {initial}'), 'no old-board edit landed on the new puzzle'
        assert not race_errors, race_errors
        race.close()
        dupe = browser.new_context(viewport={'width':390,'height':900}, accept_downloads=True)
        first = dupe.new_page(); second = dupe.new_page()
        first.goto(url + '#/quiet/eclipse/constellation-01'); first.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        second.goto(url + '#/quiet/eclipse/constellation-01'); second.get_by_role('heading',name='Constellation 1',exact=True).wait_for(timeout=30000)
        worker_preview(second, backup)
        alerts = []
        second.on('dialog', lambda d: (alerts.append(d.message), d.accept()))
        first.locator('[data-cell="2"]').click(); first.locator('[data-cell="2"][aria-label*="Sun"]').wait_for()
        second.evaluate("""() => {
          const host = [...document.querySelectorAll('*')].find(e => e.shadowRoot?.querySelector('[data-action="restore"]'));
          const button = host.shadowRoot.querySelector('[data-action="restore"]');
          button.click(); button.click();
        }""")
        second.get_by_text('Restoring backup.', exact=True).wait_for(state='hidden', timeout=15000)
        assert len(alerts) == 1, alerts
        assert alerts[0] in second.locator('.message').inner_text()
        second.get_by_role('button', name='Confirm restore', exact=True).wait_for(timeout=5000)
        dupe.close()
        standalone = browser.new_context(accept_downloads=True)
        page = standalone.new_page()
        page.goto((ROOT / 'alibi-deluxe-play.html').as_uri() + '#/quiet/eclipse/' + 'mirror-01')
        page.locator('[data-feedback]').fill('Standalone prior shelf')
        page.get_by_role('button', name='Save feedback', exact=True).click()
        page.get_by_text('Feedback saved locally.', exact=True).wait_for()
        restore_delivery(page, backup)
        standalone.close()
        browser.close()
      print('Eclipse browser journeys passed at 320, 390 and 1280 pixels')
    finally:
      if server: server.terminate(); server.wait(timeout=5)

if __name__ == '__main__': run()
