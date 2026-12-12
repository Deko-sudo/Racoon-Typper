<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Copyright 2026 Racoon Typper Contributors -->
# Fresh advisory gate — 2026-12-12

Status: open release blocker; runtime dependency remediation is a separate task.
The QA/release/docs integration deliberately does not change Cargo.lock or
production sources. Do not ignore these findings or weaken the advisory gate.

## Observed scan

[Canonical CI run 48935284137](https://github.com/Deko-sudo/Racoon-Typper/actions/runs/48935284137),
source `2ed01a6375ba1603413befba74306d998de5db0b`, failed
`cargo deny --locked check advisories -D unmaintained -D unsound`.
License validation itself passed. The findings below affect the dependency graph;
they do not by themselves prove each vulnerable API is reachable in this app.

| Locked crate | Advisory | Scan's patched-version guidance |
|---|---|---|
| chrono 0.4.45 | [RUSTSEC-2026-0543](https://rustsec.org/advisories/RUSTSEC-2026-0543.html), unmaintained | No patched chrono version; a reviewed migration is needed |
| cookie 0.18.1 | [RUSTSEC-2026-0594](https://rustsec.org/advisories/RUSTSEC-2026-0594.html) | >=0.18.3 |
| libsqlite3-sys 0.37.0 | [RUSTSEC-2026-0459](https://rustsec.org/advisories/RUSTSEC-2026-0459.html) | >=0.39.0 |
| rustix 1.1.4 | [RUSTSEC-2026-0486](https://rustsec.org/advisories/RUSTSEC-2026-0486.html), unsound | >=1.1.6 |
| serde_json 1.0.150 | [RUSTSEC-2026-0649](https://rustsec.org/advisories/RUSTSEC-2026-0649.html), [0650](https://rustsec.org/advisories/RUSTSEC-2026-0650.html), [0659](https://rustsec.org/advisories/RUSTSEC-2026-0659.html) | >=1.0.157 covers all three |
| tokio 1.52.3 | [RUSTSEC-2026-0386](https://rustsec.org/advisories/RUSTSEC-2026-0386.html), unsound | >=1.51.6,<1.52.0 or >=1.53.3 |
| url 2.5.8 | [RUSTSEC-2026-0592](https://rustsec.org/advisories/RUSTSEC-2026-0592.html) | >=2.5.9 |

Nine error findings cover seven crates. `clipboard-win 5.4.1` and
`pin-project-lite 0.2.17` were additionally reported as yanked warnings.
The October advisory evidence is historical and cannot substitute for this scan.
Chrono's advisory was issued November 17; the SQLite advisory November 9.

## Required follow-up, not implemented here

1. Resolve compatible patched transitive versions, refresh inventory/SBOM/notices,
   and repeat the unchanged strict advisory and license gates.
2. Handle SQLite as a coupled change: the current refinery-core 0.9.2 manifest
   permits rusqlite only `>=0.23, <=0.39`; the advisory describes rusqlite 0.41
   carrying the patched libsqlite3-sys line. A blind SQLite-only lock update is
   not a demonstrated solution. Review compatible migration tooling/adapters,
   preserving V001–V009 and the existing schema/restore contracts.
3. Design the chrono migration without changing local-day, DST, streak, weekly
   summary or persisted timestamp semantics. Choosing a replacement requires
   dependency/license and architecture review; none is silently introduced here.
4. Verify migrations V1–V8, restore refusal/success, recovery/finalization,
   hostile JSON inputs and all native platforms after dependency changes.

A successful package build or passing tests do not clear this gate. Actual app
reachability and any narrower risk decisions require evidence, not an automatic
exception. No new release or signing/promotion is authorized by this document.
