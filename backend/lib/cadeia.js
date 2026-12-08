'use strict';
/* Corrente de modelos de IA com timeout, nova tentativa e disjuntor em memória.
   Cada entrada da corrente é "provedor:modelo" (ex.: nvidia:nvidia/nemotron-nano-12b-v2-vl).
   O provedor "nvidia" usa NVIDIA_API_KEY/NVIDIA_BASE_URL; qualquer outro usa
   <NOME>_API_KEY e <NOME>_BASE_URL (API compatível com OpenAI /chat/completions).
   Falhas viram registro local sem foto e sem dado pessoal (ver logIA). */
const fs = require('node:fs');
const path = require('node:path');

const TIMEOUT_MS = 25000;
const TENTATIVAS = 2;               // 1 chamada + 1 nova tentativa por modelo
const FALHAS_PARA_ABRIR = 3;
const PAUSA_MS = 30 * 60 * 1000;
const URL_OK = /^(https:\/\/|http:\/\/127\.0\.0\.1[:/])/;

/* "nvidia:modelo, outro:modelo2" -> [{provedor, modelo, id}] (descarta entradas malformadas) */
function parseCadeia(texto) {
  if (typeof texto !== 'string') return [];
  const vistos = new Set(), out = [];
  for (const parte of texto.split(',')) {
    const s = parte.trim();
    const i = s.indexOf(':');
    if (i < 1) continue;
    const provedor = s.slice(0, i).trim().toLowerCase(), modelo = s.slice(i + 1).trim();
    if (!/^[a-z][a-z0-9_]{0,20}$/.test(provedor) || !/^[\w./:-]{1,100}$/.test(modelo)) continue;
    const id = provedor + ':' + modelo;
    if (!vistos.has(id)) { vistos.add(id); out.push({ provedor, modelo, id }); }
  }
  return out;
}

/* Provedores com chave configurada; os demais ficam de fora da corrente. */
function provedoresDoEnv(env, nvidia) {
  const mapa = { nvidia: { url: nvidia.url, chave: nvidia.chave } };
  for (const k of Object.keys(env)) {
    const m = /^([A-Z][A-Z0-9_]{0,20})_API_KEY$/.exec(k);
    if (!m || m[1] === 'NVIDIA') continue;
    const nome = m[1].toLowerCase(), url = (env[m[1] + '_BASE_URL'] || '').trim(), chave = (env[k] || '').trim();
    if (chave && URL_OK.test(url)) mapa[nome] = { url, chave };
  }
  return mapa;
}

function logArquivo(arquivo) {
  return function logIA(reg) {
    if (!arquivo) return;
    try {
      fs.mkdirSync(path.dirname(arquivo), { recursive: true });
      fs.appendFileSync(arquivo, JSON.stringify(reg) + '\n');
    } catch { /* log nunca derruba a requisição */ }
  };
}

class ErroCadeia extends Error {
  constructor(msg, status, motivo) { super(msg); this.status = status; this.motivo = motivo; }
}

