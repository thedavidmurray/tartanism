/*
 * ui/app.js — the playable breeder controller, now sitting ON the foundation:
 *   • SEED CAPTURE   — every litter records the CONCRETE integer seed (the
 *     Math.random-mixed nextSeed() output), built into a descriptor. Never the
 *     date. This is the load-bearing replay fact.
 *   • PERSISTENCE    — kept setts + lineage edges + last-litter descriptor go to
 *     IndexedDB, so the collection AND the current litter survive a hard reload.
 *   • DEEP LINK      — a #g= fragment reconstructs the sharer's EXACT litter and
 *     lands the viewer ready to Breed-from on the first tap.
 *   • SHARE          — Keep/Share builds a #g= URL for the current litter.
 *
 * The USER is the fitness function. Rendering uses the real engine renderer.
 */
import { wildLitter, breedLitter, makePin } from '../engine/game.js';
import { wildDescriptor, bredDescriptor } from '../genome/serialize.js';
import { reconstructLitter } from '../genome/replay.js';
import { consumeLocationHash } from '../genome/deeplink.js';
import { createStore } from '../store/persistence.js';
import { createKV } from '../store/kv.js';
import { renderInto, getTile } from './render.js';
import { createPreview } from './preview.js';
import { createModalStack } from './modal-stack.js';
import { exportSubject, mediaFilename, mediaSuccess, createExportGate } from './export-state.js';
import { renderSharePng } from './share-frame.js';
import { buildLoopSpec, exportLoop, renderLoopFrame } from './loop-export.js';
import { resolveBrowserMuxerFactory } from './loop-mux.js';
import { encodeLoopNative, isNativeLoopEncoderAvailable } from '../native/loop-encoder.js';
import { createBirthStage } from './birth-event.js';
import { dailyPrompt } from '../daily/prompt.js';
import { createStreak } from '../daily/streak.js';
import { initAppUrlOpen } from '../native/app-urlopen.js';
import { exportMedia, exportNativeVideo } from '../native/media.js';

const LITTER = 9;
const $ = (id) => document.getElementById(id);
const grid = $('grid'), tray = $('tray');
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

const store = createStore({ dbName: 'tartanism' });
const kv = createKV({ namespace: 'tartanism' });
const streak = createStreak(kv);

// ---- daily prompt (exogenous novelty clock) + streak counter -------------
async function renderDaily() {
  const bar = $('daily');
  if (!bar) return;
  const p = dailyPrompt();
  const el = $('dailyPrompt'); if (el) el.textContent = p.text;
  const c = $('streakCount'); if (c) c.textContent = String(await streak.current());
  bar.hidden = false;
}
// Engaging with today's prompt (Breed or Wild) counts once per calendar day.
async function markEngaged() {
  const n = await streak.record();
  const c = $('streakCount'); if (c) c.textContent = String(n);
}

// ---- deterministic session seed: date base + Math.random entropy, LCG step.
// The concrete integer nextSeed() returns is captured per litter (see descriptor
// construction in doWild/doBreed) — this is the ONLY thing that replays.
const today = new Date();
let seedCtr = (today.getFullYear() * 372 + (today.getMonth() + 1) * 31 + today.getDate()) * 1000
  + Math.floor(Math.random() * 1000);
const nextSeed = () => (seedCtr = (seedCtr * 1103515245 + 12345) >>> 0);

// ---- state ----
let litter = [];
let lastDescriptor = null;   // the captured descriptor for the on-screen litter
let gen = 0;
let wildness = 0.7;
let activePin = null;        // { gene, source } — the locked gene, or null
let pinnedId = null;         // id of the sett the pin was taken from (for the badge)
const selected = new Set();
const kept = [];
const byId = new Map();
let detailTarget = null;
const detail = $('settDetail');
const preview = createPreview({
  canvas: $('detailCanvas'), getTile, mkCanvas,
  onState: ({ playing, reduced }) => {
    $('detailPlay').textContent = reduced ? 'Motion off · reduced motion' : playing ? 'Pause motion' : 'Play motion';
    $('detailPlay').disabled = reduced;
    $('detailPlay').setAttribute('aria-pressed', String(playing && !reduced));
  },
});
const modals = createModalStack({ onChange: (top) => {
  preview.cover(top !== detail || !!exportGate.active);
  (top || document.body).appendChild($('toast'));
} });
[detail, $('keepCeremonyScrim'), $('pinScrim')].forEach((dialog) => modals.bind(dialog));
const previewResize = new ResizeObserver(() => preview.resize());
previewResize.observe($('detailCanvas'));

