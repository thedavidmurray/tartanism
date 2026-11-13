import { buildLoopSpec, renderLoopFrame } from './loop-export.js';

// One animation clock per detail view. Visibility and modal coverage suspend it
// without losing the user's play/pause choice. No work survives close().
export function createPreview({ canvas, getTile, mkCanvas, onState = () => {},
  raf = (fn) => requestAnimationFrame(fn), caf = (id) => cancelAnimationFrame(id),
  doc = document, motion = matchMedia('(prefers-reduced-motion: reduce)'),
  render = renderLoopFrame, pixelRatio = () => window.devicePixelRatio || 1 } = {}) {
  let spec = null, tile = null, request = null, playing = true, covered = false;
  let elapsed = 0, previous = null, lastFrame = -1;
  const runnable = () => !!spec && playing && !covered && !doc.hidden && !motion.matches;
  function stop() {
    if (request !== null) caf(request);
    request = null;
    previous = null;
  }
  function draw(frame) {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / spec.width, 0, 0, canvas.height / spec.height, 0, 0);
    ctx.imageSmoothingEnabled = false;
    render(ctx, spec, frame, tile, mkCanvas);
    lastFrame = frame;
  }
  function tick(now) {
    request = null;
    if (!runnable()) return;
    if (previous !== null) elapsed += Math.min(now - previous, 100);
    previous = now;
    const frame = Math.floor(elapsed * spec.fps / 1000) % spec.totalFrames;
    if (frame !== lastFrame) draw(frame);
    request = raf(tick);
  }
  function sync() {
    stop();
    if (runnable()) request = raf(tick);
    onState({ playing, reduced: motion.matches });
  }
  function resize() {
    if (!spec) return;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const scale = Math.min(pixelRatio(), 2, 900 / Math.max(box.width, box.height));
    canvas.width = Math.max(1, Math.round(box.width * scale));
    canvas.height = Math.max(1, Math.round(box.height * scale));
    // Match the thumbnail's 1.6 periods across the shorter edge.
    const unit = tile.width * 1.6 / Math.min(box.width, box.height);
    spec.width = spec.cfg.width = box.width * unit;
    spec.height = spec.cfg.height = box.height * unit;
    draw(Math.floor(elapsed * spec.fps / 1000) % spec.totalFrames);
  }
  const visibility = () => sync();
  doc.addEventListener('visibilitychange', visibility);
  motion.addEventListener('change', visibility);
  return {
    open(ind) {
      stop();
      tile = getTile(ind);
      spec = buildLoopSpec({ genome: ind });
      spec.watermark.present = false;
      elapsed = 0; lastFrame = -1; playing = true;
      resize(); sync();
    },
    close() { stop(); spec = null; tile = null; },
    resize,
    toggle() { playing = !playing; sync(); },
    cover(value) { covered = value; sync(); },
    destroy() {
      this.close();
      doc.removeEventListener('visibilitychange', visibility);
      motion.removeEventListener('change', visibility);
    },
  };
}
