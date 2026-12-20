// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Racoon Typper Contributors
//
// Generates and verifies the Linux x86_64 release manifest. Generation fails
// closed unless the AppImage has a valid Tauri signature from the trusted
// public key; verification rechecks the manifest schema, version, commit,
// package bytes, signature hash, signature and SHA256SUMS.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { publicKeySha256, verifyTauriSignatureFiles } from './verify-tauri-signature.mjs';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, '..');
export const MANIFEST_FILE = 'linux-release-manifest.json';
export const CHECKSUMS_FILE = 'SHA256SUMS';
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const COMMIT_PATTERN = /^[a-f0-9]{40}$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[.-][0-9A-Za-z]+)*$/;
const TAG_PATTERN = /^v\d+\.\d+\.\d+(?:[.-][0-9A-Za-z]+)*$/;
const KEY_ID_PATTERN = /^[a-f0-9]{16}$/;

const digestFile = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));

export function projectVersion() {
  return execFileSync(process.execPath, [join(repositoryRoot, 'scripts/check-version.mjs'), '--print'], {
    encoding: 'utf8',
  }).trim();
}

function expectedArtifactName(version) {
  return `racoon-typper_${version}_amd64.AppImage`;
}

function assertClosedArtifact(directory, name) {
  if (typeof name !== 'string' || name !== basename(name) || !/^[\w.-]+$/.test(name)) {
    throw new Error(`Invalid artifact file name: ${name}`);
  }
  const file = join(directory, name);
  if (!existsSync(file)) throw new Error(`Missing artifact: ${name}`);
  const stat = lstatSync(file);
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size === 0) {
    throw new Error(`Invalid, symlinked or empty artifact: ${name}`);
  }
  return file;
}

function validateIdentity(version, tag, commit) {
  if (typeof version !== 'string' || !VERSION_PATTERN.test(version)) {
    throw new Error('Invalid release version');
  }
  if (typeof tag !== 'string' || !TAG_PATTERN.test(tag) || tag !== `v${version}`) {
    throw new Error('Release tag does not match the project version');
  }
  if (typeof commit !== 'string' || !COMMIT_PATTERN.test(commit)) {
    throw new Error('Invalid source commit SHA');
  }
}

function checksumLines(directory, names) {
  return names.map(name => `${digestFile(join(directory, name))}  ${name}`)
    .sort((a, b) => a.slice(66).localeCompare(b.slice(66)))
    .join('\n') + '\n';
}

/**
 * Copy the signed AppImage into `outputDirectory` and write a verified manifest
 * and SHA256SUMS. Fails before writing if the Tauri signature is missing or
 * does not verify with the trusted public key.
 */
export function generateLinuxReleaseManifest({
  artifact, outputDirectory, tag, commit, expectedVersion, publicKey,
}) {
  validateIdentity(expectedVersion, tag, commit);
  if (typeof publicKey !== 'string' || publicKey.trim() === '') {
    throw new Error('Trusted Tauri public key is missing');
  }
  if (!existsSync(artifact)) throw new Error(`Missing artifact: ${artifact}`);
  const sourceStat = lstatSync(artifact);
  if (sourceStat.isSymbolicLink() || !sourceStat.isFile() || sourceStat.size === 0) {
    throw new Error(`Invalid, symlinked or empty artifact: ${artifact}`);
  }
  const artifactName = expectedArtifactName(expectedVersion);
  if (basename(artifact) !== artifactName) {
    throw new Error(`Wrong package name: expected ${artifactName}, got ${basename(artifact)}`);
  }
  const signatureSource = `${artifact}.sig`;
  const verification = verifyTauriSignatureFiles(artifact, signatureSource, publicKey);

  mkdirSync(outputDirectory, { recursive: true });
  const artifactDestination = join(outputDirectory, artifactName);
  const signatureDestination = join(outputDirectory, `${artifactName}.sig`);
  copyFileSync(artifact, artifactDestination);
  copyFileSync(signatureSource, signatureDestination);
  const artifactSha256 = digestFile(artifactDestination);
  const signatureSha256 = digestFile(signatureDestination);
  if (artifactSha256 !== digestFile(artifact) || signatureSha256 !== digestFile(signatureSource)) {
    throw new Error('Copied artifact differs from the signed source file');
  }
  verifyTauriSignatureFiles(artifactDestination, signatureDestination, publicKey);

  const manifest = {
    schema: 1,
    platform: 'linux-x86_64',
    version: expectedVersion,
    tag,
    commit,
    artifact: {
      file: artifactName,
      bytes: lstatSync(artifactDestination).size,
      sha256: artifactSha256,
    },
    signature: {
      file: `${artifactName}.sig`,
      bytes: lstatSync(signatureDestination).size,
      sha256: signatureSha256,
      scheme: 'tauri-minisign',
      key_id: verification.keyId,
    },
    public_key_sha256: publicKeySha256(publicKey),
  };
  const manifestFile = join(outputDirectory, MANIFEST_FILE);
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(join(outputDirectory, CHECKSUMS_FILE), checksumLines(outputDirectory, [
    artifactName, `${artifactName}.sig`, MANIFEST_FILE,
  ]));
  return manifest;
}

