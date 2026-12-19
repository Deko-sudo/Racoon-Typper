# Racoon Typper — Agent Roadmap: historical handoff

The August handoff below is historical. It is not a new authorization or the
current execution queue. Follow [ROADMAP.md](../ROADMAP.md), the user's current
instructions and [desktop readiness](release/desktop-readiness.md).

**Current reconciliation — 2026-12-12:** candidate metadata is 1.3.1, feature
stores and live durable completion are implemented, whole-file restore is
exposed through guarded Settings/IPC, and native EN repeat/PNG/clipboard has
fixed-probe Intel/ARM evidence. Remaining work: tagged release acceptance,
physical platform checks, retention policy, partial IPC contracts and remaining
reporting slices. Flatpak runtime/distribution remains separate. Current code
and CI evidence override dated task/checklist statements below.

**Repo:** https://github.com/Deko-sudo/Racoon-Typper — branch `master`
**Historical working copy:** `/home/yago/Desktop/racoon-typper` (not a current checkout instruction)
**Historical product version (August):** 1.1.0 (source: `[workspace.package]` in root `Cargo.toml`)
**Commit author identity:** `Racoon Typper <racoon@typper.dev>`
**Updated:** 2026-08-06 — verify the local `master` HEAD with `git log --oneline -1` before starting.

---

## 1. Project state (what is already done)

Rust/Tauri/Svelte typing trainer. Backend boundary model: `racoon-domain` → `racoon-core` → `racoon-application` (infra-free) → `racoon-data` (SQLite via rusqlite bundled) → `crates/app` (Tauri wrapper) + `frontend/` (Svelte/Vite/TS).

Implemented and verified (Phase 0–3B.3, Phases 5/6/7 partial):
- Apache-2.0 licensing/provenance (Phase 1/Part1 complete): `licenses/*`, `THIRD_PARTY_NOTICES.md`, cargo-deny + npm policy in CI.
- Deterministic build topology: `scripts/tauri.mjs` wrapper, version gate `npm run check:version`.
- In-process exactly-once completion + durable crash recovery (Phases 2, 3A–3B.3): session ledger, completion intents, finalization ledger, migrations V001–V008.
- Task A: GLib/GTK3 advisory decision (ADR `docs/adr/0001-glib-gtk3-advisory.md`).
- Task B: SQLite online backup/restore data-layer `crates/data/src/backup.rs` (rusqlite Online Backup API, atomic snapshots, N=5 pre-migration rotation).
- Task C plus V009 coverage: migration matrix, `crates/data/tests/migration_matrix.rs` (16 tests): every historical schema V1..V7 → V9 through the production Refinery runner; FK/cascade/RESTRICT/NO-ACTION; backup round-trip; idempotent reopen.
- Tasks D–F (Gate G4): V009 long-history ordering indexes + EXPLAIN/timing evidence; dashboard/achievement global metrics read from maintained `personal_bests`/`streaks` projections (ADR `docs/adr/0002-long-history-metrics.md`); portable versioned profile transfer with validation-before-write and runbook.
- Tasks G–J (Gate G5): threat model (`docs/security/THREAT_MODEL.md`); least-privilege Tauri capabilities audited against 31 commands; opt-in bounded redacted diagnostics (`crates/app/src/logging.rs`); hostile-input regression and `AppError` public-boundary redaction (stable codes/messages, no dynamic payload leakage).
- Task K (Gate G6): release workflow split into `.github/workflows/ci.yml` (PR-checks only), `release-candidate.yml` (rebuild from an immutable tag + `SHA256SUMS` + draft prerelease), and `promote-release.yml` (`workflow_dispatch` + protected `release-promotion` environment flips draft→published). Model documented in `docs/release-workflow.md`.
- Tasks L–M (Gate G6): release-candidate attaches the CycloneDX SBOM, provenance record, and a release manifest (verified against the tag) under `artifacts/release-evidence/`; reproducibility boundary documented in `docs/release-evidence.md`. Linux clean-install smoke automated in `scripts/linux-package-smoke.sh` and wired into the release-candidate workflow. OIDC/SLSA cryptographic attestation and signing remain separate gates (TD7).
- CI: green across all jobs including Windows (NSIS). Artifacts (deb, rpm, AppImage, NSIS, binary tarball) uploaded on every push.
- CSP: no `unsafe-inline` for `script-src`; data/privacy docs (`docs/data/privacy.md`), `SECURITY.md`, issue/PR templates.

**Landing commits on `master` (latest at bottom):**
```
28690e4  feat(data): SQLite online backup/restore + rotating pre-migration backups (Task B, G4)
38bbd47  docs(support): update support matrix with verified CI build evidence
de79132  feat(data): migration matrix V1..V7 -> V8 with epoch data, FK and backup round-trip tests (Task C, G4)
2007bc7  test(data): close migration-matrix FK coverage gaps (Task C)
```

### Handoff & continuity

- All earlier phases (0–3B.3) and tasks A, B, C are already merged into `master`
  (see landing commits above). The task list starts at **Task D**.
