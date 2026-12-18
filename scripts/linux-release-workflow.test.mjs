// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Racoon Typper Contributors
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const workflow = readFileSync(new URL('../.github/workflows/linux-release.yml', import.meta.url), 'utf8');
const verifier = readFileSync(new URL('./verify-tauri-signature.mjs', import.meta.url), 'utf8');
const manifestScript = readFileSync(new URL('./linux-release-manifest.mjs', import.meta.url), 'utf8');
const job = name => workflow.match(new RegExp(`^  ${name}:\\n[\\s\\S]*?(?=^  [\\w-]+:|$(?![\\s\\S]))`, 'm'))?.[0] ?? '';

test('Linux workflow is manual, read-only and has no publishing step', () => {
  assert.match(workflow, /^name: Linux release candidate$/m);
  assert.match(workflow, /^on:\n  workflow_dispatch:\n    inputs:\n      tag:/m);
  assert.match(workflow, /^permissions:\n  contents: read$/m);
  const jobsSection = workflow.slice(workflow.indexOf('\njobs:\n'));
  const jobs = [...jobsSection.matchAll(/^  ([\w-]+):\n/gm)].map(match => match[1]);
  assert.deepEqual(jobs, ['validate-source', 'dependency-gate', 'build-linux']);
  assert.doesNotMatch(workflow, /contents: write/);
  assert.doesNotMatch(workflow, /softprops|action-gh-release|gh release|gh api|promote-release/);
  assert.doesNotMatch(workflow, /windows|macos|dmg|nsis|rpm|\.deb/i);
  assert.doesNotMatch(workflow, /runs-on: ubuntu-latest/);
  for (const line of workflow.split('\n').filter(line => line.includes('uses:'))) {
    assert.match(line, /uses: [\w./-]+@[a-f0-9]{40} /, line);
  }
});

test('source validation resolves an immutable tag to one commit and checks version', () => {
  const source = job('validate-source');
  assert.match(source, /ref: \$\{\{ inputs\.tag \}\}/);
  assert.match(source, /fetch-depth: 0/);
  assert.match(source, /git rev-parse --verify "refs\/tags\/\$tag\^\{commit\}"/);
  assert.match(source, /test "\$commit" = "\$\(git rev-parse HEAD\)"/);
  assert.match(source, /node scripts\/check-version\.mjs --print/);
  assert.match(source, /test "\$version" = "\$\{RELEASE_TAG#v\}"/);
  assert.doesNotMatch(source, /tag='\$\{\{ inputs\.tag \}\}'/);
});

test('dependency gate keeps strict advisories, licenses and frontend audit', () => {
  const gate = job('dependency-gate');
  assert.match(gate, /ref: \$\{\{ needs\.validate-source\.outputs\.commit \}\}/);
  assert.match(gate, /cargo install cargo-deny --locked --version 0\.20\.2/);
  assert.match(gate, /cargo deny --locked check licenses/);
  assert.match(gate, /cargo deny --locked check advisories -D unmaintained -D unsound/);
  assert.match(gate, /npm audit --prefix frontend --audit-level=moderate/);
  assert.match(gate, /npm run license:check --prefix frontend/);
  assert.match(gate, /node scripts\/check-vendored-glib-advisories\.mjs/);
  assert.match(gate, /node --test scripts\/verify-tauri-signature\.test\.mjs scripts\/linux-release-manifest\.test\.mjs scripts\/linux-release-workflow\.test\.mjs/);
});

test('Linux build checks out the exact commit, runs a frozen offline build and bundles AppImage', () => {
  const build = job('build-linux');
  assert.match(build, /needs: \[validate-source, dependency-gate\]/);
  assert.match(build, /ref: \$\{\{ needs\.validate-source\.outputs\.commit \}\}/);
  assert.doesNotMatch(build, /ref: \$\{\{ needs\.validate-source\.outputs\.tag \}\}/);
  assert.match(build, /cargo build --release --locked --frozen --offline -p racoon-app --features tauri\/custom-protocol/);
  assert.match(build, /CARGO_NET_OFFLINE: "true"/);
  assert.match(build, /npm run build --prefix frontend/);
  assert.match(build, /node scripts\/tauri\.mjs bundle --ci --bundles appimage/);
  assert.match(build, /test "\$\(git rev-parse HEAD\)" = "\$RELEASE_COMMIT"/);
  assert.match(build, /racoon-typper_\$\{RELEASE_VERSION\}_amd64\.AppImage/);
  assert.match(build, /bash scripts\/appimage-smoke\.sh "\$PACKAGE"/);
});

test('Tauri signing is mandatory and verified with a trusted repository public key before manifest generation', () => {
  const build = job('build-linux');
  const sign = build.indexOf('tauri.js signer sign');
  const verify = build.indexOf('node scripts/verify-tauri-signature.mjs');
  const generate = build.indexOf('linux-release-manifest.mjs generate');
  const verifyManifest = build.indexOf('linux-release-manifest.mjs verify');
  const upload = build.indexOf('actions/upload-artifact');
  assert.ok(sign > 0 && verify > sign && generate > verify && verifyManifest > generate && upload > verifyManifest);
  assert.match(build, /TAURI_SIGNING_PRIVATE_KEY: \$\{\{ secrets\.TAURI_SIGNING_PRIVATE_KEY \}\}/);
  assert.match(build, /TAURI_SIGNING_PRIVATE_KEY_PASSWORD: \$\{\{ secrets\.TAURI_SIGNING_PRIVATE_KEY_PASSWORD \}\}/);
  assert.match(build, /test -n "\$TAURI_SIGNING_PRIVATE_KEY"/);
  assert.match(build, /TAURI_SIGNING_PUBLIC_KEY: \$\{\{ vars\.TAURI_SIGNING_PUBLIC_KEY \}\}/);
  assert.match(build, /test -n "\$TAURI_SIGNING_PUBLIC_KEY"/);
  assert.match(build, /test -s "\$PWD\/\$PACKAGE\.sig"/);
  assert.match(build, /linux-release-manifest\.mjs generate "\$PACKAGE" artifacts\/linux-x86_64 "\$RELEASE_TAG" "\$RELEASE_COMMIT"/);
  assert.match(build, /linux-release-manifest\.mjs verify artifacts\/linux-x86_64\/linux-release-manifest\.json artifacts\/linux-x86_64 "\$RELEASE_TAG" "\$RELEASE_COMMIT"/);
  assert.match(build, /actions\/upload-artifact@/);
  assert.doesNotMatch(workflow, /(?:echo|printf|cat)[^\n]*\$\{?TAURI_SIGNING_(?:PRIVATE_KEY|PRIVATE_KEY_PASSWORD)/);
});

test('public test vectors stay confined to tests and production scripts embed no key', () => {
  for (const source of [workflow, verifier, manifestScript]) {
    assert.doesNotMatch(source, /RWQf6LRCGA9i53/);
    assert.doesNotMatch(source, /dW50cnVzdGVkIGNvbW1lbnQ6/);
    assert.doesNotMatch(source, /archive\.linux\.tar\.gz/);
  }
});