function syncDetail() {
  if (!detailTarget) return;
  const ind = detailTarget;
  $('detailTitle').textContent = ind.name || 'Untitled sett';
  $('detailMeta').textContent = `${shortSeed(ind)} · Generation ${ind.gen || 0}`;
  $('detailThreadcount').textContent = ind.threadcount;
  $('detailCanvas').setAttribute('aria-label', `Tartan preview: ${ind.name || shortSeed(ind)}`);
  const isKept = kept.some((item) => item.id === ind.id);
  $('detailKeep').textContent = isKept ? 'Kept ♥ · Remove' : 'Keep ♥';
  $('detailKeep').setAttribute('aria-pressed', String(isKept));
  $('detailParent').textContent = selected.has(ind.id) ? 'Parent selected ✓' : 'Select as parent';
  $('detailParent').setAttribute('aria-pressed', String(selected.has(ind.id)));
}
function openDetail(ind) {
  if (!modals.open(detail, () => { preview.close(); detailTarget = null; })) return;
  detailTarget = kept.find((item) => item.id === ind.id) || ind;
  syncDetail();
  preview.open(detailTarget);
}
$('detailClose').addEventListener('click', () => modals.close(detail));
$('detailPlay').addEventListener('click', () => preview.toggle());
$('detailKeep').addEventListener('click', () => detailTarget && toggleKeep(detailTarget));
$('detailParent').addEventListener('click', () => detailTarget && toggleSelect(detailTarget));
$('detailCopy').addEventListener('click', () => detailTarget && copySeed(detailTarget));
$('detailPin').addEventListener('click', () => detailTarget && openPinMenu(detailTarget));
$('detailCard').addEventListener('click', () => exportCard(detailTarget));
$('detailLoop').addEventListener('click', () => exportLoopMp4(detailTarget));

function parentButton(ind) {
  const button = document.createElement('button');
  button.className = 'tick'; button.textContent = '✓';
  button.setAttribute('aria-label', `Select ${ind.name || shortSeed(ind)} as parent`);
  button.setAttribute('aria-pressed', String(selected.has(ind.id)));
  button.addEventListener('click', (event) => { event.stopPropagation(); toggleSelect(ind); });
  return button;
}
function openButton(ind) {
  const button = document.createElement('button');
  button.className = 'open-sett';
  button.setAttribute('aria-label', `Explore ${ind.name || shortSeed(ind)}`);
  button.addEventListener('click', () => openDetail(ind));
  attachLongPress(button, () => openPinMenu(ind));
  return button;
}


// ---------------------------------------------------------------------------
// LITTER grid
// ---------------------------------------------------------------------------
function shortSeed(ind) { return 'seed ' + (ind.seed >>> 0).toString(36); }

function buildCell(ind) {
  const cell = document.createElement('div');
  cell.className = 'cell' + (selected.has(ind.id) ? ' sel' : '')
    + (pinnedId === ind.id ? ' pinned' : '');
  cell.dataset.id = ind.id;
  const canvas = document.createElement('canvas');
  cell.appendChild(canvas);

  const badge = document.createElement('div');
  badge.className = 'pinbadge';
  badge.textContent = '◆ ' + (activePin ? activePin.gene : '');
  cell.appendChild(badge);

  cell.appendChild(openButton(ind));

  if (ind.parents && ind.parents.length) {
    const lin = document.createElement('div');
    lin.className = 'lin';
    lin.textContent = `gen ${ind.gen} · ${ind.parents.join('×')}`;
    cell.appendChild(lin);
  }
  cell.appendChild(parentButton(ind));

  const meta = document.createElement('div');
  meta.className = 'meta';
  const chip = document.createElement('button');
  chip.className = 'seedchip';
  chip.innerHTML = '<span class="seedlbl">seed</span><span class="seedval"></span>';
  chip.lastChild.textContent = (ind.seed >>> 0).toString(36);
  chip.addEventListener('click', (e) => { e.stopPropagation(); copySeed(ind); });
  const keep = document.createElement('button');
  keep.className = 'keep' + (kept.some((k) => k.id === ind.id) ? ' on' : '');
  keep.textContent = '♥';
  keep.setAttribute('aria-label', `Keep ${ind.name || shortSeed(ind)}`);
  keep.setAttribute('aria-pressed', String(kept.some((item) => item.id === ind.id)));
  chip.setAttribute('aria-label', `Copy ${shortSeed(ind)}`);
  keep.addEventListener('click', (e) => { e.stopPropagation(); toggleKeep(ind); });
  meta.appendChild(chip); meta.appendChild(keep);
  cell.appendChild(meta);

  requestAnimationFrame(() => {
    const r = cell.getBoundingClientRect();
    renderInto(canvas, ind, r.width, r.height);
  });
  return cell;
}

