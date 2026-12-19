// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Racoon Typper Contributors
import { createHash } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const formats = [
  ['linux-deb', /^racoon-typper.*\.deb$/],
  ['linux-rpm', /^racoon-typper.*\.rpm$/],
  ['linux-appimage', /^racoon-typper.*\.AppImage$/],
  ['windows-x64', /^racoon-typper.*_x64-setup\.exe$/],
  ['macos-intel', /^racoon-typper.*_x64\.dmg$/],
  ['macos-arm', /^racoon-typper.*_aarch64\.dmg$/],
  ['linux-tarball', /^racoon-typper-v.*-x86_64\.tar\.gz$/],
  ['linux-torrent', /^racoon-typper-v.*-x86_64\.tar\.gz\.torrent$/],
];
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const readJson = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
export const requiredProofs = [
  'rpm-runtime.json', 'windows-runtime.json', 'windows-ui.json',
  ...['aarch64-apple-darwin', 'x86_64-apple-darwin'].flatMap(target =>
    ['runtime', 'ui', 'selection'].map(kind => `macos-${target}-${kind}.json`)),
];
function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const file = join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symlink in release artifacts: ${entry.name}`);
    return entry.isDirectory() ? walk(file) : entry.isFile() ? [file] : [];
  });
}

/** Fail before publication unless every supported format has one exact asset. */
export function generateReleaseInventory(directory, tag, commit) {
  if (!/^v\d+\.\d+\.\d+(?:[.-][\dA-Za-z]+)*$/.test(tag) || !/^[a-f0-9]{40}$/.test(commit)) {
    throw new Error('Invalid release tag or source commit');
  }
  const files = walk(directory);
  const versionPattern = new RegExp(`(?:_|-v?)${tag.slice(1).replaceAll('.', '\\.')}(?=[_.-])`);
  const selected = [];
  const packages = [];
  for (const [platform, pattern] of formats) {
    const matches = files.filter(file => pattern.test(basename(file)));
    if (matches.length !== 1) throw new Error(`Expected one ${platform} artifact, found ${matches.length}`);
    const file = matches[0];
    if (!versionPattern.test(basename(file))) throw new Error(`Wrong package version: ${basename(file)}`);
    packages.push({ platform, file: basename(file), sha256: digest(file) });
    selected.push(file);
    if (/\.(?:AppImage|exe|dmg)$/.test(file)) {
      const signature = file + '.sig';
      if (!files.includes(signature) || statSync(signature).size === 0) throw new Error(`Missing signature: ${basename(file)}`);
      selected.push(signature);
    }
  }
  const evidence = join(directory, 'release-evidence');
  for (const name of requiredProofs) {
    const destination = join(evidence, name);
    const candidates = files.filter(file => basename(file) === name && resolve(file) !== resolve(destination));
    const source = candidates.length ? candidates : files.filter(file => resolve(file) === resolve(destination));
    if (source.length !== 1) throw new Error(`Missing/duplicate platform evidence: ${name}`);
    readJson(source[0]);
    if (resolve(source[0]) !== resolve(destination)) copyFileSync(source[0], destination);
  }
  const sbom = readJson(join(evidence, 'racoon-typper.sbom.cdx.json'));
  if (sbom.metadata?.component?.version !== tag.slice(1)) throw new Error('SBOM version differs from release tag');
  if (statSync(join(evidence, 'PROVENANCE_ATTESTATION.md')).size === 0) throw new Error('Empty provenance record');
  const evidenceFiles = walk(evidence).filter(file => basename(file) !== 'release-manifest.json');
  if (evidenceFiles.some(file => resolve(file, '..') !== resolve(evidence))) throw new Error('Release evidence must be flat');
  selected.push(...evidenceFiles);
  const names = new Set();
  for (const file of selected) {
    const name = basename(file);
    if (!/^[\w.-]+$/.test(name) || names.has(name) || statSync(file).size === 0) throw new Error(`Invalid/duplicate/empty release asset: ${name}`);
    names.add(name);
  }
  // The upload globs must not include an unaccounted package or signature.
  for (const file of files) {
    if (/\.(?:deb|rpm|AppImage|exe|dmg|sig|tar\.gz|torrent)$/.test(file) && !selected.includes(file)) {
      throw new Error(`Unaccounted release asset: ${basename(file)}`);
    }
  }
  const manifest = {
    schema: 2, tag, commit, packages,
    assets: selected.map(file => ({ file: basename(file), bytes: statSync(file).size, sha256: digest(file) })),
    macos: { developer_id_signed: false, notarized: false, detached_signatures: true },
    reproducibility: 'Rebuilt from the validated tag commit; byte-for-byte reproducibility is not claimed.',
  };
  const manifestFile = join(evidence, 'release-manifest.json');
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
  selected.push(manifestFile);
  const sums = selected.map(file => `${digest(file)}  ${basename(file)}`).sort((a, b) => a.slice(66).localeCompare(b.slice(66)));
  writeFileSync(join(directory, 'SHA256SUMS'), sums.join('\n') + '\n');
  return manifest;
}

/** Promotion checks the actual draft asset set before changing its visibility. */
export function verifyDraftInventory(manifest, release, tag, commit) {
  if (manifest.schema !== 2 || manifest.tag !== tag || manifest.commit !== commit || release.tag_name !== tag || release.draft !== true) {
    throw new Error('Draft source/tag/schema mismatch');
  }
  const expected = new Map(manifest.assets.map(asset => [asset.file, asset.bytes]));
  if (expected.size !== manifest.assets.length || expected.has('SHA256SUMS') || expected.has('release-manifest.json')) throw new Error('Duplicate/reserved manifest asset');
  expected.set('SHA256SUMS', null); expected.set('release-manifest.json', null);
  if (release.assets.length !== expected.size) throw new Error('Draft asset set differs from manifest');
  const seen = new Set();
  for (const asset of release.assets) {
    if (seen.has(asset.name) || !expected.has(asset.name) || asset.size <= 0 || (expected.get(asset.name) !== null && asset.size !== expected.get(asset.name))) {
      throw new Error('Missing/duplicate/changed draft asset');
    }
    seen.add(asset.name);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv[2] === '--verify-draft') {
    const [manifest, release, tag, commit] = process.argv.slice(3);
    verifyDraftInventory(readJson(manifest), readJson(release), tag, commit);
  } else {
    const [directory, tag, commit] = process.argv.slice(2);
    if (!directory || !tag || !commit) throw new Error('Usage: release-assets.mjs <artifacts> <tag> <commit>');
    generateReleaseInventory(directory, tag, commit);
  }
}
