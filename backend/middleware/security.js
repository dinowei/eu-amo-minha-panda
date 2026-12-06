'use strict';
/* Limites e validações sem dependências externas.
   O armazenamento é em memória (um processo). Para várias instâncias, troque
   `createStore()` por uma implementação com Redis mantendo a mesma interface. */

/* ---------- validação de entrada (barra injeção NoSQL: {"$gt":""}) ---------- */
function isString(v, max = 256) {
  return typeof v === 'string' && v.length > 0 && v.length <= max;
}
function parseLogin(body) {
  if (!body || typeof body !== 'object') return null;
  const { email, password } = body;
  if (!isString(email, 254) || !isString(password, 128)) return null;
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return null;
  return { email: e, password };
}
function parseChatMessage(data, maxChars = 2000) {
  const raw = data && typeof data === 'object' ? data.content : null;
  if (typeof raw !== 'string') return null;
  const content = raw.trim();
  return content.length > 0 && content.length <= maxChars ? content : null;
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

/* ---------- bloqueio de login: backoff exponencial + trava por conta ---------- */
function createLoginGuard({ maxFailures = 10, lockMs = 15 * 60 * 1000, baseMs = 1000, capMs = 60 * 1000, now = () => Date.now() } = {}) {
  const state = new Map(); // email -> { fails, until }
  return {
    /* segundos de espera restantes (0 = liberado) */
    wait(email) {
      const s = state.get(email);
      if (!s) return 0;
      const left = s.until - now();
      return left > 0 ? Math.ceil(left / 1000) : 0;
    },
    fail(email) {
      const s = state.get(email) || { fails: 0, until: 0 };
      s.fails += 1;
      const delay = s.fails >= maxFailures ? lockMs : Math.min(capMs, baseMs * 2 ** (s.fails - 1));
      s.until = now() + delay;
      state.set(email, s);
      return Math.ceil(delay / 1000);
    },
    success(email) { state.delete(email); },
    locked(email) { const s = state.get(email); return !!s && s.fails >= maxFailures && s.until > now(); }
  };
}

/* ---------- cabeçalhos de segurança (sem helmet) ---------- */
function securityHeaders(req, res, next) {
  res.removeHeader('X-Powered-By');
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-site',
    'Strict-Transport-Security': 'max-age=15552000; includeSubDomains',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'"
  });
  next();
}

/* ---------- CORS com lista de origens permitidas ---------- */
function corsOriginCheck(allowed) {
  const set = new Set(allowed);
  return (origin, cb) => (!origin || set.has(origin) ? cb(null, true) : cb(new Error('Origem não permitida')));
}

module.exports = { isString, parseLogin, parseChatMessage, createStore, rateLimit, createLoginGuard, securityHeaders, corsOriginCheck };