- A previous executor (GLM-5.2) is no longer available; this plan is handed to
  a fresh agent executor (GPT-5.6 Terra / Hemes Agent) with no shared memory.
  Do not assume any facts other than what you can read in the repository and
  in this file.
- Delivery cadence: one task at a time, in the order in section 3. Report back
  to the owner with files changed, verification results, and residual risks
  before starting the next task.

**Definition of done for any change (project rule):** no redundant comments; SPDX headers on new files; typed errors/retry/cancellation/shutdown considered; docs/changelog claims must match implementation; CI green; reversible.

---

## 2. Working rules (MANDATORY)

1. **Never `git push`.** Commit locally only; integration/review/push is done by the owner or reviewer agent.
   One task = one commit with a message like `feat(data): <summary> (Task X)`.
2. **Shared working copy:** other agents may stage/commit their own work around you. Before touching git, run `git status --short`
   and check the index. Never commit files you did not touch: use `git add <your-files>` explicitly, and prefer
   `git commit --only <files>` when the index is dirty. Never `git add -A`.
3. **Canonical verification (all must be green before committing):**
   - `cargo fmt --all --check`
   - `cargo clippy --workspace --all-targets -- -D warnings`
   - `cargo test --workspace`
   - `npm run check --prefix frontend`
   - `npm run build --prefix frontend`
   - `npm run check:version --prefix frontend`
   - `npm run license:check --prefix frontend`
   - `cargo deny check licenses`
   - `git diff --check`
   Never run two `cargo` commands in parallel from the same shell (target/ lock contention can hang).
4. **After each task**, update `TECH_DEBT.md` (mark the entry done / add a `TD-NEW#` resolved line) and
   `RELEASE_CHECKLIST.md` (tick checklist items that genuinely closed).
5. Do not modify migration SQL `V001..V008`; do not redesign existing APIs without calling it out in the report.
6. Code style: English doc comments, SPDX header on every new file. Follow file-local style (some legacy files have
   Russian doc comments — do not rewrite them without reason).

---

## 3. Remaining tasks, in order

### Block A — Phase 4 Data integrity (close Gate G4)

Gate G4 release scope: migration matrix ✓, backup/restore data layer ✓, FK ✓,
indexes/long-history semantics ✓, complete aggregates ✓, and guarded portable
profile transfer/runbook/Settings UI ✓. Whole-file restore remains a documented
post-v1.1 lifecycle project and is deliberately not exposed by the running app.

The retained bounded record caps in `crates/application/src/reporting.rs:22-40`
limit paginated/history and intentionally recent summary surfaces. Task E moved
global dashboard/achievement aggregate reads to maintained projections and added
more-than-100k-record evidence, resolving the prior R-010 aggregate-misstatement
concern. ADR `docs/adr/0002-long-history-metrics.md` records the remaining
recent-window semantics.

| Task | Scope & acceptance criteria |
|---|---|
| **D.** Indexes + long-history semantics (TD5) | Measure real query patterns in repositories; add indexes proven by `EXPLAIN QUERY PLAN` (with failing tests if necessary); ensure pagination/cursor + explicit `ORDER BY` on every history surface; keep 1..10k+ fixture tests, add regression time thresholds; no behavior change to aggregate values. |
| **E.** Complete aggregates without old caps | `daily_stats` stay sparse; history/dashboard/achievement/analytics aggregate reads are correct beyond the caps above; long-history tests prove correctness at >100k records; document which surfaces paginate vs summarise. |
| **F.** Versioned export/import + restore UI ✅ | **v1.1 release scope done:** versioned bounded portable JSON, validation-before-write, dry-run preview, merge/replace policy, transactional portable-table import, Tauri IPC, and `docs/data/profile-transfer.md`. The Settings UI prechecks file metadata before reading, invalidates stale previews, requires explicit replace acknowledgement, and reloads after success. `restore_from_path` validates a sibling temporary replacement, but whole-file restore remains intentionally unexposed until a future process-lifecycle handoff can close and reopen the live `Database`; tracked as TD6 rather than bypassed for v1.1. |

### Block B — Phase 5 Security (close Gate G5)

Read `ROADMAP.md §Phase 5` for full requirements.

| Task | Scope & acceptance criteria |
|---|---|
| **G.** Threat model | `docs/security/THREAT_MODEL.md` — assets, trust boundaries, abuse scenarios, mitigations, residual risk; align with the GLib/GTK3 decision (ADR 0001); record decisions. |
| **H.** Least-privilege capabilities | `crates/app/capabilities/*.json` expose only commands actually used; command allowlist; window/webview restrictions; documented exceptions; a test/audit that no command is reachable outside its intent. |
| **I.** Structured redacted logging | opt-in verbose logging with retention limits; redact typed payload content; log only path+error-class; replace `eprintln!` warn-and-continue in `crates/app/src/main.rs` (pre-migration backup warning) with a proper logger; tests that outputs never contain typed text. |
| **J.** Hostile-input/fuzz coverage | malformed IPC, oversized inputs, path traversal, malicious import/CSS, error leakage, repeated/rapid requests; whitelist-based validation; fuzz seeds or cheap fuzz tests; all run in CI. |

