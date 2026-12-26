"""Core-cabinet regressions from the 0.14.1 browser audit, through real controls.

Covers library filters across families (M2, m4, m5), the crime-scene conclusion at 390px
(M3, m10, m9, p2), casebook chapter completion (M5, m24), journal links (M1 partial, m12),
touch versus keyboard copy (m8), the desk news count (m1), the issue report copy (m21) and
witness plurals (p1). Each check is recorded; the run fails at the end with every miss, so
a baseline build lists all regressions at once. Simulated viewports, not a physical device.

    npm start                      # serves dist/ on http://127.0.0.1:8797
    PYTHONUTF8=1 py -3 tests/browser_core_cabinet.py
"""
import json
import os
import re
from pathlib import Path

from official_fixture import official_puzzles, official_venue_count
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = os.environ.get("ALIBI_URL", "http://127.0.0.1:8797").rstrip("/")
OUT = Path(os.environ.get("ALIBI_RESULTS", str(ROOT / "test-results" / "core-cabinet")))
OUT.mkdir(parents=True, exist_ok=True)
PUZZLES = {p["id"]: p for p in official_puzzles()}
BOOKS = json.loads((ROOT / "content/casebooks.json").read_text(encoding="utf-8"))
BELLWEATHER = next(b for b in BOOKS if b["id"] == "last-light-at-bellweather")
SUN_AND_MOON = sum(p["type"] == "binary" for p in PUZZLES.values())
FUTOSHIKI = sum(p["type"] == "futoshiki" for p in PUZZLES.values())
SALT_COUNT = official_venue_count("salt")
passed: list[str] = []
failed: list[str] = []
errors: list[str] = []


def check(value, label):
    (passed if value else failed).append(label)
    print(("PASS " if value else "FAIL ") + label, flush=True)


def dismiss(page):
    page.wait_for_timeout(250)
    if page.locator("dialog[open]").count():
        page.locator('dialog[open] [data-action="close-dialog"]').first.click()
        page.wait_for_timeout(120)


def go(page, path):
    dismiss(page)
    page.evaluate("(p) => { location.hash = '#/' + p }", path)
    page.wait_for_timeout(300)


def play(page, key):
    go(page, "play/" + key)
    page.wait_for_function(
        "(id) => AlibiDiagnostics.getCurrent()?.puzzle.id === id", arg=key.split("@")[0]
    )
    dismiss(page)


def meta(page):
    return page.locator("#library-filter-status span").first.inner_text()


def culprit(p):
    room = p["rooms"][p["solution"][p["victim"]]]
    return next(
        x["id"]
        for x in p["people"]
        if x["id"] != p["victim"] and p["rooms"][p["solution"][x["id"]]] == room
    )


def in_view(page, selector):
    return page.evaluate(
        """(s) => { const e = document.querySelector(s); if (!e) return false;
        const r = e.getBoundingClientRect(), nav = document.querySelector('.mobile-nav');
        const bottom = nav && getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().top : innerHeight;
        return r.top >= 0 && r.top < bottom - 40; }""",
        selector,
    )


def library_checks(page, width, sidebar):
    go(page, "library/sudoku")
    page.locator("#difficulty-filter").select_option("Expert")
    page.locator("#status-filter").select_option("solved")
    check(meta(page) == "0 puzzles", f"{width}: empty result names only its count (m5)")
    check(
        page.locator("#library-clear-filters").inner_text().strip()
        == page.locator("#library-reset-filters").inner_text().strip(),
        f"{width}: both reset controls share one label (m5)",
    )
    check(
        "difficulty" in page.locator(".empty p").inner_text(),
        f"{width}: family empty state names filters that exist on the page (m5)",
    )
    if sidebar:
        page.locator('.sidebar .nav-types [data-id="lightup"]').click()
    else:
        go(page, "library/lightup")
    expect(page.locator(".page-head h1")).to_have_text("Lanterns.")
    check(
        page.locator("#difficulty-filter").input_value() == "all"
        and page.locator("#status-filter").input_value() == "all",
        f"{width}: Sudoku filters do not follow into Lanterns (M2)",
    )
    lanterns = sum(p["type"] == "lightup" for p in PUZZLES.values())
    check(meta(page).startswith(f"{lanterns} puzzles"), f"{width}: Lanterns lists every lantern puzzle (M2)")
    # Clearing filters from Browse all keeps the list and the chosen collection (m4).
    go(page, "library")
    page.locator('[data-action="browse-all"]').click()
    page.locator(".curation-collections > summary").click()
    page.locator('.curation-collections [data-action="curation-venue"][data-value="salt"]').click()
    page.locator("#library-search").fill("no-match-zzzz")
    expect(page.locator(".empty")).to_be_visible()
    page.locator("#library-clear-filters").click()
    page.wait_for_timeout(200)
    check(
        page.locator('[data-action="browse-all"]').count() == 0
        and meta(page).startswith(f"{SALT_COUNT} puzzles"),
        f"{width}: Reset filters keeps Browse all and its collection (m4)",
    )
    page.screenshot(path=str(OUT / f"library-reset-{width}.png"))