function renderLitter() {
  grid.innerHTML = '';
  for (const ind of litter) { byId.set(ind.id, kept.find((item) => item.id === ind.id) || ind); grid.appendChild(buildCell(ind)); }
  updateSelUI();
}

// ---------------------------------------------------------------------------
// BIRTH EVENT — one reusable sequence for BOTH Breed and Wild (and idle life).
// buildCell is wrapped so the stage registers each offspring in byId (so tap-
// select keeps working after a hatch).
// ---------------------------------------------------------------------------
const birthStage = createBirthStage({
  grid,
  buildCell: (ind) => { byId.set(ind.id, ind); return buildCell(ind); },
  onDone: () => updateSelUI(),
});

// ---------------------------------------------------------------------------
// SELECT / KEEP / actions
// ---------------------------------------------------------------------------
function toggleSelect(ind) {
  byId.set(ind.id, kept.find((item) => item.id === ind.id) || ind);
  if (selected.has(ind.id)) selected.delete(ind.id); else selected.add(ind.id);
  updateSelUI();
}

function syncSettControls() {
  [grid, tray].forEach((container) => container.querySelectorAll('[data-id]').forEach((cell) => {
    const id = cell.dataset.id, isSelected = selected.has(id), isKept = kept.some((ind) => ind.id === id);
    cell.classList.toggle('sel', isSelected);
    cell.querySelector('.tick')?.setAttribute('aria-pressed', String(isSelected));
    const heart = cell.querySelector('.keep');
    if (heart) { heart.classList.toggle('on', isKept); heart.setAttribute('aria-pressed', String(isKept)); }
  }));
  syncDetail();
}

function updateSelUI() {
  syncSettControls();
  const n = selected.size;
  $('selcount').innerHTML = n === 0 ? 'Nothing selected'
    : `<b>${n}</b> parent${n > 1 ? 's' : ''} selected — breed to blend their genes`;
  $('breedBtn').disabled = n === 0;
  $('gen').textContent = gen === 0 ? 'Wild · Gen 0' : `Gen ${gen}`;
}

// ---------------------------------------------------------------------------
// TRAIT PINNING (T16) — tap-and-hold a sett to LOCK one gene (palette OR
// stripe-rhythm OR proportions). The pinned gene carries into every future
// litter (breed AND wild) while everything else keeps breeding wild.
// ---------------------------------------------------------------------------
function attachLongPress(el, onHold, ms = 450) {
  let timer = null, sx = 0, sy = 0;
  const start = (x, y) => {
    sx = x; sy = y;
    timer = setTimeout(() => { timer = null; el.dataset.suppressClick = '1'; onHold(); }, ms);
  };
  const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
  el.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; el.dataset.suppressClick = '0'; cancel(); start(e.clientX, e.clientY); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointermove', (e) => {
    if (!timer) return;
    if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) cancel();
  });
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('pointerleave', cancel);
  // swallow the click-to-select that a browser fires after a long-press hold
  el.addEventListener('click', (e) => {
    if (el.dataset.suppressClick === '1') { e.stopImmediatePropagation(); e.preventDefault(); el.dataset.suppressClick = '0'; }
  }, true);
}

const pinScrim = $('pinScrim');
let pinMenuTarget = null;
function openPinMenu(ind) {
  if (modals.open(pinScrim, () => { pinMenuTarget = null; })) pinMenuTarget = ind;
}
function closePinMenu() { modals.close(pinScrim); }

