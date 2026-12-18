// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Racoon Typper Contributors
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHECKSUMS_FILE, MANIFEST_FILE, generateLinuxReleaseManifest, projectVersion,
  verifyLinuxReleaseManifest,
} from './linux-release-manifest.mjs';
import { minisignPrehashedVector, tauriFixture } from './fixtures/tauri-signature.mjs';

const script = fileURLToPath(new URL('./linux-release-manifest.mjs', import.meta.url));
const version = projectVersion();
const tag = `v${version}`;
const commit = 'b'.repeat(40);
const artifactName = `racoon-typper_${version}_amd64.AppImage`;
const sha256 = value => createHash('sha256').update(value).digest('hex');

function makeFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'racoon-linux-manifest-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const payload = join(root, 'payload');
  const output = join(root, 'release');
  mkdirSync(payload, { recursive: true });
  const artifact = join(payload, artifactName);
  writeFileSync(artifact, Buffer.from(tauriFixture.archiveBase64, 'base64'));
  writeFileSync(`${artifact}.sig`, tauriFixture.signature);
  return { root, payload, artifact, output };
}

function generate(t) {
  const fixture = makeFixture(t);
  const manifest = generateLinuxReleaseManifest({
    artifact: fixture.artifact,
    outputDirectory: fixture.output,
    tag,
    commit,
    expectedVersion: version,
    publicKey: tauriFixture.publicKey,
  });
  return { ...fixture, manifest };
}

function verify(fixture, overrides = {}) {
  return verifyLinuxReleaseManifest({
    manifestPath: join(fixture.output, MANIFEST_FILE),
    directory: fixture.output,
    expectedTag: tag,
    expectedCommit: commit,
    expectedVersion: version,
    publicKey: tauriFixture.publicKey,
    ...overrides,
  });
}

function rewriteChecksums(directory, names) {
  const lines = names.map(name => `${sha256(readFileSync(join(directory, name)))}  ${name}`)
    .sort((a, b) => a.slice(66).localeCompare(b.slice(66)));
  writeFileSync(join(directory, CHECKSUMS_FILE), lines.join('\n') + '\n');
}

function tamperSignatureBox() {
  const box = Buffer.from(tauriFixture.signature, 'base64').toString('utf8');
  const lines = box.split('\n');
  lines[1] = lines[1].slice(0, 20) + (lines[1][20] === 'A' ? 'B' : 'A') + lines[1].slice(21);
  return Buffer.from(lines.join('\n')).toString('base64');
}

