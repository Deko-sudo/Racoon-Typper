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

SCRIPT = Path(__file__).with_name('macos-restart-regression.py')
SPEC = importlib.util.spec_from_file_location('restart_regression', SCRIPT)
REGRESSION = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(REGRESSION)


class RestartRegressionTests(unittest.TestCase):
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