def scene_checks(page, width):
    p = PUZZLES["scene-01"]
    play(page, "scene-01@1")
    for person in p["people"]:
        page.locator(f'[data-action="person"][data-id="{person["id"]}"]').click()
        page.locator(f'[data-action="cell"][data-cell="{p["solution"][person["id"]]}"]').click()
    page.wait_for_timeout(200)
    banner = page.locator(".board-instruction").inner_text()
    check("final question" in banner, f"{width}: complete scene banner points to the conclusion (M3): {banner!r}")
    check(in_view(page, ".accusation"), f"{width}: completing the board brings the accusation into view (M3)")
    page.screenshot(path=str(OUT / f"scene-ready-{width}.png"))
    right = culprit(p)
    wrong = next(x["id"] for x in p["people"] if x["id"] not in (right, p["victim"]))
    page.locator(f'[data-action="choose-accuse"][data-id="{wrong}"]').click()
    page.locator('[data-action="submit-accuse"]').click()
    page.wait_for_timeout(200)
    feedback = page.locator(".feedback")
    check(
        feedback.count() == 1
        and "error" in (feedback.get_attribute("class") or "")
        and "not alone" in feedback.inner_text(),
        f"{width}: a wrong accusation says so explicitly (m10)",
    )
    page.screenshot(path=str(OUT / f"scene-wrong-{width}.png"))
    page.locator(f'[data-action="choose-accuse"][data-id="{right}"]').click()
    page.locator('[data-action="submit-accuse"]').click()
    expect(page.locator("dialog[open]")).to_be_visible()
    check(
        page.locator('dialog[open] a[href="#/journal"]').count() == 1,
        f"{width}: “Saved in your journal” links to the journal (M1)",
    )
    page.screenshot(path=str(OUT / f"scene-complete-{width}.png"))
    dismiss(page)
    check(
        "Another crime scene puzzle" in page.locator(".main-tools").inner_text(),
        f"{width}: follow-up names a crime scene puzzle in the singular (p2)",
    )
    expect(page.locator('.board-instruction')).to_contain_text('choose an option below')
    check(
        page.locator('[data-action="hint"], [data-action="check"]').count() == 0,
        f"{width}: a solved board offers no Hint or Check (m9)",
    )


def witness_plural(page, width):
    p = PUZZLES["witness-01"]
    play(page, "witness-01@1")
    page.locator(f'[data-action="choose-accuse"][data-id="{p["solution"]}"]').click()
    page.locator('[data-action="submit-accuse"]').click()
    expect(page.locator("dialog[open]")).to_be_visible()
    text = page.locator("dialog[open]").inner_text()
    expect(page.locator('dialog[open] [data-action="next"]')).to_contain_text('Another puzzle')
    check(
        "1 statements" not in text and "1 statement" in text,
        f"{width}: one true statement is singular (p1)",
    )
    dismiss(page)
    fits = page.locator('.main-tools [data-action="next"]').evaluate("e => e.scrollWidth <= e.clientWidth")
    check(fits, f"{width}: the longest way on fits its button")