function criarCadeia({ provedores, fetchImpl = fetch, agora = Date.now, timeoutMs = TIMEOUT_MS, log = () => {} }) {
  const estado = new Map();   // id -> { falhas, ate }
  const st = id => { if (!estado.has(id)) estado.set(id, { falhas: 0, ate: 0 }); return estado.get(id); };

  const aberto = id => st(id).ate > agora();
  function falhou(id) { const s = st(id); s.falhas++; if (s.falhas >= FALHAS_PARA_ABRIR) { s.ate = agora() + PAUSA_MS; s.falhas = 0; } }
  function ok(id) { const s = st(id); s.falhas = 0; s.ate = 0; }

  async function chamar(prov, modelo, mensagens) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let r;
    try {
      r = await fetchImpl(prov.url, {
        method: 'POST', signal: ctrl.signal,
        headers: { Authorization: `Bearer ${prov.chave}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ model: modelo, messages: mensagens, temperature: 0.2, top_p: 0.9, max_tokens: 1200, stream: false })
      });
    } catch (e) {
      throw new ErroCadeia('timeout/rede', e && e.name === 'AbortError' ? 504 : 502, e && e.name === 'AbortError' ? 'timeout' : 'rede');
    } finally { clearTimeout(timer); }
    if (r.status === 401 || r.status === 403) throw new ErroCadeia('chave recusada', 502, 'chave');
    if (r.status === 429) throw new ErroCadeia('ocupada', 503, 'http_429');
    if (!r.ok) throw new ErroCadeia('falha', 502, 'http_' + r.status);
    const corpo = await r.json().catch(() => null);
    const c = corpo && corpo.choices && corpo.choices[0] && corpo.choices[0].message && corpo.choices[0].message.content;
    if (typeof c !== 'string') throw new ErroCadeia('resposta vazia', 502, 'vazia');
    return c;
  }

  /* entradas: cadeia [{provedor, modelo, id}], mensagens, interpretar(texto)->{valor}|{erro}, tipo ('foto'|'texto').
     Devolve { valor, modelo }. Lança ErroCadeia com mensagem amigável se tudo falhar. */
  async function executar({ cadeia, mensagens, interpretar, tipo }) {
    const usaveis = cadeia.filter(e => provedores[e.provedor]);
    if (!usaveis.length) throw new ErroCadeia('A IA está desligada: falta chave no .env.', 503, 'desligada');
    let tentou = false, ultimo = null;
    for (const e of usaveis) {
      if (aberto(e.id)) continue;
      for (let t = 0; t < TENTATIVAS; t++) {
        if (aberto(e.id)) break;
        tentou = true;
        const ini = agora();
        let motivo = null, valor = null, msgs = mensagens;
        if (t > 0 && ultimo && ultimo.motivo === 'formato') {
          msgs = [...mensagens, { role: 'user', content: 'Sua resposta não era válida. Responda SOMENTE com o JSON no formato pedido, com gramas plausíveis.' }];
        }
        try {
          const texto = await chamar(provedores[e.provedor], e.modelo, msgs);
          const res = interpretar(texto);
          if (res && res.valor) valor = res.valor; else motivo = (res && res.erro) || 'formato';
        } catch (err) { motivo = err instanceof ErroCadeia ? err.motivo : 'erro'; }
        const ms = agora() - ini;
        log({ t: new Date().toISOString(), modelo: e.id, tipo, ms, ok: !motivo, motivo: motivo || undefined, tentativa: t + 1 });
        if (!motivo) { ok(e.id); return { valor, modelo: e.id }; }
        ultimo = { motivo };
        falhou(e.id);
        if (motivo === 'chave') break;   // repetir não adianta
      }
    }
    if (!tentou) {
      const falta = Math.min(...usaveis.map(e => st(e.id).ate - agora()).filter(x => x > 0), PAUSA_MS);
      const min = Math.max(1, Math.ceil(falta / 60000));
      const e = new ErroCadeia(`IA indisponível por mais ${min} min. Registre à mão ou tente depois.`, 503, 'disjuntor');
      e.voltaEmS = Math.ceil(falta / 1000);
      throw e;
    }
    const m = ultimo && ultimo.motivo;
    if (m === 'timeout') throw new ErroCadeia('A IA demorou demais. Tente de novo.', 504, m);
    if (m === 'formato' || m === 'validacao') throw new ErroCadeia('A IA respondeu algo que não bate com o prato. Tente de novo, descreva por texto ou registre à mão.', 502, m);
    if (m === 'http_429') throw new ErroCadeia('A IA está ocupada. Tente em instantes.', 503, m);
    if (m === 'chave') throw new ErroCadeia('A IA recusou a chave. Confira o .env.', 502, m);
    throw new ErroCadeia('Não consegui falar com a IA agora.', 502, m || 'erro');
  }

  return { executar, aberto, _estado: estado };
}

module.exports = { criarCadeia, parseCadeia, provedoresDoEnv, logArquivo, ErroCadeia, TIMEOUT_MS, FALHAS_PARA_ABRIR, PAUSA_MS };
