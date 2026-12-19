# SPDX-License-Identifier: Apache-2.0
"""Predict the installed PE digest without modifying the build output."""
import hashlib
from pathlib import Path
import sys


def expected_digest(binary):
    # tauri-cli-v2.11.3, crates/tauri-bundler/src/bundle.rs::patch_binary:
    # NSIS receives the patched PE, then the original is restored on disk.
    # This candidate has no Authenticode transformation. Fail on any new format.
    source = b"__TAURI_BUNDLE_TYPE_VAR_UNK"
    target = b"__TAURI_BUNDLE_TYPE_VAR_NSS"
    if binary.count(source) != 1 or target in binary:
        raise ValueError("Expected one unpatched Tauri bundle marker")
    return hashlib.sha256(binary.replace(source, target, 1)).hexdigest()


if __name__ == "__main__":
    print(expected_digest(Path(sys.argv[1]).read_bytes()))
