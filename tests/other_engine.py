"""Run one of the browser tests in Firefox or WebKit, the engine of Safari, instead of Chromium.

    npm start                      # most of them read http://127.0.0.1:8797, or ALIBI_URL
    py -3 -m playwright install webkit
    PYTHONUTF8=1 py -3 tests/other_engine.py webkit tests/browser_ending.py

ALIBI_ENGINE_PATH names the executable when another Playwright version installed it. Where a test
has the usual check(), a failed one is printed and the run goes on, so one difference does not hide
the next; read the FAIL lines. Names after the file are parts to leave out: under Playwright WebKit
cannot load a page offline, so there

    ... tests/other_engine.py webkit tests/browser_table.py offline first_visit
    ... tests/other_engine.py webkit tests/browser_looks.py without_the_file

Neither engine is the browser itself, and neither is a phone.
"""
import os
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import Browser, BrowserType, Page, TimeoutError

CHECK = "    assert value, label\n    print('PASS', label, flush=True)"
engine, path = sys.argv[1], Path(sys.argv[2]).resolve()
source = path.read_text(encoding='utf8')
if engine not in ('firefox', 'webkit') or 'playwright.chromium.' not in source:
    sys.exit('Usage: other_engine.py firefox|webkit <a test that starts playwright.chromium>')
failed, waits = [], {}
context, launch, patience = Browser.new_context, BrowserType.launch, Page.set_default_timeout


def new_context(self, **options):
    if engine == 'firefox':
        options.pop('is_mobile', None)
    return context(self, **options)


def start(self, **options):
    if os.environ.get('ALIBI_ENGINE_PATH'):
        options['executable_path'] = os.environ['ALIBI_ENGINE_PATH']
    return launch(self, **options)


def set_default_timeout(self, timeout):
    waits[self] = timeout
    patience(self, timeout)


def wait_for_function(self, expression, *, arg=None, timeout=None, **_):
    # Playwright's own waits with eval, which the page's security policy refuses here.
    end = time.monotonic() + (timeout or waits.get(self, 30000)) / 1000
    # True or not is for the page to say: a service worker, for one, arrives here as an empty dict.
    while not self.evaluate_handle(expression, arg).evaluate('(x) => !!x'):
        if time.monotonic() > end:
            raise TimeoutError(f'waited for {expression}')
        self.wait_for_timeout(50)


def check(value, label):
    print('PASS' if value else 'FAIL', label, flush=True)
    if not value:
        failed.append(label)


Browser.new_context, BrowserType.launch = new_context, start
Page.set_default_timeout, Page.wait_for_function = set_default_timeout, wait_for_function
sys.path.insert(0, str(path.parent))
for part in sys.argv[3:]:
    source, found = re.subn(rf'(?m)^( +){part}\(browser\)$', r'\1pass', source)
    print(f'left out: {part}' if found else f'no such part: {part}', flush=True)
sys.argv = sys.argv[2:3]
source = source.replace('playwright.chromium.', f'playwright.{engine}.').replace(CHECK, '    going_on(value, label)')
exec(compile(source, str(path), 'exec'), {'__name__': '__main__', '__file__': str(path), 'going_on': check})
sys.exit(f'{len(failed)} failed in {engine}' if failed else 0)
