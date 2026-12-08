'use strict';
/* Única porta de entrada para segredos. Valida tudo na subida: se algo estiver
   fraco ou faltando, o servidor não inicia. */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const WEAK = /^(secret|changeme|change-me|senha|password|jwt|test|atlas|123)/i;
const BCRYPT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

function fail(msg) {
  console.error('❌ Configuração insegura: ' + msg);
  process.exit(1);
}

const ATLAS_PASSWORD_HASH = (process.env.ATLAS_PASSWORD_HASH || '').trim();
if (!BCRYPT.test(ATLAS_PASSWORD_HASH)) fail('ATLAS_PASSWORD_HASH ausente ou inválido. Gere com: npm run hash-senha');

const JWT_SECRET = process.env.JWT_SECRET || '';
if (JWT_SECRET.length < 32 || WEAK.test(JWT_SECRET)) fail('JWT_SECRET precisa ter 32+ caracteres aleatórios.');

const NVIDIA_API_KEY = (process.env.NVIDIA_API_KEY || '').trim();
// sem chave a IA fica desligada; o resto do app funciona normalmente
const NVIDIA_MODEL = (process.env.NVIDIA_MODEL || 'nvidia/nemotron-nano-12b-v2-vl').trim();

const NVIDIA_BASE_URL = (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1/chat/completions').trim();
if (!/^(https:\/\/|http:\/\/127\.0\.0\.1[:/])/.test(NVIDIA_BASE_URL)) fail('NVIDIA_BASE_URL precisa ser https (ou http local para testes).');

/* Corrente de modelos: "provedor:modelo" separados por vírgula. Padrão = só o Nemotron. */
const { parseCadeia, provedoresDoEnv } = require('../lib/cadeia');
const padrao = 'nvidia:' + NVIDIA_MODEL;
const NUTRI_CHAIN_FOTO = parseCadeia(process.env.NUTRI_CHAIN_FOTO || padrao);
const NUTRI_CHAIN_TEXTO = parseCadeia(process.env.NUTRI_CHAIN_TEXTO || padrao);
const PROVEDORES = provedoresDoEnv(process.env, { url: NVIDIA_BASE_URL, chave: NVIDIA_API_KEY });

module.exports = Object.freeze({
  NUTRI_CHAIN_FOTO,
  NUTRI_CHAIN_TEXTO,
  PROVEDORES,
  NODE_ENV,
  ATLAS_PASSWORD_HASH,
  JWT_SECRET,
  JWT_TTL: '12h',
  NVIDIA_API_KEY,
  NVIDIA_MODEL,
  NVIDIA_BASE_URL,
  PORT: Number(process.env.PORT) || 3000
});
