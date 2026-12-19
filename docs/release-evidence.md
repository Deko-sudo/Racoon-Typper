# Release evidence and reproducibility

## Current schema-2 integration — 2026-12-12

New tagged RCs use `scripts/release-assets.mjs`: the manifest records the validated
commit, tag, per-platform packages and flat asset names/sizes/SHA-256. It requires
Mac Intel/ARM DMGs, their detached signatures and native UI/selector/runtime
records, plus Windows and Fedora RPM evidence. SHA256SUMS covers the inventory
and all published payload/evidence files. It does not cover itself. Promotion
checks the actual draft set/sizes before making it public; authenticated byte
and trusted-signature verification remain release acceptance actions.

This wiring is not evidence that a new tagged release ran. See
[desktop readiness](release/desktop-readiness.md). The earlier evidence model
below is preserved for historical releases; its old field set is not schema 2.


Each release candidate attaches these files to its draft GitHub release:

- `SHA256SUMS` for every uploaded artifact and release-evidence file;
- `racoon-typper.sbom.cdx.json`, the repository's CycloneDX dependency inventory;
- `PROVENANCE_ATTESTATION.md`, the project-content provenance record;
- `release-manifest.json`, recording the tag, exact source commit, and evidence filenames.

The release-candidate workflow verifies that the SBOM component version matches the selected tag before publication. Checksums cover the attached SBOM, provenance record, manifest, and binary artifacts.

## Reproducibility boundary

Artifacts are rebuilt from the immutable release tag on GitHub-hosted runners with repository-pinned workflow actions. This records source-to-artifact provenance but is not a byte-for-byte reproducible-build claim: native toolchains, operating-system package state, and Tauri bundling inputs are not fully pinned or independently rebuilt and compared. Do not describe a release as reproducible until an independent, hash-comparison verification process exists.

GitHub release attachment is not cryptographic signing or a SLSA-style attestation. Signing/attestation remains a separate release gate.
