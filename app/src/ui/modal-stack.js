// Native dialogs provide focus trapping and inert background content. A history
// entry per sheet makes browser Back (and the iOS back gesture) close the top one.
export function createModalStack({ win = window, doc = document, onChange = () => {} } = {}) {
  const stack = [];
  let pendingBack = false, scrollY = 0, previousStyle = '';
  const session = `tartanism-${Date.now()}`;
  let sequence = 0;
  function dismiss() {
    const entry = stack.pop();
    if (!entry) return;
    entry.dialog.close();
    entry.onClose?.();
    if (!stack.length) {
      doc.body.style.cssText = previousStyle;
      win.scrollTo(0, scrollY);
    }
    if (entry.opener?.isConnected) entry.opener.focus({ preventScroll: true });
    onChange(stack.at(-1)?.dialog || null);
  }
  function back() {
    pendingBack = false;
    // Forward navigation must not recreate a sheet with a stale subject.
    const state = win.history.state;
    const index = state?.tartanismModal === session ? stack.findIndex((entry) => entry.id === state.modalId) : -1;
    while (stack.length > index + 1) dismiss();
    if (index < 0 && state?.tartanismModal === session) {
      const { tartanismModal, modalId, ...rest } = state;
      win.history.replaceState(rest, '');
    }
  }
  win.addEventListener('popstate', back);
  return {
    open(dialog, onClose) {
      if (pendingBack || stack.some((entry) => entry.dialog === dialog)) return false;
      if (!stack.length) {
        scrollY = win.scrollY;
        previousStyle = doc.body.style.cssText;
        Object.assign(doc.body.style, { position: 'fixed', top: `-${scrollY}px`, width: '100%', overflow: 'hidden' });
      }
      const opener = doc.activeElement;
      const id = ++sequence;
      stack.push({ dialog, onClose, opener, id });
      win.history.pushState({ ...win.history.state, tartanismModal: session, modalId: id }, '');
      dialog.showModal();
      onChange(dialog);
      return true;
    },
    close(dialog) {
      if (pendingBack || stack.at(-1)?.dialog !== dialog) return;
      pendingBack = true;
      win.history.back();
    },
    bind(dialog) {
      dialog.addEventListener('cancel', (event) => { event.preventDefault(); this.close(dialog); });
    },
    get top() { return stack.at(-1)?.dialog || null; },
  };
}