### Block C — Phase 6 Release engineering (Gate G6)

CI runs PR-checks on every push/PR (`ci.yml`); release artifacts are built only by the dispatch-driven `release-candidate.yml` from an immutable tag. All actions are SHA-pinned; `release-promotion` is a protected environment.

| Task | Scope & status |
|---|---|
| **K.** Release workflow ✅ | **Done.** Split into `ci.yml` (PR-checks only), `release-candidate.yml` (rebuild from immutable tag + `SHA256SUMS` + draft prerelease), and `promote-release.yml` (`workflow_dispatch` + protected `release-promotion` environment). Least-privilege (`contents: read` default; `write` only on draft/publish jobs), no secrets in logs. Model + scope limits in `docs/release-workflow.md`. OIDC/provenance attestation deferred to Task L (no signing infra today). |
| **L.** SBOM + provenance attach ✅ | **Done.** `release-candidate.yml` now attaches `racoon-typper.sbom.cdx.json`, `PROVENANCE_ATTESTATION.md`, and a `release-manifest.json` (tag, source commit, evidence filenames) under `artifacts/release-evidence/`; it verifies the SBOM component version matches the release tag before publication. `SHA256SUMS` covers binaries and evidence files. Reproducibility boundary (source-to-artifact provenance, not byte-for-byte) documented in `docs/release-evidence.md`. OIDC/SLSA-style cryptographic attestation remains a separate gate. |
| **M.** Linux smoke ✅ | **Done.** `scripts/linux-package-smoke.sh` automates the clean-install journey (install → launch → short test → persist → restart → backup/export → clean exit) and is wired into `release-candidate.yml`. See `docs/release-workflow.md`. |
| **N.** Flatpak redesign | Source build in the manifest (not a prebuilt binary), narrow permissions, pinned runtime; install+launch smoke. **In progress** — `com.racoon.typper.json` WIP rewrites the manifest to source-build and narrows permissions. |
| **O.** AppImage workflow revamp ✅ | **Done.** The original framing (pin `appimagetool`, stale defaults) predates the Task K bundler-based workflow: the `.AppImage` is produced by the Tauri bundler from a tag checkout with no hand-rolled packaging paths left. Delivered the missing piece — an isolated launch/persistence smoke (`scripts/appimage-smoke.sh`) wired into release-candidate as a draft gate alongside the deb and NSIS smokes, with a documented linuxdeploy supply-chain boundary (`docs/release-workflow.md`) since `tauri-cli` exposes no checksum pin for its downloaded tool image. |
| **P.** PKGBUILD verification | Reproducible `makepkg`, `sha256sums` pinned, Apache metadata, test in a clean Arch container (may need owner). |
| **Q.** Windows clean-smoke ✅ | **Done.** Automated on the `windows-latest` runner (`scripts/windows-nsis-smoke.ps1`): silent NSIS install → launch with WebView2 tolerance → main-window assertion (first screen) → durable session-ledger probe (live session started) → best-effort typed-session check → restart retains data. Typed-input persistence cannot be asserted reliably on CI runners because time-mode timers intentionally start at the first delivered keystroke; closing that evidence gap needs a desktop UI automation harness (e.g. tauri-driver) — recorded as future work. No owner-provisioned VM required. |

### Block D — Phase 7 + Phase 8 prep

| Task | Scope |
|---|---|
| **R.** IPC contract audit/typification — partial | Enumerate every Tauri command, DTO and error envelope; add contract tests asserting stable surfaces; document the intended client/server boundaries per Gate G3. |
| **S.** `App.svelte` decomposition (TD3) — implemented | Session/settings/content stores exist. Preserve the accepted navigation/view shell and regression coverage. |

---

## 4. Order of execution & dependencies

1. Strict: **D → E → F** (Gate G4) → **G → H → I → J** (Gate G5) → **K → L → M → N → O → P → Q** (G5/G6) → **R → S**. The v1.1 Task F scope is complete; whole-file lifecycle coordination remains TD6. Packaging evidence status is tracked independently in `RELEASE_CHECKLIST.md`.
2. Any future TD6 whole-file restore IPC may re-touch the same `Database` paths as Task B — respect the "never two connections on the same live path" constraint.
3. After every task, report to the owner: files changed, verification table results, residual risks.

## 5. Open questions for the owner

- Q: Windows clean-smoke (Task Q) — is a clean Windows VM/runner accessible, or CI-only?
- Q: Flatpak/AppImage (N/O) — container/VM available?
- Q: Strict gate order, or "practical available" reorder (e.g. F earlier than J/Q)?
- Q: Task S scope needs product sign-off (feature semantics) before delivery.

---

*This is the operating plan only; product history lives in `ROADMAP.md`.*