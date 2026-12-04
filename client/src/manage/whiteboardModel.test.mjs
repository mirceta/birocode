import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyScene, normalizeScene, shapeFromDrag, textShape, hitTest, shapeAt, addShape, removeShape, clearScene,
  pushHistory, undo, HISTORY_MAX, arrowHead, pointsToPath, sceneExtent, sceneEquals, bounds,
} from './whiteboardModel.js';

test('normalizeScene tolerates junk and keeps real shapes', () => {
  assert.deepEqual(normalizeScene(null), { v: 1, shapes: [] });
  assert.deepEqual(normalizeScene({ shapes: 'nope' }), { v: 1, shapes: [] });
  const s = normalizeScene({ v: 0, shapes: [{ id: 'a', type: 'rect', x: 1, y: 1, w: 2, h: 2 }, null, 7, { noType: true }] });
  assert.equal(s.shapes.length, 1);
  assert.equal(s.v, 1);
});

test('shapeFromDrag: short drags are clicks, rect/ellipse normalise the corner, pen keeps its path', () => {
  assert.equal(shapeFromDrag('rect', [10, 10], [11, 11]), null);
  const r = shapeFromDrag('rect', [50, 40], [10, 20], { color: '#000', width: 4 });
  assert.equal(r.type, 'rect');
  assert.deepEqual([r.x, r.y, r.w, r.h], [10, 20, 40, 20]);
  assert.equal(r.color, '#000');
  const e = shapeFromDrag('ellipse', [0, 0], [30, 10]);
  assert.deepEqual([e.x, e.y, e.w, e.h], [0, 0, 30, 10]);
  const l = shapeFromDrag('arrow', [0, 0], [20, 0]);
  assert.deepEqual([l.x1, l.y1, l.x2, l.y2], [0, 0, 20, 0]);
  const p = shapeFromDrag('pen', [0, 0], [5, 5], { points: [[0, 0], [2.26, 2], [5, 5]] });
  assert.deepEqual(p.points, [[0, 0], [2.3, 2], [5, 5]]);
  assert.equal(shapeFromDrag('eraser', [0, 0], [50, 50]), null);
  assert.ok(shapeFromDrag('line', [0, 0], [50, 50]).id);
});

test('textShape trims and refuses blank text', () => {
  assert.equal(textShape(1, 1, '   '), null);
  const t = textShape(10, 20, '  Harness ');
  assert.equal(t.type, 'text');
  assert.equal(t.text, 'Harness');
  assert.equal(t.size, 16);
});

test('hitTest: rect inside, ellipse corner miss, line near, pen segment, text box', () => {
  const rect = { type: 'rect', x: 10, y: 10, w: 20, h: 20, width: 2 };
  assert.ok(hitTest(rect, [15, 15]));
  assert.ok(!hitTest(rect, [50, 50]));
  const ell = { type: 'ellipse', x: 0, y: 0, w: 100, h: 100, width: 2 };
  assert.ok(hitTest(ell, [50, 50]));
  assert.ok(!hitTest(ell, [2, 2], 0));          // the corner of the bounding box is outside the ellipse
  const line = { type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, width: 2 };
  assert.ok(hitTest(line, [50, 4]));
  assert.ok(!hitTest(line, [50, 20]));
  const pen = { type: 'pen', points: [[0, 0], [10, 10], [20, 0]], width: 2 };
  assert.ok(hitTest(pen, [15, 5]));
  assert.ok(!hitTest(pen, [10, 40]));
  const text = { type: 'text', x: 10, y: 30, text: 'hello', size: 16 };
  assert.ok(hitTest(text, [20, 25]));
  assert.ok(!hitTest(text, [200, 25]));
});

test('shapeAt returns the topmost hit', () => {
  const a = { id: 'a', type: 'rect', x: 0, y: 0, w: 50, h: 50 };
  const b = { id: 'b', type: 'rect', x: 25, y: 25, w: 50, h: 50 };
  const scene = { v: 1, shapes: [a, b] };
  assert.equal(shapeAt(scene, [30, 30]).id, 'b');
  assert.equal(shapeAt(scene, [5, 5]).id, 'a');
  assert.equal(shapeAt(scene, [500, 500]), null);
});

test('scene edits are immutable and no-ops return the same object', () => {
  const s0 = emptyScene();
  const s1 = addShape(s0, { id: 'x', type: 'rect', x: 0, y: 0, w: 1, h: 1 });
  assert.notEqual(s0, s1);
  assert.equal(addShape(s1, null), s1);
  assert.equal(removeShape(s1, 'nope'), s1);
  const s2 = removeShape(s1, 'x');
  assert.equal(s2.shapes.length, 0);
  assert.equal(clearScene(s2), s2);
  assert.equal(clearScene(s1).shapes.length, 0);
  assert.ok(sceneEquals(s2, s0));
  assert.ok(!sceneEquals(s1, s0));
});

test('history: push dedupes, undo walks back, floor is the first scene, capped', () => {
  const s0 = emptyScene();
  const s1 = addShape(s0, { id: '1', type: 'rect', x: 0, y: 0, w: 1, h: 1 });
  let h = pushHistory([], s0);
  h = pushHistory(h, s0);
  assert.equal(h.length, 1);
  h = pushHistory(h, s1);
  assert.equal(h.length, 2);
  const u1 = undo(h);
  assert.equal(u1.scene, s0);
  assert.equal(u1.history.length, 1);
  const u2 = undo(u1.history);
  assert.equal(u2.scene, s0);
  assert.equal(u2.history.length, 1);
  let big = [];
  for (let i = 0; i < HISTORY_MAX + 20; i++) big = pushHistory(big, { v: 1, shapes: [{ id: String(i), type: 'rect' }] });
  assert.equal(big.length, HISTORY_MAX);
});

test('arrowHead points back from the tip; pointsToPath builds an SVG path', () => {
  const [h1, h2] = arrowHead({ x1: 0, y1: 0, x2: 100, y2: 0, width: 2 });
  assert.ok(h1[0] < 100 && h2[0] < 100);
  assert.ok(h1[1] > 0 !== h2[1] > 0);          // one above, one below the line
  assert.equal(pointsToPath([[0, 0], [10, 5]]), 'M0 0 L10 5');
});

test('sceneExtent covers every shape with a margin and has a floor', () => {
  assert.deepEqual(sceneExtent(emptyScene()), { width: 320, height: 200 });
  const s = { v: 1, shapes: [{ type: 'rect', x: 400, y: 300, w: 100, h: 50 }, { type: 'line', x1: 0, y1: 0, x2: 10, y2: 700, width: 2 }] };
  const ext = sceneExtent(s, 24);
  assert.equal(ext.width, 524);
  assert.equal(ext.height, 724);
  assert.deepEqual(bounds({ type: 'line', x1: 10, y1: 20, x2: 0, y2: 0 }), { x: 0, y: 0, w: 10, h: 20 });
});
