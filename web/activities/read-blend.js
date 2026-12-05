// Read: big-and-little letter matching, then blending written words.
//
// Round: 3 letter-matching items (skill read.case), then 6 words (read.blend).
// For a word, the child taps each letter tile to hear its sound, blends them,
// and picks the matching picture. Hints come before answers: after one wrong
// pick Pip says the sounds again slowly; after two, Pip blends the word.
// Level 7 switches to short sentences with tricky words.

import { say, sound, sequence, wait } from '../runtime/speech.js';
import { el, celebrate, praise, progressDots, choiceRound } from '../runtime/ui.js';
import { shuffle, pick } from '../runtime/engine.js';

const CASE = 'read.case';
const BLEND = 'read.blend';

export default async function readBlend(ctx) {
  const { stage, content, engine } = ctx;
  const CASE_ITEMS = 3, WORD_ITEMS = 6;
  const dots = progressDots(CASE_ITEMS + WORD_ITEMS);
  ctx.screen.append(dots.el);
  let done = 0;

  // ---- big and little letters
  const caseLevel = engine.level(CASE);
  for (let i = 0; i < CASE_ITEMS && ctx.alive(); i++) {
    const lvl = engine.pickLevel(CASE);
    const pool = content.caseLevels[Math.min(lvl, content.caseLevels.length) - 1];
    const letter = pick(pool);
    const res = await caseItem(ctx, content, letter, pool);
    if (!res) return;
    engine.record(CASE, { firstTry: res.firstTry, level: lvl, maxLevel: content.caseLevels.length });
    dots.set(++done);
  }
  if (!ctx.alive()) return;

  // ---- words or sentences
  const level = engine.level(BLEND);
  const maxLevel = content.levels.length;
  for (let i = 0; i < WORD_ITEMS && ctx.alive(); i++) {
    const lvl = engine.pickLevel(BLEND);
    const def = content.levels[Math.min(lvl, maxLevel) - 1];
    const res = def.sentences ? await sentenceItem(ctx, def) : await wordItem(ctx, content, lvl);
    if (!res) return;
    const change = engine.record(BLEND, { firstTry: res.firstTry, level: lvl, maxLevel });
    dots.set(++done);
    if (change === 'up') {
      celebrate(ctx.screen, 30);
      const next = content.levels[Math.min(engine.level(BLEND), maxLevel) - 1];
      if (next.newLetters.length) await say(`Wow! You are ready for new letters: ${next.newLetters.join(', ')}.`);
    }
  }
  void caseLevel; void level;
}

// ---------------------------------------------------------------- big and little

async function caseItem(ctx, content, letter, pool) {
  const { stage } = ctx;
  const look = content.lookAlikes[letter] || [];
  const distractors = shuffle([...new Set([...look, ...shuffle(pool)])].filter((l) => l !== letter)).slice(0, 2);
  const choices = shuffle([letter, ...distractors]);

  const big = el('div', { class: 'tile', style: { width: '26vmin', height: '30vmin', fontSize: '22vmin' } }, letter.toUpperCase());
  const row = el('div', { class: 'prompt-row' });
  stage.replaceChildren(big, row);

  const prompt = async () => {
    await say(`This is big ${letter.toUpperCase()}. It says`);
    await sound(letter);
    await say('Find little ' + letter + '.');
  };
  ctx.setRepeat(prompt);
  const promptDone = prompt();

  const res = await choiceRound({
    container: row,
    choices,
    render: (b, c) => { b.textContent = c; b.classList.add('big-num'); b.style.fontFamily = 'var(--font)'; },
    isRight: (c) => c === letter,
    onWrong: async (c) => { await say(`That one says`); await sound(c); },
  });
  if (!ctx.alive()) return null;
  await promptDone.catch(() => {});
  await say(`Yes! Big ${letter.toUpperCase()}, little ${letter}. They both say`);
  await sound(letter);
  await wait(300);
  return res;
}

// ---------------------------------------------------------------- words