def finished_family_label(page, width):
    family = [p for p in PUZZLES.values() if p['type'] == 'witness' and p['id'] != 'witness-01']
    page.evaluate('''puzzles => new Promise((resolve, reject) => {
      const request = indexedDB.open('alibi-device', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('runs', 'readwrite');
        const store = tx.objectStore('runs');
        store.clear();
        for (const puzzle of puzzles) {
          const key = puzzle.id + '@' + puzzle.revision;
          const value = {schemaVersion: 1, key, rev: 1, puzzle,
            state: AlibiCore.registry[puzzle.type].initial(puzzle), undo: [], redo: [],
            moves: 0, hints: 0, elapsed: 0, completedAt: null,
            firstCompletedAt: '2026-09-01T10:00:00.000Z',
            updatedAt: '2026-09-01T10:00:00.000Z', note: ''};
          store.put({key, value});
        }
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    })''', family)
    page.reload()
    page.wait_for_function('() => Boolean(window.AlibiDiagnostics)')
    page.evaluate('() => ALIBI_DEFERRED.ensure()')
    play(page, 'witness-01@1')
    page.locator(f'[data-action="choose-accuse"][data-id="{PUZZLES["witness-01"]["solution"]}"]').click()
    page.locator('[data-action="submit-accuse"]').click()
    expect(page.locator('dialog[open] [data-action="next"]')).to_have_text('View family list')
    dismiss(page)
    button = page.locator('.main-tools [data-action="next"]')
    expect(button).to_have_text('View family list')
    expect(page.locator('.board-instruction')).to_contain_text('choose an option below')
    page.screenshot(path=str(OUT / f'finished-family-{width}.png'), full_page=True)
    page.locator('.play-end [data-action="review-record"]').click()
    expect(page.locator('dialog[open] [data-action="next"]')).to_have_text('View family list')
    dismiss(page)
    button.click()
    page.wait_for_function('() => location.hash === "#/library/witness"')
    check(True, f'{width}: finished family labels and opens its family list')


def casebook_checks(page, width, phone):
    first = BELLWEATHER["chapters"][0]
    p = PUZZLES[first["id"]]
    go(page, f"casebooks/{BELLWEATHER['id']}")
    page.locator('.chapter[data-action="open"]').first.click()
    page.get_by_role("button", name="Continue to puzzle", exact=True).click()
    page.wait_for_function("(id) => AlibiDiagnostics.getCurrent()?.puzzle.id === id", arg=p["id"])
    dismiss(page)
    check(
        page.locator("#play-back").get_attribute("aria-label") == "Back to casebook",
        f"{width}: a chapter's way back names the casebook (m24)",
    )
    page.locator(f'[data-action="choose-accuse"][data-id="{p["solution"]}"]').click()
    page.locator('[data-action="submit-accuse"]').click()
    expect(page.locator("dialog[open]")).to_be_visible()
    title = page.locator("#dialog-title").inner_text()
    text = page.locator("dialog[open]").inner_text()
    check(title == "Chapter 1 of 6 complete.", f"{width}: chapter-aware completion title (M5): {title!r}")
    check("Case closed" not in text, f"{width}: an early chapter does not close the case (M5)")
    check(text.count(first["revelation"]) == 1, f"{width}: the revelation appears once in the dialog (M5)")
    page.screenshot(path=str(OUT / f"bellweather-ch1-{width}.png"))
    page.locator('dialog[open] [data-action="next"]').click()
    page.wait_for_selector(".story-page")
    story = page.locator(".story-page").inner_text()
    second = BELLWEATHER["chapters"][1]
    check(
        "CHAPTER 2 OF 6" in story and second["brief"] in story,
        f"{width}: next opens chapter 2 (M5)",
    )
    check(first["revelation"] not in story, f"{width}: the chapter 1 revelation is not repeated (M5)")
    page.screenshot(path=str(OUT / f"bellweather-next-{width}.png"))


