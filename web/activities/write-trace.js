// Write: tracing shapes and letters.
//
// Each item goes through four steps with less help each time:
//   1. watch   - Pip draws it while saying the cue
//   2. solid   - trace over a thick guide with arrows
//   3. dotted  - trace over a faded dotted guide
//   4. free    - write it with only the start dot
// The start point, direction and stroke order are checked strictly (the ink
// only follows the right path, forward, from the right start). Neatness is
// judged generously. Going off the line stops the ink and pulses the start
// dot; there are no error sounds.

import { say, wait } from '../runtime/speech.js';
import { el, celebrate, praise, progressDots } from '../runtime/ui.js';
import { expandGlyph, levelItems } from '../runtime/glyphs.js';

const SKILL = 'write.trace';
const PHASES = ['watch', 'solid', 'dotted', 'free'];
const TOL = { solid: 9, dotted: 10, free: 13 };   // glyph units (box is 100)
const START_TOL = 11;
const LOOKAHEAD = 14;                              // points (~21 units) ahead allowed

export default async function writeTrace(ctx) {
  const { stage, content, engine } = ctx;
  const level = engine.level(SKILL);
  const items = levelItems(content, level, ctx.settings.childName);
  const dots = progressDots(items.length);
  ctx.screen.append(dots.el);

  const size = Math.min(window.innerHeight * 0.86, window.innerWidth * 0.62);
  const canvas = el('canvas', { class: 'board', width: size * devicePixelRatio, height: size * devicePixelRatio, style: { width: `${size}px`, height: `${size}px` } });
  stage.replaceChildren(canvas);
  const g = canvas.getContext('2d');
  g.scale(devicePixelRatio, devicePixelRatio);
  const S = size / 100;

  if (level === 5 && !ctx.settings.childName) {
    // No name set yet: practice the letters L I T instead.
    await say('Let’s practice some letters.');
  } else if (level === 5) {
    await say('Let’s write your name!');
  }

  for (let i = 0; i < items.length && ctx.alive(); i++) {
    const key = items[i];
    const glyph = content.glyphs[key];
    if (!glyph) continue;
    const strokes = expandGlyph(glyph);
    let firstTry = true;

    for (const phase of PHASES) {
      if (!ctx.alive()) return;
      ctx.setRepeat(() => say(glyph.cue));
      if (phase === 'watch') {
        await say(`Let’s make ${glyph.say}. Watch Pip.`);
        await demo(g, S, strokes, glyph, ctx);
        continue;
      }
      await say(phase === 'solid' ? 'Your turn. Start on the green dot.'
        : phase === 'dotted' ? 'Again, on the dotted line.' : 'Now all by yourself!');
      const result = await traceAll(canvas, g, S, strokes, phase, ctx);
      if (!result) return;                // left the activity
      if (phase === 'free' && result.slips > 2) firstTry = false;
      if (phase !== 'free') { await praise(); }
    }

    celebrate(ctx.screen);
    await say(`You wrote ${glyph.say}!`);
    engine.record(SKILL, { firstTry, level, maxLevel: content.levels.length });
    dots.set(i + 1);
    await wait(400);
  }
}

// ---------------------------------------------------------------- drawing helpers

function clear(g, S) {
  g.clearRect(0, 0, 100 * S, 100 * S);
  // Guide lines for letters: top, dotted middle, baseline (US style).
  g.save();
  g.strokeStyle = '#dfe6f5'; g.lineWidth = 2;
  line(g, 4 * S, 10 * S, 96 * S, 10 * S);
  line(g, 4 * S, 90 * S, 96 * S, 90 * S);
  g.setLineDash([8, 10]);
  line(g, 4 * S, 50 * S, 96 * S, 50 * S);
  g.restore();
}
function line(g, x1, y1, x2, y2) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }

function strokePath(g, S, pts, { color, width, dash, alpha = 1 }) {
  g.save();
  g.globalAlpha = alpha;
  g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round';
  if (dash) g.setLineDash(dash);
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x * S, p.y * S) : g.moveTo(p.x * S, p.y * S)));
  g.stroke();
  g.restore();
}

function arrow(g, S, pts) {
  // Small arrow a short way along the stroke to show direction.
  const i = Math.min(pts.length - 1, 8);
  const a = pts[Math.max(0, i - 3)], b = pts[i];
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  g.save();
  g.translate(b.x * S, b.y * S); g.rotate(ang);
  g.fillStyle = '#4c7cff';
  g.beginPath(); g.moveTo(10, 0); g.lineTo(-6, -8); g.lineTo(-6, 8); g.closePath(); g.fill();
  g.restore();
}

function startDot(g, S, p, pulse = 0) {
  g.save();
  g.fillStyle = '#36b37e';
  g.globalAlpha = 0.9;
  g.beginPath(); g.arc(p.x * S, p.y * S, 3.2 * S + pulse, 0, Math.PI * 2); g.fill();
  g.restore();
}

