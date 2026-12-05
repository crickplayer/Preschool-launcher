// Think: patterns, sorting by a rule, and switching rules.
//   pattern - what comes next? (AB, AAB/ABB, ABC)
//   sort    - put each piece in the right basket by color
//   switch  - sort by color, then Pip changes the rule to shape (flexible thinking)

import { say, wait } from '../runtime/speech.js';
import { el, celebrate, praise, progressDots, choiceRound } from '../runtime/ui.js';
import { shuffle, pick } from '../runtime/engine.js';

const SKILL = 'think.patterns';

export default async function think(ctx) {
  const { content, engine } = ctx;
  const maxLevel = content.levels.length;
  const lvl = engine.pickLevel(SKILL);
  const def = content.levels[Math.min(lvl, maxLevel) - 1];

  if (def.type === 'pattern') {
    const n = 5;
    const dots = progressDots(n);
    ctx.screen.append(dots.el);
    for (let i = 0; i < n && ctx.alive(); i++) {
      const itemLvl = i === 0 ? lvl : engine.pickLevel(SKILL);
      const d = content.levels[Math.min(itemLvl, maxLevel) - 1];
      if (d.type !== 'pattern') { i--; continue; }
      const res = await patternItem(ctx, d, content);
      if (!res) return;
      const change = engine.record(SKILL, { firstTry: res.firstTry, level: itemLvl, maxLevel });
      dots.set(i + 1);
      if (change === 'up') { celebrate(ctx.screen, 30); await say('You are a pattern expert!'); break; }
    }
  } else {
    await sortRound(ctx, def, content, lvl, maxLevel);
  }
}

// ---------------------------------------------------------------- drawing

function shapeSvg(shape, color, size = '16vmin') {
  const fill = color;
  const body = {
    circle: `<circle cx="50" cy="50" r="40" fill="${fill}"/>`,
    square: `<rect x="12" y="12" width="76" height="76" rx="8" fill="${fill}"/>`,
    triangle: `<path d="M50 8 L92 88 L8 88 Z" fill="${fill}"/>`,
    star: `<path d="M50 6 L62 38 L96 38 L68 58 L79 92 L50 72 L21 92 L32 58 L4 38 L38 38 Z" fill="${fill}"/>`,
  }[shape];
  return el('span', { html: `<svg viewBox="0 0 100 100" style="width:${size};height:${size}">${body}</svg>`, style: { display: 'inline-grid' } });
}

