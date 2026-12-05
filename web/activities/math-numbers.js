// Math: number sense games, one item type per level (see content/en-US/math.json).
//   count     - tap each object while Pip counts, then pick how many
//   subitize  - a dot pattern flashes; how many did you see?
//   tenframe  - a ten-frame flashes; how many?
//   compare   - which group has more?
//   bond      - the bus has 5 (or 10) seats; how many more fill it?
//   add       - some and some more; how many altogether?
// Hints before answers: a wrong pick shows the objects again and Pip counts them.

import { say, wait } from '../runtime/speech.js';
import { el, celebrate, praise, progressDots, choiceRound } from '../runtime/ui.js';
import { shuffle, pick } from '../runtime/engine.js';

const SKILL = 'math.numbers';
const ITEMS = 6;
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export default async function mathNumbers(ctx) {
  const { content, engine } = ctx;
  const dots = progressDots(ITEMS);
  ctx.screen.append(dots.el);
  const maxLevel = content.levels.length;

  for (let i = 0; i < ITEMS && ctx.alive(); i++) {
    const lvl = engine.pickLevel(SKILL);
    const def = content.levels[Math.min(lvl, maxLevel) - 1];
    const icon = pick(content.items);
    const run = { count, subitize, tenframe, compare, bond, add }[def.type];
    const res = await run(ctx, def, icon);
    if (!res) return;
    const change = engine.record(SKILL, { firstTry: res.firstTry, level: lvl, maxLevel });
    dots.set(i + 1);
    if (change === 'up') { celebrate(ctx.screen, 30); await say('You are getting so good at numbers!'); }
  }
}

function rand(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }

/** Three numeral choices including the answer, close together. */
function numberChoices(answer, lo = 0, hi = 12) {
  const set = new Set([answer]);
  const near = shuffle([answer - 1, answer + 1, answer - 2, answer + 2].filter((n) => n >= lo && n <= hi && n !== answer));
  for (const n of near) { if (set.size >= 3) break; set.add(n); }
  while (set.size < 3) set.add(rand(lo, hi));
  return shuffle([...set]);
}

function group(icon, n, { size = 10 } = {}) {
  const g = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '1.5vmin', justifyContent: 'center', maxWidth: '70vmin', fontSize: `${size}vmin` } });
  for (let i = 0; i < n; i++) g.append(el('span', {}, icon));
  return g;
}

