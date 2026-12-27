r"""Bounded real-origin acceptance checks for Alibi.

It uses a fresh persistent Chromium profile per scenario, so it does not touch
an existing browser profile.
Run with the repository venv's Python/Playwright, for example:

    python tests/browser_origin.py

Set ALIBI_ROOT when this file is outside the checkout (the default assumes a
copy under tests/), and ALIBI_URL for a hosted origin. Evidence is written only
under ROOT/test-results/browser-origin (or ALIBI_RESULTS).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from official_fixture import OFFICIAL_COUNT
from origin_sw_diagnostics import (
    CLAIM_GAP,
    SW_SNAPSHOT_JS,
    classify_sw_snapshot,
    format_sw_snapshot,
)
from typing import Any, Callable
from urllib.parse import urljoin

from playwright.sync_api import (
    BrowserContext,
    Error as PlaywrightError,
    Page,
    sync_playwright,
)

ROOT = Path(os.environ.get("ALIBI_ROOT", Path(__file__).resolve().parents[1])).resolve()
BASE = os.environ.get("ALIBI_URL", "http://127.0.0.1:8797/")
BASE = BASE if BASE.endswith("/") else BASE + "/"
RESULTS = Path(os.environ.get("ALIBI_RESULTS", ROOT / "test-results" / "browser-origin"))
RESULTS.mkdir(parents=True, exist_ok=True)
CHROMIUM_PATH = os.environ.get("CHROMIUM_PATH")
TIMEOUT_MS = int(os.environ.get("ALIBI_TIMEOUT_MS", "10000"))
IDB_TIMEOUT = float(os.environ.get("ALIBI_IDB_TIMEOUT", "10"))
SW_TIMEOUT = float(os.environ.get("ALIBI_SW_TIMEOUT", "45"))
SEED_PAGE = urljoin(BASE, "manifest.webmanifest")
ORIGIN_SCENARIOS = (
    "durability",
    "backup_restore",
    "cross_tab",
    "family_label_cross_tab",
    "workshop_draft_cross_tab",
    "workshop_draft_restore_fence",
    "keyboard",
    "touch_stroke",
    "offline",
    "shared_paths",
    "unknown_paths",
    "malformed_draft",
    "malformed_persisted",
    "room_host",
    "room_version",
    "quarantined_run",
    "legacy_browser_recovery",
    "broadcast_readback",
    "cabinet_export_race",
    "cabinet_export_snapshot",
    "inactive_broadcast",
    "newer_database",
    "club_read_abort",
    "club_conflict",
    "club_api_conflict",
    "club_conflict_zen_exit",
    "rehearsal",
)

checks: list[str] = []
errors: list[dict[str, str]] = []
logs: list[dict[str, str]] = []
active_pages: list[Page] = []
runtime_info: dict[str, Any] = {}
started = time.monotonic()


def check(value: Any, label: str) -> None:
    if not value:
        raise AssertionError(label)
    checks.append(label)
    print(f"PASS {label}", flush=True)


def note(label: str) -> None:
    checks.append(label)
    print(f"PASS {label}", flush=True)


def page_errors(page: Page, scenario: str) -> None:
    def on_error(error: Exception) -> None:
        errors.append({"scenario": scenario, "message": str(error)})
    page.on("pageerror", on_error)
    page.on(
        "console",
        lambda message: logs.append(
            {"scenario": scenario, "type": message.type, "message": message.text}
        )
        if message.type in {"error", "warning"}
        else None,
    )


def launch_profile(pw: Any, profile: Path, **options: Any) -> BrowserContext:
    launch: dict[str, Any] = {
        "headless": True,
        "viewport": {"width": 390, "height": 900},
        "accept_downloads": True,
        "reduced_motion": "reduce",
        "service_workers": "allow",
        "args": ["--no-sandbox"],
        **options,
    }
    if CHROMIUM_PATH:
        launch["executable_path"] = CHROMIUM_PATH
    elif Path("/usr/bin/chromium").exists():
        launch["executable_path"] = "/usr/bin/chromium"
    return pw.chromium.launch_persistent_context(str(profile), **launch)


def new_page(context: BrowserContext, scenario: str) -> Page:
    page = context.new_page()
    page.set_default_timeout(TIMEOUT_MS)
    page_errors(page, scenario)
    active_pages.append(page)
    return page


def wait_diag(page: Page) -> None:
    wait_page(page, "Boolean(window.AlibiDiagnostics)", what="AlibiDiagnostics")
    page.wait_for_timeout(100)


def boot(page: Page, require_indexeddb: bool = True) -> None:
    page.goto(BASE, wait_until="domcontentloaded", timeout=TIMEOUT_MS)
    wait_diag(page)
    runtime_info.update(
        page.evaluate(
            """() => ({
              build: globalThis.ALIBI_CONFIG?.build,
              version: globalThis.ALIBI_CONFIG?.version,
              userAgent: navigator.userAgent
            })"""
        )
    )
    check(page.title().startswith("Alibi"), "application boots on real origin")
    check(
        page.evaluate("()=>AlibiPlatform.build.target==='web' && !AlibiPlatform.capabilities().nativeHost && typeof Capacitor==='undefined'"),
        "real-origin PWA installs its explicit browser platform",
    )
    counts = page.evaluate("AlibiDiagnostics.getCounts()")
    check(counts["puzzles"] == OFFICIAL_COUNT, "real-origin catalogue matches the official registry")
    check(counts["types"] == 13, "real-origin catalogue has thirteen engines")
    if require_indexeddb:
        check(
            page.evaluate("AlibiDiagnostics.storage") == "indexeddb",
            "real-origin storage uses IndexedDB",
        )


def dismiss_dialog(page: Page) -> None:
    dialog = page.locator("dialog[open]")
    if not dialog.count():
        return
    close = dialog.locator('[data-action="close-dialog"]')
    if close.count():
        close.first.click()
    else:
        page.keyboard.press("Escape")
    page.wait_for_timeout(80)


def route(page: Page, path: str) -> None:
    dismiss_dialog(page)
    page.evaluate("(path) => { location.hash = '#/' + path; }", path)
    page.wait_for_timeout(120)
    if path.startswith("play/"):
        puzzle_id = path.split("/", 1)[1].split("@", 1)[0]
        wait_page(
            page,
            "(id) => window.AlibiDiagnostics?.getCurrent()?.puzzle.id === id",
            arg=puzzle_id,
            what=f"route {path}",
        )
    else:
        wait_page(
            page,
            "(path) => location.hash.replace(/^#\\/?/, '').startsWith(path)",
            arg=path,
            what=f"route {path}",
        )
    dismiss_dialog(page)


def read_idb(page: Page, store: str, key: str | None = None) -> Any:
    return page.evaluate(
        """({store, key}) => new Promise((resolve, reject) => {
          const request = indexedDB.open('alibi-device');
          request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
          request.onsuccess = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(store)) {
              db.close();
              resolve(null);
              return;
            }
            const tx = db.transaction(store, 'readonly');
            const source = tx.objectStore(store);
            const read = key === null ? source.getAll() : source.get(key);
            read.onerror = () => reject(read.error || new Error('IndexedDB read failed'));
            read.onsuccess = () => {
              const value = key === null ? read.result.map((x) => x.value) : read.result?.value;
              db.close();
              resolve(value ?? null);
            };
          };
        })""",
        {"store": store, "key": key},
    )


def wait_page(
    page: Page,
    expression: str,
    arg: Any = None,
    *,
    what: str = "browser condition",
    timeout_seconds: float | None = None,
) -> Any:
    deadline = time.monotonic() + (IDB_TIMEOUT if timeout_seconds is None else timeout_seconds)
    last: Any = None
    while time.monotonic() < deadline:
        try:
            last = page.evaluate(expression, arg)
            if last:
                return last
        except PlaywrightError:
            pass
        page.wait_for_timeout(100)
    raise AssertionError(f"{what} did not settle; last={last!r}")


def print_sw_snapshot(page: Page, label: str, elapsed: float | None = None) -> None:
    suffix = f" after {elapsed:.2f}s" if elapsed is not None else ""
    try:
        snapshot = page.evaluate(SW_SNAPSHOT_JS)
    except Exception as error:
        print(f"SW DEBUG {label}{suffix}: snapshot failed: {error}", flush=True)
        return
    print(f"SW DEBUG {label}{suffix}: {format_sw_snapshot(snapshot)}", flush=True)


def wait_sw_controlled(page: Page, label: str) -> None:
    """Require offline readiness and a controller, recovering one claim gap.

    An active worker whose clients.claim() missed the current document is a
    legal browser state until the next navigation. Only that diagnosed shape
    gets one reload; the final controller wait remains strict.
    """
    started = time.monotonic()
    try:
        wait_page(
            page,
            "AlibiDiagnostics.getStatus().offlineReady === true",
            what="offline-ready registration",
            timeout_seconds=SW_TIMEOUT,
        )
    except AssertionError:
        print_sw_snapshot(page, label, time.monotonic() - started)
        raise
    try:
        snapshot = page.evaluate(SW_SNAPSHOT_JS)
    except Exception as error:
        print(
            f"SW DEBUG {label} after {time.monotonic() - started:.2f}s: snapshot failed: {error}",
            flush=True,
        )
        raise
    classification = classify_sw_snapshot(snapshot)
    print(
        f"SW READY {label} offlineReady in {time.monotonic() - started:.2f}s: "
        f"{format_sw_snapshot(snapshot)}",
        flush=True,
    )
    if classification == CLAIM_GAP:
        print(
            f"SW RECOVERY {label}: active worker did not claim this document; reloading once",
            flush=True,
        )
        page.reload(wait_until="domcontentloaded", timeout=TIMEOUT_MS)
        wait_diag(page)
        dismiss_dialog(page)
    try:
        wait_page(
            page,
            "() => Boolean(navigator.serviceWorker?.controller)",
            what="service worker controller",
        )
    except AssertionError:
        print_sw_snapshot(page, label, time.monotonic() - started)
        raise


def wait_idb(
    page: Page,
    store: str,
    key: str,
    predicate: Callable[[Any], bool],
    label: str,
) -> Any:
    deadline = time.monotonic() + IDB_TIMEOUT
    last: Any = None
    while time.monotonic() < deadline:
        try:
            last = read_idb(page, store, key)
            if predicate(last):
                note(label)
                return last
        except PlaywrightError:
            pass
        page.wait_for_timeout(100)
    raise AssertionError(f"{label}: IndexedDB value did not settle; last={last!r}")


def wait_status(page: Page, predicate: Callable[[Any], bool], label: str) -> Any:
    deadline = time.monotonic() + IDB_TIMEOUT
    last: Any = None
    while time.monotonic() < deadline:
        last = page.evaluate("AlibiDiagnostics.getStatus()")
        if predicate(last):
            note(label)
            return last
        page.wait_for_timeout(100)
    raise AssertionError(f"{label}: status did not settle; last={last!r}")


def current(page: Page) -> dict[str, Any]:
    value = page.evaluate("AlibiDiagnostics.getCurrent()")
    if not value:
        raise AssertionError("AlibiDiagnostics has no current puzzle")
    return value


def cells(page: Page, enabled_only: bool = False) -> list[int]:
    locator = page.locator('[data-action="cell"][data-cell], .tb-cell')
    if enabled_only:
        return locator.evaluate_all(
            "(elements) => elements.filter((el) => !el.disabled && !el.ariaDisabled).map((el) => Number(el.dataset.cell))"
        )
    return locator.evaluate_all("(elements) => elements.map((el) => Number(el.dataset.cell))")


def move_first_cell(page: Page, label: str) -> tuple[int, dict[str, Any], dict[str, Any]]:
    enabled = cells(page, enabled_only=True)
    if len(enabled) < 1:
        raise AssertionError(f"{label}: no enabled board cell")
    cell = enabled[0]
    before = current(page)
    old = before["state"]["cells"][cell]
    page.locator(f'[data-action="cell"][data-cell="{cell}"]').click()
    wait_page(
        page,
        """({cell, old}) => {
          const c = AlibiDiagnostics.getCurrent();
          return c && c.state.cells[cell] !== old;
        }""",
        arg={"cell": cell, "old": old},
        what=f"{label} state change",
    )
    after = current(page)
    note(label)
    return cell, before, after


def move_second_cell(page: Page, label: str, first: int) -> int:
    enabled = [i for i in cells(page, enabled_only=True) if i != first]
    if not enabled:
        raise AssertionError(f"{label}: no second enabled board cell")
    cell = enabled[0]
    old = current(page)["state"]["cells"][cell]
    page.locator(f'[data-action="cell"][data-cell="{cell}"]').click()
    wait_page(
        page,
        """({cell, old}) => {
          const c = AlibiDiagnostics.getCurrent();
          return c && c.state.cells[cell] !== old;
        }""",
        arg={"cell": cell, "old": old},
        what=f"{label} state change",
    )
    note(label)
    return cell


def attempt_cell_without_save(page: Page, label: str, cell: int) -> None:
    old = current(page)["state"]["cells"][cell]
    page.locator(f'[data-action="cell"][data-cell="{cell}"]').click()
    page.wait_for_timeout(250)
    check(current(page)["state"]["cells"][cell] == old, label)


def wait_run(page: Page, key: str, rev: int, note_text: str | None = None) -> dict[str, Any]:
    def ready(record: Any) -> bool:
        return (
            isinstance(record, dict)
            and record.get("key") == key
            and isinstance(record.get("rev"), int)
            and record["rev"] >= rev
            and (note_text is None or record.get("note") == note_text)
        )
    return wait_idb(page, "runs", key, ready, f"IndexedDB saved {key} at revision {rev}")


def seed_database(
    page: Page,
    *,
    version: int = 1,
    meta_value: Any = None,
) -> None:
    page.goto(SEED_PAGE, wait_until="domcontentloaded", timeout=TIMEOUT_MS)
    page.evaluate(
        """({version, metaValue}) => new Promise((resolve, reject) => {
          const request = indexedDB.open('alibi-device', version);
          request.onerror = () => reject(request.error || new Error('seed open failed'));
          request.onupgradeneeded = () => {
            const db = request.result;
            for (const name of ['runs', 'packs', 'meta'])
              if (!db.objectStoreNames.contains(name))
                db.createObjectStore(name, {keyPath: 'key'});
          };
          request.onsuccess = () => {
            const db = request.result;
            if (metaValue === null) {
              db.close();
              resolve(true);
              return;
            }
            const tx = db.transaction('meta', 'readwrite');
            tx.objectStore('meta').put({key: 'workshop-draft', value: metaValue});
            tx.oncomplete = () => { db.close(); resolve(true); };
            tx.onabort = () => reject(tx.error || new Error('seed transaction aborted'));
            tx.onerror = () => reject(tx.error || new Error('seed transaction failed'));
          };
        })""",
        {"version": version, "metaValue": meta_value},
    )


def input_backup(page: Page, backup: dict[str, Any], name: str = "backup.json") -> None:
    page.locator("#backup-input").set_input_files(
        {"name": name, "mimeType": "application/json", "buffer": json.dumps(backup).encode()}
    )
    wait_page(page, "Boolean(document.querySelector('dialog[open]'))", what="backup dialog")


def click_reload_action(page: Page, selector: str) -> None:
    old_origin = page.evaluate("performance.timeOrigin")
    locator = page.locator(selector)
    check(locator.count() == 1, f"restore action exists: {selector}")
    locator.click(force=True)
    try:
        wait_page(
            page,
            "(origin) => performance.timeOrigin !== origin",
            arg=old_origin,
            what="document reload",
        )
    except AssertionError:
        print(
            f"RELOAD DEBUG url={page.url} status={page.evaluate('AlibiDiagnostics.getStatus()')} "
            f"runs={read_idb(page, 'runs')} body={page_text(page)[-1200:]}",
            flush=True,
        )
        raise
    wait_diag(page)
    dismiss_dialog(page)


def write_note(page: Page, text: str) -> None:
    page.locator('[data-action="evidence-tab"][data-value="notes"]').click()
    if page.locator("#play-notes").is_visible():
        page.locator("#play-notes").fill(text)
    else:
        page.locator('[data-action="quick-panel"][data-value="notes"]').click()
        page.locator("#quick-notes").fill(text)
        dismiss_dialog(page)


def screenshot(page: Page, name: str) -> None:
    try:
        page.screenshot(path=str(RESULTS / f"{name}.png"), full_page=True)
    except PlaywrightError:
        pass


def scenario_durability(pw: Any, root: Path) -> None:
    profile = root / "durability"
    context = launch_profile(pw, profile)
    try:
        page = new_page(context, "durability")
        boot(page)
        route(page, "settings")
        page.locator("#theme-select").select_option("night")
        page.locator("#setting-largeText").check()
        wait_idb(
            page,
            "meta",
            "settings",
            lambda value: isinstance(value, dict)
            and value.get("theme") == "night"
            and value.get("largeText") is True,
            "settings save is visible in IndexedDB",
        )
        context.close()
        context = launch_profile(pw, profile)
        page = new_page(context, "durability-restart")
        boot(page)
        route(page, "settings")
        check(page.locator("#theme-select").input_value() == "night", "settings survive browser restart")
        check(page.locator("#setting-largeText").is_checked(), "setting toggle survives browser restart")

        route(page, "play/lightup-04@1")
        move_cell, _, move_after = move_first_cell(page, "Lightup move uses the actual board control")
        run_key = "lightup-04@1"
        wait_run(page, run_key, 1)
        write_note(page, "A note saved through the real puzzle UI.")
        wait_run(page, run_key, 2, "A note saved through the real puzzle UI.")
        page.reload(wait_until="domcontentloaded", timeout=TIMEOUT_MS)
        wait_diag(page)
        dismiss_dialog(page)
        check(
            current(page)["state"]["cells"][move_cell] == move_after["state"]["cells"][move_cell],
            "board move survives page reload",
        )
        check(
            current(page)["note"] == "A note saved through the real puzzle UI.",
            "puzzle notes survive page reload",
        )
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_backup_restore(pw: Any, root: Path) -> None:
    profile = root / "backup-restore"
    context = launch_profile(pw, profile)
    try:
        page = new_page(context, "backup-restore")
        boot(page)
        route(page, "play/lightup-03@1")
        move_first_cell(page, "backup baseline move uses the real UI")
        baseline_key = "lightup-03@1"
        wait_run(page, baseline_key, 1)
        baseline_note = "Baseline export note."
        write_note(page, baseline_note)
        baseline = wait_run(page, baseline_key, 2, baseline_note)
        route(page, "settings")
        with page.expect_download() as download_info:
            page.locator('[data-action="export"]').first.click()
        backup = json.loads(Path(download_info.value.path()).read_text(encoding="utf-8"))
        check(backup["format"] == "alibi-backup", "backup export uses the documented envelope")
        check(
            any(r.get("key") == baseline_key and r.get("note") == baseline_note for r in backup["runs"]),
            "backup export contains the saved board and note",
        )

        route(page, "play/tents-01@1")
        move_first_cell(page, "second run is created through the real UI")
        extra_key = "tents-01@1"
        wait_run(page, extra_key, 1)
        before_merge = read_idb(page, "runs")
        check(
            {r["key"] for r in before_merge} == {baseline_key, extra_key},
            "IndexedDB contains both runs before merge",
        )

        route(page, "settings")
        input_backup(page, backup, "baseline.json")
        click_reload_action(page, '[data-action="restore-merge"]')
        merged = read_idb(page, "runs")
        check({r["key"] for r in merged} == {baseline_key, extra_key}, "merge preserves existing device progress")
        check(
            next(r for r in merged if r["key"] == baseline_key)["note"] == baseline_note,
            "merge preserves the imported baseline note",
        )

        route(page, "play/lightup-02@1")
        move_first_cell(page, "pre-replace run uses the real UI")
        recovery_key = "lightup-02@1"
        wait_run(page, recovery_key, 1)
        before_replace = read_idb(page, "runs")
        check(
            {r["key"] for r in before_replace} == {baseline_key, extra_key, recovery_key},
            "IndexedDB has recoverable progress before replacement",
        )

        route(page, "settings")
        input_backup(page, backup, "baseline-again.json")
        page.locator('[data-action="restore-replace"]').click()
        wait_page(
            page,
            "Boolean(document.querySelector('[data-action=\"restore-replace-confirm\"]'))",
            what="replace confirmation",
        )
        click_reload_action(page, '[data-action="restore-replace-confirm"]')
        replaced = read_idb(page, "runs")
        replaced_keys = {r["key"] for r in replaced}
        check(
            replaced_keys == {baseline_key},
            f"replace restores exactly the exported run set (actual {sorted(replaced_keys)})",
        )
        with page.expect_download() as recovery_info:
            page.locator('[data-action="recovery"]').click()
        recovery = json.loads(Path(recovery_info.value.path()).read_text(encoding="utf-8"))
        recovery_keys = {r["key"] for r in recovery["runs"]}
        check(
            {extra_key, recovery_key}.issubset(recovery_keys),
            "recovery button exports the pre-replace progress",
        )

        page.evaluate("""async () => {
          const other = await new AlibiStorage.Store().init();
          const old = (await other.get('meta', 'preferences')) || {};
          await other.put('meta', 'preferences', {
            ...old,
            favorites: [...(old.favorites || []), 'other-tab-favorite'],
          });
        }""")
        input_backup(page, backup, "merge-with-other-tab-preferences.json")
        click_reload_action(page, '[data-action="restore-merge"]')
        check(
            "other-tab-favorite" in read_idb(page, "meta", "preferences")["favorites"],
            "merge preserves another tab's committed preferences",
        )

        stale = page.evaluate("""async () => {
          const a = await new AlibiStorage.Store().init();
          const b = await new AlibiStorage.Store().init();
          const snap = await a.export();
          await b.put('runs', 'race-stale-marker', {key: 'race-stale-marker', rev: 1});
          let rejected = false;
          try { await a.restore(snap, snap); } catch { rejected = true; }
          const live = await a.getAll('runs');
          return {rejected, keys: live.map((r) => r.key)};
        }""")
        check(
            stale["rejected"],
            "stale merge with an older snapshot rejects instead of discarding",
        )
        check(
            "race-stale-marker" in stale["keys"],
            "stale merge preserves the other tab's newly saved run",
        )

        malformed = page.evaluate("""async () => {
          const a = await new AlibiStorage.Store().init();
          const before = (await a.getAll('runs')).map((r) => r.key).sort();
          let rejected = false;
          try {
            await a.restore({runs: null, packs: [], settings: {}, preferences: {}});
          } catch { rejected = true; }
          const after = (await a.getAll('runs')).map((r) => r.key).sort();
          return {rejected, before, after};
        }""")
        check(malformed["rejected"], "malformed direct restore rejects")
        check(
            malformed["before"] == malformed["after"],
            "malformed direct restore does not commit queued clears",
        )

        raced = page.evaluate("""async () => {
          const a = await new AlibiStorage.Store().init();
          const b = await new AlibiStorage.Store().init();
          const snap = await a.export();
          await b.put('runs', 'race-recovery-marker', {key: 'race-recovery-marker', rev: 1});
          await a.restore(snap);
          const live = (await a.getAll('runs')).map((r) => r.key);
          const rec = await a.get('meta', 'pre-restore-backup');
          return {live, rec: ((rec && rec.runs) || []).map((r) => r.key)};
        }""")
        check(
            "race-recovery-marker" in raced["rec"],
            "replace recovery includes current prior data",
        )

        control = page.evaluate("""async () => {
          const a = await new AlibiStorage.Store().init();
          const b = await new AlibiStorage.Store().init();
          const snap = await a.export();
          await a.restore(snap);
          const live = (await a.getAll('runs')).map((r) => r.key).sort();
          const want = (snap.runs || []).map((r) => r.key).sort();
          await b.put('runs', 'race-after-marker', {key: 'race-after-marker', rev: 1});
          const live2 = (await a.getAll('runs')).map((r) => r.key);
          return {ok: JSON.stringify(live) === JSON.stringify(want), after: live2.includes('race-after-marker')};
        }""")
        check(control["ok"], "valid replace still works")
        check(control["after"], "a write ordered after the transaction survives")
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_cross_tab(pw: Any, root: Path) -> None:
    profile = root / "cross-tab"
    context = launch_profile(pw, profile)
    try:
        first = new_page(context, "cross-tab-a")
        second = new_page(context, "cross-tab-b")
        boot(first)
        boot(second)
        route(first, "play/nonogram-01@1")
        route(second, "play/nonogram-01@1")
        first_cell, _, first_after = move_first_cell(first, "tab A makes the first UI move")
        wait_run(first, "nonogram-01@1", 1)
        wait_status(
            second,
            lambda value: "another tab" in str(value.get("saveError", "")).lower()
            or "another tab" in page_text(second).lower(),
            "tab B receives the stale-write stop notice",
        )
        second_before = current(second)
        second_cell = [i for i in cells(second, enabled_only=True) if i != first_cell][0]
        attempt_cell_without_save(second, "tab B blocks a stale UI move", second_cell)
        second_after = current(second)
        check(
            second_after["state"] == second_before["state"],
            "tab B cannot enqueue a stale UI write after the notice",
        )
        stored = wait_run(first, "nonogram-01@1", 1)
        check(stored["state"] == first_after["state"], "IndexedDB retains tab A's winning state")
        check(stored["state"]["cells"][second_cell] == -1, "tab B's stale cell never reaches IndexedDB")
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_family_label_cross_tab(pw: Any, root: Path) -> None:
    # #953: tab A finishes a board while every nonogram sibling except tab B's
    # is already solved. Tab B then solves the last sibling through the real
    # controls; its broadcast save must refresh tab A's finished-board and
    # dialog labels without disturbing tab A's board, focus or open dialog.
    profile = root / "family-label-cross-tab"
    context = launch_profile(pw, profile)
    try:
        registry = json.loads((ROOT / "content/official-packs.json").read_text(encoding="utf-8"))
        by_key: dict[str, dict[str, Any]] = {}
        for pack_name in registry["packs"]:
            pack = json.loads((ROOT / "content" / pack_name).read_text(encoding="utf-8"))
            for puzzle in pack["puzzles"]:
                if puzzle["type"] == "nonogram":
                    by_key[f"{puzzle['id']}@{puzzle['revision']}"] = puzzle
        puzzles = [by_key[key] for key in sorted(by_key)]
        puzzle_a = next(p for p in puzzles if p["id"] == "nonogram-01")
        puzzle_b = next(p for p in puzzles if p["id"] == "nonogram-02")
        seeded = [p for p in puzzles if p["id"] not in {"nonogram-01", "nonogram-02"}]
        seed = new_page(context, "family-label-seed")
        boot(seed)
        seed.evaluate(
            """seeded => new Promise((resolve, reject) => {
              const stamp = '2026-01-01T00:00:00.000Z';
              const open = indexedDB.open('alibi-device', 1);
              open.onerror = () => reject(open.error || new Error('seed open failed'));
              open.onsuccess = () => {
                const db = open.result;
                const tx = db.transaction(['runs', 'meta'], 'readwrite');
                const runs = tx.objectStore('runs');
                for (const puzzle of seeded) {
                  const key = puzzle.id + '@' + puzzle.revision;
                  runs.put({key, value: {
                    schemaVersion: 1, key, rev: 1, puzzle,
                    state: AlibiCore.registry[puzzle.type].initial(puzzle),
                    moves: 1, hints: 0, elapsed: 0, note: '', undo: [], redo: [],
                    completedAt: stamp, firstCompletedAt: stamp, updatedAt: stamp,
                  }});
                }
                tx.objectStore('meta').put({
                  key: 'preferences', value: {seen: ['nonogram'], favorites: []},
                });
                tx.oncomplete = () => { db.close(); resolve(true); };
                tx.onabort = tx.onerror = () => reject(tx.error || new Error('seed failed'));
              };
            })""",
            seeded,
        )
        seed.close()
        tab_a = new_page(context, "family-label-a")
        tab_b = new_page(context, "family-label-b")
        boot(tab_a)
        boot(tab_b)

        def solve(page: Page, puzzle: dict[str, Any], label: str) -> None:
            for cell_index, value in enumerate(puzzle["solution"]):
                if value == 1:
                    page.locator(f'[data-action="cell"][data-cell="{cell_index}"]').click()
            wait_page(
                page,
                "() => Boolean(AlibiDiagnostics.getCurrent()?.completedAt)",
                what=label,
            )
            note(label)

        def next_label(page: Page) -> Any:
            return page.evaluate(
                "document.querySelector('.main-tools [data-action=\"next\"]')"
                "?.lastChild.textContent ?? null"
            )

        def dialog_label(page: Page) -> Any:
            return page.evaluate(
                "document.querySelector('#dialog [data-action=\"next\"]')"
                "?.lastChild.textContent ?? null"
            )

        route(tab_a, "play/nonogram-01@1")
        solve(tab_a, puzzle_a, "tab A solves nonogram-01 through the board controls")
        check(
            next_label(tab_a) == "Another picture logic puzzle",
            "finished board offers another nonogram while one sibling is open",
        )
        wait_page(
            tab_a,
            "Boolean(document.querySelector('dialog[open]'))",
            what="tab A completion dialog",
        )
        check(
            tab_a.evaluate("document.activeElement?.id || ''") == "dialog-title",
            "completion dialog takes focus in tab A",
        )
        check(
            dialog_label(tab_a) == "Another puzzle",
            "completion dialog offers another puzzle while one sibling is open",
        )
        tab_a.locator('#dialog [data-action="next"]').focus()
        check(
            tab_a.evaluate(
                "document.activeElement?.dataset?.action === 'next'"
                " && Boolean(document.activeElement?.closest('#dialog'))"
            ),
            "focus rests on tab A's dialog next action",
        )
        state_before = current(tab_a)["state"]

        route(tab_b, "play/nonogram-02@1")
        solve(tab_b, puzzle_b, "tab B solves the last open sibling through the board controls")
        wait_idb(
            tab_b,
            "runs",
            "nonogram-02@1",
            lambda row: bool(row) and bool(row.get("completedAt")),
            "tab B completion is saved in IndexedDB",
        )
        wait_page(
            tab_a,
            "document.querySelector('.main-tools [data-action=\"next\"]')"
            "?.lastChild.textContent === 'View family list'",
            what="tab A finished-family label refresh",
        )
        check(
            next_label(tab_a) == "View family list",
            "tab A label follows tab B completing the final sibling",
        )
        check(
            dialog_label(tab_a) == "View family list",
            "completion dialog caption follows tab B completing the final sibling",
        )
        check(
            tab_a.locator("dialog[open]").count() == 1,
            "cross-tab save leaves tab A's completion dialog open",
        )
        check(
            tab_a.evaluate(
                "document.activeElement?.dataset?.action === 'next'"
                " && Boolean(document.activeElement?.closest('#dialog'))"
            ),
            "cross-tab save keeps focus on tab A's dialog next action",
        )
        check(
            current(tab_a)["state"] == state_before,
            "cross-tab save does not disturb tab A's finished board",
        )
        check(
            not tab_a.evaluate("AlibiDiagnostics.getStatus().saveError"),
            "cross-tab sibling save raises no save conflict in tab A",
        )
        tab_a.locator('#dialog [data-action="next"]').click()
        wait_page(
            tab_a,
            "location.hash.replace(/^#\\/?/, '').startsWith('library/nonogram')",
            what="tab A dialog next opens the family list",
        )
        check(
            "library/nonogram" in tab_a.url,
            "tab A next action lands on the finished family list",
        )

        # Converse: tab B saves the seeded sibling as reopened (the row a
        # restore of earlier progress writes), and tab A's label must follow.
        route(tab_a, "play/nonogram-01@1")
        check(
            next_label(tab_a) == "View family list",
            "finished board offers the family list before tab B reopens a sibling",
        )
        sibling = seeded[0]
        sibling_key = f"{sibling['id']}@{sibling['revision']}"
        tab_b.evaluate(
            """async key => {
              const store = await new AlibiStorage.Store().init();
              const old = await store.get('runs', key);
              const saved = await store.saveRun(
                {...old, completedAt: null, firstCompletedAt: null,
                 updatedAt: new Date().toISOString()},
                old.rev,
              );
              store.db.close();
              const channel = new BroadcastChannel('alibi-saves');
              channel.postMessage({type: 'saved', key, rev: saved.rev});
              channel.close();
              return saved.rev;
            }""",
            sibling_key,
        )
        wait_page(
            tab_a,
            "document.querySelector('.main-tools [data-action=\"next\"]')"
            "?.lastChild.textContent === 'Another picture logic puzzle'",
            what="tab A label after tab B reopens a sibling",
        )
        check(
            next_label(tab_a) == "Another picture logic puzzle",
            "tab A label follows tab B reopening a sibling",
        )
        check(
            bool(current(tab_a).get("completedAt")),
            "reopen in tab B leaves tab A's own completion intact",
        )
        tab_a.locator('.main-tools [data-action="next"]').click()
        wait_page(
            tab_a,
            f"AlibiDiagnostics.getCurrent()?.puzzle.id === '{sibling['id']}'",
            what="tab A next opens the reopened sibling",
        )
        check(
            current(tab_a)["puzzle"]["id"] == sibling["id"],
            "tab A next action lands on the reopened sibling",
        )

        # Record-dialog converse: with the sibling reopened, tab A opens its
        # completed record; tab B completing the sibling again must flip the
        # record dialog caption and the board label together.
        route(tab_a, "play/nonogram-01@1")
        check(
            next_label(tab_a) == "Another picture logic puzzle",
            "finished board offers another puzzle before the record dialog converse",
        )
        tab_a.locator('.play-end [data-action="review-record"]').click()
        wait_page(
            tab_a,
            "Boolean(document.querySelector('dialog[open]'))",
            what="tab A completed record dialog",
        )
        check(
            dialog_label(tab_a) == "Another puzzle",
            "record dialog offers another puzzle while a sibling is reopened",
        )
        tab_a.locator('#dialog [data-action="next"]').focus()
        tab_b.evaluate(
            """async key => {
              const store = await new AlibiStorage.Store().init();
              const old = await store.get('runs', key);
              const stamp = new Date().toISOString();
              const saved = await store.saveRun(
                {...old, completedAt: stamp, firstCompletedAt: stamp, updatedAt: stamp},
                old.rev,
              );
              store.db.close();
              const channel = new BroadcastChannel('alibi-saves');
              channel.postMessage({type: 'saved', key, rev: saved.rev});
              channel.close();
              return saved.rev;
            }""",
            sibling_key,
        )
        wait_page(
            tab_a,
            "document.querySelector('#dialog [data-action=\"next\"]')"
            "?.lastChild.textContent === 'View family list'",
            what="tab A record dialog caption refresh",
        )
        check(
            dialog_label(tab_a) == "View family list",
            "record dialog caption follows tab B completing the sibling again",
        )
        check(
            next_label(tab_a) == "View family list",
            "finished board label follows the record dialog caption",
        )
        check(
            tab_a.locator("dialog[open]").count() == 1,
            "cross-tab save leaves tab A's record dialog open",
        )
        check(
            tab_a.evaluate(
                "document.activeElement?.dataset?.action === 'next'"
                " && Boolean(document.activeElement?.closest('#dialog'))"
            ),
            "cross-tab save keeps focus on tab A's record dialog next action",
        )
        tab_a.locator('#dialog [data-action="next"]').click()
        wait_page(
            tab_a,
            "location.hash.replace(/^#\\/?/, '').startsWith('library/nonogram')",
            what="tab A record dialog next opens the family list",
        )
        check(
            "library/nonogram" in tab_a.url,
            "tab A record dialog next action lands on the finished family list",
        )
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_workshop_draft_cross_tab(pw: Any, root: Path) -> None:
    profile = root / "workshop-draft-cross-tab"
    context = launch_profile(pw, profile)
    try:
        catalogue = json.loads((ROOT / "content/catalog.json").read_text(encoding="utf-8"))
        scene = next(p for p in catalogue["puzzles"] if p["type"] == "scene")
        count = len(scene["clues"])
        seed = new_page(context, "workshop-draft-seed")
        # A draft saved before #877 has no revision; both tabs load it as revision 0.
        seed_database(seed, meta_value={"puzzle": scene})
        seed.close()
        first = new_page(context, "workshop-draft-a")
        second = new_page(context, "workshop-draft-b")
        # Tab B never hears tab A's broadcast: only the IndexedDB compare-and-swap protects A.
        second.add_init_script("delete globalThis.BroadcastChannel;")
        for page in (first, second):
            boot(page)
            route(page, "workshop")
            page.locator(".draft-editor").wait_for()
        check(
            second.evaluate("typeof BroadcastChannel") == "undefined",
            "tab B runs without the cross-tab broadcast",
        )
        first.locator('[data-action="remove-draft-clue"][data-index="0"]').click()
        stored = wait_idb(
            first,
            "meta",
            "workshop-draft",
            lambda v: bool(v) and v.get("rev") == 1 and len(v["puzzle"]["clues"]) == count - 1,
            "tab A saves its edit over the legacy draft at revision 1",
        )
        second.locator('[data-action="remove-draft-clue"][data-index="1"]').click()
        wait_page(
            second,
            "() => document.querySelector('.draft-editor [role=alert]')?.textContent.includes('another tab')",
            what="tab B shows the stale-draft notice",
        )
        second.locator('[data-action="remove-draft-clue"][data-index="0"]').click()
        second.wait_for_timeout(400)
        check(
            read_idb(second, "meta", "workshop-draft") == stored,
            "tab B's stale edits never overwrite tab A's saved draft",
        )
        check(
            f"{count - 2} clues in this draft" in page_text(second),
            "tab B keeps its own edits in memory",
        )
        check(
            second.locator('[data-action="export-scene-draft"]:enabled').count() == 1,
            "tab B can still export its draft",
        )
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_workshop_draft_restore_fence(pw: Any, root: Path) -> None:
    context = launch_profile(pw, root / "workshop-draft-restore-fence")
    try:
        scene = next(p for p in json.loads((ROOT / "content/catalog.json").read_text(encoding="utf-8"))["puzzles"] if p["type"] == "scene")
        first = new_page(context, "restore-first")
        second = new_page(context, "restore-stale")
        second.add_init_script("delete globalThis.BroadcastChannel;")
        boot(first)
        boot(second)
        result = first.evaluate("""async puzzle => {
          const store = await new AlibiStorage.Store().init();
          await store.restore({format:'alibi-backup',schemaVersion:1,runs:[],packs:[],settings:{},preferences:{},workshopDraft:{puzzle}});
          return await store.get('meta','workshop-draft');
        }""", scene)
        check(result['rev'] > 0, 'restoring a draft to an empty shelf assigns a nonzero revision')
        attempt = second.evaluate("""async puzzle => {
          const store = await new AlibiStorage.Store().init();
          try { await store.saveDraft({puzzle: {...puzzle, title:'Stale edit'}}, 0); return 'written'; }
          catch (e) { return e.name; }
        }""", scene)
        check(attempt == 'ConflictError', 'a revision-zero stale tab without broadcasts cannot overwrite a restored draft')
        check(read_idb(first, 'meta', 'workshop-draft') == result, 'restored draft remains unchanged after the refused write')
    finally:
        context.close()


def page_text(page: Page) -> str:
    return page.locator("body").inner_text()


def keyboard_family(page: Page, puzzle_id: str, label: str) -> None:
    route(page, f"play/{puzzle_id}@1")
    enabled = cells(page, enabled_only=True)
    if len(enabled) < 2:
        raise AssertionError(f"{label}: requires at least two enabled cells")
    first, second = enabled[:2]
    page.locator(f'[data-action="cell"][data-cell="{first}"]').focus()
    before = current(page)
    page.keyboard.press("Enter")
    wait_page(
        page,
        """({cell, old}) => AlibiDiagnostics.getCurrent()?.state.cells[cell] !== old""",
        arg={"cell": first, "old": before["state"]["cells"][first]},
        what=f"{label} Enter state change",
    )
    check(current(page)["state"]["cells"][first] == 1, f"{label} first cell responds to Enter")
    page.locator(f'[data-action="cell"][data-cell="{first}"]').focus()
    page.keyboard.press("ArrowRight")
    wait_page(
        page,
        "(cell) => Number(document.activeElement?.dataset.cell) === cell",
        arg=second,
        what=f"{label} ArrowRight focus",
    )
    check(
        page.evaluate("Number(document.activeElement?.dataset.cell)") == second,
        f"{label} ArrowRight moves to the next enabled cell",
    )
    if puzzle_id == "lightup-01":
        disabled = [i for i in cells(page) if i not in enabled]
        if disabled:
            # Move both the app's selected cell and DOM focus back to the first.
            page.keyboard.press("ArrowLeft")
            wait_page(
                page,
                "(cell) => Number(document.activeElement?.dataset.cell) === cell",
                arg=first,
                what="lightup regression initial focus",
            )
            page.locator(f'[data-action="cell"][data-cell="{disabled[0]}"]').click(
                button="right", force=True
            )
            page.keyboard.press("ArrowRight")
            wait_page(
                page,
                "(cell) => Number(document.activeElement?.dataset.cell) === cell",
                arg=second,
                what="lightup disabled-cell contextmenu focus",
            )
            check(
                page.evaluate("Number(document.activeElement?.dataset.cell)") == second,
                "lightup right-clicking a disabled cell preserves keyboard navigation",
            )


def keyboard_arrows(page: Page, first: int, second: int, label: str) -> None:
    page.locator(f'[data-action="cell"][data-cell="{first}"], .tb-cell[data-cell="{first}"]').focus()
    page.keyboard.press("ArrowRight")
    wait_page(
        page,
        "(cell) => Number(document.activeElement?.dataset.cell) === cell",
        arg=second,
        what=f"{label} ArrowRight focus",
    )
    check(
        page.evaluate("Number(document.activeElement?.dataset.cell)") == second,
        f"{label} ArrowRight moves to the next enabled cell",
    )


def keyboard_number(page: Page, puzzle_id: str, digit: str, label: str) -> None:
    route(page, f"play/{puzzle_id}@1")
    enabled = cells(page, enabled_only=True)
    if len(enabled) < 2:
        raise AssertionError(f"{label}: requires at least two enabled cells")
    first, second = enabled[:2]
    if current(page)["state"]["cells"][first] != 0:
        raise AssertionError(f"{label}: expected an empty first cell")
    size = current(page)["puzzle"]["size"]
    if int(digit) > size:
        raise AssertionError(f"{label}: digit {digit} exceeds board size {size}")
    page.locator(f'[data-action="cell"][data-cell="{first}"]').focus()
    page.keyboard.press(digit)
    wait_page(
        page,
        "({cell, value}) => AlibiDiagnostics.getCurrent()?.state.cells[cell] === value",
        arg={"cell": first, "value": int(digit)},
        what=f"{label} digit entry",
    )
    check(
        current(page)["state"]["cells"][first] == int(digit),
        f"{label} number key enters the digit",
    )
    keyboard_arrows(page, first, second, label)


def keyboard_binary(page: Page) -> None:
    route(page, "play/binary-01@1")
    enabled = cells(page, enabled_only=True)
    if len(enabled) < 2:
        raise AssertionError("binary keyboard: requires at least two enabled cells")
    first, second = enabled[:2]
    page.locator(f'[data-action="cell"][data-cell="{first}"]').focus()
    page.keyboard.press("Enter")
    wait_page(
        page,
        "({cell}) => AlibiDiagnostics.getCurrent()?.state.cells[cell] === 0",
        arg={"cell": first},
        what="binary keyboard Enter cycle",
    )
    check(
        current(page)["state"]["cells"][first] == 0,
        "binary keyboard Enter cycles the brush value",
    )
    page.keyboard.press("1")
    wait_page(
        page,
        "({cell}) => AlibiDiagnostics.getCurrent()?.state.cells[cell] === 1",
        arg={"cell": first},
        what="binary keyboard digit entry",
    )
    check(
        current(page)["state"]["cells"][first] == 1,
        "binary keyboard digit key sets the value",
    )
    keyboard_arrows(page, first, second, "binary keyboard")


def keyboard_aquarium(page: Page) -> None:
    route(page, "play/aquarium-01@1")
    enabled = cells(page, enabled_only=True)
    if len(enabled) < 2:
        raise AssertionError("aquarium keyboard: requires at least two enabled cells")
    first, second = enabled[:2]
    tank = current(page)["puzzle"]["tanks"][first]
    page.locator(f'[data-action="cell"][data-cell="{first}"]').focus()
    page.keyboard.press("Enter")
    wait_page(
        page,
        "({tank}) => AlibiDiagnostics.getCurrent()?.state.levels[tank] > 0",
        arg={"tank": tank},
        what="aquarium keyboard waterline",
    )
    check(
        current(page)["state"]["levels"][tank] > 0,
        "aquarium keyboard Enter sets the tank waterline",
    )
    keyboard_arrows(page, first, second, "aquarium keyboard")


def keyboard_network(page: Page) -> None:
    route(page, "play/network-01@1")
    enabled = cells(page, enabled_only=True)
    if len(enabled) < 2:
        raise AssertionError("network keyboard: requires at least two enabled cells")
    first, second = enabled[:2]
    before = current(page)["state"]["rotations"][first]
    page.locator(f'[data-action="cell"][data-cell="{first}"]').focus()
    page.keyboard.press("Enter")
    wait_page(
        page,
        "({cell, old}) => AlibiDiagnostics.getCurrent()?.state.rotations[cell] !== old",
        arg={"cell": first, "old": before},
        what="network keyboard rotate",
    )
    check(
        current(page)["state"]["rotations"][first] != before,
        "network keyboard Enter rotates clockwise",
    )
    page.keyboard.press("Shift+Enter")
    wait_page(
        page,
        "({cell, old}) => AlibiDiagnostics.getCurrent()?.state.rotations[cell] === old",
        arg={"cell": first, "old": before},
        what="network keyboard reverse rotate",
    )
    check(
        current(page)["state"]["rotations"][first] == before,
        "network keyboard Shift+Enter rotates back",
    )
    keyboard_arrows(page, first, second, "network keyboard")


def keyboard_trail(page: Page) -> None:
    route(page, "play/trail-01@1")
    enabled = cells(page, enabled_only=True)
    if len(enabled) < 2:
        raise AssertionError("trail keyboard: requires at least two enabled cells")
    first, second = enabled[:2]
    state = current(page)
    if state["state"]["cells"][first] != 0:
        raise AssertionError("trail keyboard: expected an empty first cell")
    used = set(state["state"]["cells"]) | set(state["puzzle"]["givens"])
    expected = next(
        v for v in range(1, len(state["state"]["cells"]) + 1) if v not in used
    )
    page.locator(f'[data-action="cell"][data-cell="{first}"]').focus()
    page.keyboard.press("Enter")
    wait_page(
        page,
        "({cell, value}) => AlibiDiagnostics.getCurrent()?.state.cells[cell] === value",
        arg={"cell": first, "value": expected},
        what="trail keyboard placement",
    )
    check(
        current(page)["state"]["cells"][first] == expected,
        "trail keyboard Enter places the next number",
    )
    keyboard_arrows(page, first, second, "trail keyboard")


def keyboard_scene(page: Page) -> None:
    route(page, "play/scene-01@1")
    enabled = cells(page, enabled_only=True)
    if len(enabled) < 2:
        raise AssertionError("scene keyboard: requires at least two enabled cells")
    first, second = enabled[:2]
    people = [person["id"] for person in current(page)["puzzle"]["people"]]
    page.locator(f"#cell-{first}").focus()
    page.keyboard.press("1")
    page.keyboard.press("Enter")
    wait_page(
        page,
        "({who, cell}) => AlibiDiagnostics.getCurrent()?.state.placements[who] === cell",
        arg={"who": people[0], "cell": first},
        what="scene keyboard placement",
    )
    check(
        current(page)["state"]["placements"].get(people[0]) == first,
        "scene keyboard Enter places the person in hand",
    )
    keyboard_arrows(page, first, second, "scene keyboard")
    page.locator(f"#cell-{second}").focus()
    page.keyboard.press("2")
    page.keyboard.press("Enter")
    wait_page(
        page,
        "({who, cell}) => AlibiDiagnostics.getCurrent()?.state.placements[who] === cell",
        arg={"who": people[1], "cell": second},
        what="scene keyboard person switch",
    )
    check(
        current(page)["state"]["placements"].get(people[1]) == second,
        "scene keyboard number key switches person",
    )


def keyboard_bridges(page: Page) -> None:
    route(page, "play/bridges-01@1")
    puzzle = current(page)["puzzle"]
    size = puzzle["size"]
    islands = sorted(island["cell"] for island in puzzle["islands"])
    pair = None
    for direction in ("row", "column"):
        rows: dict[int, list[int]] = {}
        for cell in islands:
            key = cell // size if direction == "row" else cell % size
            rows.setdefault(key, []).append(cell)
        for group in rows.values():
            ordered = sorted(
                group, key=(lambda c: c % size) if direction == "row" else (lambda c: c // size)
            )
            for left, right in zip(ordered, ordered[1:]):
                pair = (left, right, "ArrowRight" if direction == "row" else "ArrowDown")
                break
            if pair:
                break
        if pair:
            break
    if not pair:
        raise AssertionError("bridges keyboard: no aligned island pair")
    first, second, arrow = pair
    before = page.evaluate("JSON.stringify(AlibiDiagnostics.getCurrent()?.state.cells)")
    page.locator(f'[data-action="cell"][data-cell="{first}"]').focus()
    page.keyboard.press("Enter")
    wait_page(
        page,
        "(cell) => document.getElementById('cell-' + cell)?.getAttribute('aria-pressed') === 'true'",
        arg=first,
        what="bridges keyboard anchor",
    )
    check(
        page.evaluate(
            "(cell) => document.getElementById('cell-' + cell)?.getAttribute('aria-pressed')",
            first,
        )
        == "true",
        "bridges keyboard Enter anchors the island",
    )
    page.keyboard.press(arrow)
    wait_page(
        page,
        "(cell) => Number(document.activeElement?.dataset.cell) === cell",
        arg=second,
        what="bridges keyboard island jump",
    )
    check(
        page.evaluate("Number(document.activeElement?.dataset.cell)") == second,
        "bridges keyboard arrows jump between islands",
    )
    page.keyboard.press("Enter")
    wait_page(
        page,
        "({old}) => JSON.stringify(AlibiDiagnostics.getCurrent()?.state.cells) !== old",
        arg={"old": before},
        what="bridges keyboard connect",
    )
    check(
        page.evaluate("JSON.stringify(AlibiDiagnostics.getCurrent()?.state.cells)") != before,
        "bridges keyboard connects the island pair",
    )


def keyboard_marks(page: Page, puzzle_id: str, label: str) -> None:
    route(page, f"play/{puzzle_id}@1")
    marks = page.locator('[data-action="mark"][data-cell]')
    if marks.count() < 3:
        raise AssertionError(f"{label}: requires at least three mark controls")
    order = marks.evaluate_all(
        "(elements) => elements.map((el) => Number(el.dataset.cell))"
    )
    marks.first.focus()
    page.keyboard.press("Enter")
    wait_page(
        page,
        "() => AlibiDiagnostics.getCurrent()?.state.marks[0] === 1",
        what=f"{label} Enter mark",
    )
    check(
        current(page)["state"]["marks"][0] == 1,
        f"{label} Enter cycles the first mark",
    )
    for step, expected in enumerate(order[1:3], start=1):
        page.keyboard.press("Tab")
        wait_page(
            page,
            "(cell) => Number(document.activeElement?.dataset.cell) === cell",
            arg=expected,
            what=f"{label} Tab stop {step}",
        )
        check(
            page.evaluate("Number(document.activeElement?.dataset.cell)") == expected,
            f"{label} Tab reaches mark {expected}",
        )
    marks.first.focus()
    page.keyboard.press("ArrowRight")
    wait_page(
        page,
        "(cell) => Number(document.activeElement?.dataset.cell) === cell",
        arg=order[1],
        what=f"{label} ArrowRight focus",
    )
    check(
        page.evaluate("Number(document.activeElement?.dataset.cell)") == order[1],
        f"{label} ArrowRight moves to the next mark",
    )
    if puzzle_id.startswith("dossier"):
        size = page.evaluate("AlibiDiagnostics.getCurrent()?.puzzle.size")
        page.keyboard.press("ArrowDown")
        down = order[1] + size
        wait_page(
            page,
            "(cell) => Number(document.activeElement?.dataset.cell) === cell",
            arg=down,
            what=f"{label} ArrowDown focus",
        )
        check(
            page.evaluate("Number(document.activeElement?.dataset.cell)") == down,
            f"{label} ArrowDown moves a row down in the active tab",
        )
        marks.first.focus()
        page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(300)
        check(
            page.evaluate("Number(document.activeElement?.dataset.cell)") == order[0],
            f"{label} ArrowLeft stays on the first column",
        )
        page.keyboard.press("ArrowUp")
        page.wait_for_timeout(300)
        check(
            page.evaluate("Number(document.activeElement?.dataset.cell)") == order[0],
            f"{label} ArrowUp stays on the first row",
        )
        page.locator('[data-action="dossier-tab"][data-value="1"]').click()
        tab_marks = page.locator('[data-action="mark"][data-cell]')
        tab_order = tab_marks.evaluate_all(
            "(elements) => elements.map((el) => Number(el.dataset.cell))"
        )
        tab_marks.first.focus()
        page.keyboard.press("ArrowRight")
        wait_page(
            page,
            "(cell) => Number(document.activeElement?.dataset.cell) === cell",
            arg=tab_order[1],
            what=f"{label} second-tab ArrowRight focus",
        )
        check(
            page.evaluate("Number(document.activeElement?.dataset.cell)") == tab_order[1],
            f"{label} ArrowRight moves within the second tab",
        )
    else:
        page.keyboard.press("ArrowLeft")
        wait_page(
            page,
            "(cell) => Number(document.activeElement?.dataset.cell) === cell",
            arg=order[0],
            what=f"{label} ArrowLeft focus",
        )
        check(
            page.evaluate("Number(document.activeElement?.dataset.cell)") == order[0],
            f"{label} ArrowLeft moves back along the statement list",
        )
        page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(300)
        check(
            page.evaluate("Number(document.activeElement?.dataset.cell)") == order[0],
            f"{label} ArrowLeft stays on the first account",
        )
        page.keyboard.press("ArrowUp")
        page.wait_for_timeout(300)
        check(
            page.evaluate("Number(document.activeElement?.dataset.cell)") == order[0],
            f"{label} ArrowUp leaves account focus unchanged",
        )


def scenario_keyboard(pw: Any, root: Path) -> None:
    profile = root / "keyboard"
    context = launch_profile(pw, profile)
    try:
        page = new_page(context, "keyboard")
        boot(page)
        keyboard_family(page, "lightup-01", "lightup keyboard")
        keyboard_family(page, "tents-01", "tents keyboard")
        keyboard_family(page, "nonogram-01", "nonogram keyboard")
        keyboard_number(page, "sudoku-01", "3", "sudoku keyboard")
        keyboard_number(page, "futoshiki-01", "1", "futoshiki keyboard")
        keyboard_binary(page)
        keyboard_aquarium(page)
        keyboard_network(page)
        keyboard_trail(page)
        keyboard_scene(page)
        keyboard_bridges(page)
        keyboard_marks(page, "dossier-01", "dossier keyboard")
        keyboard_marks(page, "witness-01", "witness keyboard")
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_touch_stroke(pw: Any, root: Path) -> None:
    """The save label shortens while a touch is saved; on a phone that must not move the page."""
    context = launch_profile(pw, root / "touch-stroke", is_mobile=True, has_touch=True)
    try:
        page = new_page(context, "touch_stroke")
        boot(page)
        page.evaluate("location.hash = '#/play/nonogram-large-01@1'")
        wait_page(
            page,
            "AlibiDiagnostics.getCurrent()?.puzzle?.id === 'nonogram-large-01'",
            what="large picture board",
        )
        page.wait_for_timeout(400)
        if page.locator("dialog[open]").count():
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
        touch = context.new_cdp_session(page)
        page.evaluate("scrollTo(0, Math.max(scrollY, 150))")
        page.wait_for_timeout(200)
        places = [page.evaluate("scrollY")]
        for stroke in range(3):
            point = page.evaluate(
                """n => {
                  const seen = [...document.querySelectorAll('.paint-cell[data-cell]')].flatMap(el => {
                    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
                    return document.elementFromPoint(x, y)?.closest('.paint-cell') === el ? [{x, y}] : [];
                  });
                  return seen[n];
                }""",
                stroke,
            )
            touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [point]})
            page.wait_for_timeout(70)
            touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            page.wait_for_timeout(300)
            places.append(page.evaluate("scrollY"))
        check(places[0] > 0, "the page of a large picture board scrolls on a phone")
        check(len(set(places)) == 1, f"touching squares leaves the page where it was {places}")
        check(page.evaluate("AlibiDiagnostics.getCurrent().moves") == 3, "each touch counted as a move")
    finally:
        context.close()


def scenario_offline(pw: Any, root: Path) -> None:
    profile = root / "offline"
    context = launch_profile(pw, profile)
    try:
        page = new_page(context, "offline")
        boot(page)
        try:
            wait_page(
                page,
                "AlibiDiagnostics.getStatus().offlineReady === true",
                what="offline-ready registration",
                timeout_seconds=SW_TIMEOUT,
            )
        except AssertionError:
            print(
                "OFFLINE DEBUG "
                + str(
                    page.evaluate(
                        """async () => ({
                          supported: 'serviceWorker' in navigator,
                          controller: !!navigator.serviceWorker?.controller,
                          registrations: (await navigator.serviceWorker?.getRegistrations() || []).map(
                            (r) => ({scope: r.scope, active: r.active?.state, installing: r.installing?.state, waiting: r.waiting?.state})
                          ),
                          status: AlibiDiagnostics.getStatus(),
                          toast: document.querySelector('#toasts')?.innerText
                        })"""
                    )
                ),
                flush=True,
            )
            raise
        page.reload(wait_until="domcontentloaded", timeout=TIMEOUT_MS)
        wait_diag(page)
        wait_page(
            page,
            "() => Boolean(navigator.serviceWorker?.controller)",
            what="service worker controller",
        )
        check(True, "service worker controls a real-origin page before offline test")
        route(page, "play/lightup-01@1")
        first, _, first_after = move_first_cell(page, "online move seeds offline restart")
        wait_run(page, "lightup-01@1", 1)
        # Hold background definition loading so offline opening must use the cached chunk.
        context.add_init_script("window.requestIdleCallback = () => 0")
        context.set_offline(True)
        page.reload(wait_until="domcontentloaded", timeout=15000)
        wait_diag(page)
        dismiss_dialog(page)
        check(
            page.evaluate("""async () => {
              try {
                await fetch('./__offline_probe__?t=' + Date.now(), {cache: 'no-store'});
                return false;
              } catch { return true; }
            }"""),
            "an uncached network request fails while the cached app remains playable",
        )
        check(
            page.evaluate("AlibiDiagnostics.getStatus().offlineReady") is True,
            "offline-ready status remains true after reload",
        )
        check(
            current(page)["state"]["cells"][first] == first_after["state"]["cells"][first],
            "saved move survives an offline page reload",
        )
        second = move_second_cell(page, "offline move uses the real board control", first)
        wait_run(page, "lightup-01@1", 2)
        stored = read_idb(page, "runs", "lightup-01@1")
        check(stored["state"]["cells"][second] == 1, "offline move is persisted in IndexedDB")
        scene = json.loads((ROOT / "content/extra/crime-scene-variations.json").read_text())["puzzles"][0]
        check(page.evaluate("ALIBI_DEFERRED.ready") is False, "fresh offline document has not loaded definitions")
        check(
            page.evaluate("(id) => ALIBI_DEFERRED.has(ALIBI_CATALOG.puzzles.find(p => p.id === id))", scene["id"]),
            "Scene variation starts from a deferred listing",
        )
        route(page, "library/scene")
        page.locator('input[type="search"]').first.fill(scene["title"])
        page.locator(f'[id="library-card-{scene["id"]}@1"]').click()
        wait_page(page, "(id) => AlibiDiagnostics.getCurrent()?.puzzle.id === id", arg=scene["id"],
                  what="cold Scene run from the precached deferred chunk")
        dismiss_dialog(page)
        check(current(page)["puzzle"] == scene, "offline Scene opens the exact published definition")
        person = scene["people"][0]["id"]
        placement = scene["solution"][person]
        page.locator(f'[data-action="person"][data-id="{person}"]').click()
        page.locator(f'[data-action="cell"][data-cell="{placement}"]').click()
        wait_page(page, "() => AlibiDiagnostics.getCurrent().moves > 0", what="offline Scene placement")
        saved_scene = wait_run(page, scene["id"] + "@1", 1)
        check(saved_scene["state"]["placements"][person] == placement, "offline Scene control persists its placement")
        check(saved_scene["puzzle"] == scene, "offline Scene save pins the complete definition")
        page.screenshot(path=str(RESULTS / "offline-scene-variation.png"), full_page=True)
        # Deferred official definitions are precached in the shell, so a new Vault run opens offline.
        route(page, "play/vault-lightup-01@1")
        dismiss_dialog(page)
        wait_page(
            page,
            "() => AlibiDiagnostics.getCurrent()?.puzzle.id === 'vault-lightup-01'"
            " && Array.isArray(AlibiDiagnostics.getCurrent().puzzle.solution)",
            what="offline Vault run from the precached deferred chunk",
        )
        check(
            page.evaluate("ALIBI_DEFERRED.ready") is True,
            "deferred Vault definitions load offline from the precached shell",
        )
        # The Voices sheet is a precached chunk too, so Feedback opens offline. This local origin is
        # not the primary site: the sheet explains that and offers the issue-report export.
        page.locator("#vo-open").click()
        wait_page(
            page,
            "() => document.querySelector('dialog.vo-sheet')?.open",
            what="offline Feedback sheet from the precached Voices chunk",
        )
        check(
            "main Alibi site" in page.locator("dialog.vo-sheet").inner_text(),
            "the Voices sheet opens offline from the precached shell",
        )
        page.keyboard.press("Escape")
        context.set_offline(False)
    finally:
        try:
            context.set_offline(False)
        except Exception:
            pass
        try:
            context.close()
        except Exception:
            pass


def scenario_shared_paths(pw: Any, root: Path) -> None:
    """Issue #244: shared leaf/directory links boot with working assets.

    Covers cold and service-worker-controlled navigation to /privacy/,
    /about/ and /login/, query and explicit-fragment combinations, refresh,
    offline controlled navigation and an existing in-progress puzzle. Each
    explicitly cold alias gets a new persistent profile so its hashed assets
    must be fetched with 200; a separate warm context proves revalidation.
    """
    def expected_assets(page: Page) -> dict[str, list[str]]:
        return page.evaluate(
            """() => {
              // The emitted shell scripts defer startup. The online-only Pulseboard SDK
              // is deferred too but is not a boot dependency.
              const scripts = [...document.querySelectorAll('script[src][defer]')]
                .map((node) => new URL(node.src, location.href).href)
                .filter((url) => /\\/assets\\/[^/]+\\.[a-f0-9]{12}\\.js$/.test(new URL(url).pathname))
                .filter((url) => !/\\/assets\\/pulseboard\\./.test(new URL(url).pathname));
              const styles = [...document.querySelectorAll('link[rel="stylesheet"]')]
                .map((node) => new URL(node.href, location.href).href)
                .filter((url) => /\\/assets\\/[^/]+\\.[a-f0-9]{12}\\.css$/.test(new URL(url).pathname));
              return {scripts, styles};
            }"""
        )

    def assert_booted_assets(
        page: Page,
        responses: list[tuple[str, int]],
        label: str,
        allowed_statuses: set[int],
    ) -> None:
        expected = expected_assets(page)
        observed: dict[str, list[int]] = {}
        for url, status in responses:
            observed.setdefault(url.split("?", 1)[0], []).append(status)
        scripts = [url for url in expected["scripts"] if url.split("?", 1)[0] in observed]
        styles = [url for url in expected["styles"] if url.split("?", 1)[0] in observed]
        status_label = "200" if allowed_statuses == {200} else "200 or 304"
        check(bool(scripts), f"{label}: hashed board script loads with {status_label}")
        check(bool(styles), f"{label}: hashed stylesheet loads with {status_label}")
        check(
            all(any(status in allowed_statuses for status in observed.get(url.split("?", 1)[0], [])) for url in expected["scripts"]),
            f"{label}: expected hashed board scripts revalidate successfully",
        )
        check(
            all(any(status in allowed_statuses for status in observed.get(url.split("?", 1)[0], [])) for url in expected["styles"]),
            f"{label}: expected hashed stylesheet revalidates successfully",
        )

    def goto_alias(
        page: Page,
        responses: list[tuple[str, int]],
        url: str,
        label: str,
        expected_hash: str,
        allowed_statuses: set[int],
    ) -> None:
        responses.clear()
        page.goto(url, wait_until="domcontentloaded", timeout=TIMEOUT_MS)
        wait_diag(page)
        dismiss_dialog(page)
        check(page.evaluate("location.hash") == expected_hash, f"{label}: expected route hash")
        check(page.evaluate("Boolean(window.AlibiDiagnostics?.getCounts)"), f"{label}: diagnostics available")
        assert_booted_assets(page, responses, label, allowed_statuses)

    cold_aliases = (
        ("privacy-directory", "privacy/", "#/privacy", "cold /privacy/"),
        ("privacy-query", "privacy?from=shared-link", "#/privacy?from=shared-link", "cold /privacy with query"),
        ("about-fragment", "about/#/library", "#/library", "cold /about/ with explicit fragment"),
        (
            "about-query-fragment",
            "about?from=email#/library",
            "#/library?from=email",
            "cold /about/ with query and fragment",
        ),
    )
    for profile_name, path, expected_hash, label in cold_aliases:
        context = launch_profile(pw, root / f"shared-paths-cold-{profile_name}")
        try:
            if profile_name == "privacy-directory":
                # Startup must remain provable even when the optional, deferred
                # Pulseboard SDK asset has no successful response to record.
                context.route("**/assets/pulseboard.*.js", lambda request: request.abort())
            page = new_page(context, f"shared-paths-{profile_name}")
            responses: list[tuple[str, int]] = []
            page.on("response", lambda response: responses.append((response.url, response.status)))
            goto_alias(page, responses, urljoin(BASE, path), label, expected_hash, {200})
        finally:
            try:
                context.close()
            except Exception:
                pass

    context = launch_profile(pw, root / "shared-paths-warm")
    try:
        page = new_page(context, "shared-paths-warm")
        responses = []
        page.on("response", lambda response: responses.append((response.url, response.status)))
        goto_alias(page, responses, urljoin(BASE, "privacy/"), "warm-cache seed /privacy/", "#/privacy", {200})
        goto_alias(
            page,
            responses,
            urljoin(BASE, "privacy?from=shared-link"),
            "warm-cache /privacy with query",
            "#/privacy?from=shared-link",
            {200, 304},
        )

        boot(page)
        route(page, "play/lightup-01@1")
        first, before, _ = move_first_cell(page, "shared-paths move seeds an in-progress puzzle")
        wait_run(page, "lightup-01@1", 1)
        wait_sw_controlled(page, "shared-paths-warm")
        check(True, "service worker controls the page before controlled navigation")

        goto_alias(page, responses, urljoin(BASE, "login/"), "controlled directory login", "#/login", {200, 304})
        page.reload(wait_until="domcontentloaded", timeout=TIMEOUT_MS)
        wait_diag(page)
        dismiss_dialog(page)
        check(page.evaluate("location.hash") == "#/login", "refresh keeps the login route")

        route(page, "play/lightup-01@1")
        check(
            current(page)["state"]["cells"][first] != before["state"]["cells"][first],
            "in-progress puzzle survives shared-link navigation",
        )
        stored = read_idb(page, "runs", "lightup-01@1")
        check(stored["rev"] >= 1, "in-progress puzzle revision is unchanged by navigation")

        context.set_offline(True)
        page.goto(urljoin(BASE, "privacy/"), wait_until="domcontentloaded", timeout=TIMEOUT_MS)
        wait_diag(page)
        dismiss_dialog(page)
        check(
            page.evaluate("location.hash") == "#/privacy",
            "offline controlled /privacy/ still opens the privacy route",
        )
        # #825: the copy is a precached chunk loaded on route entry, not part of the startup bundle.
        wait_page(
            page,
            "() => document.querySelector('.privacy-copy h2')?.textContent === 'Your device is the save file.'"
            " && !!document.getElementById('usage-sharing-slot')",
            what="offline privacy copy from its precached chunk",
        )
        check(True, "offline controlled /privacy/ renders its copy and usage-sharing slot")
        context.set_offline(False)
    finally:
        try:
            context.set_offline(False)
        except Exception:
            pass
        try:
            context.close()
        except Exception:
            pass


def scenario_unknown_paths(pw: Any, root: Path) -> None:
    """0.14.1 audit M4: a controlling service worker no longer answers deep or file-like
    URLs with the root shell (whose relative assets break there, leaving an unstyled
    loading message). Online and offline failures show the styled 404 and link home;
    cached .html and /index.html aliases still reach their intended routes offline.
    """
    context = launch_profile(pw, root / "unknown-paths")
    try:
        page = new_page(context, "unknown-paths")
        boot(page)
        wait_page(
            page,
            "AlibiDiagnostics.getStatus().offlineReady === true",
            what="offline-ready registration",
            timeout_seconds=SW_TIMEOUT,
        )
        page.reload(wait_until="domcontentloaded", timeout=TIMEOUT_MS)
        wait_diag(page)
        wait_page(page, "() => Boolean(navigator.serviceWorker?.controller)", what="service worker controller")
        check(True, "service worker controls the page before unknown-path navigation")
        for path in ("a/b/x.html", "a/b/", "missing.html", "404.html"):
            response = page.goto(urljoin(BASE, path), wait_until="load", timeout=TIMEOUT_MS)
            if path != "404.html":
                check(response is not None and response.status == 404, f"controlled /{path} keeps its 404 status")
            check(
                page.locator("h1").first.inner_text() == "This clue leads nowhere.",
                f"controlled /{path} shows the static 404 page, not the shell",
            )
            check(
                page.evaluate("getComputedStyle(document.body).backgroundColor") == "rgb(241, 238, 231)",
                f"controlled /{path} 404 page is styled",
            )
            check(
                page.evaluate("[...document.links].map((a) => a.getAttribute('href'))") == ["/"],
                f"controlled /{path} 404 page links home",
            )
        screenshot(page, "unknown-path-404")
        page.get_by_role("link", name="Return to Alibi").click()
        wait_diag(page)
        check(page.title().startswith("Alibi"), "the 404 home link returns to the working app")
        context.set_offline(True)
        for path in ("a/b/x.html", "a/b/", "missing.html", "404.html"):
            response = page.goto(urljoin(BASE, path), wait_until="load", timeout=TIMEOUT_MS)
            if path != "404.html":
                check(response is not None and response.status == 404,
                      f"offline /{path} returns a real 404 response")
            check(page.locator("h1").first.inner_text() == "This clue leads nowhere.",
                  f"offline /{path} opens the cached 404 page")
            check(page.evaluate("getComputedStyle(document.body).backgroundColor") == "rgb(241, 238, 231)",
                  f"offline /{path} 404 page remains styled")
            check(page.evaluate("[...document.links].map((a) => a.getAttribute('href'))") == ["/"],
                  f"offline /{path} keeps the home link")
        screenshot(page, "unknown-path-offline-404")
        page.get_by_role("link", name="Return to Alibi").click()
        wait_diag(page)
        check(page.title().startswith("Alibi"), "the offline 404 home link opens the cached app")
        for path, target in (("privacy.html", "privacy"), ("privacy/index.html", "privacy"),
                             ("about.html", "about"), ("about/index.html", "about")):
            page.goto(urljoin(BASE, path), wait_until="domcontentloaded", timeout=TIMEOUT_MS)
            page.wait_for_url(urljoin(BASE, "#/" + target), wait_until="domcontentloaded", timeout=TIMEOUT_MS)
            wait_diag(page)
            check(page.evaluate("Boolean(document.querySelector('.sidebar, .mobile-nav'))"),
                  f"offline /{path} redirects to the working {target} app route")
        for path in ("", "index.html", "?from=share#/library"):
            page.goto(urljoin(BASE, path), wait_until="domcontentloaded", timeout=15000)
            wait_diag(page)
            check(
                page.evaluate("Boolean(document.querySelector('.sidebar, .mobile-nav'))"),
                f"offline /{path} still opens the cached shell",
            )
        context.set_offline(False)
    finally:
        try:
            context.set_offline(False)
        except Exception:
            pass
        try:
            context.close()
        except Exception:
            pass


def scenario_malformed_draft(pw: Any, root: Path) -> None:
    profile = root / "malformed-draft"
    context = launch_profile(pw, profile)
    try:
        seed = new_page(context, "malformed-draft-seed")
        seed_database(seed, version=1, meta_value={"type": "scene", "people": None})
        seed.close()
        page = new_page(context, "malformed-draft")
        boot(page)
        counts = page.evaluate("AlibiDiagnostics.getCounts()")
        check(counts["quarantined"] == 1, "malformed workshop draft is quarantined")
        check("stored record" in page_text(page).lower(), "quarantined draft is explained in the UI")
        stored = read_idb(page, "meta", "workshop-draft")
        check(stored == {"type": "scene", "people": None}, "malformed draft remains available for recovery")
        route(page, "workshop")
        check(page.locator(".draft-editor").count() == 0, "malformed draft does not open the editor")
        check("could not open" not in page_text(page).lower(), "malformed draft does not crash the app")
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_malformed_persisted(pw: Any, root: Path) -> None:
    profile = root / "malformed-persisted"
    context = launch_profile(pw, profile)
    context.add_init_script(
        "Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });"
    )
    malformed_run_key = "alibi.v1.runs.malformed"
    malformed_run = "{malformed-run"
    malformed_settings_key = "alibi.v1.meta.settings"
    malformed_settings = "{malformed-settings"
    try:
        seed = new_page(context, "malformed-persisted-seed-run")
        seed.goto(SEED_PAGE, wait_until="domcontentloaded", timeout=TIMEOUT_MS)
        seed.evaluate(
            "({key, value}) => localStorage.setItem(key, value)",
            {"key": malformed_run_key, "value": malformed_run},
        )
        seed.close()

        page = new_page(context, "malformed-persisted-run")
        boot(page, require_indexeddb=False)
        check(page.evaluate("AlibiDiagnostics.storage") == "local", "malformed fallback uses localStorage")
        check(
            "A saved record is damaged. Export browser data before resetting anything." in page_text(page),
            "malformed persisted run is reported without crashing the app",
        )
        check(
            page.evaluate("(key) => localStorage.getItem(key)", malformed_run_key) == malformed_run,
            "malformed persisted run bytes remain untouched",
        )
        page.close()

        seed = new_page(context, "malformed-persisted-seed-settings")
        seed.goto(SEED_PAGE, wait_until="domcontentloaded", timeout=TIMEOUT_MS)
        seed.evaluate(
            "({runKey, settingsKey, settings}) => { localStorage.removeItem(runKey); localStorage.setItem(settingsKey, settings); }",
            {
                "runKey": malformed_run_key,
                "settingsKey": malformed_settings_key,
                "settings": malformed_settings,
            },
        )
        seed.close()

        page = new_page(context, "malformed-persisted-settings")
        boot(page, require_indexeddb=False)
        check(
            "A saved record is damaged. Export browser data before resetting anything." in page_text(page),
            "malformed persisted settings are reported without crashing the app",
        )
        check(
            page.evaluate("(key) => localStorage.getItem(key)", malformed_settings_key)
            == malformed_settings,
            "malformed persisted settings bytes remain untouched",
        )
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_room_host(pw: Any, root: Path) -> None:
    context = launch_profile(pw, root / "room-host")
    calls = []
    try:
        page = new_page(context, "room-host")
        boot(page)
        route(page, "salon/duel")
        wait_page(page, "Boolean(globalThis.AlibiClubEngines)", what="duel engine")
        state = page.evaluate("AlibiClubEngines.reversi.initial()")
        api = urljoin(BASE, "api")
        collector = "https://pulseboard-observatory.commit-atlas.workers.dev/test-room-api"

        def room_reply(request):
            headers = {"Access-Control-Allow-Origin": "*",
                       "Access-Control-Allow-Headers": "authorization,content-type",
                       "Access-Control-Allow-Methods": "GET,POST,OPTIONS"}
            if request.request.method == "OPTIONS":
                request.fulfill(status=204, headers=headers)
                return
            calls.append({"url": request.request.url,
                          "authorization": request.request.headers.get("authorization")})
            request.fulfill(status=200, headers=headers, content_type="application/json",
                            body=json.dumps({"code": "ABCDEFGH", "seat": 1, "joined": True,
                                             "version": 1, "state": state}))

        context.route(api + "/**", room_reply)
        context.route(collector + "/**", room_reply)
        route(page, "salon")
        page.locator('[data-action="club-online-settings"]').click()
        page.locator("#club-api").fill(api)
        page.locator('[data-action="club-room-create"]').click()
        wait_page(page, "Boolean(AlibiClub.diagnostics().room)", what="synthetic room")
        page.locator('[data-action="club-room-refresh"]').click()
        page.wait_for_timeout(100)
        wait_page(page, "Boolean(sessionStorage.getItem('alibi-club-room'))", what="room credential")
        check(any(c["authorization"] for c in calls), "same-host native browser poll authenticates")
        credential = page.evaluate("JSON.parse(sessionStorage.getItem('alibi-club-room')).token")
        for api in [collector, urljoin(BASE, "another-api")]:
            page.evaluate("""async api => {
              const backup = AlibiClub.diagnostics().state;
              backup.settings.api = api;
              await AlibiClub.reviewBackup(backup);
            }""", api)
            page.locator('[data-action="club-restore-confirm"]').click()
            wait_page(page, "AlibiClub.diagnostics().state.settings.api === " + json.dumps(api),
                      what="restored API settings")
            calls.clear()
            page.locator('[data-action="club-room-refresh"]').click()
            page.locator('.duel-cell.legal:not([disabled])').first.click()
            page.wait_for_timeout(200)
            check(not calls, "restore refuses credential-bearing polls and moves at " + api)
            check(page.evaluate("JSON.parse(sessionStorage.getItem('alibi-club-room')).token") == credential,
                  "original room credential remains bound after restore")
    finally:
        context.close()
def scenario_quarantined_run(pw: Any, root: Path) -> None:
    key = "lightup-04@1"
    unknown = {"key": key, "schemaVersion": 9, "rev": 0,
               "future": {"note": "Synthetic progress to preserve"}}
    cases = [unknown, {"key": key, "schemaVersion": 1, "rev": 0, "note": "Missing puzzle"},
             {"key": key, "schemaVersion": 1, "rev": 0, "puzzle": {}, "state": {}, "moves": -1}]
    for i, unknown in enumerate(cases):
        context = launch_profile(pw, root / f"quarantined-run-{i}")
        try:
            seed = new_page(context, "quarantined-run-seed")
            seed_database(seed)
            seed.evaluate(
                """({key, value}) => new Promise((resolve, reject) => {
                  const request = indexedDB.open('alibi-device', 1);
                  request.onerror = () => reject(request.error);
                  request.onsuccess = () => {
                    const db = request.result;
                    const tx = db.transaction('runs', 'readwrite');
                    tx.objectStore('runs').put({key, value});
                    tx.oncomplete = () => { db.close(); resolve(); };
                    tx.onabort = () => { db.close(); reject(tx.error); };
                  };
                })""", {"key": key, "value": unknown},
            )
            seed.close()
            page = new_page(context, "quarantined-run")
            boot(page)
            check(page.evaluate("AlibiDiagnostics.getCounts().quarantined") == 1,
                  "revision-zero run is quarantined at boot")
            route(page, "play/" + key)
            wait_page(page, "Boolean(AlibiDiagnostics.getCurrent())", what="new puzzle run")
            page.wait_for_timeout(16000)
            check(read_idb(page, "runs", key) == unknown,
                  "ordinary autosave preserves the exact quarantined record")
            check("Not saved" in page.locator("#save-state").inner_text(),
                  "refused autosave exposes the unsaved-session recovery state")
            page.reload(wait_until="domcontentloaded")
            wait_diag(page)
            check(read_idb(page, "runs", key) == unknown,
                  "quarantined record survives reload after the refusal")
        finally:
            context.close()


def scenario_legacy_browser_recovery(pw: Any, root: Path) -> None:
    for width in (390, 1280):
        context = launch_profile(pw, root / f"legacy-recovery-{width}")
        try:
            page = new_page(context, "legacy-browser-recovery")
            page.set_viewport_size({"width": width, "height": 900})
            boot(page)
            route(page, "play/lightup-01@1")
            move_first_cell(page, "legacy fixture first commits a current IDB run")
            row = wait_run(page, "lightup-01@1", 1)
            route(page, "settings")
            wait_status(page, lambda s: not s["pendingSaves"], "current IDB save settles before legacy seeding")
            row = read_idb(page, "runs", row["key"])
            entries = [
                {"key": "alibi.v1.runs." + row["key"], "value": json.dumps({**row, "rev": 0, "note": "Older separate browser progress"})},
                {"key": "alibi.v1.runs.broken", "value": "{bad"},
                {"key": "alibi.v1.runs.empty", "value": ""},
                {"key": "alibi.v1.future.unknown", "value": '{"schemaVersion":9,"bytes":"preserve"}'},
            ]
            page.evaluate("""entries => {
              for (const {key, value} of entries) localStorage.setItem(key, value);
              localStorage.setItem('unrelated.synthetic', 'outside archive');
              localStorage.setItem('alibi.v1.probe', 'excluded');
            }""", entries)
            page.reload(wait_until="domcontentloaded")
            wait_diag(page)
            check(page.evaluate("AlibiDiagnostics.storage") == "indexeddb", "healthy IndexedDB remains authoritative with older browser bytes present")
            button = page.locator('[data-action="export-legacy"]').first
            check(button.is_visible(), "older browser data gets an explicit recovery action")
            check("4 older browser records" in page_text(page), "the warning reports separately retained legacy records")
            page.screenshot(path=str(RESULTS / f"legacy-recovery-{width}.png"), full_page=True)
            with page.expect_download() as info:
                button.click()
            raw = json.loads(Path(info.value.path()).read_text(encoding="utf-8"))
            check(raw["format"] == "alibi-legacy-browser-data", "raw recovery is clearly separate from normal restore")
            check(sorted(raw["entries"], key=lambda r: r["key"]) == sorted(entries, key=lambda r: r["key"]), "raw download preserves valid malformed empty and future strings exactly")
            with page.expect_download() as info:
                page.locator('[data-action="export"]').first.click()
            backup = json.loads(Path(info.value.path()).read_text(encoding="utf-8"))
            check(next(r for r in backup["runs"] if r["key"] == row["key"]) == row, "normal export keeps current IndexedDB progress rather than older colliding bytes")
            check(read_idb(page, "runs", row["key"]) == row, "legacy discovery and export leave IndexedDB untouched")
            retained = page.evaluate("keys => keys.map(key => ({key, value: localStorage.getItem(key)}))", [r["key"] for r in entries])
            check(retained == entries, "legacy recovery leaves original browser strings untouched")
        finally:
            context.close()


def scenario_room_version(pw: Any, root: Path) -> None:
    context = launch_profile(pw, root / "room-version")
    held = []
    try:
        page = new_page(context, "room-version")
        boot(page)
        route(page, "salon/duel")
        wait_page(page, "Boolean(globalThis.AlibiClubEngines)", what="duel engine")
        states = page.evaluate("""() => {
          const E = AlibiClubEngines.reversi, values = [E.initial()];
          for (let i = 0; i < 4; i++) values.push(E.move(values.at(-1), E.legal(values.at(-1))[0]));
          return values;
        }""")
        api = urljoin(BASE, "api")
        version = 5
        hold_method = "GET"

        def reply(request, revision):
            request.fulfill(status=200, content_type="application/json", body=json.dumps({
                "code": "ABCDEFGH", "seat": 1, "joined": True,
                "version": revision, "state": states[revision - 5]}))

        def room_reply(request):
            if request.request.url.endswith("/state") or request.request.url.endswith("/move"):
                if request.request.method == hold_method:
                    held.append(request)
                    return
            reply(request, version)

        context.route(api + "/**", room_reply)
        route(page, "salon")
        page.locator('[data-action="club-online-settings"]').click()
        page.locator("#club-api").fill(api)
        page.locator('[data-action="club-room-create"]').click()
        wait_page(page, "AlibiClub.diagnostics().room?.version === 5", what="synthetic room v5")
        page.locator('[data-action="club-room-refresh"]').click()
        page.wait_for_timeout(100)
        check(len(held) == 1, "native poll v5 is held before the move")
        version = 6
        page.locator('.duel-cell.legal:not([disabled])').first.click()
        wait_page(page, "AlibiClub.diagnostics().room?.version === 6", what="accepted move v6")
        reply(held.pop(), 5)
        page.wait_for_timeout(100)
        check(page.evaluate("AlibiClub.diagnostics().room.version") == 6,
              "delayed native poll cannot rewind successful move")
        hold_method = "POST"
        version = 7
        page.locator('[data-action="club-room-refresh"]').click()
        wait_page(page, "AlibiClub.diagnostics().room?.version === 7", what="opponent move v7")
        page.locator('.duel-cell.legal:not([disabled])').first.click()
        page.wait_for_timeout(100)
        check(len(held) == 1, "native move v8 is held before newer poll")
        version = 9
        page.locator('[data-action="club-room-refresh"]').click()
        wait_page(page, "AlibiClub.diagnostics().room?.version === 9", what="accepted poll v9")
        reply(held.pop(), 8)
        page.wait_for_timeout(100)
        check(page.evaluate("AlibiClub.diagnostics().room.version") == 9,
              "delayed native move cannot rewind newer poll")
        board = page.evaluate("""Array.from(document.querySelectorAll('.duel-cell'), el =>
          el.querySelector('.gold') ? 1 : el.querySelector('.ink') ? -1 : 0)""")
        check(board == states[4]["board"], "native controls retain the newest visible board")
    finally:
        context.close()


def scenario_broadcast_readback(pw: Any, root: Path) -> None:
    for width in (390, 1280):
        context = launch_profile(pw, root / f"broadcast-readback-{width}")
        try:
            page = new_page(context, "broadcast-readback")
            page.set_viewport_size({"width": width, "height": 900})
            boot(page)
            route(page, "play/lightup-01@1")
            move_first_cell(page, "active synthetic run is saved through its actual control")
            key = "lightup-01@1"
            baseline = wait_run(page, key, 1)
            wait_page(page, "!AlibiDiagnostics.getStatus().pendingSaves", what="initial save completion")
            active = current(page)
            page.evaluate("""key => {
              const get = AlibiStorage.Store.prototype.get;
              AlibiStorage.Store.prototype.get = async function(table, target) {
                if (table === 'runs' && target === key && !globalThis.heldBroadcastRead) {
                  globalThis.heldBroadcastRead = true;
                  await new Promise(resolve => { globalThis.releaseBroadcastRead = resolve; });
                }
                return get.call(this, table, target);
              };
            }""", key)
            writer = new_page(context, "broadcast-writer")
            writer.goto(SEED_PAGE, wait_until="domcontentloaded")
            writer.evaluate("""({key, rev}) => {
              globalThis.syntheticChannel = new BroadcastChannel('alibi-saves');
              syntheticChannel.postMessage({type: 'saved', key, rev});
            }""", {"key": key, "rev": baseline["rev"]})
            wait_page(page, "Boolean(globalThis.releaseBroadcastRead)", what="held broadcast storage read")
            newer = {**baseline, "rev": baseline["rev"] + 2, "note": "Other tab synthetic progress"}
            writer.evaluate("""value => new Promise((resolve, reject) => {
              const open = indexedDB.open('alibi-device', 1);
              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const db = open.result, tx = db.transaction('runs', 'readwrite');
                tx.objectStore('runs').put({key: value.key, value});
                tx.oncomplete = () => { db.close(); resolve(); };
                tx.onabort = () => { db.close(); reject(tx.error); };
              };
            })""", newer)
            page.evaluate("releaseBroadcastRead()")
            wait_status(page, lambda s: "another tab" in s["saveError"],
                        "delayed read surfaces the active snapshot conflict")
            check(current(page)["rev"] == active["rev"], "active revision is not rebased from the read")
            check(current(page)["state"] == active["state"], "active board remains the local snapshot")
            check("Not saved" in page.locator("#save-state").inner_text(), "actual save control reports refusal")
            page.screenshot(path=str(RESULTS / f"broadcast-readback-{width}.png"), full_page=True)
            page.wait_for_timeout(16500)
            check(read_idb(page, "runs", key) == newer, "autosave preserves the newer committed bytes")
        finally:
            context.close()


def scenario_cabinet_export_race(pw: Any, root: Path) -> None:
    key = "lightup-01@1"
    for width in (390, 1280):
        for kind in ("clean-inactive", "dirty-active", "dirty-inactive"):
            context = launch_profile(pw, root / f"cabinet-export-{width}-{kind}")
            try:
                page = new_page(context, "cabinet-export-race")
                page.add_init_script("globalThis.BroadcastChannel = undefined;")
                page.set_viewport_size({"width": width, "height": 900})
                boot(page)
                route(page, "play/" + key)
                move_first_cell(page, "export fixture starts with a real saved move")
                baseline = wait_run(page, key, 1)
                wait_status(page, lambda s: not s["pendingSaves"], "initial save finishes")
                if kind == "clean-inactive":
                    route(page, "home")
                    wait_status(page, lambda s: not s["pendingSaves"], "inactive baseline is acknowledged")
                writer = new_page(context, "cabinet-export-writer")
                boot(writer)
                newer = writer.evaluate("""async key => {
                  const store = await new AlibiStorage.Store().init();
                  const old = await store.get('runs', key);
                  const saved = await store.saveRun({...old, note: 'Other tab committed progress'}, old.rev);
                  store.db.close();
                  return saved;
                }""", key)
                check(newer["rev"] > baseline["rev"], "a second tab commits a newer generation without a notification")
                if kind != "clean-inactive":
                    write_note(page, "Unsaved Cabinet session edits")
                    wait_status(page, lambda s: bool(s["saveError"]), "local stale save is refused")
                    if kind == "dirty-inactive":
                        route(page, "home")
                if kind != "dirty-active":
                    route(page, "settings")
                export = page.locator('[data-action="export"]').first
                if kind == "clean-inactive":
                    with page.expect_download() as info:
                        export.click()
                    device = json.loads(Path(info.value.path()).read_text(encoding="utf-8"))
                    session = None
                else:
                    export.click()
                    wait_page(page, "Boolean(document.querySelector('[data-action=\"download-device-copy\"]'))", what="explicit device/session choice")
                    page.screenshot(path=str(RESULTS / f"cabinet-export-{width}-{kind}.png"), full_page=True)
                    with page.expect_download() as info:
                        page.locator('[data-action="download-device-copy"]').click()
                    device = json.loads(Path(info.value.path()).read_text(encoding="utf-8"))
                    with page.expect_download() as info:
                        page.locator('[data-action="download-session-copy"]').click()
                    session = json.loads(Path(info.value.path()).read_text(encoding="utf-8"))
                    check(next(r for r in session["runs"] if r["key"] == key)["note"] == "Unsaved Cabinet session edits", "session download retains the actual unsaved note")
                check(next(r for r in device["runs"] if r["key"] == key) == newer, "device download retains exact newer committed bytes")
                check(read_idb(writer, "runs", key) == newer, "export leaves committed IndexedDB bytes unchanged")
                for label, backup in (("device", device), ("session", session)):
                    if backup is None:
                        continue
                    check(backup["format"] == "alibi-backup" and backup["schemaVersion"] == 1, "download retains the existing Cabinet import envelope")
                    restored_context = launch_profile(pw, root / f"cabinet-restore-{width}-{kind}-{label}")
                    try:
                        restored_page = new_page(restored_context, "cabinet-copy-restore")
                        boot(restored_page)
                        route(restored_page, "settings")
                        input_backup(restored_page, backup)
                        click_reload_action(restored_page, '[data-action="restore-merge"]')
                        restored_run = read_idb(restored_page, "runs", key)
                        backup_run = next(r for r in backup["runs"] if r["key"] == key)
                        # Restore is a new local write: progress is exact, the save revision advances.
                        check({**restored_run, "rev": None} == {**backup_run, "rev": None}, "download restores its exact selected progress into an isolated profile")
                        check(restored_run["rev"] > backup_run["rev"], "restore advances the save revision past the imported one")
                    finally:
                        restored_context.close()
            finally:
                context.close()
def scenario_cabinet_export_snapshot(pw: Any, root: Path) -> None:
    context = launch_profile(pw, root / "cabinet-export-snapshot")
    try:
        page = new_page(context, "cabinet-export-snapshot")
        boot(page)
        catalogue = json.loads((ROOT / "content/catalog.json").read_text(encoding="utf-8"))
        scene = next(p for p in catalogue["puzzles"] if p["type"] == "scene")
        result = page.evaluate("""async scene => {
          const reader = await new AlibiStorage.Store().init();
          const writer = await new AlibiStorage.Store().init();
          const stores = ['runs', 'packs', 'meta'];
          function replace(label) {
            return new Promise((resolve, reject) => {
              const tx = writer.db.transaction(stores, 'readwrite');
              tx.oncomplete = resolve;
              tx.onabort = tx.onerror = () => reject(tx.error || Error('seed aborted'));
              for (const name of stores) tx.objectStore(name).clear();
              const puzzle = {...scene, id: 'snapshot-' + label, title: label};
              const key = puzzle.id + '@' + puzzle.revision;
              tx.objectStore('runs').put({key, value: {
                schemaVersion: 1, key, rev: 1, puzzle,
                state: AlibiCore.registry.scene.initial(puzzle), moves: 0, hints: 0,
                elapsed: 0, note: label, undo: [], redo: [], updatedAt: new Date().toISOString()
              }});
              tx.objectStore('packs').put({key: label, value: {
                schemaVersion: 1, id: label, version: 1, title: label, puzzles: [puzzle]
              }});
              tx.objectStore('meta').put({key: 'settings', value: {sound: label === 'before'}});
              tx.objectStore('meta').put({key: 'preferences', value: {seen: ['scene'], favorites: [puzzle.id]}});
              tx.objectStore('meta').put({key: 'workshop-draft', value: {puzzle}});
            });
          }
          try {
            await replace('before');
            const transaction = reader.db.transaction.bind(reader.db);
            let intervening, armed = true;
            reader.db.transaction = (names, mode, ...rest) => {
              const tx = transaction(names, mode, ...rest);
              if (armed && mode === 'readonly' && [names].flat().includes('runs')) {
                armed = false;
                // Queue another connection's atomic replacement immediately after
                // export starts reading runs, before any subsequent transaction.
                intervening = replace('after');
              }
              return tx;
            };
            const snapshot = await reader.export();
            await intervening;
            const after = await reader.export();
            const summarize = b => ({
              run: b.runs[0].note, pack: b.packs[0].id,
              sound: b.settings.sound, favorite: b.preferences.favorites[0],
              draft: b.workshopDraft.puzzle.title
            });
            const getAll = IDBObjectStore.prototype.getAll;
            let aborted = false, rejected = false;
            IDBObjectStore.prototype.getAll = function (...args) {
              const request = getAll.apply(this, args);
              if (this.transaction.db === reader.db && this.name === 'runs') {
                request.addEventListener('success', () => {
                  aborted = true;
                  this.transaction.abort();
                }, {once: true});
              }
              return request;
            };
            try {
              await reader.export();
            } catch {
              rejected = true;
            } finally {
              IDBObjectStore.prototype.getAll = getAll;
            }
            return {snapshot: summarize(snapshot), after: summarize(after), raced: !armed, aborted, rejected};
          } finally {
            reader.db.close();
            writer.db.close();
          }
        }""", scene)
        check(result["raced"], "another connection queues a replacement during export")
        for label, actual in (("before", result["snapshot"]), ("after", result["after"])):
            check(actual == {
                "run": label, "pack": label, "sound": label == "before",
                "favorite": "snapshot-" + label, "draft": label,
            }, f"Cabinet export keeps runs, packs, settings, preferences and draft from {label} replacement: {actual}")
        check(result["aborted"] and result["rejected"], "an aborted export transaction cannot produce a successful backup")
    finally:
        context.close()


def scenario_inactive_broadcast(pw: Any, root: Path) -> None:
    for width in (390, 1280):
        context = launch_profile(pw, root / f"inactive-broadcast-{width}")
        try:
            page = new_page(context, "inactive-broadcast")
            page.set_viewport_size({"width": width, "height": 900})
            boot(page)
            key = "lightup-01@1"
            route(page, f"play/{key}")
            move_first_cell(page, "inactive conflict baseline uses the actual board control")
            baseline = wait_run(page, key, 1)
            wait_page(page, "!AlibiDiagnostics.getStatus().pendingSaves", what="baseline save settles")
            writer = new_page(context, "inactive-broadcast-writer")
            writer.goto(SEED_PAGE, wait_until="domcontentloaded")
            newer = {**baseline, "rev": baseline["rev"] + 1, "note": "Synthetic committed other-tab note"}
            writer.evaluate("""value => new Promise((resolve, reject) => {
              const open = indexedDB.open('alibi-device', 1);
              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const db = open.result, tx = db.transaction('runs', 'readwrite');
                tx.objectStore('runs').put({key: value.key, value});
                tx.oncomplete = () => { db.close(); resolve(); };
                tx.onabort = () => { db.close(); reject(tx.error); };
              };
            })""", newer)
            move_first_cell(page, "local board edit reaches the actual stale-revision CAS save")
            wait_status(page, lambda s: "another tab" in s["saveError"] and not s["pendingSaves"],
                        "actual saveRun refuses the stale revision")
            local = current(page)
            check(local["state"] != newer["state"], "recoverable local board differs from committed board")
            check(local["rev"] == baseline["rev"], "failed save retains its original local revision")
            page.screenshot(path=str(RESULTS / f"inactive-broadcast-{width}-before.png"), full_page=True)
            route(page, "home")
            wait_page(page, "!AlibiDiagnostics.getCurrent()", what="navigation makes the conflicted row inactive")
            page.evaluate("""key => {
              const get = AlibiStorage.Store.prototype.get;
              AlibiStorage.Store.prototype.get = async function(table, target) {
                const row = await get.call(this, table, target);
                if (table === 'runs' && target === key)
                  setTimeout(() => { globalThis.inactiveBroadcastReadDone = true; }, 0);
                return row;
              };
            }""", key)
            writer.evaluate("""({key, rev}) => {
              globalThis.syntheticChannel = new BroadcastChannel('alibi-saves');
              syntheticChannel.postMessage({type: 'saved', key, rev});
            }""", {"key": key, "rev": newer["rev"]})
            wait_page(page, "globalThis.inactiveBroadcastReadDone === true",
                      what="inactive broadcast read and handler continuation complete")
            route(page, f"play/{key}")
            recovered = current(page)
            for field in ("state", "note", "rev"):
                check(recovered[field] == local[field], f"inactive broadcast preserves recoverable {field}")
            check(read_idb(page, "runs", key) == newer, "inactive broadcast leaves newer committed bytes intact")
            check("another tab" in page.evaluate("AlibiDiagnostics.getStatus().saveError"),
                  "conflict recovery warning remains present after returning to play")
            check("Not saved" in page.locator("#save-state").inner_text(), "returned local snapshot remains Not saved")
            page.screenshot(path=str(RESULTS / f"inactive-broadcast-{width}-after.png"), full_page=True)
        finally:
            context.close()


def scenario_newer_database(pw: Any, root: Path) -> None:
    profile = root / "newer-database"
    context = launch_profile(pw, profile)
    try:
        seed = new_page(context, "newer-database-seed")
        seed_database(seed, version=2)
        seed.close()
        page = new_page(context, "newer-database")
        boot(page, require_indexeddb=False)
        check(page.evaluate("AlibiDiagnostics.storage") == "session", "newer IndexedDB refuses fallback writes")
        body = page_text(page).lower()
        check("newer version" in body, "newer IndexedDB refusal is explained in the UI")
        version = page.evaluate(
            """() => new Promise((resolve, reject) => {
              const request = indexedDB.open('alibi-device');
              request.onerror = () => reject(request.error);
              request.onsuccess = () => {
                const db = request.result;
                const value = db.version;
                db.close();
                resolve(value);
              };
            })"""
        )
        check(version == 2, "newer IndexedDB schema remains untouched")
        local_keys = page.evaluate("Object.keys(localStorage)")
        check(not any(str(k).startswith("alibi.v1.") for k in local_keys), "newer refusal creates no competing local save")
    finally:
        try:
            context.close()
        except Exception:
            pass


CLUB_ABORT_SCRIPT = """(() => {
  if (globalThis.__alibiClubAbortInstalled) return;
  globalThis.__alibiClubAbortInstalled = true;
  globalThis.__alibiClubAbortArmed = true;
  globalThis.__alibiClubAbortFired = false;
  const origGet = IDBObjectStore.prototype.get;
  IDBObjectStore.prototype.get = function (key, ...rest) {
    const req = origGet.call(this, key, ...rest);
    try {
      const tx = req.transaction;
      if (
        globalThis.__alibiClubAbortArmed &&
        this.name === 'club' &&
        key === 'state' &&
        tx &&
        tx.db &&
        tx.db.name === 'alibi-afterhours-v1' &&
        tx.mode === 'readonly'
      ) {
        globalThis.__alibiClubAbortArmed = false;
        globalThis.__alibiClubAbortFired = true;
        queueMicrotask(() => {
          try { tx.abort(); } catch {}
        });
      }
    } catch {}
    return req;
  };
})();"""


def read_club_state(page: Page) -> Any:
    return page.evaluate(
        """() => new Promise((resolve, reject) => {
          const request = indexedDB.open('alibi-afterhours-v1');
          request.onerror = () => reject(request.error || new Error('Club IndexedDB open failed'));
          request.onsuccess = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains('club')) {
              db.close();
              resolve(null);
              return;
            }
            const tx = db.transaction('club', 'readonly');
            const read = tx.objectStore('club').get('state');
            read.onerror = () => reject(read.error || new Error('Club IndexedDB read failed'));
            read.onsuccess = () => {
              const value = read.result ?? null;
              db.close();
              resolve(value);
            };
          };
        })"""
    )


def scenario_club_read_abort(pw: Any, root: Path) -> None:
    profile = root / "club-read-abort"
    context = launch_profile(pw, profile)
    try:
        seed = new_page(context, "club-read-abort-seed")
        boot(seed)
        seed_diag = seed.evaluate("AlibiClub.diagnostics()")
        check(seed_diag["storageMode"] == "indexeddb", "club seed uses IndexedDB")
        baseline = read_club_state(seed)
        check(
            isinstance(baseline, dict) and isinstance(baseline.get("rev"), int) and baseline["rev"] >= 1,
            "club seed establishes a revisioned state record",
        )
        check(
            isinstance(baseline.get("data"), dict) and baseline["data"].get("schema") == 1,
            "club seed record satisfies the production save schema",
        )
        baseline_json = json.dumps(baseline, sort_keys=True)
        seed.close()

        context.add_init_script(CLUB_ABORT_SCRIPT)
        page = new_page(context, "club-read-abort")
        boot(page)
        wait_page(
            page,
            "() => globalThis.AlibiClub?.diagnostics().storageMode === 'session'",
            what="club protected session",
        )
        check(page.evaluate("() => !!globalThis.__alibiClubAbortFired"), "one-shot club read abort was consumed")
        check(
            page.evaluate("() => globalThis.__alibiClubAbortArmed === false"),
            "abort injection does not persist past the first read",
        )
        club = page.evaluate("AlibiClub.diagnostics()")
        check(club["storageMode"] == "session", "aborted club read stays in protected temporary session")
        warning = str(club.get("saveError", "")).lower()
        check(bool(re.search(r"\bsaves?\b[^.]*\buntouched\b", warning)), "aborted club read reports the save was left untouched")
        check("temporary" in warning, "aborted club read reports a temporary session")
        check("export" in warning, "aborted club read asks for export")
        check("reload" in warning, "aborted club read asks for reload")
        body = page_text(page).lower()
        check(bool(re.search(r"\bsaves?\b[^.]*\buntouched\b", body)), "protected temporary warning is exposed in the UI")
        check("export" in body, "export warning is exposed in the UI")
        check(
            page.evaluate("localStorage.getItem('alibi-afterhours-v1')") is None,
            "aborted club read writes no divergent localStorage fallback",
        )
        check(
            "alibi-afterhours-v1" not in page.evaluate("Object.keys(localStorage)"),
            "no competing club localStorage key exists",
        )
        check(
            page.evaluate("AlibiDiagnostics.storage") == "indexeddb",
            "cabinet storage stays on IndexedDB while the club session is protected",
        )
        after = read_club_state(page)
        check(
            after is not None and json.dumps(after, sort_keys=True) == baseline_json,
            "pre-existing club record revision and data remain equal",
        )
        persisted = page.evaluate(
            "async () => { await AlibiClub.save(); await AlibiClub.flush(); return AlibiClub.diagnostics(); }"
        )
        check(persisted["storageMode"] == "session", "temporary session persist stays out of writable storage")
        check(
            page.evaluate("localStorage.getItem('alibi-afterhours-v1')") is None,
            "temporary session persist creates no divergent localStorage save",
        )
        reread = read_club_state(page)
        check(
            reread is not None and json.dumps(reread, sort_keys=True) == baseline_json,
            "temporary session persist does not mutate the protected record",
        )
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_club_conflict(pw: Any, root: Path) -> None:
    """Issue #884/#905: conflicted Club tabs refuse controls that would change or export unsaved state."""
    context = launch_profile(pw, root / "club-conflict")
    try:
        # Booting a tab bumps the Club revision, so the tab opened first is the stale one.
        stale = new_page(context, "club-conflict-stale")
        boot(stale)
        route(stale, "salon/borough?seed=SHARED-01")
        stale.evaluate("AlibiClub.flush()")
        shared_town = read_club_state(stale)
        check(
            shared_town["data"]["runs"]["borough"]["seed"] == "SHARED-01",
            "Opening an unused shared Borough link persists its seed before any move",
        )
        route(stale, "salon/tictactoe")
        stale.locator('[data-action="club-tictactoe-mode"][data-value="local"]').click()
        wait_page(stale, "AlibiClub.diagnostics().state.runs.tictactoe.mode === 'local'", what="club local table")
        stale.evaluate("AlibiClub.flush()")

        writer = new_page(context, "club-conflict-writer")
        boot(writer)
        route(writer, "salon/tictactoe")
        wait_page(writer, "AlibiClub.diagnostics().state.runs.tictactoe.mode === 'local'", what="writer tab sees the table")
        writer.locator("#tictactoe-0").click()
        wait_page(writer, "AlibiClub.diagnostics().state.runs.tictactoe.log.length === 1", what="writer tab move")
        writer.evaluate("AlibiClub.flush()")
        committed = read_club_state(writer)
        check(committed["data"]["runs"]["tictactoe"]["log"] == [0], "the writer tab move is the committed Club save")
        check(not stale.evaluate("AlibiClub.diagnostics().saveError"), "the stale tab has not noticed yet")

        stale.locator("#tictactoe-4").click()
        wait_page(stale, "Boolean(AlibiClub.diagnostics().saveError)", what="stale tab conflict")
        check("another tab" in stale.evaluate("AlibiClub.diagnostics().saveError"), "stale tab reports the save conflict")
        attempted = stale.evaluate("AlibiClub.diagnostics().state")
        check(attempted["runs"]["tictactoe"]["log"] == [4], "conflicting move stays unsaved in the stale tab")

        stale.locator('[data-action="club-undo"][data-id="tictactoe"]').click()
        toast = stale.locator("#toasts .toast.error")
        toast.wait_for()
        check("Resolve the save conflict" in toast.inner_text(), "Undo after a conflict shows a refusal toast")
        check(
            stale.evaluate("AlibiClub.diagnostics().state.runs.tictactoe.log") == [4],
            "Undo after a conflict does not change the board",
        )
        check(
            stale.evaluate("AlibiClub.diagnostics().state.runs.tictactoe.redo") == [],
            "Undo after a conflict leaves no redo entry",
        )
        stale.locator('[data-action="club-zen"]').first.click()
        check(
            stale.evaluate("AlibiClub.diagnostics().state.settings.zen") is False
            and "club-zen" not in (stale.locator("body").get_attribute("class") or ""),
            "Zen after a conflict is refused",
        )
        route(stale, "salon/regiongardens")
        stale.locator('[data-action="club-garden-level"][data-value="1"]').click()
        check(
            stale.evaluate("AlibiClub.diagnostics().state.runs.regiongardens.level") == 0,
            "Garden level change after a conflict is refused",
        )
        route(stale, "home")
        stale.locator('[data-action="club-rotate"]').first.click()
        check(
            stale.evaluate("AlibiClub.diagnostics().hero") == attempted["lastHero"],
            "Edition switch after a conflict is refused",
        )

        route(stale, "salon")
        api = urljoin(BASE, "club-conflict-room-api")
        room_attempts = []

        def reject_room_request(request_route):
            room_attempts.append(request_route.request.url)
            request_route.fulfill(
                status=503,
                content_type="application/json",
                body=json.dumps({"error": "Conflicted settings must not start a request"}),
            )

        context.route(api + "/**", reject_room_request)
        api_before = stale.evaluate("AlibiClub.diagnostics().state.settings.api || ''")
        stale.locator('[data-action="club-online-settings"]').click()
        stale.locator("#club-api").fill(api)
        stale.locator('[data-action="club-room-create"]').click()
        stale.locator("#toasts .toast.error").wait_for()
        check(
            stale.evaluate("AlibiClub.diagnostics().state.settings.api || ''") == api_before,
            "Room API settings remain unchanged after a Club save conflict",
        )
        check(not room_attempts, "Room creation sends no request from a conflicted settings dialog")

        route(stale, "salon/borough?seed=REPLACEMENT-02")
        check(
            stale.evaluate("AlibiClub.diagnostics().state.runs.borough.seed") == "SHARED-01",
            "A shared-town link cannot replace the old Borough in a conflicted tab",
        )

        stale.reload(wait_until="domcontentloaded")
        wait_diag(stale)
        wait_page(stale, "AlibiClub.diagnostics().storageMode === 'indexeddb'", what="stale tab reload")
        reloaded = stale.evaluate("AlibiClub.diagnostics()")
        check(not reloaded["saveError"], "reloaded stale tab has no conflict")
        check(reloaded["state"]["runs"]["tictactoe"]["log"] == [0], "reloaded stale tab shows the writer tab's saved move only")
        check(reloaded["state"]["settings"]["zen"] is False, "reloaded stale tab keeps none of the refused changes")
        final = read_club_state(stale)
        check(final["data"]["runs"]["tictactoe"]["log"] == [0], "the refused controls wrote nothing to the Club save")
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_club_api_conflict(pw: Any, root: Path) -> None:
    """A room API conflict first detected by its save cannot leak to a request or export."""
    context = launch_profile(pw, root / "club-api-conflict")
    try:
        stale = new_page(context, "club-api-conflict-stale")
        boot(stale)
        route(stale, "salon")
        previous_api = urljoin(BASE, "club-previous-room-api")
        previous_attempts = []

        def reject_previous_room_request(request_route):
            previous_attempts.append(request_route.request.url)
            request_route.fulfill(
                status=400,
                content_type="application/json",
                body=json.dumps({"error": "Setup request only"}),
            )

        context.route(previous_api + "/**", reject_previous_room_request)
        stale.locator('[data-action="club-online-settings"]').click()
        stale.locator("#club-api").fill(previous_api)
        stale.locator('[data-action="club-room-create"]').click()
        wait_page(
            stale,
            "AlibiClub.diagnostics().state.settings.api === " + json.dumps(previous_api),
            what="prior room API setting persisted",
        )
        stale.locator("#toasts .toast.error").filter(has_text="Setup request only").wait_for()
        check(len(previous_attempts) == 1, "prior API setup reached its intercepted endpoint once")
        dismiss_dialog(stale)

        committed_before = read_club_state(stale)
        check(
            committed_before["data"]["settings"]["api"] == previous_api,
            "the previous room API is committed before the other tab opens",
        )
        writer = new_page(context, "club-api-conflict-writer")
        boot(writer)
        writer.evaluate("AlibiClub.flush()")
        committed_after = read_club_state(writer)
        check(
            committed_after["rev"] > committed_before["rev"],
            "opening the writer commits a newer Club revision",
        )
        check(not stale.evaluate("AlibiClub.diagnostics().saveError"), "the stale tab has not detected the newer revision")

        unprimed_api = urljoin(BASE, "club-unprimed-room-api")
        unprimed_attempts = []

        def reject_unprimed_room_request(request_route):
            unprimed_attempts.append(request_route.request.url)
            request_route.fulfill(
                status=503,
                content_type="application/json",
                body=json.dumps({"error": "A stale save must stop this request"}),
            )

        context.route(unprimed_api + "/**", reject_unprimed_room_request)
        stale.locator('[data-action="club-online-settings"]').click()
        stale.locator("#club-api").fill(unprimed_api)
        stale.locator('[data-action="club-room-create"]').click()
        wait_page(
            stale,
            "AlibiClub.diagnostics().saveError.includes('changed in another tab')",
            what="room settings discover an unprimed save conflict",
        )
        check(
            stale.evaluate("AlibiClub.diagnostics().state.settings.api") == previous_api,
            "an unprimed API save conflict restores the previous in-memory setting",
        )
        check(not unprimed_attempts, "an unprimed API save conflict sends no room request")
        dismiss_dialog(stale)
        with stale.expect_download() as club_export_info:
            stale.locator('[data-action="club-export"]').first.click()
        club_export = json.loads(Path(club_export_info.value.path()).read_text(encoding="utf-8"))
        check(
            club_export["settings"]["api"] == previous_api,
            "a conflict export retains the previous committed room API setting",
        )
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_club_conflict_zen_exit(pw: Any, root: Path) -> None:
    """Issue #884 review: a stale tab already in Zen can still leave it with the visible Exit Zen button."""
    context = launch_profile(pw, root / "club-conflict-zen")
    try:
        stale = new_page(context, "club-zen-stale")
        boot(stale)
        route(stale, "salon/tictactoe")
        stale.locator('[data-action="club-tictactoe-mode"][data-value="local"]').click()
        wait_page(stale, "AlibiClub.diagnostics().state.runs.tictactoe.mode === 'local'", what="club local table")
        stale.locator('[data-action="club-zen"]').first.click()
        wait_page(stale, "AlibiClub.diagnostics().state.settings.zen === true", what="stale tab enters Zen")
        stale.evaluate("AlibiClub.flush()")
        writer = new_page(context, "club-zen-writer")
        boot(writer)
        route(writer, "salon/tictactoe")
        wait_page(writer, "AlibiClub.diagnostics().state.runs.tictactoe.mode === 'local'", what="writer tab sees the table")
        writer.locator("#tictactoe-0").click()
        wait_page(writer, "AlibiClub.diagnostics().state.runs.tictactoe.log.length === 1", what="writer tab move")
        writer.evaluate("AlibiClub.flush()")
        stale.locator("#tictactoe-4").click()
        wait_page(stale, "Boolean(AlibiClub.diagnostics().saveError)", what="stale tab conflict")
        stale.locator("#zen-exit").click()
        wait_page(stale, "AlibiClub.diagnostics().state.settings.zen === false", what="Exit Zen after a conflict")
        check(
            "club-zen" not in (stale.locator("body").get_attribute("class") or "")
            and stale.locator("#zen-exit").count() == 0,
            "Exit Zen still works after a conflict",
        )
    finally:
        try:
            context.close()
        except Exception:
            pass