/** A token is either an emoji or a {shape, color} pair. */
function render(token, size) {
  if (typeof token === 'string') return el('span', { style: { fontSize: size || '13vmin' } }, token);
  return shapeSvg(token.shape, token.hex, size);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------- patterns

function makeTokens(content, count) {
  if (Math.random() < 0.5) {
    const set = pick(content.emojiSets.filter((s) => s.length >= Math.min(count, 2)));
    const extra = ['⭐', '🎈', '🍪', '🐸'];
    return shuffle([...set, ...extra]).slice(0, count).map(String);
  }
  const colorNames = shuffle(Object.keys(content.colors));
  const shape = pick(content.shapes);
  // Vary color (same shape) so the rule is clear.
  return colorNames.slice(0, count).map((c) => ({ shape, color: c, hex: content.colors[c] }));
}

async function patternItem(ctx, def, content) {
  const unit = pick(def.units);                  // e.g. "AAB"
  const letters = [...new Set(unit.split(''))];
  const tokens = makeTokens(content, letters.length);
  const map = Object.fromEntries(letters.map((l, i) => [l, tokens[i]]));
  const length = unit.length * 2 + 1;           // show two repeats and a bit, ask the next
  const seq = Array.from({ length }, (_, i) => map[unit[i % unit.length]]);
  const answer = seq[seq.length - 1];
  const shown = seq.slice(0, -1);

  const row = el('div', { class: 'prompt-row', style: { gap: '1.5vmin' } },
    ...shown.map((t) => el('div', { style: { background: 'white', borderRadius: '2vmin', padding: '1vmin' } }, render(t, '11vmin'))),
    el('div', { style: { width: '14vmin', height: '14vmin', border: '0.8vmin dashed #999', borderRadius: '2vmin', display: 'grid', placeItems: 'center', fontSize: '8vmin', color: '#999' } }, '?'));
  const choicesRow = el('div', { class: 'prompt-row' });
  ctx.stage.replaceChildren(row, choicesRow);

  const prompt = () => say('What comes next?');
  ctx.setRepeat(prompt);
  await prompt();

  const pool = [...tokens];
  if (pool.length < 3) {
    const extra = makeTokens(content, 3).find((t) => !pool.some((p) => same(p, t)));
    if (extra) pool.push(extra);
  }
  const res = await choiceRound({
    container: choicesRow,
    choices: shuffle(pool.slice(0, 3)),
    render: (b, t) => b.replaceChildren(render(t, '13vmin')),
    isRight: (t) => same(t, answer),
    onWrong: async (_t, wrongs) => {
      if (wrongs === 1) await say('Say the pattern with me.');
      // Point at each item in turn.
      const cells = [...row.children].slice(0, -1);
      for (const c of cells) { if (!ctx.alive()) return; c.style.transform = 'translateY(-1.5vmin)'; await wait(380); c.style.transform = ''; }
    },
  });
  if (!ctx.alive()) return null;
  row.lastChild.replaceChildren(render(answer, '11vmin'));
  row.lastChild.style.border = '0.8vmin solid var(--good)';
  await praise();
  return res;
}

// ---------------------------------------------------------------- sorting

async function sortRound(ctx, def, content, lvl, maxLevel) {
  const total = def.switchAfter ? def.switchAfter * 2 : 6;
  const dots = progressDots(total);
  ctx.screen.append(dots.el);
  const colors = shuffle(Object.keys(content.colors)).slice(0, 2);
  const shapes = shuffle(content.shapes).slice(0, 2);
  let rule = def.rules[0];

  for (let i = 0; i < total && ctx.alive(); i++) {
    if (def.switchAfter && i === def.switchAfter) {
      rule = def.rules[1];
      await say('Now Pip changes the rule! Sort by shape, not color.');
    }
    const piece = { shape: pick(shapes), color: pick(colors) };
    piece.hex = content.colors[piece.color];
    const baskets = rule === 'color'
      ? colors.map((c) => ({ key: c, label: () => el('div', { style: { width: '14vmin', height: '6vmin', borderRadius: '3vmin', background: content.colors[c] } }) }))
      : shapes.map((s) => ({ key: s, label: () => shapeSvg(s, '#bbb', '10vmin') }));
    const right = rule === 'color' ? piece.color : piece.shape;

    const pieceView = el('div', { style: { background: 'white', borderRadius: '3vmin', padding: '2vmin' } }, render(piece, '18vmin'));
    const row = el('div', { class: 'prompt-row', style: { gap: '8vmin' } });
    ctx.stage.replaceChildren(pieceView, row);
    const prompt = () => say(rule === 'color' ? 'Which basket? Sort by color.' : 'Which basket? Sort by shape.');
    ctx.setRepeat(prompt);
    await prompt();
    const res = await choiceRound({
      container: row,
      choices: baskets,
      render: (b, bk) => { b.style.flexDirection = 'column'; b.style.display = 'flex'; b.style.alignItems = 'center'; b.style.justifyContent = 'center'; b.style.gap = '1vmin'; b.style.width = '30vmin'; b.style.height = '26vmin'; b.replaceChildren(bk.label(), el('span', { style: { fontSize: '10vmin' } }, '\u{1F9FA}')); },
      isRight: (bk) => bk.key === right,
      onWrong: async () => { await say(rule === 'color' ? `Look at the color. It is ${piece.color}.` : `Look at the shape. It is a ${piece.shape}.`); },
    });
    if (!ctx.alive()) return;
    engine_record(ctx, res, lvl, maxLevel);
    dots.set(i + 1);
    await say(rule === 'color' ? `Yes, ${piece.color}!` : `Yes, a ${piece.shape}!`);
  }
  if (ctx.alive()) { celebrate(ctx.screen); await praise(); }
}

function engine_record(ctx, res, lvl, maxLevel) {
  const change = ctx.engine.record(SKILL, { firstTry: res.firstTry, level: lvl, maxLevel });
  if (change === 'up') celebrate(ctx.screen, 30);
}
