import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createModalStack } from '../../src/ui/modal-stack.js';

function harness() {
  const listeners = {}, states = [{ existing: 'preserved' }], changes = [];
  let index = 0, queuedBack = false, focused = 0;
  const doc = { body: { style: { cssText: 'color: red;' } }, activeElement: { isConnected: true, focus: () => focused++ } };
  const win = { scrollY: 215, scrollTo: (...args) => { win.scroll = args; }, addEventListener: (name, fn) => { listeners[name] = fn; },
    history: { get state() { return states[index]; }, pushState(state) { states.splice(++index); states[index] = state; },
      replaceState(state) { states[index] = state; }, back() { queuedBack = true; } } };
  const stack = createModalStack({ win, doc, onChange: (top) => changes.push(top?.id || null) });
  const dialog = (id) => ({ id, open: false, showModal() { this.open = true; }, close() { this.open = false; }, addEventListener(name, fn) { this[name] = fn; } });
  return { stack, win, doc, changes, dialog, focused: () => focused,
    back() { if (!queuedBack) win.history.back(); queuedBack = false; index = Math.max(0, index - 1); listeners.popstate(); },
    forward() { index = Math.min(states.length - 1, index + 1); listeners.popstate(); },
  };
}

test('nested modal Back/Escape restores focus and unlocks scroll only after final close', () => {
  const h = harness(), detail = h.dialog('detail'), keep = h.dialog('keep');
  let closes = 0;
  h.stack.bind(keep);
  h.stack.open(detail, () => closes++); h.stack.open(keep, () => closes++);
  assert.equal(h.doc.body.style.position, 'fixed');
  assert.equal(h.win.history.state.existing, 'preserved');
  let prevented = false; keep.cancel({ preventDefault: () => { prevented = true; } });
  assert.ok(prevented); h.back();
  assert.equal(keep.open, false); assert.equal(detail.open, true); assert.equal(closes, 1);
  assert.equal(h.doc.body.style.position, 'fixed');
  h.stack.close(detail); h.stack.close(detail); h.back();
  assert.equal(detail.open, false); assert.equal(closes, 2);
  assert.equal(h.focused(), 2); assert.deepEqual(h.win.scroll, [0, 215]);
  assert.deepEqual(h.changes, ['detail', 'keep', 'detail', null]);
});

test('opening during a pending Back is rejected and stale Forward entries do not trap future dialogs', () => {
  const h = harness(), detail = h.dialog('detail');
  h.stack.open(detail); h.stack.close(detail);
  assert.equal(h.stack.open(h.dialog('keep')), false);
  h.back(); h.forward();
  assert.equal(h.stack.top, null); assert.equal(detail.open, false);
  assert.equal(h.win.history.state.tartanismModal, undefined);
  h.stack.open(detail); h.stack.close(detail); h.back();
  assert.equal(h.stack.top, null); assert.equal(detail.open, false);
});