function setPin(gene, ind) {
  activePin = makePin(gene, ind);
  pinnedId = ind.id;
  syncPinUI();
  renderLitter();          // repaint so the badge shows on the pinned sett
  toast(`Pinned ${gene} ◆`);
}
function clearPin() {
  activePin = null; pinnedId = null;
  syncPinUI();
  renderLitter();
  toast('Unpinned — full variation');
}
function syncPinUI() {
  const bar = $('pinstatus'); if (!bar) return;
  if (activePin) {
    bar.classList.add('on');
    const t = $('pinstatusText');
    if (t) t.textContent = `Pinned · ${activePin.gene}`;
  } else {
    bar.classList.remove('on');
  }
}

if (pinScrim) {
  pinScrim.querySelectorAll('.gene').forEach((btn) => {
    btn.addEventListener('click', () => { const g = btn.dataset.gene; const t = pinMenuTarget; closePinMenu(); if (t) setPin(g, t); });
  });
  const cancelBtn = $('pinCancel'); if (cancelBtn) cancelBtn.addEventListener('click', closePinMenu);
  pinScrim.addEventListener('click', (e) => { if (e.target === pinScrim) closePinMenu(); });
}
const pinClearBtn = $('pinClear'); if (pinClearBtn) pinClearBtn.addEventListener('click', clearPin);

// ---------------------------------------------------------------------------
// KEEP CEREMONY (T17) — heart-tap → pause + bloom + name field
// Reuses the T9 bloom (birth-event) to animate the sett's weave into a card,
// then asks for a name. Respects reduced-motion.
// ---------------------------------------------------------------------------
const keepScrim = $('keepCeremonyScrim');
const keepCanvas = $('keepBloomCanvas');
const keepStage = $('keepBloomStage');
const keepForm  = $('keepForm');
const keepInput = $('keepNameInput');

let keepTarget = null;
let ceremonyTimer = null;
let savingKeep = false;

function openCeremony(ind) {
  if (!modals.open(keepScrim, () => {
    clearTimeout(ceremonyTimer);
    keepTarget = null;
  })) return;
  keepTarget = ind;
  keepInput.value = ind.name || '';
  keepForm.hidden = true;
  $('keepBtnCancel').focus();

  // render the sett's weave into the bloom canvas
  const sz = keepStage.clientWidth || 300;
  keepCanvas.width = sz * (window.devicePixelRatio || 1);
  keepCanvas.height = sz * (window.devicePixelRatio || 1);
  keepCanvas.style.width = sz + 'px';
  keepCanvas.style.height = sz + 'px';
  renderInto(keepCanvas, ind, sz, sz);

  // BLOOM animation — reusable T9 feel, scaled down to a single card reveal
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Restart the bloom animation by removing and re-adding the class
  keepStage.classList.remove('bloom-in');
  void keepStage.offsetWidth;

  if (reduced) {
    // instant reveal — no scale/brightness keyframe
    keepForm.hidden = false;
    keepInput.focus();
  } else {
    keepStage.classList.add('bloom-in');
    // after the bloom settles (~620ms), reveal the form
    ceremonyTimer = setTimeout(() => {
      if (!keepScrim.open || keepTarget !== ind) return;
      keepForm.hidden = false;
      keepInput.focus();
    }, 620);
  }
}

function closeCeremony() { modals.close(keepScrim); }

async function confirmKeep(nameOverride) {
  const ind = keepTarget;
  if (!ind || savingKeep) return;
  const name = (nameOverride !== undefined ? nameOverride : keepInput.value.trim()) || null;
  const saved = { ...ind, name };
  savingKeep = true;
  $('keepBtnSave').disabled = $('keepBtnSkip').disabled = true;
  try {
    if (ind.parents?.length) await store.saveLineageEdge(ind.id, ind.parents);
    await store.saveKept(saved);
    Object.assign(ind, saved);
    const existing = kept.findIndex((item) => item.id === ind.id);
    if (existing >= 0) kept[existing] = ind; else kept.unshift(ind);
    byId.set(ind.id, ind);
    if (detailTarget?.id === ind.id) detailTarget = ind;
    // A Back gesture during saving must not close a subsequently opened sheet.
    if (keepTarget === ind && keepScrim.open) closeCeremony();
    renderTray();
    syncSettControls();
    toast(name ? `Kept “${name}” ♥` : 'Kept ♥');
  } catch (error) {
    console.error('Keep failed', error);
    toast('Could not save this sett. Please try again.');
  } finally {
    savingKeep = false;
    $('keepBtnSave').disabled = $('keepBtnSkip').disabled = false;
  }
}

