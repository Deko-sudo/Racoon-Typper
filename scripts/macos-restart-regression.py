#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Racoon Typper Contributors
"""Reproduce the old AX selector without ever activating a menu item."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile


def guarded_source(source):
    # Keep the original search/press implementation. Intercept only its final
    # AX action, so the baseline cannot restart the disposable runner again.
    marker = '\ndo {\n    phase("check existing Accessibility trust")'
    if source.count(marker) != 1 or "AXUIElementPerformAction(" not in source:
        raise ValueError("Unrecognized baseline; refusing to run an unguarded probe")
    prefix = source.split(marker)[0].replace("AXUIElementPerformAction(", "auditAction(")
    return prefix + '''
func auditAction(_ element: AXUIElement, _ action: CFString) -> AXError {
    let role = attribute(element, kAXRoleAttribute as CFString) as? String ?? "unknown"
    let labels = names(element)
    var owner: pid_t = 0
    guard AXUIElementGetPid(element, &owner) == .success && owner == pid else { exit(44) }
    if labels.contains("Restart") {
        let record: [String: Any] = ["role": role, "names": labels, "owner": owner,
                                    "action_performed": false]
        guard let data = try? JSONSerialization.data(withJSONObject: record, options: [.sortedKeys]),
              let text = String(data: data, encoding: .utf8) else { exit(47) }
        print("RESTART_TARGET " + text); fflush(stdout)
        // Both outcomes are read-only: even a window button is not pressed.
        exit(role == kAXMenuItemRole ? 42 : 43)
    }
    guard role == kAXButtonRole else { exit(44) }
    return AXUIElementPerformAction(element, action)
}
do {
    try require(AXIsProcessTrusted(), "Accessibility is not trusted; no permission requested")
    try press("Texts"); try press("Start"); try typeTest(); try press("Restart")
    exit(45)
} catch { fputs("Guarded baseline failed: \\(error)\\n", stderr); exit(46) }
'''


def check_selection(source, dmg, evidence, label, expected_role):
    original = source.read_text(encoding="utf-8")
    guarded = guarded_source(original)
    evidence.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        probe = Path(temporary) / "guarded-baseline.swift"
        probe.write_text(guarded, encoding="utf-8")
        result = subprocess.run(["bash", "scripts/macos-dmg-smoke.sh", str(dmg), "--ui-probe"],
                                env=dict(os.environ, MACOS_UI_PROBE_SOURCE=str(probe)),
                                capture_output=True, text=True, timeout=240)
    log = result.stdout + result.stderr
    (evidence / f"{label}.log").write_text(log, encoding="utf-8")
    records = [json.loads(line[len("RESTART_TARGET "):]) for line in log.splitlines()
               if line.startswith("RESTART_TARGET ")]
    if result.returncode == 0 or len(records) != 1 or records[0]["role"] != expected_role:
        raise RuntimeError(f"Expected {expected_role}; inspect {label}.log")
    record = dict(source_sha256=hashlib.sha256(original.encode()).hexdigest(),
                  intercepted_sha256=hashlib.sha256(guarded.encode()).hexdigest(),
                  wrapper_exit=result.returncode, target=records[0],
                  scope="read-only Restart selection on the real candidate")
    (evidence / f"{label}.json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(record), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--current", type=Path)
    parser.add_argument("--dmg", required=True, type=Path)
    parser.add_argument("--evidence", required=True, type=Path)
    args = parser.parse_args()
    if (sys.platform != "darwin" or os.environ.get("GITHUB_ACTIONS") != "true"
            or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted"):
        parser.error("Use only on a fresh GitHub-hosted macOS runner")
    if not (args.baseline or args.current):
        parser.error("Provide --baseline and/or --current")
    if args.baseline:
        check_selection(args.baseline, args.dmg, args.evidence, "baseline-red", "AXMenuItem")
    if args.current:
        check_selection(args.current, args.dmg, args.evidence, "current-selection", "AXButton")


if __name__ == "__main__":
    main()
