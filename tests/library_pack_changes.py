"""Exercise the visible Library against real Workshop imports in a second tab."""
import json
from pathlib import Path

from playwright.sync_api import expect

HERE = Path(__file__).resolve().parents[1]
MATCH = "Lantern proof"
OPEN = '.puzzle-card [data-action="open"]'


def fixture(letter, count, revision=1):
    sample = json.loads((HERE / "examples/twelve-families.json").read_text())
    template = next(p for p in sample["puzzles"] if p["type"] == "binary")
    return {
        "schemaVersion": 1, "version": revision, "id": f"lantern-{letter}",
        "title": f"Lantern shelf {letter}",
        "puzzles": [
            {**template, "id": f"lantern-{letter}-{i:02}", "revision": revision,
             "title": f"{MATCH} {letter}-{i:02}"}
            for i in range(count)
        ],
    }


def keys(pack):
    return [f"{p['id']}@{p['revision']}" for p in pack["puzzles"]]


def run(browser, url):
    ctx = browser.new_context(viewport={"width": 390, "height": 900}, reduced_motion="reduce")
    try:
        reader, writer = ctx.new_page(), ctx.new_page()
        errors = []
        for page in (reader, writer):
            page.on("pageerror", lambda exc: errors.append(str(exc)))
        reader.goto(url.rstrip("/") + "/#/library")
        reader.locator("#library-browse-all").click()
        search = reader.locator("#library-search")
        search.fill(MATCH)
        expect(reader.locator(".empty")).to_be_visible()
        writer.goto(url.rstrip("/") + "/#/workshop")
        writer.get_by_role("button", name="Puzzle packs", exact=True).click()
        status, pager = reader.locator("#library-filter-status"), reader.locator("#library-show-more")

        def install(pack):
            writer.locator("#pack-input").set_input_files({
                "name": "fixture.json", "mimeType": "application/json",
                "buffer": json.dumps(pack).encode(),
            })
            writer.get_by_role("button", name="Keep browsing", exact=True).click(timeout=45000)

        def remove(pack):
            writer.get_by_role("button", name="Remove " + pack["title"], exact=True).click()
            writer.get_by_role("button", name="Remove pack", exact=True).click()

        def check(expected, limit):
            expect(status).to_contain_text(f"{len(expected)} puzzles")
            actual = reader.locator(OPEN).evaluate_all("(buttons) => buttons.map(b => b.dataset.id)")
            assert actual == expected[:limit] and len(actual) == len(set(actual)), (actual, expected)
            expect(search).to_have_value(MATCH)
            expect(pager).to_have_count(int(len(expected) > limit))

        def more(expected, old):
            pager.focus()
            reader.keyboard.press("Enter")
            check(expected, old + 24)
            expect(reader.locator(OPEN).nth(old)).to_be_focused()

        # Start empty, then import a pack without reloading or interacting with the reader.
        z, a, replacement = fixture("z", 58), fixture("a", 12), fixture("z", 30, 2)
        install(z)
        check(keys(z), 24)
        expect(search).to_be_focused()
        more(keys(z), 24)
        # An earlier storage key inserts cards ahead of the focused card. Preserve that
        # puzzle, not its old index. The next click must honor the new storage order.
        install(a)
        combined = keys(a) + keys(z)
        check(combined, 48)
        expect(reader.locator(OPEN).nth(len(keys(a)) + 24)).to_be_focused()
        more(combined, 48)
        # While a deleted card has focus there is no stale action and focus has a useful home.
        remove(z)
        check(keys(a), 72)
        expect(status).to_be_focused()
        install(replacement)
        check(keys(a) + keys(replacement), 72)
        remove(a)
        check(keys(replacement), 72)
        chosen = reader.locator(OPEN).first
        chosen.focus()
        reader.keyboard.press("Enter")
        reader.wait_for_function("key => AlibiDiagnostics.getCurrent()?.key === key",
                                 arg=keys(replacement)[0])
        assert not errors, errors
    finally:
        ctx.close()