def scenario_rehearsal(pw: Any, root: Path) -> None:
    """Issue #828: Rehearse plays a verified draft in memory with zero IndexedDB writes."""
    context = launch_profile(pw, root / "rehearsal")
    try:
        page = new_page(context, "rehearsal")
        boot(page)
        route(page, "workshop")
        page.locator("#draft-seed").fill("7")
        page.locator("#scene-form button[type=submit]").click()
        page.locator('[data-action="rehearse-draft"]:enabled').wait_for(timeout=30000)
        for _ in range(50):
            if read_idb(page, "meta", "workshop-draft"):
                break
            page.wait_for_timeout(100)

        def stored() -> dict[str, Any]:
            return {
                "runs": read_idb(page, "runs"),
                "packs": read_idb(page, "packs"),
                "draft": read_idb(page, "meta", "workshop-draft"),
            }

        before = stored()
        check(before["draft"] and not before["runs"] and not before["packs"], "a verified draft is saved with no pack or run")
        page.evaluate(
            """() => {
              window.__idbWrites = 0;
              for (const [proto, names] of [[IDBObjectStore.prototype, ['put', 'add', 'delete', 'clear']], [IDBCursor.prototype, ['update', 'delete']]])
                for (const name of names) {
                  const original = proto[name];
                  proto[name] = function (...args) { window.__idbWrites++; return original.apply(this, args); };
                }
            }"""
        )
        page.locator('[data-action="rehearse-draft"]:enabled').focus()
        page.keyboard.press("Enter")
        wait_page(page, "() => AlibiDiagnostics.getCurrent()?.rehearsal === true", what="rehearsal route")
        puzzle = current(page)["puzzle"]
        person = puzzle["people"][0]["id"]
        page.locator(f"#who-{person}").click()
        page.locator(f'#cell-{puzzle["solution"][person]}').click()
        check(len(current(page)["state"]["placements"]) == 1, "a rehearsal accepts a move")
        page.wait_for_timeout(600)
        check(page.evaluate("window.__idbWrites") == 0, "playing a rehearsal makes zero IndexedDB writes")
        page.locator('#play-back').click()
        page.locator(".draft-editor").wait_for()
        page.wait_for_timeout(300)
        check(page.evaluate("window.__idbWrites") == 0, "returning to the editor makes zero IndexedDB writes")
        check(stored() == before, "no pack, run or draft record changed")
        check(page.evaluate("AlibiDiagnostics.getCurrent()") is None, "the rehearsal board is gone after returning")
        page.locator('[data-action="add-draft"]:enabled').wait_for()
    finally:
        try:
            context.close()
        except Exception:
            pass