def play_order_checks(page, width):
    """The board comes first, the tools stay in reach, and the one way back finds its shelf."""
    go(page, "library/binary")
    page.locator("#difficulty-filter").select_option("Gentle")
    card = page.locator('.puzzle-card [data-action="open"]').last
    card.scroll_into_view_if_needed()
    shelf = page.evaluate("scrollY")
    check(shelf > 0, f"{width}: the shelf is scrolled before a puzzle opens")
    card.click()
    page.wait_for_function("() => AlibiDiagnostics.getCurrent()?.puzzle.type === 'binary'")
    dismiss(page)
    page.locator("#play-back").click()
    page.wait_for_function("() => location.hash === '#/library/binary'")
    page.wait_for_function("(y) => Math.abs(scrollY - y) < 3", arg=shelf)
    check(
        page.locator("#difficulty-filter").input_value() == "Gentle",
        f"{width}: back returns to the filtered shelf at the same place",
    )
    go(page, "home")
    play(page, "binary-02@1")
    check(
        page.locator("#play-back").get_attribute("aria-label") == "Back to your desk",
        f"{width}: a puzzle opened from the desk leads back to it",
    )
    page.locator("#play-back").click()
    page.wait_for_function("() => location.hash === '#/home'")
    for pid in ("scene-02", "binary-01", "sudoku-01", "bridges-01"):
        play(page, f"{pid}@1")
        page.evaluate("scrollTo(0, 0)")
        box = page.evaluate("""() => {
            const top = (s) => document.querySelector(s)?.getBoundingClientRect().top;
            const board = document.querySelector('.grid-shell, .bridge-map').getBoundingClientRect();
            const later = ['.people-palette', '.board-instruction', '.controls > *'].map(top).filter((y) => y !== undefined);
            // In a laptop window the tools stand beside the board. Then none of them lies over it.
            const side = ['.people-palette', '.board-instruction', '.controls > *', '.main-tools'].map((s) => document.querySelector(s)?.getBoundingClientRect().left).filter((x) => x !== undefined);
            return {bottom: board.bottom, first: Math.min(...later), tools: top('.main-tools'), beside: Math.min(...side) >= board.right,
                back: document.querySelectorAll('[data-action="back-to-collection"]').length,
                undo: document.querySelectorAll('[data-action="undo"]').length};
        }""")
        check(box["beside"] or box["bottom"] <= box["first"], f"{width}: {pid} shows its board before people, help and controls {box}")
        check(box["beside"] or box["bottom"] <= box["tools"], f"{width}: {pid} keeps its whole board clear of the tools {box}")
        check(box["back"] == 1 and box["undo"] == 1, f"{width}: {pid} has one way back and one Undo {box}")
        page.screenshot(path=str(OUT / f"board-first-{pid}-{width}.png"))
    # A directly opened puzzle has no shelf behind it, so its family list stands in.
    page.reload()
    page.wait_for_function("() => window.AlibiDiagnostics?.getCurrent()")
    dismiss(page)
    page.locator("#play-back").click()
    page.wait_for_function("() => location.hash === '#/library/bridges'")
    check(True, f"{width}: a directly opened puzzle leads back to its family")
    # The way on is on screen as soon as the completion dialog closes.
    p = PUZZLES["binary-01"]
    play(page, "binary-01@1")
    for value in (0, 1):
        page.locator(f'[data-action="symbol"][data-value="{value}"]').click()
        for i, v in enumerate(p["solution"]):
            if v == value and p["givens"][i] == -1:
                page.locator(f'[data-action="cell"][data-cell="{i}"]').click()
    expect(page.locator("#dialog-title")).to_have_text("Puzzle solved.")
    dismiss(page)
    way = page.evaluate("""() => { const all = document.querySelectorAll('#app [data-action="next"]');
        const r = all[0].getBoundingClientRect();
        return {n: all.length, seen: r.top >= 0 && r.bottom <= innerHeight && all[0].contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))}; }""")
    check(way == {"n": 1, "seen": True}, f"{width}: one way on, visible after solving {way}")
    check(
        page.locator('#app [data-action="back-to-collection"]').count() == 1,
        f"{width}: a solved puzzle still has one way back",
    )
    if width <= 800:
        page.evaluate("document.body.classList.add('club-zen'); scrollTo(0, 1e6)")
        clear = page.evaluate("""() => document.querySelector('#main').getBoundingClientRect().bottom
            - parseFloat(getComputedStyle(document.querySelector('#main')).paddingBottom)
            <= document.querySelector('.main-tools').getBoundingClientRect().top""")
        check(clear, f"{width}: Zen keeps the end of the page clear of the tools")
        page.evaluate("document.body.classList.remove('club-zen'); document.documentElement.dataset.theme = 'night'")
        ink = page.locator('.main-tools [data-action="next"]').evaluate(
            "e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor].map(c => c.match(/\\d+/g).slice(0, 3)"
            ".reduce((sum, v, i) => { v /= 255; return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.03928 ? v / 12.92"
            " : ((v + 0.055) / 1.055) ** 2.4); }, 0)).sort((a, b) => b - a)")
        check((ink[0] + 0.05) / (ink[1] + 0.05) >= 4.5, f"{width}: the way on reads at night {ink}")
        page.evaluate("document.documentElement.dataset.theme = 'light'")
    # Arrow keys keep the chosen square clear of the sticky tools and the phone dock.
    size = page.viewport_size
    page.set_viewport_size({"width": width, "height": 600})
    play(page, "binary-02@1")
    page.locator("#cell-0").focus()
    for _ in range(PUZZLES["binary-02"]["size"] - 1):
        page.keyboard.press("ArrowDown")
    seen = page.evaluate("""() => { const r = document.activeElement.getBoundingClientRect(),
        x = r.x + r.width / 2;
        return [document.activeElement.id, ...[r.top + 3, r.bottom - 3].map((y) =>
            document.activeElement.contains(document.elementFromPoint(x, y)))]; }""")
    check(seen[0].startswith("cell-") and seen[1:] == [True, True], f"{width}: the focused square is in full view {seen}")
    # A pause covers a wrong conclusion too, and its way back is on screen.
    play(page, "witness-02@1")
    wrong = next(i for i in range(len(PUZZLES["witness-02"]["people"])) if i != PUZZLES["witness-02"]["solution"])
    page.locator(f'[data-action="choose-accuse"][data-id="{wrong}"]').click()
    page.locator('[data-action="submit-accuse"]').click()
    check(page.locator(".feedback").count() == 1, f"{width}: a wrong conclusion is answered")
    page.keyboard.press("Escape")
    paused = page.evaluate("""() => { const b = document.querySelector('.paused-cover button'),
        r = b.getBoundingClientRect();
        return {focus: document.activeElement === b, seen: r.top >= 0 && r.bottom <= innerHeight,
            left: document.querySelectorAll('.feedback, .accusation').length}; }""")
    check(paused == {"focus": True, "seen": True, "left": 0}, f"{width}: a pause hides the reply and shows the way back {paused}")
    page.locator('.evidence-tab[data-value="notes"]').click()
    notes = page.evaluate("(() => { const r = document.querySelector('.evidence-tab').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()")
    check(notes, f"{width}: a tab used during a pause stays in view")
    check(page.evaluate("document.activeElement.dataset.value") == "notes", f"{width}: and keeps the focus")
    # Safari does not focus a button that is tapped; a click from a script does not either.
    page.locator(".paused-cover button").focus()
    page.locator(".evidence-tab").first.scroll_into_view_if_needed()
    before = page.evaluate("scrollY")
    page.evaluate("document.querySelector('.evidence-tab:not(.active)').click()")
    check(abs(page.evaluate("scrollY") - before) < 2, f"{width}: also when the tap gives it no focus")
    page.keyboard.press("Escape")
    page.set_viewport_size(size)


