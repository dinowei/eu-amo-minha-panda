'use strict';
/* Busca em tabela de composição de alimentos (formato TACO) por nome:
   normalização (acentos, plural, palavras de ligação) + correspondência aproximada.
   Valores por 100 g: { nome, kcal, proteina, carbo, gordura, fibra, sodio(mg) }. */
const fs = require('fs');
const path = require('path');

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'e', 'em', 'a', 'o', 'na', 'no', 'ao', 'tipo', 'um', 'uma']);

const strip = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function singular(t) {
  if (t.length <= 3) return t;
  if (t.endsWith('oes') || t.endsWith('aes')) return t.slice(0, -3) + 'ao';
  if (t.endsWith('ais')) return t.slice(0, -3) + 'al';
  if (t.endsWith('res') || t.endsWith('zes')) return t.slice(0, -2);
  if (t.endsWith('ns')) return t.slice(0, -2) + 'm';
  if (t.endsWith('ss')) return t;
  if (t.endsWith('s')) return t.slice(0, -1);
  return t;
}

function tokens(s) {
  return strip(s).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t && !STOP.has(t)).map(singular);
}

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const same = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && lev(a, b) <= 1);

function createTaco(lista) {
  const itens = (Array.isArray(lista) ? lista : []).filter(x => x && typeof x.nome === 'string')
    .map(x => ({ ...x, _t: tokens(x.nome) }));

  function buscar(consulta, limite = 5) {
    const q = tokens(consulta);
    if (!q.length) return [];
    const out = [];
    for (const it of itens) {
      const hit = q.filter(t => it._t.some(e => same(t, e))).length;
      const cobertura = hit / q.length;
      if (cobertura < 0.66) continue;
      const primeiro = it._t.length && same(q[0], it._t[0]) ? 0.2 : 0;
      const extras = Math.max(0, it._t.length - q.length);
      const score = cobertura + primeiro - Math.min(0.3, extras * 0.04);
      out.push({ score, it });
    }
    out.sort((a, b) => b.score - a.score || a.it.nome.length - b.it.nome.length);
    return out.slice(0, limite).map(({ score, it }) => ({ score: Math.round(score * 100) / 100, alimento: publico(it) }));
  }

  function melhor(consulta) {
    const [r] = buscar(consulta, 1);
    return r && r.score >= 0.8 ? r.alimento : null;
  }

  return { buscar, melhor, tamanho: itens.length };
}

function publico(it) {
  const { _t, ...rest } = it;
  return rest;
}

/* Ordem: TACO_FILE (env) -> backend/data/taco.json -> /etc/secrets/taco.json (Secret Files do Render). */
function caminhoPadrao() {
  const candidatos = [process.env.TACO_FILE, path.join(__dirname, '..', 'data', 'taco.json'), '/etc/secrets/taco.json'].filter(Boolean);
  return candidatos.find(c => { try { return fs.statSync(c).size > 2; } catch { return false; } }) || candidatos[1];
}

function carregarArquivo(arquivo = caminhoPadrao()) {
  try {
    const dados = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    return createTaco(Array.isArray(dados) ? dados : dados.alimentos);
  } catch {
    return createTaco([]);
  }
}

module.exports = { createTaco, carregarArquivo, tokens, strip };
