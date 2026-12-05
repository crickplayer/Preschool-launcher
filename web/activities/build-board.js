// Build: a grid build board with snapping pieces and no physics.
//
// Modes (by level, see content/en-US/build.json):
//   outline - rebuild a model over an outline that shows every piece
//   fill    - fill a silhouette; any combination of pieces that covers it works
//   picture - copy a small picture shown on the side, anywhere on the board
// Drag a piece from the tray onto the board; it snaps to the grid. Tap a placed
// piece to turn it. Drag it back to the tray to remove it. When the build
// matches, stickers appear, the model plays a short animation, and Pip asks a
// counting question.

import { say, wait } from '../runtime/speech.js';
import { el, celebrate, praise, choiceRound } from '../runtime/ui.js';
import { shuffle, pick } from '../runtime/engine.js';

const SKILL = 'build.copy';
const COLORS = { sq: '#ff8a5b', bar2: '#4cb3ff', bar3: '#5cc97b', tri: '#b07cff' };
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** Cells a piece covers, with what fills each cell ('full' or 'tri<rot>'). */
function cellsOf([type, x, y, rot]) {
  if (type === 'sq') return [[x, y, 'full']];
  if (type === 'tri') return [[x, y, `tri${rot % 4}`]];
  const len = type === 'bar2' ? 2 : 3;
  return Array.from({ length: len }, (_, i) => (rot % 2 ? [x, y + i, 'full'] : [x + i, y, 'full']));
}

function coverage(pieces) {
  const map = new Map();
  for (const p of pieces) for (const [x, y, f] of cellsOf(p)) {
    const k = `${x},${y}`;
    if (map.has(k)) return null;          // overlap
    map.set(k, f);
  }
  return map;
}

function normalized(map) {
  let minX = Infinity, minY = Infinity;
  for (const k of map.keys()) { const [x, y] = k.split(',').map(Number); minX = Math.min(minX, x); minY = Math.min(minY, y); }
  return [...map].map(([k, f]) => { const [x, y] = k.split(',').map(Number); return `${x - minX},${y - minY}:${f}`; }).sort().join('|');
}

function bounds(pieces) {
  let w = 0, h = 0;
  for (const p of pieces) for (const [x, y] of cellsOf(p)) { w = Math.max(w, x + 1); h = Math.max(h, y + 1); }
  return { w, h };
}

/** SVG for one piece at cell size c. Triangle clip by rot. */
function pieceSvg(type, rot, c, { color, outline = false, ghost = false } = {}) {
  const len = type === 'bar2' ? 2 : type === 'bar3' ? 3 : 1;
  const vertical = (type === 'bar2' || type === 'bar3') && rot % 2 === 1;
  const w = (vertical ? 1 : len) * c, h = (vertical ? len : 1) * c;
  const fill = ghost ? 'none' : (color || COLORS[type]);
  const stroke = outline ? '#8a8799' : 'rgba(0,0,0,0.25)';
  const dash = outline ? 'stroke-dasharray="6 5"' : '';
  const inset = 2;
  let shape;
  if (type === 'tri') {
    const pts = {
      0: [[inset, inset], [inset, c - inset], [c - inset, c - inset]],
      1: [[c - inset, inset], [inset, c - inset], [c - inset, c - inset]],
      2: [[inset, inset], [c - inset, inset], [c - inset, c - inset]],
      3: [[inset, inset], [c - inset, inset], [inset, c - inset]],
    }[rot % 4];
    shape = `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="3" ${dash} stroke-linejoin="round"/>`;
  } else {
    shape = `<rect x="${inset}" y="${inset}" width="${w - 2 * inset}" height="${h - 2 * inset}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="3" ${dash}/>`;
  }
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;overflow:visible">${shape}</svg>`;
}

export default async function build(ctx) {
  const { content, engine } = ctx;
  const maxLevel = content.levels.length;
  const ROUNDS = 3;
  let last = '';
  for (let r = 0; r < ROUNDS && ctx.alive(); r++) {
    const lvl = engine.pickLevel(SKILL);
    const def = content.levels[Math.min(lvl, maxLevel) - 1];
    let name = pick(def.models);
    if (name === last && def.models.length > 1) name = pick(def.models.filter((m) => m !== last));
    last = name;
    const res = await buildOne(ctx, content, def.mode, name);
    if (!res) return;
    const change = engine.record(SKILL, { firstTry: res.firstTry, level: lvl, maxLevel });
    if (change === 'up') { celebrate(ctx.screen, 30); await say('You are a great builder! Next time, bigger builds.'); }
  }
}