def journal_checks(page, width):
    go(page, "journal")
    check(page.locator(".stat-card strong").first.inner_text() != "0", f"{width}: journal counts solved puzzles")
    check(
        "A fresh page" not in page.locator("#main").inner_text(),
        f"{width}: no fresh-page copy once puzzles are solved (m12)",
    )
    check(page.locator('#main a[href="#/club"]').count() >= 1, f"{width}: Your journal links to the Club journal (M1)")
    page.screenshot(path=str(OUT / f"journal-{width}.png"))
    go(page, "club")
    check(page.locator('#main a[href="#/journal"]').count() >= 1, f"{width}: Club journal links back to Your journal (M1)")


def home_checks(page, width):
    go(page, "home")
    news = page.locator(".news-features").inner_text()
    check(f"Explore all {SUN_AND_MOON} Sun & Moon puzzles" in news, f"{width}: desk news counts Sun & Moon from the catalogue (m1)")
    check(f"Explore all {FUTOSHIKI} Futoshiki puzzles" in news, f"{width}: desk news counts Futoshiki from the catalogue")
    page.locator('[data-action="feedback-report"]').first.click()
    text = page.locator("dialog[open]").inner_text()
    check(
        "stored solution" not in text and "board state" not in text,
        f"{width}: report copy without an open puzzle matches its export (m21)",
    )
    dismiss(page)


