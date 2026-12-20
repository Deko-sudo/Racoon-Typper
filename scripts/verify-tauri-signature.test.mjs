// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Racoon Typper Contributors
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  decodeTauriPublicKey, decodeTauriSignature, verifyTauriSignature, verifyTauriSignatureFiles,
} from './verify-tauri-signature.mjs';
import {
  minisignLegacyVector, minisignPrehashedVector, tauriFixture,
} from './fixtures/tauri-signature.mjs';

const script = fileURLToPath(new URL('./verify-tauri-signature.mjs', import.meta.url));
const archive = () => Buffer.from(tauriFixture.archiveBase64, 'base64');

function temporaryFixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'racoon-tauri-sig-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const artifact = join(directory, 'racoon-typper.AppImage');
  const signature = `${artifact}.sig`;
  writeFileSync(artifact, archive());
  writeFileSync(signature, tauriFixture.signature);
  return { directory, artifact, signature };
}

function runCli(args, env) {
  return spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

test('a real Tauri CLI fixture verifies and rejects changed bytes', () => {
  const result = verifyTauriSignature({
    data: archive(),
    signature: tauriFixture.signature,
    publicKey: tauriFixture.publicKey,
  });
  assert.equal(result.keyId, tauriFixture.keyId);
  assert.equal(result.prehashed, false);
  assert.equal(result.trustedComment, 'timestamp:1629916220\tfile:archive.linux.tar.gz');
  assert.throws(
    () => verifyTauriSignature({
      data: Buffer.concat([archive(), Buffer.from([0])]),
      signature: tauriFixture.signature,
      publicKey: tauriFixture.publicKey,
    }),
    /Invalid signature over artifact data/,
  );
  assert.throws(
    () => verifyTauriSignature({
      data: archive(),
      signature: tauriFixture.signature,
      publicKey: minisignPrehashedVector.publicKey,
    }),
    /key id does not match/,
  );
});

test('public Minisign pre-hashed and legacy vectors use the Tauri verification path', () => {
  const prehashed = verifyTauriSignature({
    data: Buffer.from(minisignPrehashedVector.data),
    signature: minisignPrehashedVector.signature,
    publicKey: minisignPrehashedVector.publicKey,
  });
  assert.equal(prehashed.prehashed, true);
  assert.equal(prehashed.keyId, minisignPrehashedVector.keyId);
  const legacy = verifyTauriSignature({
    data: Buffer.from(minisignLegacyVector.data),
    signature: minisignLegacyVector.signature,
    publicKey: minisignLegacyVector.publicKey,
  });
  assert.equal(legacy.prehashed, false);
  assert.equal(legacy.keyId, minisignLegacyVector.keyId);
  assert.throws(
    () => verifyTauriSignature({
      data: Buffer.from('Test'),
      signature: minisignPrehashedVector.signature,
      publicKey: minisignPrehashedVector.publicKey,
    }),
    /Invalid signature over artifact data/,
  );
});

test('changed trusted comment or signature body fails verification', () => {
  const box = Buffer.from(tauriFixture.signature, 'base64').toString('utf8');
  const changedComment = Buffer.from(box.replace('timestamp:1629916220', 'timestamp:1629916221')).toString('base64');
  assert.throws(
    () => verifyTauriSignature({ data: archive(), signature: changedComment, publicKey: tauriFixture.publicKey }),
    /Invalid signature over trusted comment|Invalid signature over artifact data/,
  );
  const lines = box.split('\n');
  lines[1] = lines[1].slice(0, 20) + (lines[1][20] === 'A' ? 'B' : 'A') + lines[1].slice(21);
  const changedBody = Buffer.from(lines.join('\n')).toString('base64');
  assert.throws(
    () => verifyTauriSignature({ data: archive(), signature: changedBody, publicKey: tauriFixture.publicKey }),
    /Invalid signature/,
  );
});

test('malformed public keys and signatures are rejected', () => {
  assert.throws(() => decodeTauriPublicKey('not base64'), /public key/);
  assert.throws(() => decodeTauriPublicKey(Buffer.from('only one line').toString('base64')), /expected comment/);
  assert.throws(() => decodeTauriPublicKey(Buffer.from('comment\nAAAA').toString('base64')), /Invalid public key/);
  assert.throws(() => decodeTauriSignature(Buffer.from('one\ntwo').toString('base64')), /four Minisign/);
  assert.throws(() => decodeTauriSignature(Buffer.from('c\nAAAA\nnot trustedsig\ntrust').toString('base64')), /Invalid signature/);
  assert.throws(() => verifyTauriSignature({ data: archive(), signature: '', publicKey: tauriFixture.publicKey }), /Invalid signature/);
});

test('CLI fails closed for missing, empty or invalid signatures and missing trusted key', t => {
  const { artifact, signature } = temporaryFixture(t);
  const valid = runCli([artifact, signature], { TAURI_SIGNING_PUBLIC_KEY: tauriFixture.publicKey });
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, /Tauri signature verified/);

  const missing = runCli([artifact, `${signature}.missing`], { TAURI_SIGNING_PUBLIC_KEY: tauriFixture.publicKey });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Missing signature file/);

  writeFileSync(signature, '');
  const empty = runCli([artifact, signature], { TAURI_SIGNING_PUBLIC_KEY: tauriFixture.publicKey });
  assert.notEqual(empty.status, 0);
  assert.match(empty.stderr, /Missing or empty signature file/);

  writeFileSync(signature, 'this is not a Tauri signature');
  const invalid = runCli([artifact, signature], { TAURI_SIGNING_PUBLIC_KEY: tauriFixture.publicKey });
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /Signature verification failed/);

  const noKey = runCli([artifact, signature], { TAURI_SIGNING_PUBLIC_KEY: '' });
  assert.notEqual(noKey.status, 0);
  assert.match(noKey.stderr, /TAURI_SIGNING_PUBLIC_KEY is required/);
});

test('file verification rejects tampered artifacts without touching the fixture', t => {
  const { artifact, signature } = temporaryFixture(t);
  const tampered = archive();
  tampered[10] ^= 0xff;
  writeFileSync(artifact, tampered);
  assert.throws(
    () => verifyTauriSignatureFiles(artifact, signature, tauriFixture.publicKey),
    /Invalid signature over artifact data/,
  );
});
