/* ATLAS — service worker. Guarda só arquivos ESTÁTICOS do app (HTML, CSS, JS, ícones) para abrir
   mesmo sem rede. NUNCA toca em /api (nem a resposta de IA, nem dados): essas chamadas passam direto. */
'use strict';
const VERSAO = 'atlas-estatico-v1';
const PRE = ['/', '/index.html', '/css/atlas.css', '/js/atlas.js', '/manifest.json'];

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(VERSAO).then(c => c.addAll(PRE)).catch(() => { /* sem sessão no 1º acesso: tudo bem */ }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', ev => {
  const req = ev.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;                 // só GET da própria origem
  if (url.pathname.startsWith('/api') || url.pathname === '/login.html' || url.pathname === '/sw.js') return;   // passa direto, sem cache
  ev.respondWith(
    fetch(req).then(res => {
      // só guarda resposta normal e direta (não guarda redirecionamento para o login nem erro)
      if (res.ok && res.type === 'basic' && !res.redirected) { const copia = res.clone(); caches.open(VERSAO).then(c => c.put(req, copia)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('/index.html') : Response.error())))
  );
});
