import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPreview } from '../../src/ui/preview.js';
import { wildLitter } from '../../src/engine/game.js';

function eventSource(props = {}) {
  const listeners = new Map();
  return { ...props, addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name) => listeners.delete(name), emit: (name) => listeners.get(name)?.() };
}
function harness(reduced = false) {
  const doc = eventSource({ hidden: false }), motion = eventSource({ matches: reduced });
  const queue = new Map(), renders = [], tile = { width: 300 }, states = [];
  let sequence = 0, tileReads = 0, box = { width: 360, height: 520 };
  const ctx = { setTransform() {} };
  const canvas = { getContext: () => ctx, getBoundingClientRect: () => box };
  const preview = createPreview({ canvas, doc, motion,
    getTile: () => { tileReads++; return tile; }, mkCanvas: () => assert.fail('tile recreated'),
    raf: (fn) => { queue.set(++sequence, fn); return sequence; }, caf: (id) => queue.delete(id),
    pixelRatio: () => 3,
    render: (context, spec, frame, passedTile) => { assert.equal(passedTile, tile); renders.push({ frame, width: spec.width }); },
    onState: (state) => states.push(state),
  });
  return { preview, doc, motion, queue, renders, states, canvas, tileReads: () => tileReads,
    resize: (width, height) => { box = { width, height }; preview.resize(); },
    tick: (time) => { const [[id, fn]] = queue; queue.delete(id); fn(time); },
  };
}
const ind = wildLitter({ seed: 42, size: 1 })[0];

test('preview caches tile, throttles frames, bounds resolution and survives resize', () => {
  const h = harness(); h.preview.open(ind);
  assert.equal(h.queue.size, 1); assert.equal(h.tileReads(), 1);
  assert.ok(h.canvas.height <= 900);
  h.tick(0); h.tick(16); h.tick(34);
  assert.deepEqual(h.renders.map((r) => r.frame), [0, 1]);
  h.resize(520, 360);
  assert.equal(h.tileReads(), 1); assert.equal(h.queue.size, 1);
  assert.ok(h.canvas.width <= 900);
  h.preview.close(); assert.equal(h.queue.size, 0);
  const count = h.renders.length; h.preview.resize(); assert.equal(h.renders.length, count);
});

test('pause, hidden tab and a covering modal suspend RAF without losing pause choice', () => {
  const h = harness(); h.preview.open(ind);
  h.preview.toggle(); assert.equal(h.queue.size, 0);
  h.doc.hidden = true; h.doc.emit('visibilitychange');
  h.doc.hidden = false; h.doc.emit('visibilitychange'); assert.equal(h.queue.size, 0);
  h.preview.toggle(); assert.equal(h.queue.size, 1);
  h.preview.cover(true); assert.equal(h.queue.size, 0);
  h.preview.cover(false); assert.equal(h.queue.size, 1);
  h.doc.hidden = true; h.doc.emit('visibilitychange'); assert.equal(h.queue.size, 0);
  h.doc.hidden = false; h.doc.emit('visibilitychange'); assert.equal(h.queue.size, 1);
  h.preview.close(); h.doc.emit('visibilitychange'); assert.equal(h.queue.size, 0);
});

test('reduced motion renders a still and live preference changes cancel queued animation', () => {
  const h = harness(true); h.preview.open(ind);
  assert.equal(h.renders.length, 1); assert.equal(h.queue.size, 0);
  h.motion.matches = false; h.motion.emit('change'); assert.equal(h.queue.size, 1);
  h.motion.matches = true; h.motion.emit('change'); assert.equal(h.queue.size, 0);
  h.preview.destroy(); h.motion.matches = false; h.motion.emit('change'); assert.equal(h.queue.size, 0);
});
