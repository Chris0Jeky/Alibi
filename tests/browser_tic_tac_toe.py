"""Actual Chromium controls for Tic-Tac-Toe; no hosted or physical-device claim."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'test-results/tic-tac-toe'
OUT.mkdir(parents=True, exist_ok=True)
checks = []
errors = []


def check(value, label):
    assert value, label
    checks.append(label)
    print("PASS", label, flush=True)


with sync_playwright() as playwright:
    launch = {"headless": True, "args": ["--no-sandbox"]}
    if os.environ.get("CHROMIUM_PATH"):
        launch["executable_path"] = os.environ["CHROMIUM_PATH"]
    elif Path("/usr/bin/chromium").exists():
        launch["executable_path"] = "/usr/bin/chromium"
    browser = playwright.chromium.launch(**launch)
    context = browser.new_context(
        viewport={"width": 390, "height": 844},
        accept_downloads=True,
        reduced_motion="no-preference",
    )
    page = context.new_page()
    page.set_default_timeout(7000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    # Backup restore needs a real origin; opaque set_content pages intentionally use session storage.
    if os.environ.get('ALIBI_URL'):
        page.goto(os.environ['ALIBI_URL'])
        page.wait_for_function('()=>navigator.serviceWorker.controller && AlibiDiagnostics.getStatus().offlineReady')
    else:
        page.set_content(
            (ROOT / "alibi-deluxe-play.html").read_text(encoding="utf-8"),
            wait_until="load",
        )
    page.wait_for_function("() => globalThis.AlibiDiagnostics")

    def action(name, extra=""):
        page.locator('[data-action="' + name + '"]' + extra + ":visible").first.click()

    def route(path):
        page.evaluate("(value) => (location.hash = value)", path)
        page.wait_for_timeout(180)

    route("/salon/tictactoe")
    check(page.locator(".tictactoe-cell").count() == 9, "Tic-Tac-Toe renders nine actual cells")
    check(page.locator(".tictactoe-cell.winning").count() == 0, "Unfinished board does not highlight an empty winning line")
    labels = page.locator(".tictactoe-cell").evaluate_all(
        "els => els.map(e => e.getAttribute('aria-label'))"
    )
    check(
        all(label.startswith("Row ") and ", column " in label for label in labels),
        "Tic-Tac-Toe cells expose row and column labels",
    )
    check(
        page.locator('[data-action="club-tictactoe-mode"]').count() == 2,
        "Tic-Tac-Toe exposes bot and local modes",
    )
    mode_state = page.locator('[data-action="club-tictactoe-mode"]').evaluate_all(
        "els => els.map(e => e.getAttribute('aria-pressed'))"
    )
    check(mode_state == ["true", "false"], "Tic-Tac-Toe exposes the selected mode to assistive technology")
    page.locator('.tictactoe-cell:not([disabled])').first.click()
    page.wait_for_function(
        "() => AlibiClub.diagnostics().state.runs.tictactoe.log.length === 2"
    )
    check(
        not page.evaluate("() => AlibiClub.diagnostics().botPending"),
        "Keeper replies through the offline worker",
    )
    check(
        page.evaluate("() => AlibiClub.diagnostics().state.runs.tictactoe.log.length") == 2,
        "Bot reply is part of the persisted replay",
    )
    active_id = page.evaluate("() => document.activeElement && document.activeElement.id")
    check(
        active_id == "tictactoe-status",
        "A move keeps keyboard focus on the turn status after the keeper replies (active: " + str(active_id) + ")",
    )

    action("club-tictactoe-mode", '[data-value="local"]')
    check(page.locator("dialog[open]").count() == 1, "Changing mode asks before clearing a match")
    action("club-reset-confirm")
    page.wait_for_timeout(120)
    check(
        page.evaluate("() => AlibiClub.diagnostics().state.runs.tictactoe.mode") == "local",
        "Local two-player mode is selectable",
    )
    check(
        page.evaluate("() => AlibiClub.diagnostics().state.runs.tictactoe.log.length") == 0,
        "Mode change starts a fresh replay after confirmation",
    )

    for cell in [0, 3, 1, 4, 2]:
        page.locator('.tictactoe-cell[data-cell="' + str(cell) + '"]').click()
    check("X wins" in page.locator(".tic-status").inner_text(), "Two players can finish through actual controls")
    check(
        any(record["type"] == "tictactoe" for record in page.evaluate("() => AlibiClub.diagnostics().state.records")),
        "Completed Tic-Tac-Toe enters the local Club journal",
    )
    route("/club")
    check(page.locator(".club-game-records").count() == 1, "Club journal renders completed Games Room records")
    check("Two at the table" in page.locator(".club-game-records").inner_text(), "Club journal names the completed Tic-Tac-Toe mode")
    check("X wins" in page.locator(".club-game-records").inner_text(), "Club journal labels the Tic-Tac-Toe outcome")
    if os.environ.get('ALIBI_URL'):
        imported = page.evaluate(
            """() => {
                const value = AlibiClub.diagnostics().state;
                value.records = [
                    {
                        id: 'imported-date',
                        type: 'tictactoe',
                        label: 'Imported record',
                        score: 0,
                        date: '<b>spoof</b>',
                    },
                    ...Array.from({length: 20}, (_, index) => ({
                        id: `retained-${index}`,
                        type: 'tictactoe',
                        label: `Retained record ${index + 1}`,
                        score: index,
                        date: '2026-09-10',
                    })),
                ];
                return value;
            }"""
        )
        page.evaluate("value => AlibiClub.reviewBackup(value)", imported)
        check(page.locator("dialog[open]").count() == 1, "Imported Club save requires explicit confirmation")
        action("club-restore-confirm")
        page.wait_for_timeout(180)
        check(
            page.locator(".club-game-records .record-table small b").count() == 0,
            "Imported record dates cannot create markup",
        )
        check(
            any(
                "<b>spoof" in text
                for text in page.locator(".club-game-records .record-table small").all_text_contents()
            ),
            "Imported record date remains visible as text",
        )
        check(
            page.locator(".club-game-records .record-table > div").count() == 21,
            "Club journal exposes all 21 retained completed games",
        )
        check(
            "Retained record 20" in page.locator(".club-game-records").inner_text(),
            "Club journal exposes the oldest retained record beyond the former 20-record view",
        )
    route("/salon/tictactoe")
    action("club-undo", '[data-id="tictactoe"]')
    check("X wins" not in page.locator(".tic-status").inner_text(), "Undo reopens a finished local match")
    action("club-tictactoe-mode", '[data-value="bot"]')
    check(page.locator("dialog[open]").count() == 1, "Changing mode confirms before dropping redo history")
    page.locator('dialog[open] [data-action="close-dialog"]').last.click()
    check(
        page.evaluate("() => AlibiClub.diagnostics().state.runs.tictactoe.mode") == "local"
        and page.evaluate("() => AlibiClub.diagnostics().state.runs.tictactoe.redo.length") == 1,
        "Cancelling the mode change preserves the undone move",
    )
    action("club-redo", '[data-id="tictactoe"]')
    check("X wins" in page.locator(".tic-status").inner_text(), "Redo restores the finished local match")
    if os.environ.get('ALIBI_URL'):
        page.wait_for_timeout(600)
        context.set_offline(True)
        page.reload()
        page.wait_for_selector('.tic-status')
        check('X wins' in page.locator('.tic-status').inner_text(), 'Finished match persists through real-origin offline reload')
        context.set_offline(False)

        synthetic = page.evaluate(
            """() => {
                const value = AlibiClub.diagnostics().state;
                value.records = [
                    ...Array.from({ length: 98 }, (_, index) => ({
                        id: `synthetic-tictactoe-${index + 1}`,
                        type: 'tictactoe',
                        label: `Synthetic later Tic-Tac-Toe ${index + 1}`,
                        score: index % 2,
                        date: '2026-10-25',
                    })),
                    {
                        id: 'synthetic-old-duel-completion',
                        type: 'duel',
                        label: 'Synthetic older Duel completion',
                        score: 1,
                        date: '2026-10-01',
                    },
                    {
                        id: 'synthetic-old-borough-completion',
                        type: 'borough',
                        label: 'SYNTHETIC-OLD-TOWN',
                        score: 600,
                        date: '2026-10-01',
                    },
                ];
                delete value.cleared;
                value.runs.tictactoe = {
                    ...value.runs.tictactoe,
                    mode: 'local',
                    log: [],
                    redo: [],
                };
                return value;
            }"""
        )
        page.evaluate("value => AlibiClub.reviewBackup(value)", synthetic)
        check(
            page.locator("dialog[open]").count() == 1,
            "Synthetic 100-record progress is loaded through Club's explicit restore confirmation",
        )
        action("club-restore-confirm")
        page.wait_for_function(
            """() => {
                const state = AlibiClub.diagnostics().state;
                return state.records.length === 100 &&
                    state.records.slice(0, 98).every(row => row.type === 'tictactoe') &&
                    state.records[98].type === 'duel' && state.records[99].type === 'borough' &&
                    state.boroughBests?.some(row => row.label === 'SYNTHETIC-OLD-TOWN' && row.score === 600) &&
                    !Object.hasOwn(state, 'cleared') &&
                    state.runs.tictactoe.mode === 'local' && state.runs.tictactoe.log.length === 0;
            }"""
        )
        route("/club")
        check(
            page.locator(".club-stamp").filter(has_text="A seat at the table").locator("small").inner_text()
            == "COLLECTED",
            "Synthetic older Duel completion initially earns its stamp",
        )
        check(
            page.locator(".club-stamp").filter(has_text="Town planner").locator("small").inner_text()
            == "COLLECTED",
            "Synthetic older Borough completion initially earns its stamp",
        )

        route("/salon/tictactoe")
        for cell in [0, 3, 1, 4, 2]:
            page.locator('.tictactoe-cell[data-cell="' + str(cell) + '"]').click()
        page.wait_for_function(
            "() => AlibiClub.diagnostics().state.cleared?.includes('borough:')"
        )
        after_first = page.evaluate("() => AlibiClub.diagnostics().state")
        check(
            len(after_first["records"]) == 100
            and not any(row["type"] == "borough" for row in after_first["records"])
            and any(row["type"] == "duel" for row in after_first["records"]),
            "First local win prunes only the oldest synthetic Borough row",
        )
        check(
            any(
                row["label"] == "SYNTHETIC-OLD-TOWN" and row["score"] == 600
                for row in after_first["boroughBests"]
            ),
            "The separate Borough personal-best table keeps the synthetic score after journal pruning",
        )
        check(
            "borough:" in after_first["cleared"] and "duel:" not in after_first["cleared"],
            "First local win durably promotes the pruned Borough marker",
        )

        action("club-restart", '[data-id="tictactoe"]')
        page.wait_for_function(
            "() => AlibiClub.diagnostics().state.runs.tictactoe.log.length === 0"
        )
        for cell in [2, 5, 1, 4, 0]:
            page.locator('.tictactoe-cell[data-cell="' + str(cell) + '"]').click()
        page.wait_for_function(
            """() => {
                const state = AlibiClub.diagnostics().state;
                return state.cleared?.includes('duel:') && state.cleared.includes('borough:') &&
                    state.boroughBests?.some(row => row.label === 'SYNTHETIC-OLD-TOWN' && row.score === 600);
            }"""
        )
        after_second = page.evaluate("() => AlibiClub.diagnostics().state")
        played_ids = [
            row["id"]
            for row in after_second["records"]
            if row["type"] == "tictactoe" and row["id"].startswith("tictactoe:")
        ]
        check(
            len(after_second["records"]) == 100
            and not any(row["type"] in ("duel", "borough") for row in after_second["records"]),
            "Second distinct local win prunes the older synthetic Duel row within the journal cap",
        )
        check(
            len(played_ids) == 2 and len(set(played_ids)) == 2,
            "Different winning move logs create two distinct local journal records",
        )
        check(
            set(after_second["cleared"]) == {"duel:", "borough:"},
            "Both pruned progress markers remain in the Club save",
        )
        route("/club")
        for stamp in ("A seat at the table", "Town planner"):
            check(
                page.locator(".club-stamp").filter(has_text=stamp).locator("small").inner_text()
                == "COLLECTED",
                f"{stamp} remains collected after both older completions leave the journal",
            )

        route("/salon/tictactoe")
        page.evaluate("() => AlibiClub.flush()")
        context.set_offline(True)
        page.reload()
        page.wait_for_selector('.tic-status')
        page.wait_for_function(
            """() => {
                const status = AlibiClub.diagnostics();
                return status.storageMode === 'indexeddb' &&
                    status.state.cleared?.includes('duel:') &&
                    status.state.cleared.includes('borough:') &&
                    status.state.boroughBests?.some(row => row.label === 'SYNTHETIC-OLD-TOWN' && row.score === 600);
            }"""
        )
        check(
            "X wins" in page.locator('.tic-status').inner_text(),
            "Second distinct local win reloads from real-origin storage while offline",
        )
        route("/club")
        for stamp in ("A seat at the table", "Town planner"):
            check(
                page.locator(".club-stamp").filter(has_text=stamp).locator("small").inner_text()
                == "COLLECTED",
                f"{stamp} stays collected after the offline reload",
            )
        route("/salon/tictactoe")
        page.wait_for_selector('.tic-status')
    for width in (390, 1440):
        page.set_viewport_size({'width': width, 'height': 900})
        check(page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Tic-Tac-Toe fits {width}px')
        page.locator('.tic-panel').screenshot(path=str(OUT/f'board-{width}.png'))
    route("/salon")
    page.locator('.room-cards').wait_for()
    check(
        page.locator('.club-gamecard[data-id="tictactoe"]').count() == 1,
        "The games room advertises a distinct Tic-Tac-Toe game card",
    )
    check(not errors, "Tic-Tac-Toe controls produce no unhandled browser errors")
    print("PASS", len(checks), "Tic-Tac-Toe browser assertions.")
    browser.close()
