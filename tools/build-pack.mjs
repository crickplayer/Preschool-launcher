#!/usr/bin/env node
// Builds a content pack: a zip of web/ plus pack.json.
//   node tools/build-pack.mjs              -> dist/pack-<version>.zip
// The version comes from web/pack.json. Bump it for every release.
// The same pack is bundled inside the APK as the factory fallback
// (android/app/build.gradle.kts copies web/ into the app's assets).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { WEB, DIST, listFiles, readJson, sha256 } from './lib/common.mjs';
import { makeZip } from './lib/zip.mjs';

export function buildPack() {
  execFileSync(process.execPath, [join(WEB, '..', 'tools', 'validate.mjs')], { stdio: 'inherit' });
  const meta = readJson(join(WEB, 'pack.json'));
  if (!Number.isInteger(meta.version)) throw new Error('web/pack.json "version" must be a whole number');
  const files = listFiles(WEB).filter((f) => f !== 'pack.json');
  const entries = files.map((f) => ({ name: f, data: readFileSync(join(WEB, f)) }));
  const packJson = { ...meta, builtAt: new Date().toISOString(), files: files.length };
  entries.push({ name: 'pack.json', data: Buffer.from(`${JSON.stringify(packJson, null, 2)}\n`) });
  const zip = makeZip(entries);
  mkdirSync(DIST, { recursive: true });
  const file = `pack-${meta.version}.zip`;
  writeFileSync(join(DIST, file), zip);
  return { file, version: meta.version, minShell: meta.minShell, sha256: sha256(zip), size: zip.length };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = buildPack();
  console.log(`Built dist/${p.file} (${(p.size / 1024).toFixed(0)} KB, sha256 ${p.sha256.slice(0, 12)}...)`);
}
