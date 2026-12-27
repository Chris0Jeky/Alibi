"""Compare two built Alibi web trees. Only disposable Chromium origins are written."""
import argparse
import functools
import json
import os
import statistics
import threading
from contextlib import ExitStack, contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright


@contextmanager
def serve(directory):
    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    if not (directory / "index.html").is_file():
        raise ValueError(f"Missing built index: {directory}")
    handler = functools.partial(Handler, directory=str(directory))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/#/settings"
        finally:
            server.shutdown()
            thread.join()


# Start at delivery of the storage result, just before Alibi reads r.result,
# retaining structured clone, row validation, ID checks and publication.
MARK = """(() => {
 const original = IDBObjectStore.prototype.getAll;
 globalThis.packMarks = {};
 IDBObjectStore.prototype.getAll = function (...args) {
   const req = original.apply(this, args);
   if (this.name === 'packs') req.addEventListener('success', () => {
     packMarks.start = performance.now();
   }, { once: true });
   else if (this.name === 'runs' && packMarks.start !== undefined && packMarks.boot === undefined)
     packMarks.boot = performance.now() - packMarks.start;
   return req;
 };
})()"""

SEED = """async count => {
 const puzzle = ALIBI_CATALOG.puzzles.find(p => p.type === 'binary' && !ALIBI_DEFERRED.has(p));
 if (!puzzle) throw Error('fixture requires one loaded binary puzzle');
 const db = await new Promise((ok, no) => {
   const r = indexedDB.open('alibi-device'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
 });
 try {
   await new Promise((ok,no) => {
     const tx = db.transaction('packs','readwrite'), s = tx.objectStore('packs'); s.clear();
     for (let i=0; i<count; i+=150) {
       const id = 'bench-pack-' + i;
       const value = {schemaVersion:1, version:1, id, title:id,
         puzzles:Array.from({length:Math.min(150, count-i)}, (_,j)=>({...puzzle,id:'bench-puzzle-'+(i+j)}))};
       s.put({key:id,value});
     }
     tx.oncomplete=ok; tx.onabort=()=>no(tx.error);
   });
 } finally { db.close(); }
 return ALIBI_CATALOG.puzzles.length;
}"""

REFRESH = """() => new Promise((ok,no) => {
 const toast = document.querySelector('#toasts'), channel = new BroadcastChannel('alibi-saves');
 delete packMarks.start;
 const observer = new MutationObserver(() => {
   if (!toast.textContent.includes('Collection changed in another tab.')) return;
   if (packMarks.start === undefined) return;
   const elapsed = performance.now() - packMarks.start;
   clearTimeout(timer); observer.disconnect(); channel.close(); ok(elapsed);
 });
 const timer=setTimeout(()=>{ observer.disconnect(); channel.close(); no(Error('refresh not observed')); },10000);
 observer.observe(toast,{childList:true});
 channel.postMessage({type:'pack-added',id:'benchmark-notification'});
})"""


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("base", type=Path)
    ap.add_argument("candidate", type=Path)
    ap.add_argument("--pairs", type=int, default=7)
    ap.add_argument("--sizes", type=int, nargs="+", default=[0, 150, 2388])
    args = ap.parse_args()
    if args.pairs < 1 or any(not 0 <= s <= 3000 for s in args.sizes):
        ap.error("use positive pairs and 0..3000 synthetic puzzles")
    rows = []
    with ExitStack() as stack, sync_playwright() as p:
        urls = [stack.enter_context(serve(d.resolve())) for d in (args.base, args.candidate)]
        options = {"headless": True}
        if os.environ.get("CHROMIUM_PATH"):
            options["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**options)
        version = browser.version
        for size in args.sizes:
            pages = []
            for url in urls:
                ctx = browser.new_context(service_workers="block")
                ctx.add_init_script(MARK)
                page = ctx.new_page()
                page.goto(url)
                page.wait_for_function("() => globalThis.AlibiDiagnostics?.storage === 'indexeddb'")
                official = page.evaluate(SEED, size)
                pages.append(page)
            for i in range(args.pairs + 1):  # first pair warms the profile and is discarded
                for idx in ((0,1) if i % 2 == 0 else (1,0)):
                    page = pages[idx]
                    page.reload()
                    page.wait_for_function("() => globalThis.AlibiDiagnostics?.storage === 'indexeddb'")
                    counts = page.evaluate("AlibiDiagnostics.getCounts()")
                    assert counts["puzzles"] == official + size and counts["quarantined"] == 0, counts
                    boot = page.evaluate("packMarks.boot")
                    sync = page.evaluate(REFRESH)
                    assert page.evaluate("AlibiDiagnostics.getCounts()") == counts
                    if i:
                        rows.append({"size":size, "pair":i, "build":("base","candidate")[idx],
                                     "bootMs":boot,"syncMs":sync})
            for page in pages:
                page.context.close()
        browser.close()
    medians = [{ "size":size, "build":b, **{k:statistics.median(r[k] for r in rows if r["size"]==size and r["build"]==b)
                        for k in ("bootMs","syncMs")}} for size in args.sizes for b in ("base","candidate")]
    print(json.dumps({"chromium":version, "pairs":args.pairs, "median":medians, "samples":rows}, indent=2))


if __name__ == "__main__":
    main()