/**
 * Verify a Linux release directory against a manifest, expected tag/commit and
 * trusted public key. Rejects incomplete manifests, missing or tampered
 * signatures, changed packages and checksum drift.
 */
export function verifyLinuxReleaseManifest({
  manifestPath, directory, expectedTag, expectedCommit, expectedVersion, publicKey,
}) {
  if (typeof publicKey !== 'string' || publicKey.trim() === '') {
    throw new Error('Trusted Tauri public key is missing');
  }
  if (!existsSync(manifestPath)) throw new Error(`Missing manifest: ${manifestPath}`);
  if (lstatSync(manifestPath).isSymbolicLink()) throw new Error('Manifest must not be a symlink');
  let manifest;
  try {
    manifest = readJson(manifestPath);
  } catch {
    throw new Error('Invalid manifest: not valid JSON');
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Invalid manifest: expected an object');
  }
  for (const field of ['schema', 'platform', 'version', 'tag', 'commit', 'artifact', 'signature', 'public_key_sha256']) {
    if (!(field in manifest)) throw new Error(`Incomplete manifest: missing ${field}`);
  }
  if (manifest.schema !== 1) throw new Error('Invalid manifest: unsupported schema');
  if (manifest.platform !== 'linux-x86_64') throw new Error('Invalid manifest: platform must be linux-x86_64');
  if (typeof manifest.version !== 'string' || !VERSION_PATTERN.test(manifest.version)) {
    throw new Error('Invalid manifest: missing or invalid version');
  }
  if (typeof manifest.tag !== 'string' || manifest.tag !== `v${manifest.version}`) {
    throw new Error('Invalid manifest: tag does not match version');
  }
  if (typeof manifest.commit !== 'string' || !COMMIT_PATTERN.test(manifest.commit)) {
    throw new Error('Invalid manifest: missing or invalid commit SHA');
  }
  if (expectedVersion !== undefined && manifest.version !== expectedVersion) {
    throw new Error('Invalid manifest: version differs from the project version');
  }
  if (expectedTag !== undefined && manifest.tag !== expectedTag) {
    throw new Error('Invalid manifest: tag differs from the validated tag');
  }
  if (expectedCommit !== undefined && manifest.commit !== expectedCommit) {
    throw new Error('Invalid manifest: commit differs from the validated commit');
  }
  const artifact = manifest.artifact;
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    throw new Error('Incomplete manifest: missing artifact details');
  }
  for (const field of ['file', 'bytes', 'sha256']) {
    if (!(field in artifact)) throw new Error(`Incomplete manifest: missing artifact.${field}`);
  }
  if (artifact.file !== expectedArtifactName(manifest.version)) {
    throw new Error('Invalid manifest: unexpected artifact file name or architecture');
  }
  if (!Number.isSafeInteger(artifact.bytes) || artifact.bytes <= 0) {
    throw new Error('Invalid manifest: invalid artifact size');
  }
  if (typeof artifact.sha256 !== 'string' || !SHA256_PATTERN.test(artifact.sha256)) {
    throw new Error('Invalid manifest: invalid artifact sha256');
  }
  const signature = manifest.signature;
  if (!signature || typeof signature !== 'object' || Array.isArray(signature)) {
    throw new Error('Incomplete manifest: missing signature details');
  }
  for (const field of ['file', 'bytes', 'sha256', 'scheme', 'key_id']) {
    if (!(field in signature)) throw new Error(`Incomplete manifest: missing signature.${field}`);
  }
  if (signature.file !== `${artifact.file}.sig`) {
    throw new Error('Invalid manifest: signature file does not match the artifact');
  }
  if (!Number.isSafeInteger(signature.bytes) || signature.bytes <= 0) {
    throw new Error('Invalid manifest: invalid signature size');
  }
  if (typeof signature.sha256 !== 'string' || !SHA256_PATTERN.test(signature.sha256)) {
    throw new Error('Invalid manifest: invalid signature sha256');
  }
  if (signature.scheme !== 'tauri-minisign') {
    throw new Error('Invalid manifest: unexpected signature scheme');
  }
  if (typeof signature.key_id !== 'string' || !KEY_ID_PATTERN.test(signature.key_id)) {
    throw new Error('Invalid manifest: invalid signature key id');
  }
  if (typeof manifest.public_key_sha256 !== 'string' || !SHA256_PATTERN.test(manifest.public_key_sha256)) {
    throw new Error('Invalid manifest: invalid public key digest');
  }
  if (manifest.public_key_sha256 !== publicKeySha256(publicKey)) {
    throw new Error('Invalid manifest: trusted public key digest mismatch');
  }

  const artifactFile = assertClosedArtifact(directory, artifact.file);
  const signatureFile = assertClosedArtifact(directory, signature.file);
  if (lstatSync(artifactFile).size !== artifact.bytes) {
    throw new Error('Artifact size mismatch: package was changed after manifest generation');
  }
  if (digestFile(artifactFile) !== artifact.sha256) {
    throw new Error('Artifact checksum mismatch: package was changed after manifest generation');
  }
  if (lstatSync(signatureFile).size !== signature.bytes) {
    throw new Error('Signature size mismatch');
  }
  if (digestFile(signatureFile) !== signature.sha256) {
    throw new Error('Signature checksum mismatch');
  }
  const verification = verifyTauriSignatureFiles(artifactFile, signatureFile, publicKey);
  if (verification.keyId !== signature.key_id) {
    throw new Error('Manifest signature key id differs from the verified signature');
  }

  const checksumsPath = join(directory, CHECKSUMS_FILE);
  if (!existsSync(checksumsPath) || lstatSync(checksumsPath).isSymbolicLink()) {
    throw new Error(`Missing checksum inventory: ${CHECKSUMS_FILE}`);
  }
  const expectedChecksums = checksumLines(directory, [artifact.file, signature.file, basename(manifestPath)])
    .trim().split('\n').map(line => `${line.split('  ')[0]}  ${line.split('  ')[1]}`);
  const actualChecksums = readFileSync(checksumsPath, 'utf8').trim().split('\n');
  if (actualChecksums.length !== expectedChecksums.length ||
      actualChecksums.some((line, index) => line !== expectedChecksums[index])) {
    throw new Error('Checksum inventory does not match the verified release files');
  }
  // Reject unaccounted release files next to the manifest so an unsigned or
  // swapped package cannot sit alongside the verified one.
  const allowed = new Set([artifact.file, signature.file, basename(manifestPath), CHECKSUMS_FILE]);
  for (const entry of readdirSync(directory)) {
    if (!allowed.has(entry)) throw new Error(`Unaccounted file in Linux release directory: ${entry}`);
  }
  return manifest;
}

