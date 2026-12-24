"""Actual Chromium controls for Block Cabinet at phone and desktop widths."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
checks = []
errors = []


def check(value, label):
    assert value, label
    checks.append(label)
    print("PASS", label, flush=True)


def cabinet_snapshot(page):
    return page.evaluate("""() => {
      const run = AlibiClub.diagnostics().state.runs.blockcabinet;
      const selected = document.querySelector('.bc-host [data-piece][aria-pressed="true"]');
      const selection = document.querySelector('.bc-host [data-selection]');
      return {
        seed: run.seed,
        log: run.log,
        selectedSlot: selected?.dataset.piece ?? null,
        selectionTitle: selection.querySelector('[data-selection-title]').textContent.trim(),
        selectionDetail: selection.querySelector('[data-selection-detail]').textContent.trim(),
      };
    }""")


with sync_playwright() as playwright:
    launch = {"headless": True, "args": ["--no-sandbox"]}
    if os.environ.get("CHROMIUM_PATH"):
        launch["executable_path"] = os.environ["CHROMIUM_PATH"]
    elif Path("/usr/bin/chromium").exists():
        launch["executable_path"] = "/usr/bin/chromium"
    browser = playwright.chromium.launch(**launch)
    for width, height in [(390, 844), (1440, 1000)]:
        context = browser.new_context(
            viewport={"width": width, "height": height},
            accept_downloads=True,
            reduced_motion="no-preference",
        )
        page = context.new_page()
        page.set_default_timeout(7000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        if os.environ.get('ALIBI_URL'):
            page.goto(os.environ['ALIBI_URL'])
            page.wait_for_function('()=>navigator.serviceWorker.controller && AlibiDiagnostics.getStatus().offlineReady')
        else:
            page.set_content(
                (ROOT / "alibi-deluxe-play.html").read_text(encoding="utf-8"),
                wait_until="load",
            )
        page.wait_for_function("() => globalThis.AlibiDiagnostics")

        # Salon always renders both boards and hides the inactive one; accept
        # whichever board is visible as the render marker.
        markers = {"/salon/blockcabinet": ".bc-host .bc-cell:visible, .block-cell:visible", "/home": ".tw-front", "/salon": ".room-cards"}

        def route(path):
            page.evaluate("(value) => (location.hash = value)", path)
            page.locator(markers[path]).first.wait_for(timeout=20000)

        def simple_controls():
            # Exercise the real fallback menu; enhanced controls have their own suite.
            page.locator('.bc-host .bc-cell').first.wait_for(timeout=20000)
            menu = page.locator('.bc-host [data-command="menu"]')
            if menu.is_visible() and menu.get_attribute('aria-expanded') != 'true':
                menu.click()
            page.locator('.bc-host [data-command="simple"]').click()

        route("/salon/blockcabinet")
        page.locator('.bc-host .bc-cell').first.wait_for(timeout=20000)
        if width == 390:
            # Every shape, drawn in the first card: the piece and its name stay inside it,
            # and only pieces four and five squares long are drawn smaller.
            for size in ((320, 640), (390, 844), (820, 1180), (844, 390), (1440, 1000)):
                page.set_viewport_size({"width": size[0], "height": size[1]})
                outside = page.evaluate('''() => {
                    const card = document.querySelector('.bc-host .bc-piece').cloneNode(true),
                        shape = card.querySelector('.bc-piece-shape'), name = card.querySelector('.bc-piece-name');
                    document.querySelector('.bc-host .bc-piece').before(card);
                    document.querySelectorAll('.bc-host .bc-piece')[1].style.display = 'none';
                    const box = card.getBoundingClientRect(), out = [];
                    for (const { name: label, cells } of AlibiClubEngines.blockCabinet.shapes) {
                        shape.style.setProperty('--pw', Math.max(...cells.map(([x]) => x)) + 1);
                        shape.style.setProperty('--ph', Math.max(...cells.map(([, y]) => y)) + 1);
                        name.textContent = label;
                        const long = Math.max(...cells.flat()) + 1,
                            square = parseFloat(getComputedStyle(shape).gridTemplateRows),
                            full = innerWidth <= 370 ? 17 : innerWidth <= 760 ? 19 : 21;
                        if (long < 4 ? square !== full : !(square >= 12)) out.push(`${label} ${square}`);
                        for (const part of [shape, name]) {
                            const r = part.getBoundingClientRect();
                            if (r.top < box.top || r.bottom > box.bottom || r.left < box.left || r.right > box.right)
                                out.push(label);
                        }
                    }
                    card.remove();
                    document.querySelector('.bc-host .bc-piece').style.display = '';
                    return out;
                }''')
                check(not outside, f"Every piece has its size and stays inside its card at {size[0]}px {outside}")
            page.set_viewport_size({"width": width, "height": height})
        first_cell = page.locator('.bc-host .bc-cell[data-cell="0"]')
        first_cell.focus()
        for chord in ('Alt+ArrowRight', 'Control+ArrowDown', 'Meta+ArrowRight'):
            page.keyboard.press(chord)
        check(
            first_cell.evaluate('el => el === document.activeElement'),
            f"Ctrl, Cmd and Alt arrows leave Block Cabinet focus alone at {width}px",
        )
        page.keyboard.press('ArrowRight')
        check(
            page.locator('.bc-host .bc-cell[data-cell="1"]').evaluate('el => el === document.activeElement'),
            f"Plain arrows still move Block Cabinet focus at {width}px",
        )
        page.keyboard.press('ArrowLeft')
        restart = page.locator('.bc-host').get_by_role('button', name='Start again', exact=True)
        check(restart.is_visible(), f"Enhanced Block Cabinet exposes Start again at {width}px")
        actions = page.locator('.bc-host .bc-controls')
        check(
            actions.get_by_role('button', name='Cancel piece', exact=True).count() == 1,
            f"Enhanced Block Cabinet keeps Cancel with primary actions at {width}px",
        )
        check(
            actions.locator('[data-command="sound"], [data-command="haptics"]').count() == 0,
            f"Comfort toggles stay out of primary actions at {width}px",
        )
        check(
            page.locator('.bc-host .bc-help [data-command="sound"]').count() == 1
            and page.locator('.bc-host .bc-help [data-command="haptics"]').count() == 1,
            f"Comfort toggles live in secondary options at {width}px",
        )
        selection = page.locator('.bc-host [data-selection]')
        check(
            selection.locator('[data-selection-title]').inner_text().strip() == 'Select a tray piece',
            f"Enhanced Block Cabinet starts with a clear next action at {width}px",
        )
        if width <= 760:
            # Bottom-only sticky actions: in view at rest, never over the next-move text,
            # and released rather than pinned over the menu once the player scrolls past them.
            page.evaluate("scrollTo(0, 0)")
            page.wait_for_function("() => scrollY === 0")
            action_box = actions.bounding_box()
            check(
                action_box is not None
                and action_box['y'] >= 0
                and action_box['y'] + action_box['height'] <= height + 1,
                f"Primary actions are in the phone viewport at rest at {width}px",
            )
            check(
                action_box['y'] + action_box['height'] <= selection.bounding_box()['y'] + 1,
                f"Primary actions do not cover the next-move text at {width}px",
            )
            menu = page.locator('.bc-host [data-command="menu"]')
            if menu.get_attribute('aria-expanded') != 'true':
                menu.click()
            aside = page.locator('.bc-host .bc-aside')
            page.wait_for_function(
                """() => {
                  const r = document.querySelector('.bc-host .bc-aside').getBoundingClientRect();
                  return r.top >= -1 && r.top < innerHeight / 2;
                }"""
            )
            check(
                aside.evaluate('el => el === document.activeElement'),
                f"The phone menu opens in view and takes focus at {width}px",
            )
            check(
                actions.bounding_box()['y'] + actions.bounding_box()['height']
                <= aside.bounding_box()['y'] + 1,
                f"Primary actions release instead of covering the menu at {width}px",
            )
            page.evaluate("scrollTo(0, 0)")
            if menu.get_attribute('aria-expanded') == 'true':
                menu.click()
        piece = page.locator('.bc-host [data-piece="0"]')
        piece.click()
        detail = selection.locator('[data-selection-detail]').inner_text()
        check(
            'cells' in detail and 'squares' in detail and 'fixed orientation' in detail,
            f"Selected piece describes dimensions and orientation at {width}px",
        )
        check(
            selection.locator('[data-selection-title]').inner_text().strip()
            in piece.get_attribute('aria-label'),
            f"Selected-piece summary matches its tray control at {width}px",
        )
        cancel = actions.get_by_role('button', name='Cancel piece', exact=True)
        check(not cancel.is_disabled(), f"Cancel becomes available for a selection at {width}px")
        check(
            page.locator('.bc-host .bc-cell.legal').count() > 0,
            f"Enhanced selection exposes legal origins at {width}px",
        )
        illegal = page.locator('.bc-host .bc-cell:not(.legal)').first
        illegal.click()
        check(
            page.evaluate("AlibiClub.diagnostics().state.runs.blockcabinet.log.length") == 0,
            f"An invalid enhanced placement does not commit at {width}px",
        )
        check(
            piece.get_attribute('aria-pressed') == 'true'
            and selection.locator('[data-selection-title]').inner_text().strip()
            in piece.get_attribute('aria-label'),
            f"An invalid enhanced placement preserves selection at {width}px",
        )
        check(
            'does not fit' in page.locator('.bc-host .bc-status').inner_text(),
            f"An invalid enhanced placement explains the rejection at {width}px",
        )
        cancel.click()
        check(
            piece.get_attribute('aria-pressed') == 'false'
            and selection.locator('[data-selection-title]').inner_text().strip() == 'Select a tray piece',
            f"Cancel clears the selected piece at {width}px",
        )
        check(
            page.locator('.bc-host [data-piece="0"]:focus').count() == 1,
            f"Cancel restores focus to the tray piece at {width}px",
        )
        piece.click()
        page.locator('.bc-host .bc-cell.legal').first.click()
        page.wait_for_function(
            "() => AlibiClub.diagnostics().state.runs.blockcabinet.log.length === 1"
        )
        selected_piece = page.locator('.bc-host [data-piece]:not([disabled])').first
        selected_piece.click()
        before_restart = cabinet_snapshot(page)
        check(
            len(before_restart['log']) == 1 and before_restart['selectedSlot'] is not None,
            f"Restart regression starts with a saved move and selected tray piece at {width}px",
        )
        restart.click()
        restart_dialog = page.locator('dialog[open]')
        restart_dialog.wait_for()
        check(
            cabinet_snapshot(page) == before_restart,
            f"Opening restart confirmation preserves the current run and selection at {width}px",
        )
        restart_dialog.get_by_role('button', name='Cancel', exact=True).click()
        page.wait_for_function("() => !document.querySelector('dialog[open]')")
        after_cancel = cabinet_snapshot(page)
        check(
            not page.locator('dialog[open]').count() and after_cancel == before_restart,
            f"Cancel closes restart confirmation and preserves seed, log, and selection at {width}px",
        )
        restart.click()
        page.locator('dialog[open]').wait_for()
        page.keyboard.press('Escape')
        page.wait_for_function("() => !document.querySelector('dialog[open]')")
        after_escape = cabinet_snapshot(page)
        check(
            not page.locator('dialog[open]').count() and after_escape == before_restart,
            f"Escape closes restart confirmation and preserves seed, log, and selection at {width}px",
        )
        restart.click()
        page.locator('dialog[open]').get_by_role('button', name='Continue', exact=True).click()
        page.wait_for_function(
            "() => AlibiClub.diagnostics().state.runs.blockcabinet.log.length === 0"
        )
        page.wait_for_function(
            "() => !document.querySelector('dialog[open]')"
        )
        after_restart = cabinet_snapshot(page)
        check(
            after_restart['seed'] != before_restart['seed']
            and after_restart['log'] == []
            and not page.locator('dialog[open]').count(),
            f"Accepted restart closes the dialog, chooses a new seed, and clears the log at {width}px",
        )
        check(
            after_restart['selectedSlot'] is None
            and after_restart['selectionTitle'] == 'Select a tray piece',
            f"Accepted restart clears the selected piece at {width}px",
        )
        simple_controls()
        check(
            page.locator(".block-cell").count() == 64,
            f"Block Cabinet renders an 8 by 8 board at {width}px",
        )
        check(
            page.locator(".block-piece").count() == 3,
            f"Block Cabinet renders three tray pieces at {width}px",
        )
        check(
            "rotation is intentionally unavailable" in page.locator(".club-rules").inner_text(),
            f"Block Cabinet explains fixed orientation at {width}px",
        )
        page.locator('[data-action="club-block-piece"]').first.click()
        check(
            page.locator('[data-action="club-block-piece"]').first.get_attribute("aria-pressed") == "true",
            f"Selecting a tray piece exposes its active state at {width}px",
        )
        check(
            page.locator(".block-cell.legal-origin").count() > 0,
            f"Selecting a piece highlights legal origins at {width}px",
        )
        page.locator(".block-cell.legal-origin").first.click()
        page.wait_for_function(
            "() => AlibiClub.diagnostics().state.runs.blockcabinet.log.length === 1"
        )
        check(
            page.evaluate("() => AlibiClub.diagnostics().state.runs.blockcabinet.log.length") == 1,
            f"A selected piece places through an actual board tap at {width}px",
        )
        check(
            page.evaluate("() => AlibiClub.diagnostics().state.runs.blockcabinet.log[0].slot") == 0,
            f"The persisted move keeps its selected tray slot at {width}px",
        )
        check(
            page.evaluate("""() => {
              const run = AlibiClub.diagnostics().state.runs.blockcabinet;
              const board = AlibiClubEngines.blockCabinet.replay(run.seed, run.log).board;
              return [...document.querySelectorAll('.block-cell')].every(cell =>
                cell.classList.contains('filled') === Boolean(board[Number(cell.dataset.cell)]));
            }"""),
            f"The board reflects the saved placement at {width}px",
        )
        route("/home")
        check(
            ("Block Cabinet · " + page.evaluate("AlibiClub.diagnostics().state.runs.blockcabinet.seed")) in page.locator(".tw-back").inner_text(),
            f"The front page's open-game line names Block Cabinet at {width}px",
        )
        route("/salon/blockcabinet")
        page.locator('[data-action="club-undo"][data-id="blockcabinet"]').click()
        page.wait_for_function(
            "() => AlibiClub.diagnostics().state.runs.blockcabinet.log.length === 0"
        )
        check(
            page.locator(".block-cell.filled").count() == 0,
            f"Undo clears the placed piece at {width}px",
        )
        page.locator('[data-action="club-redo"][data-id="blockcabinet"]').click()
        page.wait_for_function(
            "() => AlibiClub.diagnostics().state.runs.blockcabinet.log.length === 1"
        )
        check(
            page.locator(".block-cell.filled").count() > 0,
            f"Redo restores the placed piece at {width}px",
        )
        if os.environ.get('ALIBI_URL'):
            page.wait_for_function('''async()=>{
              const c=ALIBI_BLOCK_MOTION,pack=await caches.open('alibi-block-motion-'+c.build);
              return (await Promise.all(c.files.map(url=>pack.match(url)))).every(Boolean);
            }''')
            context.set_offline(True)
            page.reload()
            simple_controls()
            page.wait_for_selector('.block-cell.filled')
            check(page.evaluate('AlibiClub.diagnostics().state.runs.blockcabinet.log.length') == 1, f'Placement survives offline reload at {width}px')
        page.locator("#block-seed").fill("A2")
        page.locator('[data-action="club-block-use-seed"]').click()
        check(page.locator("dialog[open]").count() == 1, f"Changing seed asks before clearing at {width}px")
        page.locator('[data-action="club-reset-confirm"]').click()
        page.wait_for_function(
            "() => AlibiClub.diagnostics().state.runs.blockcabinet.seed === 'A2'"
        )
        check(
            page.evaluate("() => AlibiClub.diagnostics().state.runs.blockcabinet.log.length") == 0,
            f"Confirmed seed change starts a fresh replay at {width}px",
        )
        page.locator('[data-action="club-block-piece"][data-value="0"]').click()
        page.locator('.block-cell[data-cell="0"].legal-origin').click()
        page.wait_for_function(
            "() => AlibiClub.diagnostics().state.runs.blockcabinet.log.length === 1"
        )
        page.locator('[data-action="club-block-piece"][data-value="1"]').click()
        occupied_origin = page.locator('.block-cell[data-cell="25"]')
        check(
            "filled, legal origin for Cross" in occupied_origin.get_attribute("aria-label"),
            f"An occupied bounding corner exposes its legal origin to assistive technology at {width}px",
        )
        occupied_origin.click()
        page.wait_for_function(
            "() => AlibiClub.diagnostics().state.runs.blockcabinet.log.length === 2"
        )
        check(
            page.evaluate("() => AlibiClub.diagnostics().state.runs.blockcabinet.log[1].cell") == 25,
            f"The occupied legal origin remains an actual playable control at {width}px",
        )
        page.screenshot(path=str(ROOT / "test-results" / f"block-cabinet-play-{width}.png"), full_page=True)
        route("/salon")
        check(
            page.locator('.club-gamecard[data-id="blockcabinet"]').count() == 1,
            f"The games room advertises a distinct Block Cabinet card at {width}px",
        )
        page.screenshot(path=str(ROOT / "test-results" / f"block-cabinet-room-{width}.png"), full_page=True)
        check(not errors, f"Block Cabinet controls produce no browser errors at {width}px")
        context.close()
    for motion in ("no-preference", "reduce"):
        context = browser.new_context(
            viewport={"width": 390, "height": 844}, reduced_motion=motion,
        )
        page = context.new_page()
        if os.environ.get('ALIBI_URL'):
            page.goto(os.environ['ALIBI_URL'] + '/#/salon/blockcabinet')
            page.wait_for_function('''() => navigator.serviceWorker.controller &&
                AlibiDiagnostics.getStatus().offlineReady''')
        else:
            page.set_content(
                (ROOT / "alibi-deluxe-play.html").read_text(encoding="utf-8"),
                wait_until="load",
            )
            page.evaluate('() => location.hash = "#/salon/blockcabinet"')
        page.locator('.bc-host .bc-cell').first.wait_for(timeout=20000)
        page.locator('.bc-host [data-piece="0"]').click()
        page.evaluate('''() => {
            const host = document.querySelector('.bc-host');
            const frames = [];
            window.cabinetFlashProbe = {frames};
            const start = performance.now();
            const sample = () => {
                const cell = document.querySelector('.bc-host .bc-cell');
                frames.push({
                    hostVisible: !!cell && host.isConnected && host.getBoundingClientRect().width > 0,
                    cellOpacity: cell ? Number(getComputedStyle(cell).opacity) : 0,
                    cellDisabled: !!cell?.disabled,
                });
                if (performance.now() - start < 700) requestAnimationFrame(sample);
                else window.cabinetFlashProbe.done = true;
            };
            requestAnimationFrame(sample);
        }''')
        page.locator('.bc-host .bc-cell.legal').first.click()
        page.wait_for_function('() => window.cabinetFlashProbe?.done === true')
        visual = page.evaluate('''() => ({
            frames: cabinetFlashProbe.frames.length,
            minOpacity: Math.min(...cabinetFlashProbe.frames.map(frame => frame.cellOpacity)),
            missingHostFrames: cabinetFlashProbe.frames.filter(frame => !frame.hostVisible).length,
            lockedFrames: cabinetFlashProbe.frames.filter(frame => frame.cellDisabled).length,
        })''')
        check(visual['frames'] > 5 and visual['missingHostFrames'] == 0,
              f"Enhanced board remains mounted during {motion} placement: {visual}")
        if motion == "no-preference":
            check(visual['lockedFrames'] > 0,
                  f"Visual probe covers the ordinary-motion placement lock: {visual}")
        check(visual['minOpacity'] >= 0.95,
              f"Enhanced board does not dim during {motion} placement: {visual}")
        context.close()
    context = browser.new_context(
        viewport={"width": 390, "height": 844}, reduced_motion="no-preference",
    )
    page = context.new_page()
    if os.environ.get('ALIBI_URL'):
        page.goto(os.environ['ALIBI_URL'] + '/#/salon/blockcabinet')
        page.wait_for_function('''() => navigator.serviceWorker.controller &&
            AlibiDiagnostics.getStatus().offlineReady''')
    else:
        page.set_content(
            (ROOT / "alibi-deluxe-play.html").read_text(encoding="utf-8"),
            wait_until="load",
        )
        page.evaluate('() => location.hash = "#/salon/blockcabinet"')
    page.locator('.bc-host .bc-cell').first.wait_for(timeout=20000)
    page.locator('.bc-host [data-command="menu"]').click()
    page.locator('.bc-host [data-command="simple"]').click()
    page.locator('#block-seed').fill('FLASH-26')
    page.locator('[data-action="club-block-use-seed"]').click()
    page.wait_for_function('''() =>
        AlibiClub.diagnostics().state.runs.blockcabinet.seed === 'FLASH-26' ||
        Boolean(document.querySelector('dialog[open] [data-action="club-reset-confirm"]'))
    ''')
    if page.locator('dialog[open] [data-action="club-reset-confirm"]').count():
        page.locator('dialog[open] [data-action="club-reset-confirm"]').click()
    page.wait_for_function(
        '() => AlibiClub.diagnostics().state.runs.blockcabinet.seed === "FLASH-26"'
    )
    page.locator('.bc-enable').click()
    page.locator('.bc-host .bc-cell').first.wait_for()
    for slot, cell in ((2, 16), (0, 0)):
        page.locator(f'.bc-host [data-piece="{slot}"]').click()
        page.locator(f'.bc-host .bc-cell[data-cell="{cell}"].legal').click()
        page.wait_for_function('() => !document.querySelector(".bc-cell:disabled")')
    check(page.locator('.bc-host .bc-cell[data-cell="16"].filled').count() == 1,
          "Line-clear fixture has a stationary piece outside the clearing row")
    page.locator('.bc-host [data-piece="1"]').click()
    page.evaluate('''() => {
        const samples = [];
        window.cabinetClearProbe = {samples};
        const start = performance.now();
        const sample = () => {
            const block = document.querySelector('.bc-cell[data-cell="16"] .bc-block');
            samples.push({
                resolving: !!document.querySelector('.bc-resolving'),
                opacity: block ? Number(getComputedStyle(block).opacity) : 0,
            });
            if (performance.now() - start < 1000) requestAnimationFrame(sample);
            else window.cabinetClearProbe.done = true;
        };
        requestAnimationFrame(sample);
    }''')
    page.locator('.bc-host .bc-cell[data-cell="5"].legal').click()
    page.wait_for_function('() => window.cabinetClearProbe?.done === true')
    clear_visual = page.evaluate('''() => ({
        resolvingFrames: cabinetClearProbe.samples.filter(s => s.resolving).length,
        minStationaryOpacity: Math.min(...cabinetClearProbe.samples
            .filter(s => s.resolving).map(s => s.opacity)),
        moves: AlibiClub.diagnostics().state.runs.blockcabinet.log.length,
    })''')
    check(clear_visual['moves'] == 3 and clear_visual['resolvingFrames'] > 0,
          f"Line-clear visual probe exercises the real animation: {clear_visual}")
    check(clear_visual['minStationaryOpacity'] >= 0.95,
          f"Stationary piece remains visible during line clear: {clear_visual}")
    menu = page.locator('.bc-host [data-command="menu"]')
    if menu.get_attribute('aria-expanded') != 'true':
        menu.click()
    page.locator('.bc-host [data-command="switch"]').click()
    page.locator('.bc-modal .bc-cell').first.wait_for()
    page.locator('.bc-modal [data-piece="0"]').click()
    page.locator('.bc-modal .bc-cell.legal').first.click()
    page.wait_for_function(
        "() => document.querySelector('.bc-modal [data-score]').textContent.trim() !== '0'"
    )
    cascade_piece = page.locator('.bc-modal [data-piece]:not([disabled])').first
    cascade_piece.click()
    rotate = page.locator('.bc-modal [data-command="rotate"]')
    rotate.click()
    check(
        '90 degree orientation' in cascade_piece.get_attribute('aria-label'),
        'Cascade selection is rotated before a new seed is accepted',
    )
    page.on(
        'dialog',
        lambda dialog: dialog.accept('FLASH-27') if dialog.type == 'prompt' else dialog.accept(),
    )
    page.locator('.bc-modal [data-command="new"]').click()
    page.wait_for_function('''() =>
        document.querySelector('.bc-modal [data-score]')?.textContent.trim() === '0' &&
        document.querySelector('.bc-modal [data-piece="0"]')?.getAttribute('aria-pressed') === 'false' &&
        document.querySelector('.bc-modal [data-selection-title]')?.textContent.trim() === 'Select a tray piece'
    ''')
    check(
        page.locator('.bc-modal [data-piece="0"]').get_attribute('aria-pressed') == 'false'
        and page.locator('.bc-modal [data-selection-title]').inner_text().strip() == 'Select a tray piece',
        'Accepted Cascade new seed clears its prior selection and rotation',
    )
    context.close()
    print("PASS", len(checks), "Block Cabinet browser assertions.")
    browser.close()
