# Release workflow

Releases are deliberately split into verification, a draft release candidate, and an approved promotion. A pushed tag does not publish an artifact.

## 1. Verify the candidate

The normal `CI` workflow runs on pushes/PRs targeting `main` or `master`, and
manual dispatch, with read-only repository permissions. It verifies Rust,
frontend and licensing; the separate release-candidate workflow builds packages.
A tag alone does not trigger the current CI workflow. A green historical run
does not validate a newer source tree.

## 2. Build a draft release candidate

A maintainer runs **Release candidate** manually and supplies an existing immutable tag such as `v1.2.3`.

The workflow first enforces the strict license/advisory and vendor-source gates;
manual dispatch cannot bypass a failed G5 check. It checks tag/version, resolves the tag to one commit and checks out
that commit for Linux, Windows and Mac Intel/ARM builds. Linux uses Ubuntu 24.04.
Draft creation waits for deb/AppImage/Fedora RPM restart checks and native
Windows/Mac EN typing, repeat, abort, PNG and OS image-clipboard acceptance.
The Mac selector is verified read-only before its full UI probe can act.

AppImage, NSIS and both DMGs receive detached signatures through the existing
Tauri signer. These are not Developer ID/notarization or Authenticode. Physical
keyboard/DPI/real-paste and trusted-key checks remain separate.

The schema-2 inventory requires all eight package/torrent formats, four
signatures and platform evidence. Missing/duplicate artifacts, source/version
drift or missing smoke records block draft publication. SHA256SUMS covers the
exact published bytes, including SBOM/provenance and the manifest. No new RC is
claimed until the new-version tagged workflow actually succeeds.

## 3. Promote after approval

A maintainer runs **Promote release** with the same tag only after release evidence is reviewed. Its `release-promotion` environment must be protected in GitHub repository settings with the required maintainer reviewers. Before PATCH it validates schema/tag/source and compares the draft asset set/sizes with the manifest, rather than relying only on a minimum count. This is a metadata preflight, not signature/byte verification. The protected environment remains the approval boundary. New promotion expects schema 2, not historical schema-1 drafts.

## Security properties

- Workflow defaults are `contents: read`; only the draft publisher and protected promotion job receive `contents: write`.
- Workflows do not print tokens or repository secrets.
- Candidate and promotion both validate the exact tag name before mutation.
- GitHub environment protection is repository configuration, not a source-controlled guarantee; configure `release-promotion` before using promotion.

## Scope limits

See [desktop readiness](release/desktop-readiness.md) and [ADR 0010](adr/0010-release-artifact-parity.md).
Source-to-artifact records and detached signatures do not establish OS signing,
physical acceptance or byte-for-byte reproducibility. No network feature is
added to the application. No tag/draft/promotion is authorized by implementation.

### AppImage supply-chain boundary

The `.AppImage` is produced by the Tauri bundler from the tag checkout. The
bundler downloads its own `linuxdeploy` tool image at build time; `tauri-cli`
currently exposes no configuration to pin that download by checksum. This is a
recorded acceptance (same class as the dependency-debt entries in
`TECH_DEBT.md`): the artifact is built inside a pinned-actions, tag-rebuilt
workflow, launch-tested before draft creation, and covered by `SHA256SUMS`.
Revisit if upstream adds a pinning knob or when signing moves to OIDC/SLSA
attestation (TD7).