// wire ceremony buttons
$('keepBtnSave').addEventListener('click', () => confirmKeep());
$('keepBtnSkip').addEventListener('click', () => confirmKeep(null));
$('keepBtnCancel').addEventListener('click', closeCeremony);
keepScrim.addEventListener('click', (e) => { if (e.target === keepScrim) closeCeremony(); });
keepInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirmKeep(); });

let removingKeep = false;
async function toggleKeep(ind) {
  if (removingKeep || savingKeep) return;
  const i = kept.findIndex((item) => item.id === ind.id);
  if (i < 0) { openCeremony(ind); return; }
  removingKeep = true;
  try {
    await store.removeKept(ind.id);
    kept.splice(i, 1);
    renderTray();
    syncSettControls();
    toast('Removed from collection');
  } catch (error) {
    console.error('Remove failed', error);
    toast('Could not remove this sett. Please try again.');
  } finally { removingKeep = false; }
}

function renderTray() {
  $('trayCount').textContent = String(kept.length);
  if (kept.length === 0) { tray.innerHTML = '<div class="empty">Tap ♥ on a sett to keep it here.</div>'; return; }
  tray.innerHTML = '';
  for (const ind of kept) {
    const t = document.createElement('div');
    t.className = 't' + (selected.has(ind.id) ? ' sel' : '');
    t.dataset.id = ind.id;
    const c = document.createElement('canvas'); t.appendChild(c);
    if (ind.name) {
      const nm = document.createElement('div');
      nm.className = 'keep-name-chip';
      nm.textContent = ind.name;
      t.appendChild(nm);
    }
    t.appendChild(openButton(ind));
    t.appendChild(parentButton(ind));
    tray.appendChild(t);
    requestAnimationFrame(() => { const r = t.getBoundingClientRect(); renderInto(c, ind, r.width, r.height); });
  }
}

async function persistLastLitter() {
  lastDescriptor.gen = gen;
  await store.saveLastLitter(lastDescriptor);
}

function doBreed() {
  const selIds = [...selected];
  const parents = selIds.map((id) => byId.get(id)).filter(Boolean);
  if (!parents.length) return;
  // the FIRST-tapped selection is the "top pick" — its strongest inheritor glows.
  const topParent = byId.get(selIds[0]) || parents[0];
  const parentCells = [...grid.querySelectorAll('.cell.sel')];
  window.scrollTo({ top: 0, behavior: 'smooth' });

  gen += 1;
  const seed = nextSeed();                         // CONCRETE captured seed
  litter = breedLitter(parents, { seed, size: LITTER, wildness, pin: activePin });
  lastDescriptor = bredDescriptor(parents.map((p) => p.threadcount), { seed, size: LITTER, wildness, pin: activePin });
  persistLastLitter();
  selected.clear();
  updateSelUI();
  birthStage.play({ litter, topParent, parentCells });
  markEngaged();
  toast(parents.length === 1 ? 'Bred from 1 favorite' : `Bred from ${parents.length} favorites`);
}

function doWild() {
  // the whole board winds up on a wild reroll (no single top pick → nothing glows)
  const parentCells = [...grid.querySelectorAll('.cell')];
  window.scrollTo({ top: 0, behavior: 'smooth' });

  gen = 0;
  const seed = nextSeed();                          // CONCRETE captured seed
  litter = wildLitter({ seed, size: LITTER, pin: activePin });
  lastDescriptor = wildDescriptor(seed, LITTER, activePin);
  persistLastLitter();
  selected.clear();
  updateSelUI();
  birthStage.play({ litter, topParent: null, parentCells });
  markEngaged();
  toast('Wild litter ⟳');
}