async function buildOne(ctx, content, mode, name) {
  const model = content.models[name];
  const { cols, rows } = content.board;
  const c = Math.floor(Math.min((window.innerHeight * 0.74) / rows, (window.innerWidth * 0.62) / cols));
  const target = model.pieces;
  const tb = bounds(target);
  const ox = Math.floor((cols - tb.w) / 2), oy = Math.max(0, Math.floor((rows - tb.h) / 2));
  const placed = [];
  let moves = 0;

  // ---- layout
  const board = el('div', { style: { position: 'relative', width: `${cols * c}px`, height: `${rows * c}px`, background: 'white', borderRadius: '2vmin', boxShadow: '0 0.8vmin 0 rgba(0,0,0,0.1)', backgroundImage: `linear-gradient(#eef 1px, transparent 1px), linear-gradient(90deg, #eef 1px, transparent 1px)`, backgroundSize: `${c}px ${c}px` } });
  const layerTarget = el('div', { style: { position: 'absolute', inset: 0, pointerEvents: 'none' } });
  const layerPieces = el('div', { style: { position: 'absolute', inset: 0 } });
  const layerStickers = el('div', { style: { position: 'absolute', inset: 0, pointerEvents: 'none' } });
  board.append(layerTarget, layerPieces, layerStickers);

  if (mode === 'outline') {
    for (const [type, x, y, rot] of target) {
      layerTarget.append(el('div', { style: { position: 'absolute', left: `${(ox + x) * c}px`, top: `${(oy + y) * c}px`, opacity: 0.9 }, html: pieceSvg(type, rot, c, { outline: true, ghost: true }) }));
    }
  } else if (mode === 'fill') {
    // Silhouette: shade covered cells (triangles as triangles) without piece borders.
    for (const [x, y, f] of target.flatMap(cellsOf)) {
      const html = f === 'full'
        ? `<svg width="${c}" height="${c}"><rect width="${c}" height="${c}" fill="#e3def7"/></svg>`
        : pieceSvg('tri', Number(f.slice(3)), c, { color: '#e3def7' }).replace('rgba(0,0,0,0.25)', 'none');
      layerTarget.append(el('div', { style: { position: 'absolute', left: `${(ox + x) * c}px`, top: `${(oy + y) * c}px` }, html }));
    }
  }

  const side = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '2vmin', alignItems: 'center' } });
  if (mode === 'picture') {
    const s = Math.floor(c * 0.45);
    const pic = el('div', { style: { position: 'relative', width: `${tb.w * s}px`, height: `${tb.h * s}px`, background: 'white', borderRadius: '1.5vmin', padding: '1vmin', boxSizing: 'content-box' } });
    for (const [type, x, y, rot] of target) pic.append(el('div', { style: { position: 'absolute', left: `${x * s + 8}px`, top: `${y * s + 8}px` }, html: pieceSvg(type, rot, s) }));
    side.append(pic);
  }
  const tray = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '1.5vmin', alignItems: 'center', background: 'rgba(255,255,255,0.6)', borderRadius: '2vmin', padding: '1.5vmin' } });
  const trayScale = 0.7;
  for (const type of content.tray) {
    const t = el('div', { style: { cursor: 'grab', touchAction: 'none' }, html: pieceSvg(type, 0, Math.floor(c * trayScale)), 'data-type': type });
    t.addEventListener('pointerdown', (e) => startDrag(e, { type, rot: 0 }, null));
    tray.append(t);
  }
  side.append(tray);
  ctx.stage.replaceChildren(el('div', { style: { display: 'flex', gap: '3vmin', alignItems: 'center' } }, board, side));

  const prompt = () => say(mode === 'outline' ? `Let’s build ${model.say}. Drag the blocks onto the shapes.`
    : mode === 'fill' ? `Fill the shape to make ${model.say}.`
      : `Can you build ${model.say} like the picture?`);
  ctx.setRepeat(async () => { await prompt(); await say('Tap a block to turn it.'); });
  await prompt();

  // ---- rendering placed pieces
  function renderPlaced() {
    layerPieces.replaceChildren();
    placed.forEach((p, idx) => {
      const [type, x, y, rot] = p;
      const node = el('div', { style: { position: 'absolute', left: `${x * c}px`, top: `${y * c}px`, touchAction: 'none' }, html: pieceSvg(type, rot, c) });
      node.addEventListener('pointerdown', (e) => startDrag(e, { type, rot }, idx));
      layerPieces.append(node);
    });
  }

  // ---- drag and drop
  let dragging = null;
  function startDrag(e, piece, fromIdx) {
    if (dragging) return;
    e.preventDefault();
    const ghost = el('div', { style: { position: 'fixed', left: 0, top: 0, pointerEvents: 'none', zIndex: 30, opacity: 0.85 }, html: pieceSvg(piece.type, piece.rot, c) });
    document.body.append(ghost);
    const grab = fromIdx === null ? { x: c / 2, y: c / 2 } : (() => {
      const r = e.currentTarget.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    })();
    const startX = e.clientX, startY = e.clientY;
    dragging = { piece, fromIdx, ghost, grab, moved: false, pointerId: e.pointerId };
    if (fromIdx !== null) layerPieces.children[fromIdx].style.opacity = '0.3';
    const move = (ev) => {
      if (ev.pointerId !== dragging.pointerId) return;
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) dragging.moved = true;
      ghost.style.transform = `translate(${ev.clientX - grab.x}px, ${ev.clientY - grab.y}px)`;
    };
    const up = (ev) => {
      if (ev.pointerId !== dragging.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      ghost.remove();
      const d = dragging; dragging = null;
      if (d.fromIdx !== null && !d.moved) { rotate(d.fromIdx); return; }
      const r = board.getBoundingClientRect();
      const gx = Math.round((ev.clientX - d.grab.x - r.left) / c);
      const gy = Math.round((ev.clientY - d.grab.y - r.top) / c);
      if (d.fromIdx !== null) placed.splice(d.fromIdx, 1);
      const candidate = [d.piece.type, gx, gy, d.piece.rot];
      const inside = cellsOf(candidate).every(([x, y]) => x >= 0 && y >= 0 && x < cols && y < rows);
      if (inside && coverage([...placed, candidate])) { placed.push(candidate); moves += 1; }
      renderPlaced();
      check();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    move(e);
  }

  function rotate(idx) {
    const [type, x, y, rot] = placed[idx];
    if (type === 'sq') { renderPlaced(); return; }
    const steps = type === 'tri' ? 4 : 2;
    for (let k = 1; k <= steps; k++) {
      const cand = [type, x, y, (rot + k) % steps];
      const others = placed.filter((_, i) => i !== idx);
      const inside = cellsOf(cand).every(([cx, cy]) => cx >= 0 && cy >= 0 && cx < cols && cy < rows);
      if (inside && coverage([...others, cand])) { placed[idx] = cand; break; }
    }
    renderPlaced();
    check();
  }

  // ---- completion
  const targetAbs = coverage(target.map(([t, x, y, r]) => [t, x + ox, y + oy, r]));
  const targetKey = mode === 'picture' ? normalized(coverage(target)) : null;
  let resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
  let hinted = false;

  function check() {
    const cov = coverage(placed);
    if (!cov) return;
    let match;
    if (mode === 'picture') match = cov.size && normalized(cov) === targetKey;
    else match = cov.size === targetAbs.size && [...targetAbs].every(([k, f]) => cov.get(k) === f);
    if (match) { resolveDone(true); return; }
    // Gentle hint after many moves.
    if (!hinted && moves > target.length * 3) { hinted = true; say('Look at the shape again. You can turn a block by tapping it.'); }
  }
  ctx.signal.addEventListener('abort', () => resolveDone(false));
  renderPlaced();

  const ok = await done;
  if (!ok || !ctx.alive()) return null;

  // Stickers and finish animation.
  const offX = mode === 'picture' ? Math.min(...[...coverage(placed).keys()].map((k) => Number(k.split(',')[0]))) : ox;
  const offY = mode === 'picture' ? Math.min(...[...coverage(placed).keys()].map((k) => Number(k.split(',')[1]))) : oy;
  for (const [emoji, sx, sy] of model.stickers || []) {
    layerStickers.append(el('div', { style: { position: 'absolute', left: `${(offX + sx) * c - c * 0.3}px`, top: `${(offY + sy) * c - c * 0.3}px`, fontSize: `${c * 0.6}px` } }, emoji));
  }
  celebrate(ctx.screen);
  await say(`You built ${model.say}!`);
  const anim = { drive: [{ transform: 'translateX(0)' }, { transform: `translateX(${c * 3}px)` }, { transform: 'translateX(0)' }],
    fly: [{ transform: 'translateY(0)' }, { transform: `translateY(${-c * 2}px)` }, { transform: 'translateY(0)' }],
    float: [{ transform: 'rotate(0)' }, { transform: 'rotate(-5deg)' }, { transform: 'rotate(5deg)' }, { transform: 'rotate(0)' }],
    bounce: [{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }] }[model.finish || 'bounce'];
  [layerPieces, layerStickers].forEach((l) => l.animate(anim, { duration: 1600, easing: 'ease-in-out' }));
  await wait(1700);

  // Counting question about the build.
  const tall = bounds(placed.map(([t, x, y, r]) => [t, x - offX, y - offY, r])).h;
  const qRow = el('div', { class: 'prompt-row' });
  ctx.stage.append(qRow);
  await say(`How many blocks tall is ${model.say}?`);
  const choices = shuffle([...new Set([tall, tall + 1, Math.max(1, tall - 1), tall + 2])].slice(0, 3).concat(tall)).filter((v, i, a) => a.indexOf(v) === i).slice(0, 3);
  if (!choices.includes(tall)) choices[0] = tall;
  const q = await choiceRound({
    container: qRow,
    choices: shuffle(choices),
    render: (b, n) => { b.textContent = n; b.classList.add('big-num'); b.style.height = '16vmin'; b.style.minWidth = '16vmin'; },
    isRight: (n) => n === tall,
    onWrong: async () => { await say('Count the rows from the bottom to the top.'); },
  });
  if (!ctx.alive()) return null;
  await say(`${NUMBER_WORDS[tall] || tall} blocks tall!`);
  await praise();
  return { firstTry: !hinted && q.firstTry };
}
