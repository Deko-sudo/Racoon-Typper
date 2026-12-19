// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Racoon Typper Contributors
//
// Offline verifier for detached Tauri signer signatures.
//
// Tauri CLI `signer sign` writes a base64-encoded Minisign signature box to
// `<file>.sig`. Tauri's updater verifies that signature by base64-decoding the
// public key box and signature box, checking the key id, checking the Ed25519
// signature over the pre-hashed (BLAKE2b-512) or legacy payload, and checking
// the Ed25519 global signature over the signature plus trusted comment.
// This module performs the same checks with Node's built-in crypto so the
// release workflow can fail closed without trusting the artifact.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const TRUSTED_COMMENT_PREFIX = 'trusted comment: ';
const utf8 = new TextDecoder('utf-8', { fatal: true });

function decodeBase64Strict(value, label) {
  if (typeof value !== 'string') throw new Error(`Invalid ${label}: expected base64 text`);
  const normalized = value.trim();
  if (normalized.length === 0 || normalized.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
    throw new Error(`Invalid ${label}: malformed base64`);
  }
  const bytes = Buffer.from(normalized, 'base64');
  if (bytes.toString('base64') !== normalized) {
    throw new Error(`Invalid ${label}: non-canonical base64`);
  }
  return bytes;
}

function decodeBase64Utf8(value, label) {
  try {
    return utf8.decode(decodeBase64Strict(value, label));
  } catch (error) {
    if (error instanceof TypeError) throw new Error(`Invalid ${label}: not UTF-8`);
    throw error;
  }
}

// Match Rust's str::lines(): split on \n, strip one trailing \r, and do not
// yield a final empty line solely caused by a trailing newline.
function rustLines(text) {
  if (text.length === 0) return [];
  const lines = text.split('\n').map(line => (line.endsWith('\r') ? line.slice(0, -1) : line));
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function decodeAlgorithm(bytes, label) {
  if (bytes[0] === 0x45 && bytes[1] === 0x64) return { prehashed: false };
  if (bytes[0] === 0x45 && bytes[1] === 0x44) return { prehashed: true };
  throw new Error(`Unsupported Minisign algorithm in ${label}`);
}

/** Decode the base64 Tauri public key box configured as the trusted key. */
export function decodeTauriPublicKey(encoded) {
  const box = decodeBase64Utf8(encoded, 'public key');
  const lines = rustLines(box);
  if (lines.length < 2) throw new Error('Invalid public key: expected comment and key lines');
  const raw = decodeBase64Strict(lines[1], 'public key body');
  if (raw.length !== 42) throw new Error('Invalid public key: expected 42 bytes');
  const { prehashed } = decodeAlgorithm(raw.subarray(0, 2), 'public key');
  return {
    algorithm: raw.subarray(0, 2),
    keyId: raw.subarray(2, 10),
    key: raw.subarray(10, 42),
    prehashed,
  };
}

/** Decode a Tauri `.sig` file (base64 signature box). */
export function decodeTauriSignature(encoded) {
  const box = decodeBase64Utf8(encoded, 'signature');
  const lines = rustLines(box);
  if (lines.length < 4) throw new Error('Invalid signature: expected four Minisign lines');
  if (!lines[2].startsWith(TRUSTED_COMMENT_PREFIX)) {
    throw new Error('Invalid signature: missing trusted comment');
  }
  const signatureBytes = decodeBase64Strict(lines[1], 'signature body');
  if (signatureBytes.length !== 74) throw new Error('Invalid signature: expected 74 byte body');
  const globalSignature = decodeBase64Strict(lines[3], 'global signature');
  if (globalSignature.length !== 64) throw new Error('Invalid signature: expected 64 byte global signature');
  const { prehashed } = decodeAlgorithm(signatureBytes.subarray(0, 2), 'signature');
  return {
    untrustedComment: lines[0],
    trustedComment: lines[2].slice(TRUSTED_COMMENT_PREFIX.length),
    keyId: signatureBytes.subarray(2, 10),
    signature: signatureBytes.subarray(10, 74),
    globalSignature,
    prehashed,
  };
}

/**
 * Verify a Tauri detached signature over `data`.
 * Matches tauri-plugin-updater's `verify_signature(..., allow_legacy=true)`:
 * key id check, payload Ed25519 verification and trusted-comment global check.
 */
export function verifyTauriSignature({ data, signature, publicKey }) {
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const key = typeof publicKey === 'string' ? decodeTauriPublicKey(publicKey) : publicKey;
  const parsed = typeof signature === 'string' ? decodeTauriSignature(signature) : signature;
  if (!key.keyId.equals(parsed.keyId)) {
    throw new Error('Signature key id does not match the trusted public key');
  }
  const signedPayload = parsed.prehashed ? createHash('blake2b512').update(payload).digest() : payload;
  const keyObject = createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, key.key]),
    format: 'der',
    type: 'spki',
  });
  if (!verify(null, signedPayload, keyObject, parsed.signature)) {
    throw new Error('Invalid signature over artifact data');
  }
  const globalPayload = Buffer.concat([parsed.signature, Buffer.from(parsed.trustedComment, 'utf8')]);
  if (!verify(null, globalPayload, keyObject, parsed.globalSignature)) {
    throw new Error('Invalid signature over trusted comment');
  }
  return {
    keyId: key.keyId.toString('hex'),
    prehashed: parsed.prehashed,
    trustedComment: parsed.trustedComment,
  };
}

export function publicKeySha256(encoded) {
  const normalized = encoded.trim();
  decodeTauriPublicKey(normalized);
  return createHash('sha256').update(decodeBase64Strict(normalized, 'public key')).digest('hex');
}

/** Verify `<artifact>.sig` against `artifact` with the trusted Tauri public key. */
export function verifyTauriSignatureFiles(artifactPath, signaturePath, publicKey) {
  if (typeof publicKey !== 'string' || publicKey.trim() === '') {
    throw new Error('Trusted Tauri public key is missing');
  }
  let signatureStat;
  try {
    signatureStat = lstatSync(signaturePath);
  } catch {
    throw new Error(`Missing signature file: ${signaturePath}`);
  }
  if (!signatureStat.isFile() || signatureStat.size === 0) {
    throw new Error(`Missing or empty signature file: ${signaturePath}`);
  }
  const artifactStat = lstatSync(artifactPath);
  if (!artifactStat.isFile() || artifactStat.size === 0) {
    throw new Error(`Missing or empty artifact: ${artifactPath}`);
  }
  return verifyTauriSignature({
    data: readFileSync(artifactPath),
    signature: readFileSync(signaturePath, 'utf8'),
    publicKey,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [artifact, signature] = process.argv.slice(2);
    if (!artifact || !signature || process.argv.length !== 4) {
      throw new Error('Usage: verify-tauri-signature.mjs <artifact> <signature.sig> (trusted key in TAURI_SIGNING_PUBLIC_KEY)');
    }
    const publicKey = process.env.TAURI_SIGNING_PUBLIC_KEY;
    if (!publicKey || publicKey.trim() === '') {
      throw new Error('TAURI_SIGNING_PUBLIC_KEY is required');
    }
    const result = verifyTauriSignatureFiles(resolve(artifact), resolve(signature), publicKey);
    console.log(`Tauri signature verified: ${artifact} (key id ${result.keyId}, ${result.prehashed ? 'prehashed' : 'legacy'} minisign)`);
  } catch (error) {
    console.error(`Signature verification failed: ${error.message}`);
    process.exit(1);
  }
}
