'use strict';
/* Limites e validações sem dependências externas.
   Armazenamento em memória (um processo, uso pessoal). */

/* ---------- validação de entrada ---------- */
function isString(v, max = 256) {
  return typeof v === 'string' && v.length > 0 && v.length <= max;
}
/* A senha precisa ser string (barra {"$gt":""}) de 1 a 128 caracteres. */
function parsePassword(body) {
  if (!body || typeof body !== 'object') return null;
  return isString(body.senha, 128) ? body.senha : null;
}

/* ---------- janela deslizante ---------- */
function createStore() {
  const hits = new Map();
  return {
    hit(key, windowMs, now = Date.now()) {
      const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
      arr.push(now);
      hits.set(key, arr);
      return arr;
    },
    gc(windowMs, now = Date.now()) {
      for (const [k, arr] of hits) if (!arr.some(t => now - t < windowMs)) hits.delete(k);
    }
  };
}

/* Middleware: no máximo `max` requisições por `windowMs` por chave. Responde 429 + Retry-After. */
function rateLimit({ windowMs, max, key = req => req.ip, now = () => Date.now() }) {
  const store = createStore();
  const timer = setInterval(() => store.gc(windowMs, now()), Math.max(windowMs, 60000));
  timer.unref();
  return function limiter(req, res, next) {
    const t = now();
    const arr = store.hit(key(req), windowMs, t);
    if (arr.length > max) {
      const retry = Math.max(1, Math.ceil((arr[0] + windowMs - t) / 1000));
      res.set('Retry-After', String(retry));
      return res.status(429).json({ error: 'Muitas tentativas. Tente novamente em instantes.' });
    }
    next();
  };
}

/* ---------- bloqueio de login: backoff exponencial + trava após N falhas ---------- */
function createLoginGuard({ maxFailures = 10, lockMs = 15 * 60 * 1000, baseMs = 1000, capMs = 60 * 1000, now = () => Date.now() } = {}) {
  const state = new Map(); // chave -> { fails, until }
  return {
    /* segundos de espera restantes (0 = liberado) */
    wait(key) {
      const s = state.get(key);
      if (!s) return 0;
      const left = s.until - now();
      return left > 0 ? Math.ceil(left / 1000) : 0;
    },
    fail(key) {
      const s = state.get(key) || { fails: 0, until: 0 };
      s.fails += 1;
      const delay = s.fails >= maxFailures ? lockMs : Math.min(capMs, baseMs * 2 ** (s.fails - 1));
      s.until = now() + delay;
      state.set(key, s);
      return Math.ceil(delay / 1000);
    },
    success(key) { state.delete(key); },
    locked(key) { const s = state.get(key); return !!s && s.fails >= maxFailures && s.until > now(); }
  };
}

/* ---------- CSP: a mesma política vale como <meta> no HTML e como cabeçalho ---------- */
const APP_CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' https://fonts.googleapis.com 'sha256-PXtZZkJMMyc18o/DN1ZEFOJ2qEGq95IQbVaJFMOXOb0='; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'";

/* ---------- cabeçalhos de segurança (sem helmet) ---------- */
function securityHeaders(req, res, next) {
  res.removeHeader('X-Powered-By');
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    'Strict-Transport-Security': 'max-age=15552000',
    'Content-Security-Policy': APP_CSP
  });
  next();
}

/* ---------- mesma origem: barra POST vindo de outro site (defesa extra ao SameSite) ---------- */
function sameOrigin(req, res, next) {
  const origin = req.get('origin');
  if (origin && req.method !== 'GET' && req.method !== 'HEAD') {
    let host = '';
    try { host = new URL(origin).host; } catch { /* inválido */ }
    if (host !== req.get('host')) return res.status(403).json({ error: 'Origem não permitida.' });
  }
  next();
}

module.exports = { isString, parsePassword, createStore, rateLimit, createLoginGuard, securityHeaders, sameOrigin, APP_CSP };
