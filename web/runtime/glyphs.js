// Stroke geometry for tracing. Glyphs are defined in content/<lang>/write.json
// on a 100 x 100 box (capital letters run from y = 10 to y = 90). A stroke is a
// list of parts: a point [x, y] or an arc {"arc": [cx, cy, r, fromDeg, toDeg]}.
// Angles are in screen space: 0 = right, 90 = down; the arc runs from
// fromDeg to toDeg, so a decreasing range draws counter-clockwise.

/** Expand a stroke definition into a dense list of points. */
export function expandStroke(def) {
  const pts = [];
  for (const part of def) {
    if (Array.isArray(part)) { pts.push({ x: part[0], y: part[1] }); continue; }
    if (part.arc) {
      const [cx, cy, r, a0, a1] = part.arc;
      const steps = Math.max(6, Math.ceil(Math.abs(a1 - a0) / 4));
      for (let i = 0; i <= steps; i++) {
        const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
        pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
      }
    }
  }
  return resample(pts, 1.5);
}

/** Resample a polyline so points are about `step` units apart. */
export function resample(pts, step) {
  if (pts.length < 2) return pts;
  const out = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    let d = step - carry;
    while (d <= len) {
      const t = d / len;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      d += step;
    }
    carry = len - (d - step);
  }
  const last = pts[pts.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last.x - tail.x, last.y - tail.y) > 0.3) out.push(last);
  return out;
}

/** Expand every stroke of a glyph. */
export function expandGlyph(glyph) {
  return glyph.strokes.map(expandStroke);
}

/** SVG path data for a list of points, scaled by s and offset by (ox, oy). */
export function pathData(pts, s = 1, ox = 0, oy = 0) {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${(ox + p.x * s).toFixed(1)} ${(oy + p.y * s).toFixed(1)}`).join(' ');
}

/** Items (glyph keys) for a write level. Level "name" uses the child's name. */
export function levelItems(content, level, childName) {
  const def = content.levels[Math.min(level, content.levels.length) - 1];
  if (def.items === 'name') {
    const letters = (childName || '').toUpperCase().replace(/[^A-Z]/g, '').split('');
    return letters.length ? letters : ['L', 'I', 'T'];
  }
  return def.items;
}
