// Create: open-ended drawing. Big palette, brush sizes, stamps, eraser, undo.
// No goals or levels. The picture is saved to the gallery when the child goes
// home (the parent area could show it later). S Pen pressure changes line width.

import { say } from '../runtime/speech.js';
import { el } from '../runtime/ui.js';
import { store } from '../runtime/store.js';

const COLORS = ['#2b2a33', '#ff5a5f', '#ff8a5b', '#ffc63d', '#5cc97b', '#4cb3ff', '#7a5cff', '#ff6fae', '#8b5a2b', '#ffffff'];
const STAMPS = ['⭐', '❤️', '\u{1F338}', '\u{1F436}', '\u{1F431}', '\u{1F98B}', '☀️', '\u{1F308}'];
const SIZES = [6, 14, 28];

export default async function draw(ctx) {
  // Stage width = screen minus the rail; two tool columns take about 45 vmin.
  const vmin = Math.min(window.innerWidth, window.innerHeight) / 100;
  const w = Math.floor(window.innerWidth - 68 * vmin);
  const h = Math.floor(window.innerHeight * 0.9);
  const canvas = el('canvas', { class: 'board', width: w * devicePixelRatio, height: h * devicePixelRatio, style: { width: `${w}px`, height: `${h}px` } });
  const g = canvas.getContext('2d');
  g.scale(devicePixelRatio, devicePixelRatio);
  g.fillStyle = 'white'; g.fillRect(0, 0, w, h);

  let color = COLORS[1];
  let size = SIZES[1];
  let tool = 'pen';       // 'pen' | 'eraser' | stamp emoji
  const undo = [];
  const pushUndo = () => { undo.push(g.getImageData(0, 0, canvas.width, canvas.height)); if (undo.length > 15) undo.shift(); };

  // ---- tool column (in the left rail area, next to home)
  const swatches = COLORS.map((c) => el('button', { class: 'swatch', style: { background: c, border: c === '#ffffff' ? '0.3vmin solid #ccc' : '0' }, 'aria-label': 'color' }));
  const pal = el('div', { class: 'palette' }, ...swatches);
  const sizeBtns = SIZES.map((s) => el('button', { class: 'swatch', 'aria-label': 'brush size' }, el('i', { style: { display: 'block', width: `${s / 2.2}px`, height: `${s / 2.2}px`, borderRadius: '50%', background: 'var(--ink)', margin: 'auto' } })));
  const eraser = el('button', { class: 'swatch', 'aria-label': 'eraser', style: { fontSize: '5vmin' } }, '\u{1F9FD}');
  const undoBtn = el('button', { class: 'swatch', 'aria-label': 'undo', style: { fontSize: '5vmin' } }, '↩️');
  const clearBtn = el('button', { class: 'swatch', 'aria-label': 'new page', style: { fontSize: '5vmin' } }, '\u{1F4C4}');
  const stampBtns = STAMPS.map((s) => el('button', { class: 'swatch', style: { fontSize: '5vmin' } }, s));

  const tools = el('div', { class: 'palette' },
    ...sizeBtns, eraser, undoBtn, clearBtn, ...stampBtns);

  const refresh = () => {
    swatches.forEach((b, i) => b.classList.toggle('on', tool === 'pen' && COLORS[i] === color));
    sizeBtns.forEach((b, i) => b.classList.toggle('on', SIZES[i] === size && (tool === 'pen' || tool === 'eraser')));
    eraser.classList.toggle('on', tool === 'eraser');
    stampBtns.forEach((b, i) => b.classList.toggle('on', tool === STAMPS[i]));
  };
  swatches.forEach((b, i) => b.addEventListener('click', () => { color = COLORS[i]; tool = 'pen'; refresh(); }));
  sizeBtns.forEach((b, i) => b.addEventListener('click', () => { size = SIZES[i]; if (tool !== 'eraser') tool = 'pen'; refresh(); }));
  eraser.addEventListener('click', () => { tool = 'eraser'; refresh(); });
  stampBtns.forEach((b, i) => b.addEventListener('click', () => { tool = STAMPS[i]; refresh(); say('Tap to stamp!'); }));
  undoBtn.addEventListener('click', () => { const img = undo.pop(); if (img) g.putImageData(img, 0, 0); });
  clearBtn.addEventListener('click', () => { save(); pushUndo(); g.fillStyle = 'white'; g.fillRect(0, 0, w, h); say('A new page!'); });

  ctx.stage.replaceChildren(el('div', { style: { display: 'flex', gap: '2vmin', alignItems: 'center' } }, pal, tools, canvas));
  refresh();

  // ---- drawing
  let active = null, last = null, penSeen = false;
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') penSeen = true;
    if (penSeen && e.pointerType === 'touch') return;
    if (active !== null) return;
    pushUndo();
    const p = pos(e);
    if (tool !== 'pen' && tool !== 'eraser') {
      g.font = `${size * 4}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(tool, p.x, p.y);
      return;
    }
    active = e.pointerId; last = p;
    canvas.setPointerCapture(e.pointerId);
    dot(p, e.pressure);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== active) return;
    for (const ev of e.getCoalescedEvents ? e.getCoalescedEvents() : [e]) {
      const p = pos(ev);
      g.strokeStyle = tool === 'eraser' ? 'white' : color;
      g.lineWidth = width(ev.pressure);
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x, p.y); g.stroke();
      last = p;
    }
  });
  const end = (e) => { if (e.pointerId === active) active = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  function width(pressure) {
    const base = tool === 'eraser' ? size * 1.8 : size;
    return penSeen && pressure > 0 ? base * (0.5 + pressure) : base;
  }
  function dot(p, pressure) {
    g.fillStyle = tool === 'eraser' ? 'white' : color;
    g.beginPath(); g.arc(p.x, p.y, width(pressure) / 2, 0, Math.PI * 2); g.fill();
  }

  let saved = false;
  function save() {
    try {
      const small = document.createElement('canvas');
      small.width = 320; small.height = Math.round((320 * h) / w);
      small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
      store.state.gallery.push({ at: Date.now(), kind: 'drawing', data: small.toDataURL('image/jpeg', 0.7) });
      store.state.gallery = store.state.gallery.slice(-24);
      store.save();
      saved = true;
    } catch { /* ignore */ }
  }

  ctx.setRepeat(() => say('Draw anything you like! Pick a color.'));
  // Free play: stays open until the child taps home.
  await new Promise((resolve) => ctx.signal.addEventListener('abort', () => { if (!saved || undo.length) save(); resolve(); }));
}