async function copySeed(ind) {
  const payload = `${ind.threadcount}  ·  seed ${(ind.seed >>> 0).toString(36)}`;
  try { await navigator.clipboard.writeText(payload); toast('Seed copied'); }
  catch { toast('Could not copy. Your seed and threadcount are shown in the sett details.'); }
}

// A WKWebView's capacitor://localhost URL cannot be opened by someone else.
// Share the actual image instead of copying an unusable local deep link.
async function doShare() { await exportCard(); }

// ---------------------------------------------------------------------------
// SHARE CARD (T11) — the signature before/after artifact.
// Trace a result's WILD ANCESTOR up the in-session lineage (parents live in
// byId), then composite ancestor→result into a fixed-dimension PNG with the
// crown + always-on Tartanism watermark, and download it.
// ---------------------------------------------------------------------------


function traceAncestor(result) {
  let cur = result, depth = 0;
  while (cur && cur.parents && cur.parents.length && depth < 64) {
    const p = byId.get(cur.parents[0]);
    if (!p || p === cur) break;
    cur = p; depth += 1;
  }
  return cur || result;
}

// The selected/detail sett is captured before the first await.
function cardSubject(viewed = detailTarget) {
  return exportSubject({ viewed, selected, kept, byId, litter });
}
const exportGate = createExportGate((active) => {
  document.querySelectorAll('[data-export]').forEach((button) => { button.disabled = !!active; });
  $('detailStatus').textContent = active ? (active.kind === 'loop' ? 'Preparing your MP4… Keep the app open.' : 'Preparing your card…') : '';
  detail.setAttribute('aria-busy', String(!!active));
  preview.cover(!!active || modals.top !== detail);
});

async function exportCard(viewed) {
  const result = cardSubject(viewed);
  if (!result) { toast('Choose a sett to share'); return; }
  await exportGate.run('card', result, async (subject) => {
    try {
      const { blob } = await renderSharePng(mkCanvas, {
        ancestor: traceAncestor(subject), result: subject, gens: subject.gen || 0,
        link: 'https://edgelesslab.com/support/', name: subject.name || null,
      });
      const outcome = await exportMedia(blob, mediaFilename(subject, 'png'), 'image');
      toast(mediaSuccess('Card', outcome));
    } catch (error) {
      console.error('Card export failed', error);
      toast('Could not save your card. Check photo access and free space, then try again.');
    }
  });
}

async function exportLoopMp4(viewed) {
  const result = cardSubject(viewed);
  if (!result) { toast('Choose a sett to export'); return; }
  await exportGate.run('loop', result, async (subject) => {
    try {
      const spec = buildLoopSpec({ genome: subject, link: 'https://edgelesslab.com/support/', name: subject.name || null });
      const source = mkCanvas(spec.width, spec.height);
      const filename = mediaFilename(subject, 'mp4');
      toast('Preparing your MP4…');
      let muxerFactory = null;
      try { muxerFactory = await resolveBrowserMuxerFactory(); } catch { /* try native */ }
      let outcome;
      if (muxerFactory) {
        const result = await exportLoop({ spec, deps: { muxerFactory, getCanvas: () => source, mkCanvas } });
        if (result.ok) outcome = await exportMedia(new Blob([result.buffer], { type: 'video/mp4' }), filename, 'video');
        else if (isNativeLoopEncoderAvailable()) outcome = await nativeLoopExport(spec, source);
        else {
          toast('MP4 export is unavailable in this browser. You can still share a card.');
          return;
        }
      } else if (isNativeLoopEncoderAvailable()) outcome = await nativeLoopExport(spec, source);
      else { toast('MP4 export is unavailable here. You can still share a card.'); return; }
      toast(mediaSuccess('Loop', outcome));
    } catch (error) {
      console.error('Loop export failed', error);
      toast('Could not save your MP4. Check photo access and free space, then try again.');
    }
  });
}

// native (Capacitor AVAssetWriter) path — used when WKWebView lacks WebCodecs.
async function nativeLoopExport(spec, source) {
  const ctx = source.getContext('2d');
  const pngB64 = (canvas) => new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('toBlob null'));
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1]); // strip data: prefix
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    }, 'image/png');
  });
  const tile = getTile(spec.genome);
  const r = await encodeLoopNative(spec, {
    canvas: source,
    renderFrame: (i) => renderLoopFrame(ctx, spec, i, tile, mkCanvas),
    canvasToPngBase64: pngB64,
  });
  if (r.ok) {
    return exportNativeVideo(r.path);
  }
  throw new Error(r.reason || 'Native loop failed');
}