/** Ten-frame of `filled` counters (2 rows x 5). */
function tenFrame(filled, total = 10, icon = '\u{1F534}') {
  const cols = total === 5 ? 5 : 5;
  const rows = total === 5 ? 1 : 2;
  const grid = el('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${cols}, 12vmin)`, gridTemplateRows: `repeat(${rows}, 12vmin)`, gap: '0', border: '0.8vmin solid var(--ink)', borderRadius: '1.5vmin', background: 'white' } });
  for (let i = 0; i < cols * rows; i++) {
    grid.append(el('div', { style: { border: '0.3vmin solid #bbb', display: 'grid', placeItems: 'center', fontSize: '8vmin' } }, i < filled ? icon : ''));
  }
  return grid;
}

/** Dice-like dot pattern for 1-5 (easy to see at a glance). */
function dotPattern(n) {
  const spots = {
    1: [[50, 50]], 2: [[30, 30], [70, 70]], 3: [[25, 25], [50, 50], [75, 75]],
    4: [[30, 30], [70, 30], [30, 70], [70, 70]], 5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  }[n];
  return el('div', {
    html: `<svg viewBox="0 0 100 100" width="40vmin" height="40vmin" style="width:40vmin;height:40vmin"><rect x="4" y="4" width="92" height="92" rx="14" fill="white" stroke="#2b2a33" stroke-width="3"/>${spots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#ff6f61"/>`).join('')}</svg>`,
  });
}

async function askNumber(ctx, answer, { reshow, hi = 12 } = {}) {
  const row = el('div', { class: 'prompt-row' });
  ctx.stage.append(row);
  return choiceRound({
    container: row,
    choices: numberChoices(answer, 0, hi),
    render: (b, n) => { b.textContent = n; b.classList.add('big-num'); },
    isRight: (n) => n === answer,
    onWrong: async (_n, wrongs) => {
      if (reshow) await reshow(wrongs);
      else await say('Let’s count together.');
    },
  });
}

async function countAloud(n) {
  for (let i = 1; i <= n; i++) { await say(NUMBER_WORDS[i] || String(i)); await wait(80); }
}

// ---------------------------------------------------------------- level types

async function count(ctx, def, icon) {
  const n = rand(def.min, def.max);
  const objs = Array.from({ length: n }, () => el('button', { class: 'choice', style: { minWidth: '13vmin', width: '13vmin', height: '13vmin', fontSize: '9vmin' } }, icon));
  const field = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '2vmin', justifyContent: 'center', maxWidth: '80vmin' } }, ...objs);
  ctx.stage.replaceChildren(field);
  const prompt = () => say('Tap each one to count it.');
  ctx.setRepeat(prompt);
  await prompt();
  let counted = 0;
  await new Promise((resolve) => {
    objs.forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.done) return;
      b.dataset.done = '1';
      counted += 1;
      b.style.background = '#d9f7e3';
      b.append(el('sup', { style: { fontSize: '4vmin' } }, counted));
      say(NUMBER_WORDS[counted] || String(counted));
      if (counted === n) resolve();
    }));
    ctx.signal.addEventListener('abort', resolve);
  });
  if (!ctx.alive()) return null;
  await wait(600);
  await say('How many are there?');
  const res = await askNumber(ctx, n, { reshow: async () => { await say('The last number you said tells how many.'); } });
  if (!ctx.alive()) return null;
  await say(`${NUMBER_WORDS[n]}!`);
  await praise();
  return res;
}

async function flashThen(ctx, makeVisual, answer, flashMs, question) {
  const holder = el('div', { style: { minHeight: '42vmin', display: 'grid', placeItems: 'center' } });
  ctx.stage.replaceChildren(holder);
  const show = async (ms) => {
    holder.replaceChildren(makeVisual());
    await wait(ms);
    holder.replaceChildren(el('div', { style: { fontSize: '20vmin', opacity: 0.25 } }, '?'));
  };
  const prompt = async () => { await say('Look quickly!'); await show(flashMs); await say(question); };
  ctx.setRepeat(prompt);
  await prompt();
  const res = await askNumber(ctx, answer, {
    reshow: async (wrongs) => {
      if (wrongs === 1) { await say('Look again.'); await show(flashMs + 800); }
      else { holder.replaceChildren(makeVisual()); await countAloud(answer); }
    },
  });
  if (!ctx.alive()) return null;
  holder.replaceChildren(makeVisual());
  await say(`${NUMBER_WORDS[answer]}!`);
  await praise();
  return res;
}

function subitize(ctx, def) {
  const n = rand(def.min, def.max);
  return flashThen(ctx, () => dotPattern(n), n, def.flashMs, 'How many dots did you see?');
}

function tenframe(ctx, def) {
  const n = rand(def.min, def.max);
  return flashThen(ctx, () => tenFrame(n), n, def.flashMs, 'How many in the frame?');
}

async function compare(ctx, def, icon) {
  let a = rand(def.min, def.max), b = rand(def.min, def.max);
  while (a === b) b = rand(def.min, def.max);
  const other = pick(['\u{1F34C}', '\u{1F41D}', '\u{1F388}', '\u{1F36A}']);
  const groups = [
    { n: a, node: group(icon, a, { size: 7 }) },
    { n: b, node: group(other, b, { size: 7 }) },
  ];
  const row = el('div', { class: 'prompt-row', style: { gap: '6vmin' } });
  ctx.stage.replaceChildren(row);
  const prompt = () => say('Which side has more? Tap it.');
  ctx.setRepeat(prompt);
  await prompt();
  const winner = a > b ? 0 : 1;
  const res = await choiceRound({
    container: row,
    choices: [0, 1],
    render: (btn, i) => { btn.replaceChildren(groups[i].node); btn.style.padding = '3vmin'; btn.style.height = 'auto'; btn.style.minHeight = '40vmin'; btn.style.maxWidth = '42vmin'; },
    isRight: (i) => i === winner,
    onWrong: async () => { await say(`This side has ${NUMBER_WORDS[groups[1 - winner].n]}.`); await say(`That side has ${NUMBER_WORDS[groups[winner].n]}.`); },
  });
  if (!ctx.alive()) return null;
  await say(`Yes! ${NUMBER_WORDS[Math.max(a, b)]} is more than ${NUMBER_WORDS[Math.min(a, b)]}.`);
  return res;
}

async function bond(ctx, def) {
  const whole = def.whole;
  const have = rand(1, whole - 1);
  const missing = whole - have;
  ctx.stage.replaceChildren(
    el('div', { style: { fontSize: '12vmin' } }, '\u{1F68C}'),
    tenFrame(have, whole, '\u{1F9D2}'),
  );
  const prompt = () => say(`The bus has ${NUMBER_WORDS[whole]} seats. How many more children can get on?`);
  ctx.setRepeat(prompt);
  await prompt();
  const res = await askNumber(ctx, missing, {
    hi: whole,
    reshow: async (wrongs) => {
      if (wrongs === 1) await say('Count the empty seats.');
      else { await say('Let’s count the empty seats together.'); await countAloud(missing); }
    },
  });
  if (!ctx.alive()) return null;
  ctx.stage.replaceChildren(el('div', { style: { fontSize: '12vmin' } }, '\u{1F68C}'), tenFrame(whole, whole, '\u{1F9D2}'));
  await say(`${NUMBER_WORDS[have]} and ${NUMBER_WORDS[missing]} make ${NUMBER_WORDS[whole]}!`);
  await praise();
  return res;
}

async function add(ctx, def, icon) {
  const a = rand(1, def.max - 1);
  const b = rand(1, Math.max(1, def.max - a));
  ctx.stage.replaceChildren(el('div', { class: 'prompt-row', style: { gap: '4vmin', fontSize: '10vmin' } },
    group(icon, a, { size: 8 }), el('span', {}, '+'), group(icon, b, { size: 8 })));
  const prompt = () => say(`${NUMBER_WORDS[a]}, and ${NUMBER_WORDS[b]} more. How many altogether?`);
  ctx.setRepeat(prompt);
  await prompt();
  const res = await askNumber(ctx, a + b, {
    reshow: async (wrongs) => {
      if (wrongs === 1) await say(`Start at ${NUMBER_WORDS[a]} and count on.`);
      else { await countAloud(a + b); }
    },
  });
  if (!ctx.alive()) return null;
  await say(`${NUMBER_WORDS[a]} and ${NUMBER_WORDS[b]} make ${NUMBER_WORDS[a + b]}!`);
  await praise();
  return res;
}
