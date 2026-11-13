import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeLoopNative } from '../../src/native/loop-encoder.js';

const spec = { width: 320, height: 568, fps: 30, bitrate: 1000000, totalFrames: 2 };
function harness(append) {
  const frames = [], payloads = [], waits = [], aborted = [];
  let finished = false;
  const deps = {
    canvas: {}, renderFrame: (i) => frames.push(i),
    canvasToPngBase64: async () => 'frame-' + frames.at(-1),
    wait: async (ms) => waits.push(ms),
    plugin: {
      begin: async () => ({ sessionId: 'session' }),
      appendFrame: async (payload) => { payloads.push(payload); await append(payload, payloads.length); },
      finish: async () => { finished = true; return { path: 'file:///tmp/loop.mp4', bytes: 42 }; },
      abort: async (payload) => aborted.push(payload),
    },
  };
  return { deps, frames, payloads, waits, aborted, finished: () => finished };
}

test('native back-pressure retries the same rendered frame and timestamp, then completes', async () => {
  const h = harness(async (_, attempt) => {
    if (attempt < 3) throw Object.assign(new Error('busy'), { code: 'ENCODER_BUSY' });
  });
  const result = await encodeLoopNative(spec, h.deps);
  assert.equal(result.ok, true);
  assert.equal(result.framesEncoded, 2);
  assert.deepEqual(h.frames, [0, 1]);
  assert.deepEqual(h.payloads.map((p) => [p.index, p.pngBase64]), [[0,'frame-0'],[0,'frame-0'],[0,'frame-0'],[1,'frame-1']]);
  assert.deepEqual(h.waits, [16,16]);
  assert.equal(h.finished(), true);
  assert.equal(h.aborted.length, 0);
});

test('permanent native back-pressure has a bounded wait and aborts its session', async () => {
  const h = harness(async () => { throw Object.assign(new Error('busy'), { code: 'ENCODER_BUSY' }); });
  const result = await encodeLoopNative(spec, h.deps);
  assert.equal(result.ok, false);
  assert.equal(h.waits.length, 125);
  assert.deepEqual(h.frames, [0]);
  assert.deepEqual(h.aborted, [{sessionId:'session'}]);
  assert.equal(h.finished(), false);
});

test('native permanent errors abort immediately without retrying', async () => {
  const h = harness(async () => { throw new Error('writer failed'); });
  const result = await encodeLoopNative(spec, h.deps);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'writer failed');
  assert.deepEqual(h.waits, []);
  assert.deepEqual(h.aborted, [{sessionId:'session'}]);
});
