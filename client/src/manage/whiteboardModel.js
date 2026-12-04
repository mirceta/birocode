// The whiteboard's pure model (openspec elaborate-ideas, D4): the vector scene an elaborate
// idea stores, and everything about it that needs no DOM — shape records, normalising a
// drag into a shape, hit-testing for the eraser, the undo history, and drawing the scene
// onto a canvas 2D context for the PNG export. `Whiteboard.jsx` is the thin SVG view over
// this; the server only ever sees `{ v: 1, shapes: [...] }`.
//
// Shapes: { id, type, color, width, ...geometry }
//   pen     { points: [[x,y], ...] }
//   line    { x1, y1, x2, y2 }
//   arrow   { x1, y1, x2, y2 }
//   rect    { x, y, w, h }
//   ellipse { x, y, w, h }           (bounding box)
//   text    { x, y, text, size }

export const SCENE_VERSION = 1;
export const TOOLS = ['pen', 'line', 'arrow', 'rect', 'ellipse', 'text', 'eraser'];
export const COLORS = ['#1f2328', '#c96442', '#2f7dd1', '#2e9e5b', '#c9a227', '#9b4dca', '#ffffff'];
export const WIDTHS = [2, 4, 8];
export const MIN_DRAG = 3; // px — a shorter drag is a click, not a shape

export function emptyScene() {
  return { v: SCENE_VERSION, shapes: [] };
}

/** A scene that is safe to render whatever the server sent (older / missing / junk). */
export function normalizeScene(scene) {
  const shapes = Array.isArray(scene?.shapes) ? scene.shapes.filter((s) => s && typeof s === 'object' && typeof s.type === 'string') : [];
  return { v: SCENE_VERSION, shapes };
}

export function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/**
 * Turn a pointer drag (start → current) into a shape for the active tool, or null when the
 * drag is too short to mean anything. `points` is the whole path for the pen.
 */
export function shapeFromDrag(tool, start, end, { color, width, points } = {}) {
  const base = { id: newId(), type: tool, color: color || COLORS[0], width: width || WIDTHS[1] };
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const far = Math.hypot(dx, dy) >= MIN_DRAG;
  switch (tool) {
    case 'pen': {
      const pts = (points && points.length ? points : [start, end]).map(([x, y]) => [round(x), round(y)]);
      if (pts.length < 2 && !far) return null;
      return { ...base, points: pts.length >= 2 ? pts : [pts[0], [pts[0][0] + 1, pts[0][1]]] };
    }
    case 'line':
    case 'arrow':
      if (!far) return null;
      return { ...base, x1: round(start[0]), y1: round(start[1]), x2: round(end[0]), y2: round(end[1]) };
    case 'rect':
    case 'ellipse': {
      if (!far) return null;
      const x = Math.min(start[0], end[0]);
      const y = Math.min(start[1], end[1]);
      return { ...base, x: round(x), y: round(y), w: round(Math.abs(dx)), h: round(Math.abs(dy)) };
    }
    default:
      return null;
  }
}

export function textShape(x, y, text, { color, size } = {}) {
  const t = String(text || '').trim();
  if (!t) return null;
  return { id: newId(), type: 'text', color: color || COLORS[0], width: 0, x: round(x), y: round(y), text: t, size: size || 16 };
}

function round(n) {
  return Math.round(n * 10) / 10;
}

// ---- geometry -----------------------------------------------------------------------------

export function bounds(s) {
  switch (s.type) {
    case 'pen': {
      const xs = s.points.map((p) => p[0]);
      const ys = s.points.map((p) => p[1]);
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
    case 'line':
    case 'arrow':
      return { x: Math.min(s.x1, s.x2), y: Math.min(s.y1, s.y2), w: Math.abs(s.x2 - s.x1), h: Math.abs(s.y2 - s.y1) };
    case 'text': {
      const w = textWidth(s);
      const h = (s.size || 16) * 1.2;
      return { x: s.x, y: s.y - h * 0.8, w, h };
    }
    default:
      return { x: s.x, y: s.y, w: s.w, h: s.h };
  }
}

export function textWidth(s) {
  return Math.max(8, (s.text || '').length * (s.size || 16) * 0.55);
}

function distToSegment(p, a, b) {
  const [px, py] = p;
  const [ax, ay] = a;
  const [bx, by] = b;
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

/** True when point `p` is on / inside the shape, within `tol` px — what the eraser uses. */
export function hitTest(s, p, tol = 6) {
  const pad = tol + (s.width || 0) / 2;
  switch (s.type) {
    case 'pen':
      for (let i = 1; i < s.points.length; i++) if (distToSegment(p, s.points[i - 1], s.points[i]) <= pad) return true;
      return s.points.length === 1 && Math.hypot(p[0] - s.points[0][0], p[1] - s.points[0][1]) <= pad;
    case 'line':
    case 'arrow':
      return distToSegment(p, [s.x1, s.y1], [s.x2, s.y2]) <= pad;
    case 'rect':
      return p[0] >= s.x - pad && p[0] <= s.x + s.w + pad && p[1] >= s.y - pad && p[1] <= s.y + s.h + pad;
    case 'ellipse': {
      const rx = s.w / 2 + pad;
      const ry = s.h / 2 + pad;
      if (rx <= 0 || ry <= 0) return false;
      const nx = (p[0] - (s.x + s.w / 2)) / rx;
      const ny = (p[1] - (s.y + s.h / 2)) / ry;
      return nx * nx + ny * ny <= 1;
    }
    case 'text': {
      const b = bounds(s);
      return p[0] >= b.x - pad && p[0] <= b.x + b.w + pad && p[1] >= b.y - pad && p[1] <= b.y + b.h + pad;
    }
    default:
      return false;
  }
}

/** The topmost shape under the pointer, or null. */
export function shapeAt(scene, p, tol) {
  const { shapes } = scene;
  for (let i = shapes.length - 1; i >= 0; i--) if (hitTest(shapes[i], p, tol)) return shapes[i];
  return null;
}

// ---- scene edits (immutable) ------------------------------------------------------------------

export function addShape(scene, shape) {
  return shape ? { ...scene, shapes: [...scene.shapes, shape] } : scene;
}

export function removeShape(scene, id) {
  const shapes = scene.shapes.filter((s) => s.id !== id);
  return shapes.length === scene.shapes.length ? scene : { ...scene, shapes };
}

export function clearScene(scene) {
  return scene.shapes.length === 0 ? scene : { ...scene, shapes: [] };
}

/** Undo history: `push` after every edit, `undo` steps back; capped so a long session stays light. */
export const HISTORY_MAX = 100;

export function pushHistory(history, scene) {
  if (history.length && history[history.length - 1] === scene) return history;
  const next = [...history, scene];
  return next.length > HISTORY_MAX ? next.slice(next.length - HISTORY_MAX) : next;
}

export function undo(history) {
  if (history.length <= 1) return { history, scene: history[0] || emptyScene() };
  const next = history.slice(0, -1);
  return { history: next, scene: next[next.length - 1] };
}

export function sceneEquals(a, b) {
  return JSON.stringify(normalizeScene(a)) === JSON.stringify(normalizeScene(b));
}

// ---- export -----------------------------------------------------------------------------------

/** The arrow head: two short lines at the tip, as [[x,y],[x,y]] pairs. */
export function arrowHead(s, size = 10) {
  const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
  const len = Math.max(size, (s.width || 2) * 3);
  const a1 = ang + Math.PI * 0.8;
  const a2 = ang - Math.PI * 0.8;
  return [
    [s.x2 + Math.cos(a1) * len, s.y2 + Math.sin(a1) * len],
    [s.x2 + Math.cos(a2) * len, s.y2 + Math.sin(a2) * len],
  ];
}

export function pointsToPath(points) {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0]} ${p[1]}`).join(' ');
}

/** The scene's extent (for sizing the PNG), with a margin; a sane minimum when empty. */
export function sceneExtent(scene, margin = 24) {
  let maxX = 0;
  let maxY = 0;
  for (const s of scene.shapes) {
    const b = bounds(s);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { width: Math.max(320, Math.ceil(maxX + margin)), height: Math.max(200, Math.ceil(maxY + margin)) };
}

/**
 * Draw the scene on a canvas 2D context — the PNG export and nothing else. The same
 * geometry the SVG view renders, so what you download is what you saw.
 */
export function drawScene(ctx, scene, { background = '#ffffff' } = {}) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of scene.shapes) {
    ctx.strokeStyle = s.color || COLORS[0];
    ctx.fillStyle = s.color || COLORS[0];
    ctx.lineWidth = s.width || 2;
    switch (s.type) {
      case 'pen':
        if (!s.points?.length) break;
        ctx.beginPath();
        ctx.moveTo(s.points[0][0], s.points[0][1]);
        for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i][0], s.points[i][1]);
        ctx.stroke();
        break;
      case 'line':
      case 'arrow': {
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
        if (s.type === 'arrow') {
          const [h1, h2] = arrowHead(s);
          ctx.beginPath();
          ctx.moveTo(h1[0], h1[1]);
          ctx.lineTo(s.x2, s.y2);
          ctx.lineTo(h2[0], h2[1]);
          ctx.stroke();
        }
        break;
      }
      case 'rect':
        ctx.strokeRect(s.x, s.y, s.w, s.h);
        break;
      case 'ellipse':
        ctx.beginPath();
        ctx.ellipse(s.x + s.w / 2, s.y + s.h / 2, Math.max(0.5, s.w / 2), Math.max(0.5, s.h / 2), 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'text':
        ctx.font = `${s.size || 16}px system-ui, sans-serif`;
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(s.text || '', s.x, s.y);
        break;
      default:
        break;
    }
  }
}
