'use strict';
/* Única porta de entrada para segredos. Valida tudo na subida: se algo estiver
   fraco ou faltando, o servidor não inicia. */
const NODE_ENV = process.env.NODE_ENV || 'development';
const WEAK = /^(secret|changeme|change-me|senha|password|jwt|test|panda|123)/i;

function fail(msg) {
  console.error('❌ Configuração insegura: ' + msg);
  process.exit(1);
}

const JWT_SECRET = process.env.JWT_SECRET || '';
if (JWT_SECRET.length < 32 || WEAK.test(JWT_SECRET)) fail('JWT_SECRET precisa ter 32+ caracteres aleatórios.');

const MONGODB_URI = process.env.MONGODB_URI || '';
if (!/^mongodb(\+srv)?:\/\//.test(MONGODB_URI)) fail('MONGODB_URI ausente ou inválida.');

const CORS_ORIGINS = (process.env.CORS_ORIGINS || 'https://dinowei.github.io,http://localhost:5173')
  .split(',').map(s => s.trim()).filter(Boolean);
if (CORS_ORIGINS.includes('*')) fail('CORS_ORIGINS não pode conter "*".');

module.exports = Object.freeze({
  NODE_ENV,
  JWT_SECRET,
  MONGODB_URI,
  CORS_ORIGINS,
  JWT_TTL: process.env.JWT_TTL || '12h',
  PORT: Number(process.env.PORT) || 3001
});