function wordsUpTo(content, lvl) {
  const out = [];
  content.levels.slice(0, lvl).forEach((l, i) => (l.words || []).forEach((w) => out.push({ word: w[0], pic: w[1], lvl: i + 1 })));
  return out;
}

async function wordItem(ctx, content, lvl) {
  const { stage } = ctx;
  const pool = wordsUpTo(content, lvl);
  // Favor words from the current level.
  const fresh = pool.filter((w) => w.lvl === lvl);
  const target = fresh.length && Math.random() < 0.7 ? pick(fresh) : pick(pool);
  const others = shuffle(pool.filter((w) => w.word !== target.word && w.pic !== target.pic)).slice(0, 2);
  const choices = shuffle([target, ...others]);
  const letters = target.word.split('');

  const tiles = letters.map((l) => el('button', { class: 'tile', 'aria-label': `letter ${l}` }, l));
  const tileRow = el('div', { class: 'prompt-row' }, ...tiles);
  const blendBtn = el('button', { class: 'speak-btn', 'aria-label': 'Blend' }, '\u{1F50A}');
  const picRow = el('div', { class: 'prompt-row', style: { opacity: '0.35', pointerEvents: 'none' } });
  stage.replaceChildren(tileRow, blendBtn, picRow);

  const tapped = new Set();
  const lightAndSay = async (i) => {
    tiles.forEach((t, k) => t.classList.toggle('lit', k === i));
    await sound(letters[i]);
    tiles[i].classList.remove('lit');
  };
  tiles.forEach((t, i) => t.addEventListener('click', async () => {
    await lightAndSay(i);
    tapped.add(i);
    if (tapped.size === letters.length) unlock();
  }));

  const slowBlend = async () => {
    for (let i = 0; i < letters.length; i++) { if (!ctx.alive()) return; await lightAndSay(i); await wait(120); }
  };
  blendBtn.addEventListener('click', slowBlend);

  let unlocked = false;
  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    picRow.style.opacity = '1';
    picRow.style.pointerEvents = 'auto';
    say('Blend the sounds. Which picture is it?');
  };

  const prompt = () => say('Tap each letter to hear its sound.');
  ctx.setRepeat(async () => { await prompt(); if (unlocked) await slowBlend(); });
  await prompt();

  const res = await choiceRound({
    container: picRow,
    choices,
    render: (b, c) => { b.textContent = c.pic; },
    isRight: (c) => c.word === target.word,
    onWrong: async (c, wrongs) => {
      if (wrongs === 1) { await say('Listen again.'); await slowBlend(); }
      else { await slowBlend(); await say(target.word); }
    },
  });
  if (!ctx.alive()) return null;
  celebrate(ctx.screen, 10);
  await sequence([{ text: target.word }, 150]);
  await praise();
  return res;
}

// ---------------------------------------------------------------- sentences

async function sentenceItem(ctx, def) {
  const { stage } = ctx;
  const [text, pic] = pick(def.sentences);
  const others = shuffle(def.sentences.filter((s) => s[0] !== text)).slice(0, 2);
  const choices = shuffle([[text, pic], ...others]);
  const words = text.split(' ');

  const wordBtns = words.map((w) => el('button', {
    class: 'tile',
    style: { width: 'auto', padding: '0 3vmin', fontSize: '10vmin', height: '16vmin', background: def.tricky.includes(w) ? '#fff3c4' : 'white' },
    onclick: () => say(w),
  }, w));
  const row = el('div', { class: 'prompt-row' }, ...wordBtns);
  const picRow = el('div', { class: 'prompt-row' });
  stage.replaceChildren(row, picRow);

  const prompt = () => say('Read the words. Tap a word if you need help. Which picture matches?');
  ctx.setRepeat(async () => { await prompt(); });
  await prompt();

  const res = await choiceRound({
    container: picRow,
    choices,
    render: (b, c) => { b.textContent = c[1]; b.style.fontSize = '10vmin'; },
    isRight: (c) => c[0] === text,
    onWrong: async (_c, wrongs) => { if (wrongs >= 2) await say(text); else await say('Read it again.'); },
  });
  if (!ctx.alive()) return null;
  await say(text);
  await praise();
  return res;
}
