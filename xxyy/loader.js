// Lightweight storage gate. Only the top GMGN document may request packaged resources.
(() => {
  if (top !== window || location.origin !== 'https://gmgn.ai' || typeof CSSScopeRule !== 'function') return;
  const root = document.documentElement;
  const keys = ['enableXxyyStyle', 'xxyyChart', 'xxyyDashboard', 'xxyyWallet'];
  const state = {};
  const loaded = 'data-gdh-xxyy-loaded';
  const standalone = () => root.hasAttribute('data-xxyy-mode') || !!document.querySelector('[data-xxyy-switch]');
  let mounted = null, revision = 0, pending = Promise.resolve(), blocked = false, ready = false;
  const resources = on => chrome.runtime.sendMessage({ type: 'gdh-xxyy-resources', on });
  function yieldToStandalone() {
    if (!blocked && standalone()) {
      blocked = true; // The standalone version owns this document until it is refreshed.
      schedule();
    }
  }
  async function unmount() {
    try { mounted?.stop(); }
    finally {
      mounted = null;
      root.removeAttribute(loaded);
      await resources(false);
    }
  }
  async function reconcile() {
    if (state.enableXxyyStyle !== true || blocked || standalone()) {
      if (mounted) await unmount();
      return;
    }
    try {
      if (!mounted) {
        root.setAttribute(loaded, '');
        const ok = (await resources(true))?.ok;
        if (!ok) { root.removeAttribute(loaded); return; }
        if (state.enableXxyyStyle !== true || blocked || standalone()) { await unmount(); return; }
        mounted = globalThis.gdhCreatePalette(yieldToStandalone);
      }
      mounted.set({
        chart: state.xxyyChart !== false, dashboard: state.xxyyDashboard !== false, wallet: state.xxyyWallet !== false,
      });
    } catch (err) {
      if (mounted || root.hasAttribute(loaded)) await unmount();
      throw err;
    }
  }
  function schedule() {
    const next = ++revision;
    pending = pending.then(() => next === revision && reconcile()).catch(() => {
      if (chrome.runtime?.id) console.warn('[better gmgn] XXYY unavailable; reload the GMGN page.');
    });
  }
  // A storage change that arrives before the first read takes precedence.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    let changed = false;
    for (const k of keys) if (changes[k]) { state[k] = changes[k].newValue; changed = true; }
    if (ready && changed) schedule();
  });
  chrome.storage.local.get(keys).then(saved => {
    for (const k of keys) if (!(k in state)) state[k] = saved[k];
    ready = true;
    if (state.enableXxyyStyle === true) schedule();
  }).catch(() => {});
})();
