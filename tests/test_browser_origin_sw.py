"""Pure regression tests for the browser-origin service-worker wait guard."""
import ast
from pathlib import Path
import unittest

from origin_sw_diagnostics import (
    ACTIVATING,
    CLAIM_GAP,
    CONTROLLED,
    INACTIVE_REGISTRATION,
    INSTALLING_ONLY,
    MISSING_SHELL_CACHE,
    NO_REGISTRATION,
    SCOPE_MISMATCH,
    SW_SNAPSHOT_JS,
    UNSUPPORTED,
    WAITING_ONLY,
    classify_sw_snapshot,
    format_sw_snapshot,
)

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = ROOT / 'tests/browser_origin.py'


def snapshot(**overrides):
    base = {
        'supported': True,
        'controller': False,
        'href': 'http://127.0.0.1:8797/privacy/',
        'registrations': [
            {
                'scope': 'http://127.0.0.1:8797/',
                'active': 'activated',
                'installing': None,
                'waiting': None,
            }
        ],
        'registrationError': None,
        'caches': ['alibi-shell-0123456789ab'],
        'appBuild': '0123456789ab',
        'swBuild': '0123456789ab',
        'swBuildMatches': True,
        'swError': None,
        'status': {'offlineReady': True},
        'offlineReady': True,
        'toast': '',
    }
    base.update(overrides)
    return base


def function_source(name):
    source = ORIGIN.read_text(encoding='utf-8')
    tree = ast.parse(source)
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and node.name == name:
            return ast.get_source_segment(source, node) or ''
    raise AssertionError(f'missing function {name} in browser_origin.py')


