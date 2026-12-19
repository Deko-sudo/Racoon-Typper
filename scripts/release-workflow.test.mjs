// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Racoon Typper Contributors
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const workflow = readFileSync(new URL('../.github/workflows/release-candidate.yml', import.meta.url), 'utf8');
const job = name => workflow.match(new RegExp(`^  ${name}:\\n[\\s\\S]*?(?=^  [\\w-]+:|$(?![\\s\\S]))`, 'm'))?.[0] ?? '';

test('tag release builds both Macs and validates current Restart selection before native actions', () => {
  const mac = job('build-macos');
  for (const value of ['macos-15', 'macos-15-intel', 'aarch64-apple-darwin', 'x86_64-apple-darwin']) assert.ok(mac.includes(value), value);
  assert.match(mac, /macos-restart-regression\.py --current/);
  assert.match(mac, /macos-dmg-smoke\.sh .*--ui-probe/);
  assert.doesNotMatch(mac, /continue-on-error/);
});
test('draft publication depends on Mac and Fedora RPM smoke and publishes DMGs', () => {
  assert.match(job('rpm-package-smoke'), /scripts\/rpm-package-smoke\.sh/);
  const draft = job('publish-draft');
  for (const dependency of ['build-macos', 'rpm-package-smoke']) assert.ok(draft.split('\n')[1].includes(dependency), dependency);
  assert.match(draft, /artifacts\/\*\*\/\*\.dmg/);
  assert.match(draft, /release-assets\.mjs/);
  assert.match(draft, /-name '\*\.dmg'/);
});
test('builds and smokes check out the validated commit rather than a mutable tag', () => {
  assert.match(workflow, /commit: \$\{\{ steps\.tag\.outputs\.commit \}\}/);
  assert.doesNotMatch(workflow, /ref: \$\{\{ needs\.validate-tag\.outputs\.tag \}\}/);
  assert.doesNotMatch(workflow, /tag='\$\{\{ inputs\.tag \}\}'/);
});
test('promotion verifies the draft inventory before PATCH and does not interpolate shell inputs', () => {
  const promotion = readFileSync(new URL('../.github/workflows/promote-release.yml', import.meta.url), 'utf8');
  assert.ok(promotion.indexOf('--verify-draft') < promotion.indexOf('gh api -X PATCH'));
  assert.ok(promotion.includes('--verify-draft'));
  assert.doesNotMatch(promotion, /tag='\$\{\{ inputs\.tag \}\}'/);
  assert.doesNotMatch(workflow, /runs-on: ubuntu-latest/);
});
test('a manually dispatched RC cannot bypass the strict dependency gate', () => {
  const validation = job('validate-tag');
  assert.match(validation, /cargo deny --locked check advisories -D unmaintained -D unsound/);
  assert.match(validation, /cargo deny --locked check licenses/);
  assert.match(validation, /npm run license:check --prefix frontend/);
});