// ---- toast ----
let toastTimer;
function toast(msg) {
  const el = $('toast');
  (modals.top || document.body).appendChild(el);
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 4500);
}

// ---- wildness dial ----
function wildLabel(w) {
  const tag = w < 0.2 ? 'subtle' : w < 0.45 ? 'gentle' : w < 0.7 ? 'lively' : w < 0.9 ? 'hot' : 'chaos';
  return `${w.toFixed(2)} · ${tag}`;
}
const wildInput = $('wild');
function syncWild() {
  wildness = wildInput.value / 100;
  wildInput.style.setProperty('--fill', wildInput.value + '%');
  $('wildout').textContent = wildLabel(wildness);
}
wildInput.addEventListener('input', syncWild);

$('breedBtn').addEventListener('click', doBreed);
$('wildBtn').addEventListener('click', doWild);
const shareBtn = $('shareBtn');
if (shareBtn) shareBtn.addEventListener('click', doShare);
const cardBtn = $('cardBtn');
if (cardBtn) cardBtn.addEventListener('click', () => exportCard());
const loopBtn = $('loopBtn');
if (loopBtn) loopBtn.addEventListener('click', () => exportLoopMp4());

// re-render canvases on resize
let rsTimer;
window.addEventListener('resize', () => {
  clearTimeout(rsTimer);
  rsTimer = setTimeout(() => {
    document.querySelectorAll('.cell, .tray .t').forEach((cell) => {
      const ind = byId.get(cell.dataset.id); const cv = cell.querySelector('canvas');
      if (ind && cv) { const r = cell.getBoundingClientRect(); renderInto(cv, ind, r.width, r.height); }
    });
  }, 180);
});

// ---------------------------------------------------------------------------
// BOOT: deep link > persisted last litter > fresh wild. Always rehydrate the
// kept collection so a hard reload restores the sett.
// ---------------------------------------------------------------------------
async function restoreCollection() {
  try {
    const col = await store.loadCollection();
    for (const ind of col) { kept.push(ind); byId.set(ind.id, ind); }
    renderTray();
  } catch { /* first run / no store */ }
}

async function boot() {
  syncWild();
  await renderDaily();
  await restoreCollection();

  // 1) shared deep link wins — reconstruct the sharer's EXACT litter
  const deep = consumeLocationHash({ clear: true });
  if (deep) {
    litter = deep.litter;
    lastDescriptor = deep.descriptor;
    gen = deep.descriptor.gen || (deep.descriptor.kind === 'bred' ? 1 : 0);
    await persistLastLitter();   // a shared litter survives a reload too
    renderLitter();
    toast('Opened a shared sett — tap ♥ or Breed');
    return;
  }

  // 2) restore the last on-screen litter from its persisted descriptor
  try {
    const last = await store.loadLastLitter();
    if (last) {
      litter = reconstructLitter(last);
      lastDescriptor = last;
      gen = last.gen || 0;
      renderLitter();
      return;
    }
  } catch { /* fall through */ }

  // 3) fresh wild
  doWild();
}

boot();

// 4) Native Universal Link listener — when the app is opened via a Tartanism
// share link, @capacitor/app fires appUrlOpen. Wire it now so the app responds.
initAppUrlOpen({
  onLitter: (descriptor, reconstructed) => {
    birthStage.stop();
    selected.clear();
    litter = reconstructed;
    lastDescriptor = descriptor;
    gen = descriptor.gen || (descriptor.kind === 'bred' ? 1 : 0);
    persistLastLitter();
    renderLitter();
  },
  toast: toast,
});
window.__breeder = {
  get litter() { return litter; }, get kept() { return kept; }, get descriptor() { return lastDescriptor; },
  get pin() { return activePin; }, get selected() { return [...selected]; },
  get viewed() { return detailTarget; }, exportCard, exportLoopMp4, traceAncestor,
  // test/debug hooks for the pinning flow
  _setPin: (gene, ind) => setPin(gene, ind || litter[0]), _clearPin: clearPin, doWild, doBreed,
};
