#!/usr/bin/env node
// Makes a signed release that tablets pick up over the air.
//
//   node tools/release.mjs [--channel stable|test] [--apk path/to/app-release.apk] [--publish]
//
// 1. Builds the content pack from web/ (version from web/pack.json).
// 2. Writes dist/manifest.json listing the pack (and the APK, if given) with
//    download URLs and SHA-256 hashes, then signs it: dist/manifest.json.sig.
// 3. With --publish, uploads everything to GitHub Releases using the gh CLI.
//
// Where tablets look:
//   stable: https://github.com/<repo>/releases/latest/download/manifest.json
//   test:   https://github.com/<repo>/releases/download/channel-test/manifest.json
// The tablet verifies the signature with the public key built into the app,
// then checks each file's hash before installing it.

import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createPrivateKey, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ROOT, DIST, KEYS, REPO, arg, flag, sha256 } from './lib/common.mjs';
import { buildPack } from './build-pack.mjs';

const channel = arg('channel', 'stable');
if (!['stable', 'test'].includes(channel)) { console.error('--channel must be stable or test'); process.exit(1); }
const apkPath = arg('apk');
const keyPath = join(KEYS, 'update-signing.pem');
if (!existsSync(keyPath)) { console.error('No signing key. Run: node tools/keygen.mjs'); process.exit(1); }

const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13); // 20261205T0830
const tag = channel === 'test' ? 'channel-test' : `release-${stamp}`;
const url = (file) => `https://github.com/${REPO}/releases/download/${tag}/${file}`;

const pack = buildPack();
const manifest = {
  schema: 1,
  channel,
  createdAt: new Date().toISOString(),
  pack: { version: pack.version, minShell: pack.minShell, file: pack.file, url: url(pack.file), sha256: pack.sha256, size: pack.size },
};

const files = [join(DIST, pack.file)];
if (apkPath) {
  const props = Object.fromEntries(readFileSync(join(ROOT, 'android', 'version.properties'), 'utf8')
    .split('\n').filter((l) => l.includes('=')).map((l) => l.split('=').map((s) => s.trim())));
  const apk = readFileSync(apkPath);
  const apkFile = `preschool-launcher-${props.VERSION_NAME}.apk`;
  copyFileSync(apkPath, join(DIST, apkFile));
  manifest.shell = { versionCode: Number(props.VERSION_CODE), versionName: props.VERSION_NAME, file: apkFile, url: url(apkFile), sha256: sha256(apk), size: apk.length };
  files.push(join(DIST, apkFile));
}

const body = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
const sig = sign(null, body, createPrivateKey(readFileSync(keyPath)));
writeFileSync(join(DIST, 'manifest.json'), body);
writeFileSync(join(DIST, 'manifest.json.sig'), `${sig.toString('base64')}\n`);
files.push(join(DIST, 'manifest.json'), join(DIST, 'manifest.json.sig'));

console.log(`Release ${tag} (${channel}): pack v${pack.version}${manifest.shell ? `, app ${manifest.shell.versionName}` : ''}`);
console.log(`Files: ${files.map((f) => basename(f)).join(', ')}`);

if (!flag('publish')) {
  console.log('\nDry run. To publish, run again with --publish (needs the gh CLI, signed in).');
  process.exit(0);
}

const gh = (...a) => execFileSync('gh', a, { stdio: 'inherit' });
if (channel === 'test') {
  try { gh('release', 'view', tag, '--repo', REPO); } catch {
    gh('release', 'create', tag, '--repo', REPO, '--prerelease', '--title', 'Test channel', '--notes', 'Updated in place by tools/release.mjs --channel test');
  }
  gh('release', 'upload', tag, '--repo', REPO, '--clobber', ...files);
} else {
  gh('release', 'create', tag, '--repo', REPO, '--title', `Release ${stamp}`, '--notes', `Content pack v${pack.version}${manifest.shell ? `, app ${manifest.shell.versionName}` : ''}`, ...files);
}
console.log('Published. Tablets will install it in their next update window.');
