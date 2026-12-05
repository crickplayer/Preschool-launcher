#!/usr/bin/env node
// Creates the Ed25519 key that signs update manifests. Run once:
//   node tools/keygen.mjs
// The private key goes to keys/update-signing.pem (git-ignored). Keep it offline
// and back it up: without it, the tablet will refuse new updates until the app
// is reinstalled with a new public key. Paste the printed public key into
// android/gradle.properties as UPDATE_PUBLIC_KEY.

import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { KEYS, flag } from './lib/common.mjs';

const keyPath = join(KEYS, 'update-signing.pem');
if (existsSync(keyPath) && !flag('force')) {
  console.error(`${keyPath} already exists. Use --force to replace it (the tablet will then need a new app build).`);
  process.exit(1);
}
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
mkdirSync(KEYS, { recursive: true });
writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
const raw = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex');
writeFileSync(join(KEYS, 'update-signing.pub.hex'), `${raw}\n`);
console.log(`Private key: ${keyPath} (keep secret, back it up)`);
console.log(`Public key (put in android/gradle.properties):\nUPDATE_PUBLIC_KEY=${raw}`);
