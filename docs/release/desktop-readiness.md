# Desktop release readiness — integration 2026-12-12

This is an unreleased candidate, not an announcement. Version metadata remains
1.3.1; the owner must choose a new version/tag rather than replace old assets.
The input candidate is `bea4017`; the safe Mac selector has independent
Intel/ARM native evidence on probe `dc6798b` with unchanged production objects.
New integration CI must be attributed to its own commit/run.

## Included in this integration

- Mac UI actions search owned windows, require a unique AXButton and verify PID.
  A read-only selector check rejects a menu target before full UI actions.
  PR Mac UI acceptance is required after the separate strict package jobs.
- The RC enforces the unchanged strict license/advisory/source gates before builds.
  It validates the tag/version once, exports its commit, and checks out that
  commit for all builds/smokes. Ubuntu build/runtime is pinned to 24.04.
- Tagged builds cover Linux deb/RPM/AppImage, Windows x64 NSIS and Mac Intel/ARM
  app/DMG. Fedora RPM install/restart and native Windows/Mac EN repeat/abort,
  PNG/image-clipboard and independent SQLite checks gate draft creation.
- DMGs receive detached `.sig` files using the existing Tauri signer. This is
  **not** Apple Developer ID signing or notarization; those are not configured
  or claimed. Windows Authenticode is likewise not asserted by a detached sig.
- `release-assets.mjs` requires all eight package/torrent formats, four detached
  signatures and platform smoke records. It rejects missing/duplicate assets,
  version drift, symlinks and missing evidence before generating schema-2
  `release-manifest.json` and SHA256SUMS. The manifest excludes its own hash;
  SHA256SUMS includes the manifest. SHA256SUMS does not checksum itself.
- Promotion compares the actual draft asset names/sizes with its manifest before
  PATCH. This is a set/size preflight, not a remote byte/signature verification.
  The existing protected environment and separate maintainer approval remain.

Tests exercise inventory bytes and rejection cases. Their fixture signatures
are deliberately synthetic; they do not prove availability of release secrets,
trusted public-key distribution or real signing. A new tagged RC run has not
been performed by this integration; no tag, draft, promotion or release is made.

## Still required

The [fresh dependency advisory gate](../dependencies/advisory-review-2026-12.md)
is currently failed on the unchanged lockfile. Resolve it separately before
release; local license success is not an advisory pass.


1. Review integration CI on the exact candidate commit.
2. Physical Windows/macOS RU/EN, repeat/abort, cursor/resize/DPI and real
   Ctrl+V/Cmd+V paste acceptance on exact package hashes. macOS 13.3 is untested.
3. Choose merge path (`master`/`main`), version, trusted keys and OS signing policy.
4. From the new immutable tag: run RC, verify downloaded bytes/signatures, review
   evidence and only then separately approve promotion. New promotion expects
   schema 2; historical schema-1 drafts are not silently accepted as new RCs.

Interrupted-record retention enforcement, full versioned IPC request/config
contracts and remaining reporting slices are separate backlog tasks. Course
editor, Colemak and new distribution channels require separate product scope.
Networked app functions remain excluded by the strict-offline decision.

See [ADR 0010](../adr/0010-release-artifact-parity.md),
[release workflow](../release-workflow.md), [checklist](../../RELEASE_CHECKLIST.md)
and [canonical roadmap](../../ROADMAP.md).
