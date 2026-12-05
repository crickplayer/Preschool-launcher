// Voice output.
//
// Order of preference for every line:
//   1. A pre-generated audio clip from the content pack (AI voice made offline
//      with tools/voice/generate.mjs, phonics sounds checked by ear).
//   2. The Android shell's text-to-speech (development only).
//   3. The browser's speechSynthesis (desktop preview only).
//
// Clips are looked up in content/<lang>/audio/index.json, which maps a clip key
// to a file. A clip key is either given explicitly (phonics sounds use
// "sound-s", "sound-a", ...) or derived from the text with slug().

import { bridge } from './bridge.js';
import { store } from './store.js';

let clipIndex = {};
let clipBase = '';
let current = null;           // HTMLAudioElement currently playing
let onTalk = () => {};        // mascot mouth animation hook

/** Spoken approximations of each sound, used only when no recorded clip exists. */
const SOUND_FALLBACK = {
  a: 'ah', b: 'buh', c: 'kuh', d: 'duh', e: 'eh', f: 'fff', g: 'guh', h: 'huh', i: 'ih',
  j: 'juh', k: 'kuh', l: 'lll', m: 'mmm', n: 'nnn', o: 'ah', p: 'puh', q: 'kwuh', r: 'rrr',
  s: 'sss', t: 'tuh', u: 'uh', v: 'vvv', w: 'wuh', x: 'ks', y: 'yuh', z: 'zzz',
  sh: 'shh', ch: 'chuh', th: 'thh', ck: 'kuh', ng: 'ng', ee: 'ee', oo: 'oo',
};

export function slug(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
}

export async function loadVoice(lang = 'en-US') {
  clipBase = `content/${lang}/audio/`;
  try {
    const res = await fetch(`${clipBase}index.json`);
    if (res.ok) clipIndex = await res.json();
  } catch { clipIndex = {}; }
}

export function setTalkHook(fn) { onTalk = fn || (() => {}); }

export function stop() {
  if (current) { current.pause(); current = null; }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  bridge.stopSpeaking();
  onTalk(false);
}

function playClip(file) {
  return new Promise((resolve) => {
    const audio = new Audio(clipBase + file);
    current = audio;
    onTalk(true);
    const end = () => { if (current === audio) current = null; onTalk(false); resolve(); };
    audio.onended = end;
    audio.onerror = end;
    audio.play().catch(end);
  });
}

// ?mute in the URL skips speech (for automated tests and quiet previews).
const MUTE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('mute');

function synth(text) {
  if (MUTE) { onTalk(true); return new Promise((r) => setTimeout(() => { onTalk(false); r(); }, 30)); }
  const rate = store.settings.speechRate || 0.9;
  if (bridge.isNative) {
    bridge.speak(text, rate);
    onTalk(true);
    // Native TTS has no completion callback over the bridge; estimate duration.
    const ms = Math.min(6000, 450 + text.length * 70 / rate);
    return new Promise((r) => setTimeout(() => { onTalk(false); r(); }, ms));
  }
  if (!('speechSynthesis' in window)) return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = rate;
    u.pitch = 1.15;
    const voices = speechSynthesis.getVoices().filter((v) => v.lang === 'en-US');
    if (voices.length) u.voice = voices[0];
    u.onstart = () => onTalk(true);
    u.onend = u.onerror = () => { onTalk(false); resolve(); };
    speechSynthesis.speak(u);
    // Safety net: some engines never fire onend.
    setTimeout(() => { onTalk(false); resolve(); }, Math.min(8000, 800 + text.length * 90));
  });
}

/** Say a line. Resolves when finished (approximately, for TTS). */
export function say(text, key) {
  stop();
  const k = key || slug(text);
  if (clipIndex[k]) return playClip(clipIndex[k]);
  noteMissing(k, text);
  return synth(text);
}

// Lines spoken without a recorded clip. In a browser preview, run
// copy(voiceTodo()) in the console and add the result to tools/voice/lines.txt.
const missing = new Map();
function noteMissing(key, text) { if (!missing.has(key)) missing.set(key, text); }
if (typeof window !== 'undefined') window.voiceTodo = () => [...missing.values()].join('\n');

/** Say the sound a letter (or digraph) makes, e.g. "s" -> /s/. */
export function sound(grapheme) {
  const g = grapheme.toLowerCase();
  stop();
  const k = `sound-${g}`;
  if (clipIndex[k]) return playClip(clipIndex[k]);
  return synth(SOUND_FALLBACK[g] || g);
}

/** Say several parts in a row with small gaps (used for slow blending). */
export async function sequence(parts, gapMs = 250) {
  for (const p of parts) {
    if (typeof p === 'number') { await wait(p); continue; }
    if (p.sound) await sound(p.sound); else await say(p.text, p.key);
    await wait(gapMs);
  }
}

export function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }
