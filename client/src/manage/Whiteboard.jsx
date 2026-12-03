import { useCallback, useEffect, useRef, useState } from 'react';
import {
  TOOLS, COLORS, WIDTHS, normalizeScene, shapeFromDrag, textShape, shapeAt, addShape, removeShape, clearScene,
  pushHistory, undo as undoHistory, arrowHead, pointsToPath, sceneExtent, drawScene, textWidth,
} from './whiteboardModel';

// The Whiteboard pane (openspec elaborate-ideas, D4): a small SVG editor over the pure
// model — pen, line, arrow, rectangle, ellipse, text label, colours and widths, an eraser,
// undo, clear, and a PNG export drawn from the same shapes. `scene` is the stored vector
// data; every edit calls `onChange(scene)` and the popup autosaves. Undo is local to the
// open popup (a history of scenes), so reopening starts clean with the saved scene.

const TOOL_LABEL = { pen: '✎ Pen', line: '╱ Line', arrow: '→ Arrow', rect: '▭ Rect', ellipse: '◯ Ellipse', text: 'T Text', eraser: '⌫ Eraser' };
const TOOL_KEYS = { p: 'pen', l: 'line', a: 'arrow', r: 'rect', e: 'ellipse', t: 'text', x: 'eraser' };

export default function Whiteboard({ scene: sceneProp, onChange, title = 'whiteboard' }) {
  const [scene, setScene] = useState(() => normalizeScene(sceneProp));
  const [history, setHistory] = useState(() => [normalizeScene(sceneProp)]);
  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(WIDTHS[1]);
  const [drag, setDrag] = useState(null);           // { start, end, points }
  const [textAt, setTextAt] = useState(null);       // { x, y } while the label input is open
  const [textDraft, setTextDraft] = useState('');
  const svgRef = useRef(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  const commit = useCallback((next) => {
    if (next === scene) return;
    setScene(next);
    setHistory((h) => pushHistory(h, next));
    onChangeRef.current?.(next);
  }, [scene]);

  const toPoint = (ev) => {
    const svg = svgRef.current;
    const r = svg.getBoundingClientRect();
    return [ev.clientX - r.left + svg.scrollLeft, ev.clientY - r.top + svg.scrollTop];
  };

  const onPointerDown = (ev) => {
    if (ev.button !== 0 || textAt) return;
    const p = toPoint(ev);
    if (tool === 'eraser') {
      const hit = shapeAt(scene, p);
      if (hit) commit(removeShape(scene, hit.id));
      setDrag({ start: p, end: p, points: [p], erasing: true });
      ev.currentTarget.setPointerCapture(ev.pointerId);
      return;
    }
    if (tool === 'text') {
      // The label input mounts (and auto-focuses) during this pointerdown; without this the
      // follow-up mousedown's default focus move to the canvas would blur and close it at once.
      ev.preventDefault();
      setTextAt({ x: p[0], y: p[1] });
      setTextDraft('');
      return;
    }
    setDrag({ start: p, end: p, points: [p] });
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };
  const onPointerMove = (ev) => {
    if (!drag) return;
    const p = toPoint(ev);
    if (drag.erasing) {
      const hit = shapeAt(scene, p);
      if (hit) commit(removeShape(scene, hit.id));
      return;
    }
    setDrag((d) => (d ? { ...d, end: p, points: tool === 'pen' ? [...d.points, p] : d.points } : d));
  };
  const onPointerUp = () => {
    if (!drag) return;
    if (!drag.erasing) {
      const shape = shapeFromDrag(tool, drag.start, drag.end, { color, width, points: drag.points });
      commit(addShape(scene, shape));
    }
    setDrag(null);
  };

  const placeText = () => {
    const s = textShape(textAt.x, textAt.y, textDraft, { color, size: 14 + width * 2 });
    commit(addShape(scene, s));
    setTextAt(null);
    setTextDraft('');
  };

  const doUndo = () => {
    const { history: h, scene: s } = undoHistory(history);
    setHistory(h);
    if (s !== scene) { setScene(s); onChangeRef.current?.(s); }
  };
  const doClear = () => {
    if (scene.shapes.length && !window.confirm('Clear the whole whiteboard? (Undo brings it back while the popup is open.)')) return;
    commit(clearScene(scene));
  };
  const exportPng = () => {
    const { width: w, height: h } = sceneExtent(scene);
    const canvas = document.createElement('canvas');
    const scale = 2;
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    drawScene(ctx, scene);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${String(title || 'whiteboard').replace(/[^\w.-]+/g, '_').slice(0, 60)}.png`;
    a.click();
  };

  // Keyboard: tool letters, Ctrl+Z, Delete clears nothing (eraser is explicit).
  const onKey = (ev) => {
    if (textAt) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); doUndo(); return; }
    const t = TOOL_KEYS[ev.key.toLowerCase()];
    if (t && !ev.ctrlKey && !ev.metaKey && !ev.altKey) setTool(t);
  };

  const preview = drag && !drag.erasing ? shapeFromDrag(tool, drag.start, drag.end, { color, width, points: drag.points }) : null;

  return (
    <div className="wb" data-elaborate-board onKeyDown={onKey} tabIndex={0}>
      <div className="wb__bar" role="toolbar" aria-label="Drawing tools">
        {TOOLS.map((t) => (
          <button key={t} type="button" className={`wb__btn${tool === t ? ' wb__btn--on' : ''}`} aria-pressed={tool === t} onClick={() => setTool(t)} title={`${TOOL_LABEL[t]} (${Object.keys(TOOL_KEYS).find((k) => TOOL_KEYS[k] === t)})`} data-wb-tool={t}>
            {TOOL_LABEL[t]}
          </button>
        ))}
        <span className="wb__sep" aria-hidden="true" />
        <span className="wb__colors" role="radiogroup" aria-label="Colour">
          {COLORS.map((c) => (
            <button key={c} type="button" className={`wb__color${color === c ? ' wb__color--on' : ''}`} style={{ background: c }} aria-label={c} aria-checked={color === c} role="radio" onClick={() => setColor(c)} data-wb-color={c} />
          ))}
        </span>
        <span className="wb__widths" role="radiogroup" aria-label="Stroke width">
          {WIDTHS.map((w) => (
            <button key={w} type="button" className={`wb__width${width === w ? ' wb__width--on' : ''}`} role="radio" aria-checked={width === w} onClick={() => setWidth(w)} title={`${w}px`} data-wb-width={w}>
              <span style={{ height: w, width: 18, background: 'currentColor', display: 'inline-block', borderRadius: w }} />
            </button>
          ))}
        </span>
        <span className="wb__sep" aria-hidden="true" />
        <button type="button" className="wb__btn" onClick={doUndo} disabled={history.length <= 1} title="Undo (Ctrl+Z)" data-wb-undo>↶ Undo</button>
        <button type="button" className="wb__btn" onClick={doClear} disabled={!scene.shapes.length} data-wb-clear>Clear</button>
        <button type="button" className="wb__btn" onClick={exportPng} disabled={!scene.shapes.length} title="Download the drawing as PNG" data-wb-export>⤓ PNG</button>
        <span className="wb__count" data-wb-count>{scene.shapes.length} shape{scene.shapes.length === 1 ? '' : 's'}</span>
      </div>
      <div className="wb__canvas-wrap">
        <svg
          ref={svgRef}
          className={`wb__canvas wb__canvas--${tool}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          role="img"
          aria-label={`${title}: ${scene.shapes.length} shapes`}
          data-wb-canvas
        >
          {scene.shapes.map((s) => <Shape key={s.id} s={s} />)}
          {preview && <Shape s={{ ...preview, id: 'preview' }} preview />}
        </svg>
        {textAt && (
          <input
            className="wb__text-input"
            style={{ left: textAt.x, top: textAt.y - 14, color }}
            autoFocus
            value={textDraft}
            placeholder="label… (Enter)"
            onChange={(e) => setTextDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') placeText(); if (e.key === 'Escape') { setTextAt(null); setTextDraft(''); } }}
            onBlur={placeText}
            data-wb-text-input
          />
        )}
      </div>
    </div>
  );
}

function Shape({ s, preview }) {
  const common = { stroke: s.color, strokeWidth: s.width || 2, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', opacity: preview ? 0.6 : 1, 'data-wb-shape': s.type };
  switch (s.type) {
    case 'pen':
      return <path d={pointsToPath(s.points)} {...common} />;
    case 'line':
      return <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} {...common} />;
    case 'arrow': {
      const [h1, h2] = arrowHead(s);
      return (
        <g {...common}>
          <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
          <polyline points={`${h1[0]},${h1[1]} ${s.x2},${s.y2} ${h2[0]},${h2[1]}`} />
        </g>
      );
    }
    case 'rect':
      return <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={2} {...common} />;
    case 'ellipse':
      return <ellipse cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={Math.max(0.5, s.w / 2)} ry={Math.max(0.5, s.h / 2)} {...common} />;
    case 'text':
      return (
        <text x={s.x} y={s.y} fill={s.color} fontSize={s.size || 16} fontFamily="system-ui, sans-serif" data-wb-shape="text" textLength={undefined} style={{ userSelect: 'none' }}>
          {s.text}
        </text>
      );
    default:
      return null;
  }
}

// Exposed for tests of the view's sizing arithmetic without a DOM.
export { textWidth };
