import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const WEB = join(ROOT, 'web');
export const DIST = join(ROOT, 'dist');
export const KEYS = join(ROOT, 'keys');

/** Repository that hosts releases (GitHub Releases). Change if the repo moves. */
export const REPO = process.env.RELEASE_REPO || 'crickplayer/Preschool-launcher';

export function sha256(buf) { return createHash('sha256').update(buf).digest('hex'); }

/** All files under dir, as POSIX paths relative to dir, sorted. */
export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      if (name.startsWith('.')) continue;
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p); else out.push(relative(dir, p).split(sep).join('/'));
    }
  };
  walk(dir);
  return out;
}

export function readJson(p) { return JSON.parse(readFileSync(p, 'utf8')); }

export function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1];
  return fallback;
}
export function flag(name) { return process.argv.includes(`--${name}`); }
export { existsSync };
