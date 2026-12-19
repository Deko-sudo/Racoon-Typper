// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Racoon Typper Contributors
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const workflow = readFileSync(new URL('../.github/workflows/linux-release.yml', import.meta.url), 'utf8');
const verifier = readFileSync(new URL('./verify-tauri-signature.mjs', import.meta.url), 'utf8');
const manifestScript = readFileSync(new URL('./linux-release-manifest.mjs', import.meta.url), 'utf8');
const job = name => workflow.match(new RegExp(`^  ${name}:\\n[\\s\\S]*?(?=^  [\\w-]+:|$(?![\\s\\S]))`, 'm'))?.[0] ?? '';
const step = (text, name) => {
  const start = text.indexOf(`      - name: ${name}\n`);
  if (start < 0) return '';
  const next = text.indexOf('\n      - ', start + 1);
  return text.slice(start, next < 0 ? undefined : next);
};

test('Linux workflow is read-only and has no publishing step', () => {
  assert.match(workflow, /^name: Linux release candidate$/m);
  assert.match(workflow, /^on:\n  pull_request:\n    branches: \[master\]\n  push:\n    tags: \['v1\.4\.0'\]\n  workflow_dispatch:\n    inputs:\n      mode:/m);
  assert.match(workflow, /options:\n          - preflight\n          - release/);
  assert.match(workflow, /default: preflight/);
  assert.match(workflow, /tag:\n        description: "Existing immutable release tag[\s\S]*?required: false/);
  assert.match(workflow, /EVENT_NAME: \$\{\{ github\.event_name \}\}/);
  assert.match(workflow, /\$\{\{ github\.event_name == 'push' && 'release' \|\| github\.event_name == 'workflow_dispatch' && inputs\.mode \|\| 'preflight' \}\}/);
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

test('preflight runs on a branch without a tag; release requires an immutable tag commit', () => {
  const source = job('validate-source');
  assert.match(source, /ref: \$\{\{ inputs\.mode == 'release' && inputs\.tag \|\| \(github\.event_name == 'pull_request' && github\.event\.pull_request\.head\.sha \|\| github\.sha\) \}\}/);
  assert.match(source, /fetch-depth: 0/);
  assert.ok(source.includes('test "$commit" = "$(git rev-parse refs/remotes/origin/master)"'));
  assert.ok(source.includes('test "$TAG_CREATED" = "true"'));
  assert.equal(source.split("github.event_name == 'push' && github.ref_name || inputs.tag").length, 3);
  assert.match(source, /release\)[\s\S]*?test "\$commit" = "\$EVENT_SHA"[^]*?preflight\)/);
  assert.match(source, /case "\$mode" in/);
  assert.match(source, /release\)[\s\S]*?git rev-parse --verify --quiet "refs\/tags\/\$tag" >\/dev\/null/);
  assert.match(source, /git rev-parse --verify "refs\/tags\/\$tag\^\{commit\}"/);
  assert.match(source, /test "\$commit" = "\$\(git rev-parse HEAD\)"/);
  assert.match(source, /preflight\)[\s\S]*?test -z "\$tag"[\s\S]*?if \[ "\$EVENT_NAME" != "pull_request" \][\s\S]*?test "\$EVENT_REF_TYPE" = "branch"/);
  assert.match(source, /commit=\$\(git rev-parse HEAD\)[\s\S]*?test "\$commit" = "\$EVENT_SHA"/);
  assert.match(source, /EVENT_SHA: \$\{\{ github\.event_name == 'pull_request' && github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/);
  assert.match(source, /node scripts\/check-version\.mjs --print/);
  assert.match(source, /if \[ "\$MODE" = "release" \]; then\s+test "\$version" = "\$\{RELEASE_TAG#v\}"/);
  assert.match(source, /refs\/tags\/v\$\{version\}[\s\S]*?preflight mode requires the final tag to be absent/);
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

test('Linux build checks out the exact commit and runs frozen offline build, AppImage and smoke in both modes', () => {
  const build = job('build-linux');
  assert.match(build, /needs: \[validate-source, dependency-gate\]/);
  assert.match(build, /ref: \$\{\{ needs\.validate-source\.outputs\.commit \}\}/);
  assert.doesNotMatch(build, /ref: \$\{\{ needs\.validate-source\.outputs\.tag \}\}/);
  const frozen = step(build, 'Build frozen offline x86_64 release binary');
  assert.match(frozen, /CARGO_NET_OFFLINE: "true"/);
  assert.match(frozen, /cargo build --release --locked --frozen --offline -p racoon-app --features tauri\/custom-protocol/);
  assert.match(frozen, /test "\$\(git rev-parse HEAD\)" = "\$RELEASE_COMMIT"/);
  assert.match(build, /npm run build --prefix frontend/);
  const bundle = step(build, 'Bundle Linux x86_64 AppImage from the exact commit');
  assert.match(bundle, /node scripts\/tauri\.mjs bundle --ci --bundles appimage/);
  assert.match(bundle, /racoon-typper_\$\{RELEASE_VERSION\}_amd64\.AppImage/);
  assert.match(step(build, 'Verify AppImage launch, persistence and restart'), /bash scripts\/appimage-smoke\.sh "\$PACKAGE"/);
  for (const name of [
    'Build frozen offline x86_64 release binary', 'Bundle Linux x86_64 AppImage from the exact commit',
    'Verify AppImage launch, persistence and restart', 'Sign AppImage with the Tauri signer',
    'Verify Tauri signature with the trusted public key',
  ]) {
    assert.doesNotMatch(step(build, name), /^\s+if:/m, name);
  }
});

test('Tauri signing and trusted-key verification are mandatory in preflight and release; manifest is release-only', () => {
  const build = job('build-linux');
  const sign = build.indexOf('tauri.js signer sign');
  const verify = build.indexOf('node scripts/verify-tauri-signature.mjs');
  const generate = build.indexOf('linux-release-manifest.mjs generate');
  const verifyManifest = build.indexOf('linux-release-manifest.mjs verify');
  const uploadPreflight = build.indexOf('name: racoon-typper-linux-preflight');
  const uploadRelease = build.indexOf('name: racoon-typper-linux-release');
  assert.ok(sign > 0 && verify > sign && generate > verify && verifyManifest > generate && uploadPreflight > verifyManifest && uploadRelease > uploadPreflight);
  const signStep = step(build, 'Sign AppImage with the Tauri signer');
  assert.match(signStep, /TAURI_SIGNING_PRIVATE_KEY: \$\{\{ secrets\.TAURI_SIGNING_PRIVATE_KEY \}\}/);
  assert.match(signStep, /TAURI_SIGNING_PRIVATE_KEY_PASSWORD: \$\{\{ secrets\.TAURI_SIGNING_PRIVATE_KEY_PASSWORD \}\}/);
  assert.match(signStep, /test -n "\$TAURI_SIGNING_PRIVATE_KEY"/);
  assert.match(signStep, /test -s "\$PWD\/\$PACKAGE\.sig"/);
  const verifyStep = step(build, 'Verify Tauri signature with the trusted public key');
  assert.match(verifyStep, /TAURI_SIGNING_PUBLIC_KEY: \$\{\{ vars\.TAURI_SIGNING_PUBLIC_KEY \}\}/);
  assert.match(verifyStep, /test -n "\$TAURI_SIGNING_PUBLIC_KEY"/);
  assert.match(verifyStep, /node scripts\/verify-tauri-signature\.mjs "\$PACKAGE" "\$PACKAGE\.sig"/);
  const manifest = step(build, 'Generate and verify Linux release manifest');
  assert.match(manifest, /if: needs\.validate-source\.outputs\.mode == 'release'/);
  assert.match(manifest, /linux-release-manifest\.mjs generate "\$PACKAGE" artifacts\/linux-x86_64 "\$RELEASE_TAG" "\$RELEASE_COMMIT"/);
  assert.match(manifest, /linux-release-manifest\.mjs verify artifacts\/linux-x86_64\/linux-release-manifest\.json artifacts\/linux-x86_64 "\$RELEASE_TAG" "\$RELEASE_COMMIT"/);
  const preflightUpload = build.slice(build.indexOf('if: needs.validate-source.outputs.mode == \'preflight\''), uploadRelease);
  assert.match(preflightUpload, /name: racoon-typper-linux-preflight/);
  assert.match(preflightUpload, /\$\{\{ steps\.package\.outputs\.package \}\}\.sig/);
  assert.doesNotMatch(preflightUpload, /linux-release-manifest\.json/);
  const releaseUpload = build.slice(build.lastIndexOf('      - uses: actions/upload-artifact', uploadRelease));
  assert.match(releaseUpload, /if: needs\.validate-source\.outputs\.mode == 'release'[\s\S]*?name: racoon-typper-linux-release[\s\S]*?linux-release-manifest\.json[\s\S]*?SHA256SUMS/);
  assert.doesNotMatch(workflow, /(?:echo|printf|cat)[^\n]*\$\{?TAURI_SIGNING_(?:PRIVATE_KEY|PRIVATE_KEY_PASSWORD)/);
});

test('public test vectors stay confined to tests and production scripts embed no key', () => {
  for (const source of [workflow, verifier, manifestScript]) {
    assert.doesNotMatch(source, /RWQf6LRCGA9i53/);
    assert.doesNotMatch(source, /dW50cnVzdGVkIGNvbW1lbnQ6/);
    assert.doesNotMatch(source, /archive\.linux\.tar\.gz/);
  }
});
