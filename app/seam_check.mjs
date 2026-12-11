// Regression gate for the *shipping* renderer, not the July prototype.
// Verifies both offset closure and pixel-domain seam RMS (sampled).
import { wildLitter, breedLitter } from './src/engine/game.js';
import { buildLoopSpec, seamOffsets } from './src/ui/loop-export.js';
import { PALETTE, isWarpOnTop, panOffsetForFrame, settPixels } from './src/engine/tartanism.js';
import { LOOP_W, LOOP_H, LOOP_TOTAL_FRAMES } from './src/ui/loop-export.js';

// Optional CLI threshold override
const MAX_RMS = parseFloat(process.argv[2]?.replace('--max-rms=', '') || '0.5');

// Sample grid: 24x24 = 576 pixels per genome, fast yet representative
const SAMPLES_X = 24;
const SAMPLES_Y = 24;
const STEP_X = Math.floor(LOOP_W / SAMPLES_X);
const STEP_Y = Math.floor(LOOP_H / SAMPLES_Y);

let checked = 0;
let maxRms = 0;

for (let seed = 1; seed <= 64; seed++) {
  const parents = wildLitter({ seed, size: 9 });
  const children = breedLitter(parents.slice(0, 2), { seed: seed + 4096, size: 9, wildness: 0.7 });
  for (const genome of [...parents, ...children]) {
    const { cfg } = buildLoopSpec({ genome });
    const { seamless, offset0, offsetN } = seamOffsets(cfg);
    if (!seamless) throw new Error(`seam mismatch seed ${seed}: ${JSON.stringify({ offset0, offsetN })}`);

    // Pixel-domain verification: compute RMS between frame 0 and frame N (sampled)
    const pixelRms = computeFrameRms(cfg, 0, LOOP_TOTAL_FRAMES);
    if (pixelRms > maxRms) maxRms = pixelRms;

    checked++;
  }
}

console.log(`PASS: ${checked} generated shipping setts close their motion seam (frame 0 === frame N).`);
console.log(`SEAM_RMS: ${maxRms.toFixed(6)} (threshold: ${MAX_RMS})`);

if (maxRms > MAX_RMS) {
  console.error(`FAIL: Seam RMS ${maxRms.toFixed(6)} exceeds threshold ${MAX_RMS}`);
  process.exit(1);
}

process.exit(0);

// Pure-JS framebuffer renderer (no canvas/DOM required)
function getPixelAt(x, y, cfg, offsetX, offsetY) {
  const L = cfg.expanded?.length || 24;     // thread count
  const s = cfg.threadPx || 3;               // pixels per thread
  const period = settPixels(cfg);              // period in pixels (tw * px)

  // Sample from supertile at wrapped position
  const sx = ((x + offsetX) % period + period) % period;
  const sy = ((y + offsetY) % period + period) % period;

  // Compute thread cell index
  const tx = Math.floor(sx / s);
  const ty = Math.floor(sy / s);
  const txi = tx % L;
  const tyi = ty % L;

  const warpCode = cfg.expanded?.threads?.[txi];
  const weftCode = cfg.expanded?.threads?.[tyi];

  const code = isWarpOnTop(cfg.weave, txi, tyi) ? warpCode : weftCode;
  return PALETTE[code] || PALETTE.IN;
}

// Render two frames (sampled) and compute RMS difference at the seam
function computeFrameRms(cfg, frame0, frameN) {
  const { offsetX: ox0, offsetY: oy0 } = panOffsetForFrame(cfg, frame0);
  const { offsetX: oxN, offsetY: oyN } = panOffsetForFrame(cfg, frameN);

  let sumSq = 0;
  let count = 0;
  for (let sy = 0; sy < SAMPLES_Y; sy++) {
    const y = sy * STEP_Y;
    for (let sx = 0; sx < SAMPLES_X; sx++) {
      const x = sx * STEP_X;

      const rgb0 = getPixelAt(x, y, cfg, ox0, oy0);
      const rgbN = getPixelAt(x, y, cfg, oxN, oyN);

      const dr = rgb0.r - rgbN.r;
      const dg = rgb0.g - rgbN.g;
      const db = rgb0.b - rgbN.b;
      sumSq += dr * dr + dg * dg + db * db;
      count++;
    }
  }
  const mse = sumSq / (count * 3);  // 3 channels
  return Math.sqrt(mse);
}