def run() -> int:
    result: dict[str, Any] = {
        "startedAt": datetime.now(timezone.utc).isoformat(),
        "url": BASE,
        "root": str(ROOT),
        "scope": "fresh persistent Chromium profiles; real-origin DOM, IndexedDB, service worker and browser restart",
        "runtime": runtime_info,
        "checks": [],
        "errors": errors,
        "console": logs,
        "passed": False,
        "scenarioSet": [],
        "fullSuite": False,
    }
    with sync_playwright() as pw:
        # Chromium adds long cache paths beneath profiles; keep them outside long
        # Windows/OneDrive checkout paths. Reports still belong to the checkout.
        profile_root = Path(tempfile.mkdtemp(prefix="alibi-origin-")).resolve()
        try:
            scenarios = [
                scenario_durability,
                scenario_backup_restore,
                scenario_cross_tab,
                scenario_family_label_cross_tab,
                scenario_workshop_draft_cross_tab,
                scenario_workshop_draft_restore_fence,
                scenario_keyboard,
                scenario_touch_stroke,
                scenario_offline,
                scenario_shared_paths,
                scenario_unknown_paths,
                scenario_malformed_draft,
                scenario_malformed_persisted,
                scenario_room_host,
                scenario_room_version,
                scenario_quarantined_run,
                scenario_legacy_browser_recovery,
                scenario_broadcast_readback,
                scenario_cabinet_export_race,
                scenario_cabinet_export_snapshot,
                scenario_inactive_broadcast,
                scenario_newer_database,
                scenario_club_read_abort,
                scenario_club_conflict,
                scenario_club_api_conflict,
                scenario_club_conflict_zen_exit,
                scenario_rehearsal,
            ]
            only = os.environ.get("ALIBI_ONLY")
            if only and only not in ORIGIN_SCENARIOS:
                raise ValueError(f"Unknown ALIBI_ONLY scenario: {only}")
            selected = [scenario.__name__.removeprefix("scenario_") for scenario in scenarios]
            if only:
                selected = [only]
            result["scenarioSet"] = selected
            result["fullSuite"] = selected == list(ORIGIN_SCENARIOS) and not only
            result["scope"] = (
                "fresh persistent Chromium profiles; real-origin DOM, IndexedDB, service worker and browser restart; full scenario set"
                if result["fullSuite"]
                else f"focused origin scenario: {only}"
            )
            for scenario in scenarios:
                if only and scenario.__name__ != f"scenario_{only}":
                    continue
                scenario(pw, profile_root)
            check(not errors, "no uncaught browser page errors")
            result["passed"] = True
        except Exception as exc:
            result["failure"] = f"{type(exc).__name__}: {exc}"
            if active_pages:
                screenshot(active_pages[-1], "failure")
            print(f"FAIL {result['failure']}", flush=True)
        finally:
            if profile_root.parent != Path(tempfile.gettempdir()).resolve() or not profile_root.name.startswith("alibi-origin-"):
                raise RuntimeError("Refusing to remove an unexpected profile path")
            shutil.rmtree(profile_root, ignore_errors=True)
    result["checks"] = checks
    result["errors"] = errors
    result["assertions"] = len(checks)
    result["elapsedSeconds"] = round(time.monotonic() - started, 2)
    result_path = RESULTS / "browser-origin.json"
    result_path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(f"REPORT {result_path}", flush=True)
    if not result["passed"]:
        return 1
    print(f"PASS {len(checks)} browser-origin checks in {result['elapsedSeconds']}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(run())
