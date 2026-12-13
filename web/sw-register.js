/* Web only: register the service worker on every open so the app shell comes from the phone's cache. */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });

  // 13 Dec (Ahmed): a new version used to wait until the app was fully closed and opened again, so an iPhone app
  // left in the background kept the old code. Now, when a new version takes over, the page reloads itself once,
  // and only while nothing is in use: Pulse Voice closed, no meeting recording, not typing in a box.
  const hadOld = !!navigator.serviceWorker.controller; // first install: the page is already the newest, no reload
  let reloading = false;
  const busy = () => {
    try { if (typeof VO !== 'undefined' && VO.open) return true; } catch (e) { /* voice not loaded */ }
    try { if (typeof MT !== 'undefined' && (MT.rec || MT.active || MT.busy)) return true; } catch (e) { /* meeting not loaded */ }
    const a = document.activeElement;
    return !!(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable));
  };
  const reloadWhenFree = () => {
    if (reloading) return;
    if (busy() || document.visibilityState !== 'visible') { setTimeout(reloadWhenFree, 3000); return; }
    reloading = true; location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOld) reloadWhenFree(); });
  // An app brought back from the background is not a new open, so ask for a new version then too.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {});
  });
}
