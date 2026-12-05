#!/usr/bin/env node
// Checks content before a pack is built. Run: node tools/validate.mjs
//  - every reading word uses only letters taught up to its level
//  - every Write item has a glyph, every glyph stroke is well formed
//  - every Build model uses known pieces and fits the board without overlaps
//  - level counts match the parent skill map (web/runtime/skills.js)
//  - every file referenced by index.html exists

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson, WEB, existsSync } from './lib/common.mjs';

const errors = [];
const err = (m) => errors.push(m);
const lang = 'en-US';
const C = (f) => readJson(join(WEB, 'content', lang, f));

const { SKILLS } = await import(pathToFileURL(join(WEB, 'runtime', 'skills.js')).href);

// ---- read
const read = C('read.json');
const taught = new Set();
read.levels.forEach((lvl, i) => {
  lvl.newLetters.forEach((l) => taught.add(l));
  for (const [word, pic] of lvl.words || []) {
    for (const ch of word) if (!taught.has(ch)) err(`read level ${i + 1}: "${word}" uses "${ch}" before it is taught`);
    if (!pic) err(`read level ${i + 1}: "${word}" has no picture`);
  }
  for (const [sentence] of lvl.sentences || []) {
    for (const w of sentence.split(' ')) {
      if ((lvl.tricky || []).includes(w) || w === 'a') continue;
      for (const ch of w.toLowerCase()) if (!taught.has(ch)) err(`read level ${i + 1}: sentence word "${w}" uses untaught "${ch}"`);
    }
  }
});
const pics = read.levels.flatMap((l) => (l.words || []).map((w) => w[1]));
const dupPics = pics.filter((p, i) => pics.indexOf(p) !== i);
if (dupPics.length) console.warn(`note: pictures used by more than one word: ${[...new Set(dupPics)].join(' ')} (they are never offered together)`);
if (read.levels.length !== SKILLS['read.blend'].levels.length) err(`read.json has ${read.levels.length} levels, skills.js lists ${SKILLS['read.blend'].levels.length}`);
if (read.caseLevels.length !== SKILLS['read.case'].levels.length) err('read.json caseLevels count does not match skills.js read.case');

// ---- write
const write = C('write.json');
for (const [i, lvl] of write.levels.entries()) {
  if (lvl.items === 'name') continue;
  for (const k of lvl.items) if (!write.glyphs[k]) err(`write level ${i + 1}: no glyph for "${k}"`);
}
for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!write.glyphs[ch]) err(`write: capital ${ch} missing (needed for name tracing)`);
for (const [k, g] of Object.entries(write.glyphs)) {
  if (!g.say || !g.cue) err(`write glyph ${k}: needs "say" and "cue"`);
  for (const s of g.strokes) for (const part of s) {
    const ok = (Array.isArray(part) && part.length === 2) || (part.arc && part.arc.length === 5);
    if (!ok) err(`write glyph ${k}: bad stroke part ${JSON.stringify(part)}`);
  }
}
if (write.levels.length !== SKILLS['write.trace'].levels.length) err('write.json level count does not match skills.js');

// ---- build
const build = C('build.json');
const cells = ([t, x, y, r]) => t === 'sq' || t === 'tri' ? [[x, y]] : Array.from({ length: t === 'bar2' ? 2 : 3 }, (_, i) => (r % 2 ? [x, y + i] : [x + i, y]));
for (const [name, m] of Object.entries(build.models)) {
  const seen = new Set();
  let w = 0, h = 0;
  for (const p of m.pieces) {
    if (!build.tray.includes(p[0])) err(`build model ${name}: unknown piece ${p[0]}`);
    for (const [x, y] of cells(p)) {
      const k = `${x},${y}`;
      if (seen.has(k)) err(`build model ${name}: pieces overlap at ${k}`);
      seen.add(k); w = Math.max(w, x + 1); h = Math.max(h, y + 1);
      if (x < 0 || y < 0) err(`build model ${name}: negative position`);
    }
  }
  if (w > build.board.cols || h > build.board.rows) err(`build model ${name}: ${w}x${h} does not fit the ${build.board.cols}x${build.board.rows} board`);
}
for (const lvl of build.levels) for (const m of lvl.models) if (!build.models[m]) err(`build level "${lvl.name}": unknown model ${m}`);
if (build.levels.length !== SKILLS['build.copy'].levels.length) err('build.json level count does not match skills.js');

// ---- math / think
const math = C('math.json');
if (math.levels.length !== SKILLS['math.numbers'].levels.length) err('math.json level count does not match skills.js');
const think = C('think.json');
if (think.levels.length !== SKILLS['think.patterns'].levels.length) err('think.json level count does not match skills.js');

// ---- audio index
const audio = C('audio/index.json');
for (const [k, f] of Object.entries(audio)) if (!existsSync(join(WEB, 'content', lang, 'audio', f))) err(`audio: clip "${k}" points to missing file ${f}`);

// ---- activities referenced by the app
for (const f of ['read-blend', 'write-trace', 'math-numbers', 'think-patterns', 'build-board', 'create-draw']) {
  if (!existsSync(join(WEB, 'activities', `${f}.js`))) err(`missing activity ${f}.js`);
}

if (errors.length) {
  console.error(`Content check failed (${errors.length}):\n - ${errors.join('\n - ')}`);
  process.exit(1);
}
console.log('Content check passed.');
