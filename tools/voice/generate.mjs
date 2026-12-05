#!/usr/bin/env node
// Generates the app's voice clips with Kokoro, a free open-source AI voice
// (Apache-2.0 model, runs offline on your computer once downloaded).
//
//   cd tools/voice && npm install kokoro-js && cd ../..
//   node tools/voice/generate.mjs [--voice af_heart] [--only-missing]
//
// What it voices:
//   - every fixed say('...') line in web/runtime and web/activities
//   - every word and sentence in web/content/en-US/read.json
//   - number words zero to thirty, build model names, letter names
//   - any extra lines in tools/voice/lines.txt (one per line). Lines built from
//     templates (like "Seven and three make ten!") are found by playing the app
//     in a browser and running copy(voiceTodo()) in the console.
//
// It does NOT make the phonics sounds (sound-s, sound-a, ...). AI voices say
// "suh" or "ess" instead of a clean /s/. Record those 26+ clips yourself
// (phone voice memo is fine), save as web/content/en-US/audio/sound-<letter>.mp3,
// and listen to each one. Then re-run this script so they are added to index.json.
//
// Output: web/content/en-US/audio/<key>.mp3 (or .wav without ffmpeg) and index.json.

import { readFileSync, writeFileSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { WEB, listFiles, readJson, arg, flag } from '../lib/common.mjs';

const OUT = join(WEB, 'content', 'en-US', 'audio');
const voice = arg('voice', 'af_heart');
const onlyMissing = flag('only-missing');

const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty',
  'twenty-one', 'twenty-two', 'twenty-three', 'twenty-four', 'twenty-five', 'twenty-six', 'twenty-seven',
  'twenty-eight', 'twenty-nine', 'thirty'];

// ---- collect lines
const lines = new Set();
for (const f of listFiles(WEB).filter((f) => /^(runtime|activities)\/.*\.js$/.test(f))) {
  const src = readFileSync(join(WEB, f), 'utf8');
  for (const m of src.matchAll(/say\('((?:[^'\\]|\\.)*)'\)/g)) lines.add(m[1].replace(/\\'/g, "'"));
}
const read = readJson(join(WEB, 'content', 'en-US', 'read.json'));
for (const lv of read.levels) {
  for (const [w] of lv.words || []) lines.add(w);
  for (const [s] of lv.sentences || []) lines.add(s);
  for (const t of lv.tricky || []) lines.add(t);
}
for (const n of NUMBER_WORDS) { lines.add(n); lines.add(`${n}!`); }
for (const m of Object.values(readJson(join(WEB, 'content', 'en-US', 'build.json')).models || {})) if (m.say) lines.add(m.say);
const extra = join(import.meta.dirname, 'lines.txt');
if (existsSync(extra)) readFileSync(extra, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean).forEach((l) => lines.add(l));

// ---- generate
const require = createRequire(join(import.meta.dirname, 'package.json'));
let KokoroTTS;
try { ({ KokoroTTS } = require('kokoro-js')); } catch {
  console.error('Install the voice model package first:  cd tools/voice && npm install kokoro-js');
  process.exit(1);
}
let ffmpeg = true;
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { ffmpeg = false; console.warn('ffmpeg not found: saving .wav (larger). Install ffmpeg for .mp3.'); }

const index = existsSync(join(OUT, 'index.json')) ? readJson(join(OUT, 'index.json')) : {};
// Keep hand-recorded phonics clips.
for (const f of readdirSync(OUT)) { const m = f.match(/^(sound-[a-z]+)\.(mp3|wav|m4a|ogg)$/); if (m) index[m[1]] = f; }

console.log(`Loading Kokoro (first run downloads ~90 MB)...`);
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8' });
let made = 0;
for (const text of lines) {
  const key = slug(text);
  if (!key || (onlyMissing && index[key])) continue;
  const audio = await tts.generate(text, { voice, speed: 0.9 });
  const wav = join(OUT, `${key}.wav`);
  await audio.save(wav);
  if (ffmpeg) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-b:a', '64k', join(OUT, `${key}.mp3`)]);
    unlinkSync(wav);
    index[key] = `${key}.mp3`;
  } else {
    index[key] = `${key}.wav`;
  }
  made += 1;
  process.stdout.write(`\r${made} clips`);
}
writeFileSync(join(OUT, 'index.json'), `${JSON.stringify(index, null, 1)}\n`);
console.log(`\nDone: ${made} new clips, ${Object.keys(index).length} in index.json. Listen to a few, then bump web/pack.json version and release.`);
