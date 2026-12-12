<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Copyright 2026 Racoon Typper Contributors -->
# ADR 0010: Tagged desktop artifacts and acceptance parity

- Status: Implemented in the unreleased integration candidate; tagged acceptance pending
- Date: 2026-12-12
- Scope: release/QA tooling only; no runtime dependency or migration change

## Problem

Mac packages were built by a separate PR workflow but were absent from the
immutable-tag release jobs, upload patterns and checksums. RPM was published
without a dedicated tagged Fedora install/restart gate. An asset-count-only
promotion could miss a lost architecture while still exceeding its threshold.
The Mac controller also previously selected the system Restart menu item.

## Decision

Require fresh strict dependency/license/source gates before any package build.
Resolve a validated tag to one commit and use it in every dependent checkout.
Add Intel/ARM DMG builds and guarded native UI acceptance, plus RPM install and
restart in the existing pinned Fedora runtime. Keep builds and publication
separate. Use the existing Tauri signer for DMG detached signatures; do not
claim Developer ID/notarization or Authenticode.

Create a fail-closed schema-2 artifact inventory from the actual files. Require
each format, its required detached signature and platform smoke records; reject
basename collisions and symlinks. Cover every published payload/evidence file
with SHA256SUMS, including the inventory itself. Before promoting a draft,
compare its actual asset set/sizes against that inventory.

A current-selector read-only gate must resolve Restart to an AXButton before
the full native test acts. No Accessibility permission or OS protection is
changed. Physical keyboard/DPI/paste acceptance remains separate.

## Verification and limits

Fixture tests verify byte-exact checksums, both architectures, missing
signatures/evidence, duplicate names, source/version drift and the pre-promotion
missing-DMG case. Native fixed-probe evidence is dated/source-specific. A tagged
end-to-end run and trusted-key verification still require the release decision.
Promotion's metadata preflight does not replace authenticated byte downloads or
signature verification. New workflows do not promise byte-reproducible packages.

## Rollback

Revert QA/workflow changes as a focused commit before tagging, or withdraw an
unpromoted draft. Preserve the previous immutable release/tag and user-data
backup. Do not silently downgrade the inventory, bypass a failed architecture
or rewrite historical tags to make promotion pass. Old schema-1 drafts require
their historical reviewed procedure, not the new schema-2 promotion path.
