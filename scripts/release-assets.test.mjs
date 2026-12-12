// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Racoon Typper Contributors
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, unlinkSync, symlinkSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { generateReleaseInventory, verifyDraftInventory, requiredProofs } from './release-assets.mjs';
const tag = 'v1.3.2';
const commit = 'a'.repeat(40);
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'racoon-release-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const payload = join(root, 'packages'); mkdirSync(payload);
  const names = ['racoon-typper_1.3.2_amd64.deb', 'racoon-typper-1.3.2-1.x86_64.rpm',
    'racoon-typper_1.3.2_amd64.AppImage', 'racoon-typper_1.3.2_x64-setup.exe',
    'racoon-typper_1.3.2_x64.dmg', 'racoon-typper_1.3.2_aarch64.dmg',
    'racoon-typper-v1.3.2-x86_64.tar.gz', 'racoon-typper-v1.3.2-x86_64.tar.gz.torrent'];
  for (const name of names) {
    writeFileSync(join(payload, name), `fixture bytes ${name}`);
    if (/\.(AppImage|exe|dmg)$/.test(name)) writeFileSync(join(payload, name + '.sig'), 'fixture signature');
  }
  const evidence = join(root, 'release-evidence'); mkdirSync(evidence);
  writeFileSync(join(evidence, 'racoon-typper.sbom.cdx.json'), JSON.stringify({ metadata: { component: { version: '1.3.2' } } }));
  writeFileSync(join(evidence, 'PROVENANCE_ATTESTATION.md'), 'fixture provenance');
  for (const name of requiredProofs) writeFileSync(join(evidence, name), '{"status":"passed"}');
  return { root, payload, evidence };
}
test('all eight formats, four detached signatures and evidence have byte-exact checksums', t => {
  const { root, payload, evidence } = fixture(t);
  const result = generateReleaseInventory(root, tag, commit);
  assert.equal(result.packages.length, 8);
  assert.equal(result.assets.filter(a => a.file.endsWith('.sig')).length, 4);
  assert.deepEqual(result.macos, { developer_id_signed: false, notarized: false, detached_signatures: true });
  for (const line of readFileSync(join(root, 'SHA256SUMS'), 'utf8').trim().split('\n')) {
    const [sha, name] = line.split('  ');
    const directory = name.endsWith('.json') || name.endsWith('.md') ? evidence : payload;
    assert.equal(sha, createHash('sha256').update(readFileSync(join(directory, name))).digest('hex'));
  }
  const first = readFileSync(join(root, 'SHA256SUMS'), 'utf8');
  generateReleaseInventory(root, tag, commit);
  assert.equal(readFileSync(join(root, 'SHA256SUMS'), 'utf8'), first, 're-run is deterministic');
});
test('missing architecture or signature fails closed', t => {
  for (const suffix of ['.dmg', '.dmg.sig']) {
    const { root, payload } = fixture(t);
    unlinkSync(join(payload, 'racoon-typper_1.3.2_aarch64' + suffix));
    assert.throws(() => generateReleaseInventory(root, tag, commit), /Expected one|Missing signature/);
  }
});
test('missing smoke evidence and package version prefixes fail closed', t => {
  const { root, evidence } = fixture(t);
  unlinkSync(join(evidence, requiredProofs[0]));
  assert.throws(() => generateReleaseInventory(root, tag, commit), /platform evidence/);
  const other = fixture(t);
  renameSync(join(other.payload, 'racoon-typper_1.3.2_amd64.deb'), join(other.payload, 'racoon-typper_1.3.20_amd64.deb'));
  assert.throws(() => generateReleaseInventory(other.root, tag, commit), /Wrong package version/);
});
test('unlisted packages, duplicate basenames and version drift cannot be published', t => {
  for (const kind of ['unknown', 'duplicate', 'version']) {
    const { root, payload, evidence } = fixture(t);
    if (kind === 'unknown') writeFileSync(join(payload, 'other.dmg'), 'unexpected');
    if (kind === 'duplicate') writeFileSync(join(evidence, 'racoon-typper_1.3.2_x64.dmg.sig'), 'duplicate');
    if (kind === 'version') writeFileSync(join(evidence, 'racoon-typper.sbom.cdx.json'), '{"metadata":{"component":{"version":"1.0.0"}}}');
    assert.throws(() => generateReleaseInventory(root, tag, commit), /Unaccounted|duplicate|SBOM/);
  }
});
test('symlink inputs and invalid source identifiers are rejected', t => {
  const { root, payload } = fixture(t);
  assert.throws(() => generateReleaseInventory(root, 'main', commit), /Invalid release/);
  assert.throws(() => generateReleaseInventory(root, tag, 'main'), /Invalid release/);
  if (process.platform !== 'win32') {
    symlinkSync(join(payload, 'racoon-typper_1.3.2_x64.dmg'), join(payload, 'alias'));
    assert.throws(() => generateReleaseInventory(root, tag, commit), /Symlink/);
  }
});
test('downloaded artifacts with different upload roots have flattened evidence', t => {
  const { root, evidence } = fixture(t);
  const downloaded = join(root, 'macos-artifact', 'release-evidence'); mkdirSync(downloaded, { recursive: true });
  renameSync(join(evidence, requiredProofs[3]), join(downloaded, requiredProofs[3]));
  const result = generateReleaseInventory(root, tag, commit);
  assert.ok(result.assets.some(asset => asset.file === requiredProofs[3]));
  assert.doesNotThrow(() => generateReleaseInventory(root, tag, commit));
});
test('Windows PowerShell UTF-8 BOM evidence keeps its original bytes', t => {
  const { root, evidence } = fixture(t);
  const name = 'windows-ui.json';
  const bytes = '\uFEFF{"status":"passed"}\r\n';
  writeFileSync(join(evidence, name), bytes);
  const manifest = generateReleaseInventory(root, tag, commit);
  assert.equal(manifest.assets.find(a => a.file === name).sha256, createHash('sha256').update(bytes).digest('hex'));
});
test('promotion rejects a missing DMG even when a minimum asset count still passes', t => {
  const { root } = fixture(t);
  const manifest = generateReleaseInventory(root, tag, commit);
  const release = { draft: true, tag_name: tag, assets: [...manifest.assets.map(a => ({ name: a.file, size: a.bytes })), { name: 'SHA256SUMS', size: 10 }, { name: 'release-manifest.json', size: 10 }] };
  assert.doesNotThrow(() => verifyDraftInventory(manifest, release, tag, commit));
  const withoutMac = { ...release, assets: release.assets.filter(a => !a.name.endsWith('_aarch64.dmg')) };
  assert.ok(withoutMac.assets.length > 12);
  assert.throws(() => verifyDraftInventory(manifest, withoutMac, tag, commit), /asset set/);
  assert.throws(() => verifyDraftInventory(manifest, { ...release, draft: false }, tag, commit), /mismatch/);
  const changed = structuredClone(release); changed.assets[0].size++;
  assert.throws(() => verifyDraftInventory(manifest, changed, tag, commit), /changed draft asset/);
});
