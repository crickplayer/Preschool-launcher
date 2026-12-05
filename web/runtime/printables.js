// Printable tracing worksheet for the current Write level. Rendered as SVG at
// US Letter proportions. On the tablet, Print hands the page to Android's print
// service through the shell; in a browser it uses window.print().

import { bridge } from './bridge.js';
import { el } from './ui.js';
import { expandGlyph, pathData, levelItems } from './glyphs.js';

export async function openPrintables(app, { level, name, onClose }) {
  const content = await (await fetch('content/en-US/write.json')).json();
  // Repeat the level's items to fill the page (about 6 rows).
  const base = levelItems(content, level, name);
  const items = Array.from({ length: Math.max(base.length, 6) }, (_, i) => base[i % base.length]);

  // 8.5 x 11 in at 96 px/in.
  const W = 816, H = 1056, margin = 48;
  const cell = 120;                     // glyph box size on paper
  const perRow = Math.floor((W - 2 * margin) / (cell + 12));
  const rows = [];
  for (const key of items) {
    const glyph = content.glyphs[key];
    if (!glyph) continue;
    const strokes = expandGlyph(glyph);
    const s = cell / 100;
    const boxes = [];
    for (let c = 0; c < perRow; c++) {
      const ox = margin + c * (cell + 12);
      const style = c === 0 ? 'solid' : c < 3 ? 'dotted' : c < perRow - 1 ? 'faint' : 'empty';
      const paths = strokes.map((pts) => {
        const d = pathData(pts, s, ox, 0);
        if (style === 'solid') return `<path d="${d}" stroke="#333" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
        if (style === 'dotted') return `<path d="${d}" stroke="#777" stroke-width="3" fill="none" stroke-dasharray="2 7" stroke-linecap="round"/>`;
        if (style === 'faint') return `<path d="${d}" stroke="#bbb" stroke-width="2" fill="none" stroke-dasharray="1 9" stroke-linecap="round"/>`;
        return '';
      }).join('');
      const start = strokes[0][0];
      const dot = style !== 'solid' ? `<circle cx="${ox + start.x * s}" cy="${start.y * s}" r="5" fill="#36b37e"/>` : '';
      boxes.push(paths + dot);
    }
    rows.push(boxes.join(''));
  }

  const rowH = cell + 28;
  const svgRows = rows.map((r, i) => {
    const y = 120 + i * rowH;
    const lines = `<line x1="${margin}" x2="${W - margin}" y1="${y + 0.1 * cell}" y2="${y + 0.1 * cell}" stroke="#9ab" />
      <line x1="${margin}" x2="${W - margin}" y1="${y + 0.5 * cell}" y2="${y + 0.5 * cell}" stroke="#9ab" stroke-dasharray="8 8"/>
      <line x1="${margin}" x2="${W - margin}" y1="${y + 0.9 * cell}" y2="${y + 0.9 * cell}" stroke="#9ab" />`;
    return `<g>${lines}<g transform="translate(0 ${y})">${r}</g></g>`;
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="background:white;max-width:${W}px">
    <text x="${margin}" y="60" font-family="sans-serif" font-size="26" font-weight="700">Tracing practice: ${content.levels[level - 1]?.name || ''}</text>
    <text x="${margin}" y="90" font-family="sans-serif" font-size="15" fill="#555">Start on the green dot. Trace the dotted letters, then write your own in the last box.</text>
    ${svgRows}
  </svg>`;

  const page = el('div', { class: 'print-page', html: svg, style: { width: '100%' } });
  const wrap = el('div', { class: 'wrap' },
    el('div', { class: 'row no-print' },
      el('button', { onclick: onClose }, 'Back'),
      el('button', { class: 'primary', onclick: () => (bridge.isNative ? window.KidsShell.printPage() : window.print()) }, 'Print')),
    page);
  app.replaceChildren(el('div', { class: 'screen parent' }, wrap));
}