def keyboard_is_clipped(page):
    return page.locator(".board-column .kb").evaluate_all("""nodes => nodes.length > 0 && nodes.every(node => {
        const style = getComputedStyle(node);
        return style.display !== 'none' && style.clipPath === 'inset(50%)';
    })""")


def touch_copy(page, width, touch):
    play(page, "network-01@1")
    board = page.locator(".board-column").inner_text()
    if touch:
        board = page.locator(".board-instruction").inner_text()
        check(
            not re.search(r"Right-click|Shift\+Enter|Arrows? move", board),
            f"{width}: touch network copy has no mouse or keyboard instructions (m8)",
        )
        check(board.count("clockwise") == 1, f"{width}: the network instruction appears once (m8)")
        check(keyboard_is_clipped(page), f"{width}: touch network clips keyboard help without removing accessible text (m8)")
        page.screenshot(path=str(OUT / f"network-touch-{width}.png"))
        play(page, "sudoku-01@1")
        check(keyboard_is_clipped(page), f"{width}: touch Sudoku clips keyboard help without removing accessible text (m8)")
    else:
        check("Shift+Enter" in board, f"{width}: desktop network copy keeps its keyboard help (m8)")


def run():
    with sync_playwright() as pw:
        launch = {"headless": True, "args": ["--no-sandbox"]}
        if os.environ.get("CHROMIUM_PATH"):
            launch["executable_path"] = os.environ["CHROMIUM_PATH"]
        elif Path("/usr/bin/chromium").exists():
            launch["executable_path"] = "/usr/bin/chromium"
        browser = pw.chromium.launch(**launch)
        try:
            for width, touch in ((390, True), (1280, False)):
                options = {"viewport": {"width": width, "height": 844 if touch else 800}, "reduced_motion": "reduce"}
                if touch:
                    options.update(has_touch=True, is_mobile=True)
                context = browser.new_context(**options)
                context.route("**/assets/pulseboard.*.js", lambda route: route.abort())
                # The ordinary scene page, which stands in when the lamplit table cannot load.
                context.route("**/assets/table.*.js", lambda route: route.abort())
                page = context.new_page()
                page.set_default_timeout(8000)
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(URL + "/#/home")
                page.wait_for_function("() => Boolean(window.AlibiDiagnostics)")
                for section in (
                    lambda: library_checks(page, width, sidebar=not touch),
                    lambda: scene_checks(page, width),
                    lambda: witness_plural(page, width),
                    lambda: casebook_checks(page, width, phone=touch),
                    lambda: play_order_checks(page, width),
                    lambda: journal_checks(page, width),
                    lambda: home_checks(page, width),
                    lambda: touch_copy(page, width, touch),
                    lambda: finished_family_label(page, width),
                ):
                    try:
                        section()
                    except Exception as error:  # a broken section is a failure, not a stop
                        check(False, f"{width}: section raised {type(error).__name__}: {error}")
                context.close()
        finally:
            browser.close()
    check(not errors, f"no page errors {errors[:3]}")
    receipt = {"passed": not failed, "checks": passed, "failed": failed, "url": URL,
               "scope": "real Chromium controls, simulated 390px touch and 1280px desktop; not a physical device"}
    (OUT / "receipt.json").write_text(json.dumps(receipt, indent=2), encoding="utf-8")
    print(f"{len(passed)} passed, {len(failed)} failed", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(run())