class ServiceWorkerClassifierTest(unittest.TestCase):
    def test_table_driven_snapshot_classification(self):
        cases = [
            ('unsupported', snapshot(supported=False, registrations=[]), UNSUPPORTED),
            ('no registration', snapshot(registrations=[], caches=[]), NO_REGISTRATION),
            (
                'installing only',
                snapshot(
                    registrations=[
                        {
                            'scope': 'http://127.0.0.1:8797/',
                            'active': None,
                            'installing': 'installing',
                            'waiting': None,
                        }
                    ],
                    caches=[],
                ),
                INSTALLING_ONLY,
            ),
            (
                'waiting only',
                snapshot(
                    registrations=[
                        {
                            'scope': 'http://127.0.0.1:8797/',
                            'active': None,
                            'installing': None,
                            'waiting': 'installed',
                        }
                    ],
                    caches=[],
                ),
                WAITING_ONLY,
            ),
            (
                'inactive registration',
                snapshot(
                    registrations=[
                        {
                            'scope': 'http://127.0.0.1:8797/',
                            'active': None,
                            'installing': None,
                            'waiting': None,
                        }
                    ],
                    caches=[],
                ),
                INACTIVE_REGISTRATION,
            ),
            (
                'activating worker',
                snapshot(
                    registrations=[
                        {
                            'scope': 'http://127.0.0.1:8797/',
                            'active': 'activating',
                            'installing': None,
                            'waiting': None,
                        }
                    ]
                ),
                ACTIVATING,
            ),
            ('active but uncontrolled in scope with shell cache', snapshot(), CLAIM_GAP),
            (
                'scope mismatch',
                snapshot(
                    href='http://127.0.0.1:8797/public/privacy/',
                    registrations=[
                        {
                            'scope': 'http://127.0.0.1:8797/app/',
                            'active': 'activated',
                            'installing': None,
                            'waiting': None,
                        }
                    ],
                ),
                SCOPE_MISMATCH,
            ),
            ('missing shell cache', snapshot(caches=['other-cache']), MISSING_SHELL_CACHE),
            ('active and controlled', snapshot(controller=True), CONTROLLED),
            (
                'installing does not mask an active controlled worker',
                snapshot(
                    controller=True,
                    registrations=[
                        {
                            'scope': 'http://127.0.0.1:8797/',
                            'active': 'activated',
                            'installing': 'installing',
                            'waiting': None,
                        }
                    ],
                ),
                CONTROLLED,
            ),
        ]
        for label, item, expected in cases:
            with self.subTest(label=label):
                self.assertEqual(classify_sw_snapshot(item), expected)

    def test_formatter_reports_classification_and_diagnostic_fields(self):
        rendered = format_sw_snapshot(
            snapshot(
                registrations=[
                    {
                        'scope': 'http://127.0.0.1:8797/',
                        'active': 'activated',
                        'installing': 'installing',
                        'waiting': 'installed',
                    }
                ],
                caches=['alibi-shell-0123456789ab'],
                appBuild='0123456789ab',
                swBuild='fedcba987654',
                swBuildMatches=False,
                registrationError='denied',
                swError='HTTP 500',
                status={'offlineReady': True, 'waitingUpdate': False},
                toast='Offline setup did not finish',
            )
        )
        for expected in (
            'classification=claim-gap',
            'supported=True',
            'controller=False',
            'offlineReady=True',
            'href=http://127.0.0.1:8797/privacy/',
            'scope=http://127.0.0.1:8797/ active=activated '
            'installing=installing waiting=installed',
            'alibi-shell-0123456789ab',
            'appBuild=0123456789ab',
            'swBuild=fedcba987654',
            'swBuildMatches=False',
            'registrationError=denied',
            'swError=HTTP 500',
            '"waitingUpdate": false',
            'Offline setup did not finish',
        ):
            with self.subTest(expected=expected):
                self.assertIn(expected, rendered)

    def test_snapshot_probe_collects_required_diagnostics(self):
        for marker in (
            "'serviceWorker' in navigator",
            'navigator.serviceWorker.controller',
            'navigator.serviceWorker.getRegistrations()',
            'r.scope',
            'r.active?.state',
            'r.installing?.state',
            'r.waiting?.state',
            'caches.keys()',
            "new URL('sw.js'",
            'swBuildMatches',
            'AlibiDiagnostics?.getStatus',
            'offlineReady',
            "document.querySelector('#toasts')",
            'diagnostic timeout',
            'Promise.race',
            'controller.abort()',
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, SW_SNAPSHOT_JS)

    def test_wait_helper_orders_offline_ready_then_conditional_reload_then_controller(self):
        helper = function_source('wait_sw_controlled')
        offline_ready = helper.index('AlibiDiagnostics.getStatus().offlineReady === true')
        classification = helper.index('classification = classify_sw_snapshot(snapshot)')
        claim_gap = helper.index('classification == CLAIM_GAP')
        reload_line = helper.index('page.reload(')
        wait_diag_line = helper.index('wait_diag(page)')
        dismiss_line = helper.index('dismiss_dialog(page)')
        controller_wait = helper.index('what="service worker controller"')
        self.assertLess(offline_ready, classification)
        self.assertLess(classification, claim_gap)
        self.assertLess(claim_gap, reload_line)
        self.assertLess(reload_line, wait_diag_line)
        self.assertLess(wait_diag_line, dismiss_line)
        self.assertLess(dismiss_line, controller_wait)
        self.assertIn('timeout_seconds=SW_TIMEOUT', helper[:classification])
        self.assertNotIn('timeout_seconds', helper[controller_wait:])
        self.assertIn('format_sw_snapshot', helper)

    def test_shared_paths_adopts_the_guard_and_keeps_the_existing_check(self):
        scenario = function_source('scenario_shared_paths')
        helper_call = scenario.index('wait_sw_controlled(page, "shared-paths-warm")')
        assertion = scenario.index(
            'check(True, "service worker controls the page before controlled navigation")'
        )
        self.assertLess(helper_call, assertion)
        self.assertNotIn('navigator.serviceWorker?.controller', scenario)

    def test_service_worker_timeout_stays_45_seconds(self):
        source = ORIGIN.read_text(encoding='utf-8')
        self.assertIn(
            'SW_TIMEOUT = float(os.environ.get("ALIBI_SW_TIMEOUT", "45"))',
            source,
        )


if __name__ == '__main__':
    unittest.main()
