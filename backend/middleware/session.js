'use strict';
/* Sessão por cookie httpOnly + SameSite=Strict contendo um JWT HS256 de 12h. */
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const secrets = require('../config/secrets');

const COOKIE = 'atlas_sessao';
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

function readCookie(req, name) {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

/* Secure só quando a conexão é HTTPS (direta ou atrás do proxy do Render); no Wi-Fi local (http) o cookie não seria aceito. */
function isHttps(req) {
  return req.secure || req.get('x-forwarded-proto') === 'https';
}

function issue(req, res) {
  const token = jwt.sign({ sub: 'atlas' }, secrets.JWT_SECRET, {
    algorithm: 'HS256', expiresIn: secrets.JWT_TTL, jwtid: crypto.randomUUID()
  });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'strict', secure: isHttps(req), maxAge: MAX_AGE_MS, path: '/'
  });
}

function clear(res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'strict', path: '/' });
}

function verify(req) {
  const token = readCookie(req, COOKIE);
  if (!token) return false;
  try {
    // algoritmo fixado: impede "alg: none" e troca de algoritmo
    jwt.verify(token, secrets.JWT_SECRET, { algorithms: ['HS256'] });
    return true;
  } catch { return false; }
}

/* API: 401 em JSON. */
function requireSession(req, res, next) {
  if (verify(req)) return next();
  res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
}

module.exports = { COOKIE, readCookie, issue, clear, verify, requireSession };
