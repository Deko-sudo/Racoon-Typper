# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Racoon Typper Contributors
"""Fail-closed tests for the disposable-runner baseline instrumentation."""
import importlib.util
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).with_name('macos-restart-regression.py')
SPEC = importlib.util.spec_from_file_location('restart_regression', SCRIPT)
REGRESSION = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(REGRESSION)


class RestartRegressionTests(unittest.TestCase):
    def test_current_selector_accepts_only_a_button_and_requires_a_failed_intercept(self):
        for role, status, accepted in [('AXMenuItem', 1, False), ('AXButton', 1, True), ('AXButton', 0, False)]:
            with self.subTest(role=role, status=status), tempfile.TemporaryDirectory() as temporary:
                evidence = Path(temporary)
                record = '{"role":"' + role + '","names":["Restart"],"action_performed":false}'
                result = subprocess.CompletedProcess([], status, 'RESTART_TARGET ' + record + '\n', '')
                with patch.object(REGRESSION.subprocess, 'run', return_value=result):
                    args = (SCRIPT.with_name('macos-ui-probe.swift'), Path('fixture.dmg'), evidence, 'current', 'AXButton')
                    if accepted:
                        REGRESSION.check_selection(*args)
                        self.assertTrue((evidence/'current.json').exists())
                    else:
                        with self.assertRaises(RuntimeError):
                            REGRESSION.check_selection(*args)
                        self.assertFalse((evidence/'current.json').exists())

    def test_refuses_unrecognized_source_instead_of_running_original(self):
        with self.assertRaisesRegex(ValueError, 'Unrecognized baseline'):
            REGRESSION.guarded_source('func press() { dangerousAction() }')

    def test_refuses_duplicate_entry_points(self):
        source = 'AXUIElementPerformAction(x, y)\ndo {\n    phase("check existing Accessibility trust")'
        with self.assertRaises(ValueError):
            REGRESSION.guarded_source(source * 2)

    def test_cli_refuses_personal_desktop_before_reading_input(self):
        with tempfile.TemporaryDirectory() as temporary:
            evidence = Path(temporary) / 'evidence'
            result = subprocess.run([sys.executable, str(SCRIPT), '--baseline', 'missing', '--dmg', 'missing',
                                     '--evidence', str(evidence)],
                                    env=dict(os.environ, GITHUB_ACTIONS='false'), capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('fresh GitHub-hosted macOS runner', result.stderr)
            self.assertFalse(evidence.exists())


if __name__ == '__main__':
    unittest.main()
