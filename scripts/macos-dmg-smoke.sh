#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Racoon Typper Contributors
set -euo pipefail
if [[ ${GITHUB_ACTIONS:-} != true || ${RUNNER_ENVIRONMENT:-} != github-hosted || ${RUNNER_OS:-} != macOS ]]; then
  echo 'Use only on a fresh GitHub-hosted macOS runner, never a personal desktop.' >&2
  exit 1
fi
[[ $# -eq 1 || ( $# -eq 2 && $2 == --ui-probe ) ]]
test -f "$1"
workspace=$(mktemp -d)
mounted=false
cleanup() {
  if $mounted; then hdiutil detach "$workspace/volume"; fi
  rm -rf "$workspace"
}
trap cleanup EXIT
swiftc scripts/macos-window-probe.swift -o "$workspace/window-probe"
mkdir "$workspace/volume"
hdiutil attach -readonly -nobrowse -mountpoint "$workspace/volume" "$1"
mounted=true
app=$(find "$workspace/volume" -maxdepth 1 -type d -name '*.app' -print -quit)
test -n "$app"
ditto "$app" "$workspace/candidate.app"
hdiutil detach "$workspace/volume"
mounted=false
if [[ -n ${RC_TARGET:-} ]]; then
  hdiutil verify "$1"
  case "$RC_TARGET" in
    aarch64-apple-darwin) arch=arm64 ;;
    x86_64-apple-darwin) arch=x86_64 ;;
    *) exit 1 ;;
  esac
  bundle="$workspace/candidate.app"
  plist="$bundle/Contents/Info.plist"
  test "$(lipo -archs "$bundle/Contents/MacOS/racoon-app")" = "$arch"
  test "$(plutil -extract CFBundleIdentifier raw "$plist")" = com.racoon.typper
  test "$(plutil -extract CFBundleShortVersionString raw "$plist")" = "$(node scripts/check-version.mjs --print)"
  test "$(plutil -extract LSMinimumSystemVersion raw "$plist")" = 13.3
  mkdir -p candidate-evidence
  {
    echo "arch=$arch"
    stat -f 'dmg_bytes=%z' "$1"
    python3 -c 'from pathlib import Path; import sys; print("app_bytes=", sum(f.stat().st_size for f in Path(sys.argv[1]).rglob("*") if f.is_file() and not f.is_symlink()))' "$bundle"
    codesign -dv --verbose=4 "$bundle" || echo 'No readable code signature'
    spctl --assess --type execute --verbose=4 "$bundle" || echo 'Gatekeeper acceptance NOT established'
  } > candidate-evidence/macos-package.txt 2>&1
fi
probe_arguments=()
evidence_directory=candidate-evidence/macos-runtime
if [[ ${2:-} == --ui-probe ]]; then
  swiftc "${MACOS_UI_PROBE_SOURCE:-scripts/macos-ui-probe.swift}" -o "$workspace/ui-probe"
  probe_arguments=(--ui-probe "$workspace/ui-probe")
  evidence_directory=candidate-evidence/macos-ui/${MACOS_PROBE_LANGUAGE:-en}
fi
python3 scripts/desktop-runtime-smoke.py --executable "$workspace/candidate.app/Contents/MacOS/racoon-app" \
  --window-probe "$workspace/window-probe" --evidence "$evidence_directory" "${probe_arguments[@]}"