function cliPublicKey() {
  const publicKey = process.env.TAURI_SIGNING_PUBLIC_KEY;
  if (!publicKey || publicKey.trim() === '') {
    throw new Error('TAURI_SIGNING_PUBLIC_KEY is required');
  }
  return publicKey;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [command, ...args] = process.argv.slice(2);
    const version = projectVersion();
    if (command === 'generate') {
      const [artifact, outputDirectory, tag, commit] = args;
      if (!artifact || !outputDirectory || !tag || !commit || args.length !== 4) {
        throw new Error('Usage: linux-release-manifest.mjs generate <artifact> <output-dir> <tag> <commit>');
      }
      if (tag !== `v${version}`) throw new Error('Release tag does not match the project version');
      const manifest = generateLinuxReleaseManifest({
        artifact: resolve(artifact),
        outputDirectory: resolve(outputDirectory),
        tag,
        commit,
        expectedVersion: version,
        publicKey: cliPublicKey(),
      });
      console.log(`Linux release manifest generated: ${manifest.artifact.file} ${manifest.artifact.sha256} commit=${manifest.commit}`);
    } else if (command === 'verify') {
      const [manifestPath, directory, tag, commit] = args;
      if (!manifestPath || !directory || !tag || !commit || args.length !== 4) {
        throw new Error('Usage: linux-release-manifest.mjs verify <manifest> <directory> <tag> <commit>');
      }
      if (tag !== `v${version}`) throw new Error('Release tag does not match the project version');
      const manifest = verifyLinuxReleaseManifest({
        manifestPath: resolve(manifestPath),
        directory: resolve(directory),
        expectedTag: tag,
        expectedCommit: commit,
        expectedVersion: version,
        publicKey: cliPublicKey(),
      });
      console.log(`Linux release manifest verified: ${manifest.artifact.file} ${manifest.artifact.sha256} commit=${manifest.commit} key_id=${manifest.signature.key_id}`);
    } else {
      throw new Error('Usage: linux-release-manifest.mjs <generate|verify> ...');
    }
  } catch (error) {
    console.error(`Linux release manifest check failed: ${error.message}`);
    process.exit(1);
  }
}
