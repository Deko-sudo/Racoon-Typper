// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Racoon Typper Contributors
//
// Public, test-only signature vectors. They are never used by the release
// workflow or by the production verification script.
//
// 1) tauriFixture: the public "good_signature" fixture from the Tauri CLI
//    repository (tag tauri-cli-v2.11.3,
//    crates/tauri/test/updater/fixture/{good_signature/update.key.pub,
//    archives/archive.linux.tar.gz, archives/archive.linux.tar.gz.sig}).
//    The .sig file is a real Tauri signer output (base64 Minisign box).
// 2) minisignPrehashedVector / minisignLegacyVector: the public unit-test
//    vectors from the minisign-verify 0.2.5 crate (MIT), the verifier used by
//    Tauri's updater. They cover the pre-hashed and legacy algorithms.
export const tauriFixture = {
  publicKey: 'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDE5QzMxNjYwNTM5OEUwNTgKUldSWTRKaFRZQmJER1h4d1ZMYVA3dnluSjdpN2RmMldJR09hUFFlZDY0SlFqckkvRUJhZDJVZXAK',
  signature: 'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUldSWTRKaFRZQmJER2NJZ21zb1RObVMwZmdkQUZ2OFFxM2dYdVhLRXpSNFp1VW03Zml2THlDRldpSmJPRkYyQlQ4QzltdkYxTG5MbzdWODZwdFN4aUNoWXY1V0lMem55T3djPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNjI5OTE2MjIwCWZpbGU6YXJjaGl2ZS5saW51eC50YXIuZ3oKZXExb3FCVGlxVkc3YThBVklQeVdhS0psOWROT3p4aVcwaE1ZaE9SRWVFU2lBdnRTVFd1SnJ4QjlTWW90d045UXFZZ1VROE1mUFJhUWxaUjVSaXAwREE9PQo=',
  archiveBase64: 'H4sIACCMJmEAA+2V3WvCMBDAw2CM+bSnPecfWHYX20QffOiGYsGxoTK2pxJsHIVVS42jf/7iFJkb1oHYfeUHxzXp5Xop98GieRYro/MLXag0e9YRMGQQqTQWHguyLEzVkyZ7AQDS9+mbFksN3FvqBSiBooeIPghrQu2GrHNCYb/Pfo35zKjchhKrlyQusbNm43HJ++VV6Fr/Fo7PT8gRITdqRG8H9IGuWOyRUyvcSsfKYl1snDzb5jIYDvurx+LTKceP4k4VXa1inV8erg/sqn8ucbP+OXoSCK0kcf55/deBpiZJdQsFbzZRoJCMN5rCk5LXaw2f9sKroH/dDe/brFDG5Gw0TZnKbIawTjKxiRNOxtNW8I52UErNdvuBddh7LHO4DnBLl6lV9H/+Ooef/rvrH5B/nP8+gpv/VWDUPE8io2fmuyNxOBwOR5W8AtBAungAEAAA',
  keyId: '58e098536016c319',
};

export const minisignPrehashedVector = {
  publicKey: 'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXkgRTc2MjBGMTg0MkI0RTgxRgpSV1FmNkxSQ0dBOWk1M21sWWVjTzRJelQ1MVRHUHB2V3VjTlNDaDFDQk0wUVRhTG43M1k3R0ZPMwo=',
  signature: 'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIG1pbmlzaWduIHNlY3JldCBrZXkKUlVRZjZMUkNHQTlpNTU5cjNnN1YxcU55SkRBcEdpcDhNZnFjYWRJZ1Q5Q3VoVjNFTWhIb04xbUdUa1VpZEYvejdTcmxRZ1hkeThvZmpiN2JOSkp5bERPb2NyQ284S0x6WndvPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNTU2MTkzMzM1CWZpbGU6dGVzdAp5L3JVdzJ5OC9oT1VZalpVNzFlSHAvV28xS1o0MGZHeTJWSkVEbDM0WE1KTStUWDQ4U3MvMTd1M0l2SWZiVlIxRmtaWlNOQ2lzUWJ1UVkrYkh3aEVCZz09',
  data: 'test',
  keyId: '1fe8b442180f62e7',
};

export const minisignLegacyVector = {
  publicKey: minisignPrehashedVector.publicKey,
  signature: 'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIG1pbmlzaWduIHNlY3JldCBrZXkKUldRZjZMUkNHQTlpNTlTTE9GeHo2Tnh2QVNYREplUnR1Wnlrd1FlcGJERUd0ODdpZzFCTnBXYVZXdU5ybTczWWlJaUpicTcxV2krZFA5ZUtMOE9DMzUxdndJYXNTU2JYeHdBPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNTU1Nzc5OTY2CWZpbGU6dGVzdApRdEtNWFd5WWN3ZHBaQWxQRjd0RTJFTkprUmQxdWp2S2psajFtOVJ0SFRCblpQYTVXS1U1dVdSczVHb1A1TS9WcUU4MVFGdU1LSTVrL1NmTlFVYU9BQT09',
  data: 'test',
  keyId: '1fe8b442180f62e7',
};