function drawGuide(g, S, strokes, phase, current, inked) {
  clear(g, S);
  strokes.forEach((pts, idx) => {
    if (phase === 'solid') strokePath(g, S, pts, { color: '#c9d8ff', width: 9 * S });
    if (phase === 'dotted') strokePath(g, S, pts, { color: '#9fb4e8', width: 2.2 * S, dash: [2, 3.2 * S], alpha: 0.8 });
    if (idx === current && phase === 'solid') arrow(g, S, pts);
  });
  for (const ink of inked) strokePath(g, S, ink, { color: '#2b2a33', width: 4 * S });
  if (current < strokes.length) startDot(g, S, strokes[current][0]);
}

// ---------------------------------------------------------------- watch

async function demo(g, S, strokes, glyph, ctx) {
  const inked = [];
  drawGuide(g, S, strokes, 'solid', strokes.length, inked);
  say(glyph.cue);
  for (const pts of strokes) {
    for (let k = 2; k <= pts.length; k += 2) {
      if (!ctx.alive()) return;
      drawGuide(g, S, strokes, 'solid', strokes.length, [...inked, pts.slice(0, k)]);
      const p = pts[k - 1];
      g.save(); g.fillStyle = '#ff8a5b'; g.beginPath(); g.arc(p.x * S, p.y * S, 2.6 * S, 0, Math.PI * 2); g.fill(); g.restore();
      await wait(16);
    }
    inked.push(pts);
    await wait(250);
  }
  await wait(700);
}

// ---------------------------------------------------------------- trace

/**
 * Let the child trace every stroke in order. Resolves with { slips } when the
 * whole glyph is done, or null if the activity was left.
 */
function traceAll(canvas, g, S, strokes, phase, ctx) {
  return new Promise((resolve) => {
    const tol = TOL[phase];
    const inked = [];
    let current = 0;        // stroke index
    let progress = 0;       // index along current stroke
    let ink = [];           // points drawn for the current stroke
    let active = null;      // pointerId being followed
    let onTrack = false;
    let slips = 0;
    let penSeen = false;
    let pulseTimer = 0;

    if (window.__traceDebug) console.log('trace ready', phase);
    const redraw = () => drawGuide(g, S, strokes, phase === 'free' ? 'free' : phase, current, [...inked, ink]);
    redraw();

    const toGlyph = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
    };

    const pulse = () => {
      clearTimeout(pulseTimer);
      let n = 0;
      const step = () => {
        redraw();
        startDot(g, S, strokes[current][progress] || strokes[current][0], Math.sin(n / 2) * 6 + 6);
        if (++n < 12) pulseTimer = setTimeout(step, 40); else redraw();
      };
      step();
    };

    const nearest = (p) => {
      const pts = strokes[current];
      let best = -1, bestD = Infinity;
      const end = Math.min(pts.length - 1, progress + LOOKAHEAD);
      for (let j = progress; j <= end; j++) {
        const d = Math.hypot(pts[j].x - p.x, pts[j].y - p.y);
        if (d < bestD) { bestD = d; best = j; }
      }
      return { j: best, d: bestD };
    };

    const down = (e) => {
      if (e.pointerType === 'pen') penSeen = true;
      if (penSeen && e.pointerType === 'touch') return;   // palm rejection while using the S Pen
      if (active !== null) return;                          // one finger at a time
      const p = toGlyph(e);
      const pts = strokes[current];
      const resumeAt = pts[progress];
      const startTol = progress === 0 ? START_TOL : tol;
      if (Math.hypot(p.x - resumeAt.x, p.y - resumeAt.y) > startTol) {
        slips += 1;
        pulse();
        if (slips % 3 === 0) say(progress === 0 ? 'Start on the green dot.' : 'Keep going from where you stopped.');
        return;
      }
      active = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      onTrack = true;
      if (!ink.length) ink.push(resumeAt);
    };

    const move = (e) => {
      if (e.pointerId !== active) return;
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of events) {
        const p = toGlyph(ev);
        const { j, d } = nearest(p);
        if (d <= tol) {
          if (!onTrack) { onTrack = true; }
          if (j >= progress) {
            progress = j;
            ink.push(p);
          }
        } else if (onTrack) {
          if (window.__traceDebug) console.log('trace off', phase, progress, j, d.toFixed(1), p.x.toFixed(1), p.y.toFixed(1));
          onTrack = false;
          slips += 1;
        }
      }
      redraw();
      checkDone();
    };

    const up = (e) => {
      if (e.pointerId !== active) return;
      active = null;
      if (window.__traceDebug) console.log('trace up', phase, current, progress, strokes[current].length, slips);
      if (!onTrack) pulse();
    };

    const checkDone = () => {
      const pts = strokes[current];
      if (progress >= pts.length - 3) {
        inked.push(phase === 'free' ? ink : pts);
        ink = []; progress = 0; current += 1; active = null;
        if (current >= strokes.length) {
          cleanup();
          redraw();
          resolve({ slips });
        } else {
          redraw();
        }
      }
    };

    const cleanup = () => {
      clearTimeout(pulseTimer);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
    };
    ctx.signal.addEventListener('abort', () => { cleanup(); resolve(null); });

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
  });
}