test('generate copies the signed package and writes a complete manifest and SHA256SUMS', t => {
  const fixture = generate(t);
  const manifestText = readFileSync(join(fixture.output, MANIFEST_FILE), 'utf8');
  const manifest = JSON.parse(manifestText);
  assert.deepEqual(manifest, fixture.manifest);
  assert.equal(manifest.schema, 1);
  assert.equal(manifest.platform, 'linux-x86_64');
  assert.equal(manifest.version, version);
  assert.equal(manifest.tag, tag);
  assert.equal(manifest.commit, commit);
  assert.equal(manifest.artifact.file, artifactName);
  assert.equal(manifest.artifact.sha256, sha256(Buffer.from(tauriFixture.archiveBase64, 'base64')));
  assert.equal(manifest.signature.file, `${artifactName}.sig`);
  assert.equal(manifest.signature.scheme, 'tauri-minisign');
  assert.equal(manifest.signature.key_id, tauriFixture.keyId);
  assert.match(manifest.public_key_sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(verify(fixture), manifest);
  const sums = readFileSync(join(fixture.output, CHECKSUMS_FILE), 'utf8').trim().split('\n');
  assert.equal(sums.length, 3);
  for (const line of sums) {
    const [digest, name] = line.split('  ');
    assert.equal(digest, sha256(readFileSync(join(fixture.output, name))), name);
  }
});

test('generation rejects missing, empty or invalid signatures before writing a manifest', t => {
  const missing = makeFixture(t);
  unlinkSync(`${missing.artifact}.sig`);
  assert.throws(
    () => generateLinuxReleaseManifest({
      artifact: missing.artifact, outputDirectory: missing.output, tag, commit,
      expectedVersion: version, publicKey: tauriFixture.publicKey,
    }),
    /Missing signature file/,
  );
  const empty = makeFixture(t);
  writeFileSync(`${empty.artifact}.sig`, '');
  assert.throws(
    () => generateLinuxReleaseManifest({
      artifact: empty.artifact, outputDirectory: empty.output, tag, commit,
      expectedVersion: version, publicKey: tauriFixture.publicKey,
    }),
    /Missing or empty signature file/,
  );
  const invalid = makeFixture(t);
  writeFileSync(`${invalid.artifact}.sig`, tamperSignatureBox());
  assert.throws(
    () => generateLinuxReleaseManifest({
      artifact: invalid.artifact, outputDirectory: invalid.output, tag, commit,
      expectedVersion: version, publicKey: tauriFixture.publicKey,
    }),
    /Invalid signature/,
  );
  const wrongKey = makeFixture(t);
  assert.throws(
    () => generateLinuxReleaseManifest({
      artifact: wrongKey.artifact, outputDirectory: wrongKey.output, tag, commit,
      expectedVersion: version, publicKey: minisignPrehashedVector.publicKey,
    }),
    /key id does not match/,
  );
  assert.equal(existsSync(join(missing.output, MANIFEST_FILE)), false);
});

test('verification rejects a tampered package and a manifest rewritten without a new signature', t => {
  const fixture = generate(t);
  const artifactFile = join(fixture.output, artifactName);
  const tampered = readFileSync(artifactFile);
  tampered[tampered.length - 1] ^= 0x01;
  writeFileSync(artifactFile, tampered);
  assert.throws(() => verify(fixture), /Artifact (size|checksum) mismatch/);

  // An attacker who rewrites the manifest and SHA256SUMS still cannot forge
  // the Tauri signature with the trusted public key.
  const manifestPath = join(fixture.output, MANIFEST_FILE);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.artifact.bytes = tampered.length;
  manifest.artifact.sha256 = sha256(tampered);
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  rewriteChecksums(fixture.output, [artifactName, `${artifactName}.sig`, MANIFEST_FILE]);
  assert.throws(() => verify(fixture), /Invalid signature over artifact data/);
});

test('verification rejects missing or invalid signatures in an otherwise valid directory', t => {
  const missing = generate(t);
  unlinkSync(join(missing.output, `${artifactName}.sig`));
  assert.throws(() => verify(missing), /Missing artifact/);

  const invalid = generate(t);
  const sigFile = join(invalid.output, `${artifactName}.sig`);
  writeFileSync(sigFile, tamperSignatureBox());
  assert.throws(() => verify(invalid), /Signature (size|checksum) mismatch/);

  // Update the manifest/sums to the invalid signature; verification must still fail cryptographically.
  const manifestPath = join(invalid.output, MANIFEST_FILE);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.signature.bytes = statSync(sigFile).size;
  manifest.signature.sha256 = sha256(readFileSync(sigFile));
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  rewriteChecksums(invalid.output, [artifactName, `${artifactName}.sig`, MANIFEST_FILE]);
  assert.throws(() => verify(invalid), /Invalid signature/);
});

test('incomplete or malformed manifests are rejected field by field', t => {
  for (const field of [
    'schema', 'platform', 'version', 'tag', 'commit', 'artifact', 'signature', 'public_key_sha256',
  ]) {
    const fixture = generate(t);
    const manifestPath = join(fixture.output, MANIFEST_FILE);
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    delete manifest[field];
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    rewriteChecksums(fixture.output, [artifactName, `${artifactName}.sig`, MANIFEST_FILE]);
    assert.throws(() => verify(fixture), /Incomplete manifest|Invalid manifest/, field);
  }
  for (const [parent, field] of [
    ['artifact', 'file'], ['artifact', 'bytes'], ['artifact', 'sha256'],
    ['signature', 'file'], ['signature', 'bytes'], ['signature', 'sha256'],
    ['signature', 'scheme'], ['signature', 'key_id'],
  ]) {
    const fixture = generate(t);
    const manifestPath = join(fixture.output, MANIFEST_FILE);
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    delete manifest[parent][field];
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    rewriteChecksums(fixture.output, [artifactName, `${artifactName}.sig`, MANIFEST_FILE]);
    assert.throws(() => verify(fixture), new RegExp(`Incomplete manifest: missing ${parent}\\.${field}`));
  }
  const malformed = generate(t);
  writeFileSync(join(malformed.output, MANIFEST_FILE), '{not json');
  assert.throws(() => verify(malformed), /Invalid manifest: not valid JSON/);
  const missing = generate(t);
  unlinkSync(join(missing.output, MANIFEST_FILE));
  assert.throws(() => verify(missing), /Missing manifest/);
  const wrongSchema = generate(t);
  const schemaPath = join(wrongSchema.output, MANIFEST_FILE);
  const schemaManifest = JSON.parse(readFileSync(schemaPath, 'utf8'));
  schemaManifest.schema = 2;
  writeFileSync(schemaPath, JSON.stringify(schemaManifest, null, 2) + '\n');
  rewriteChecksums(wrongSchema.output, [artifactName, `${artifactName}.sig`, MANIFEST_FILE]);
  assert.throws(() => verify(wrongSchema), /unsupported schema/);
});

test('verification rejects source, key, file-name and unexpected-file drift', t => {
  const fixture = generate(t);
  assert.throws(() => verify(fixture, { expectedCommit: 'c'.repeat(40) }), /commit differs/);
  assert.throws(() => verify(fixture, { expectedTag: 'v9.9.9', expectedVersion: '9.9.9' }), /version differs/);
  assert.throws(() => verify(fixture, { publicKey: minisignPrehashedVector.publicKey }), /public key digest mismatch/);
  writeFileSync(join(fixture.output, 'unexpected.AppImage'), 'extra');
  assert.throws(() => verify(fixture), /Unaccounted file/);
  const wrongName = generate(t);
  const manifestPath = join(wrongName.output, MANIFEST_FILE);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.artifact.file = `../${artifactName}`;
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  rewriteChecksums(wrongName.output, [artifactName, `${artifactName}.sig`, MANIFEST_FILE]);
  assert.throws(() => verify(wrongName), /unexpected artifact file name/);
});

test('CLI generates and verifies, and fails closed on missing key or incomplete manifest', t => {
  const fixture = makeFixture(t);
  const env = { ...process.env, TAURI_SIGNING_PUBLIC_KEY: tauriFixture.publicKey };
  const generated = spawnSync(process.execPath, [
    script, 'generate', fixture.artifact, fixture.output, tag, commit,
  ], { encoding: 'utf8', env });
  assert.equal(generated.status, 0, generated.stderr);
  assert.match(generated.stdout, /Linux release manifest generated/);
  const verified = spawnSync(process.execPath, [
    script, 'verify', join(fixture.output, MANIFEST_FILE), fixture.output, tag, commit,
  ], { encoding: 'utf8', env });
  assert.equal(verified.status, 0, verified.stderr);
  assert.match(verified.stdout, /Linux release manifest verified/);
  const noKey = spawnSync(process.execPath, [
    script, 'verify', join(fixture.output, MANIFEST_FILE), fixture.output, tag, commit,
  ], { encoding: 'utf8', env: { ...process.env, TAURI_SIGNING_PUBLIC_KEY: '' } });
  assert.notEqual(noKey.status, 0);
  assert.match(noKey.stderr, /TAURI_SIGNING_PUBLIC_KEY is required/);
  const manifestPath = join(fixture.output, MANIFEST_FILE);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  delete manifest.commit;
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  rewriteChecksums(fixture.output, [artifactName, `${artifactName}.sig`, MANIFEST_FILE]);
  const incomplete = spawnSync(process.execPath, [
    script, 'verify', manifestPath, fixture.output, tag, commit,
  ], { encoding: 'utf8', env });
  assert.notEqual(incomplete.status, 0);
  assert.match(incomplete.stderr, /Incomplete manifest: missing commit/);
});
