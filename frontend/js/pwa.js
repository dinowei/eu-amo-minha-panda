/* ATLAS — registra o service worker (só em https ou localhost). */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator)) return;
  const ok = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!ok) return;
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* sem PWA: o app funciona igual */ }); });
})();
