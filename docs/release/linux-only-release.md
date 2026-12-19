# Linux-only release candidate workflow

This is a separate workflow for releasing the Linux x86_64 AppImage
without changing the Windows/macOS requirements of `release-candidate.yml` or
`promote-release.yml`. It never creates, updates or publishes a GitHub release.
The workflow only uploads a workflow artifact for review.

## Trigger and source identity

`.github/workflows/linux-release.yml` runs preflight on pull requests to `master`.
Creating the exact tag `v1.4.0` triggers the release build. The tag must
resolve to the event commit and the current tip of `master`. A moved or
deleted tag fails validation. Manual dispatch requires the workflow on
the default branch. Keep v1.3.1 marked Latest so legacy clients can still
download its updater manifest. Publish no updater manifest for Linux alone.

`preflight` runs on a branch commit, rejects a non-empty tag input, requires
the event to be a branch, requires the final `v<version>` tag to be absent and
still runs the full dependency gate, frozen/offline build, AppImage smoke,
Tauri signing and trusted-key signature verification. It uploads only a
workflow preflight artifact and never generates a release manifest or
publishes anything. This is the branch/CI dry run used before creating a tag.

`release` requires an existing immutable tag such as `v1.4.0`. `validate-source`
verifies the tag format and resolves `refs/tags/<tag>^{commit}` to a single
commit, checks that the tag matches the project version from
`scripts/check-version.mjs`, signs the tag-built AppImage, verifies it with the
trusted public key, generates/verifies the Linux manifest and uploads the
release workflow artifact. Every dependent job checks out that exact commit
rather than a mutable tag/branch. A real release still requires the approved
tag decision.

## Required repository configuration

- Secrets: `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
  (the existing Tauri signer secrets).
- Repository variable: `TAURI_SIGNING_PUBLIC_KEY` containing the maintainer's
  trusted Tauri public key box (base64 encoded). It is read from repository
  configuration, never from the artifact under test. Missing secrets or a
  missing/invalid public key fails the job.

No release signing keys are created, printed or replaced by test fixtures.

## Jobs and gates

1. `validate-source` — immutable tag to commit resolution and version check.
2. `dependency-gate` — runs the strict RustSec audit
   (`cargo deny --locked check advisories -D unmaintained -D unsound`),
   `cargo deny --locked check licenses`, `npm audit --prefix frontend
   --audit-level=moderate`, `npm run license:check --prefix frontend`,
   vendored GLib advisory checks and the release/signature/manifest tests.
3. `build-linux` — on Ubuntu 24.04 installs frontend/build dependencies,
   builds the frontend, fetches the locked Cargo sources once, builds the
   x86_64 binary with `cargo build --release --locked --frozen --offline -p
   racoon-app --features tauri/custom-protocol`, bundles the AppImage with the
   pinned Tauri CLI, runs the AppImage launch/persist/restart smoke, signs the
   AppImage with the Tauri signer, verifies the detached signature with the
   trusted public key, generates and independently verifies the Linux release
   manifest, and uploads only workflow artifacts.

## Signature verification path

Tauri CLI `signer sign` writes a base64-encoded Minisign signature box to
`<AppImage>.sig`. `scripts/verify-tauri-signature.mjs` performs the same
verification steps as Tauri's updater verifier: base64-decode the public key
box and signature box, decode them as `PublicKey`/`Signature`, check the key
id, verify Ed25519 over the BLAKE2b-512 pre-hashed payload (or the legacy
payload, matching Tauri's `allow_legacy=true`), and verify the global Ed25519
signature over the signature plus trusted comment. It uses Node's built-in
crypto rather than the Rust `minisign-verify` binary itself, so the public
Tauri fixture and Minisign test vectors in `scripts/verify-tauri-signature.test.mjs`
check algorithm compatibility only; they do not claim to execute Tauri's Rust
verifier.

`scripts/linux-release-manifest.mjs` generates a manifest (`schema: 1`,
`platform: linux-x86_64`, `version`, `tag`, `commit`, artifact bytes/SHA-256,
signature bytes/SHA-256/key id and trusted public key SHA-256) plus a flat
`SHA256SUMS` inventory. Verification rejects missing/invalid signatures,
tampered packages, incomplete/malformed manifests, wrong source commit/version,
wrong trusted key, checksum drift and unaccounted files.

## Remaining boundaries

- A real signed run requires GitHub Actions with the protected secrets/public
  key configured; it has not run locally.
- The AppImage produced by this workflow is not an automatic GitHub Release and
  does not replace the immutable v1.3.1 assets.
- `PKGBUILD` stays fail-closed with its pending checksum until a real
  immutable v1.4.0 source archive exists and its SHA-256 is reviewed.
