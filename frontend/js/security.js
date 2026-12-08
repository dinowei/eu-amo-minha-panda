/* Projeto ATLAS — utilitários de segurança (sem dependências).
   Carregado antes de atlas.js; também importável em Node (testes). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AtlasSecurity = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIMITS = Object.freeze({
    importBytes: 5 * 1024 * 1024, // 5 MB por arquivo de backup
    importEntries: 20000,         // medições por importação
    metrics: 500,                 // indicadores com meta/direção
    done: 5000,                   // marcações de sessão/missão
    refeicoes: 6000               // refeições guardadas
  });
  const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const DIRECTIONS = new Set(['up', 'down', 'neutral']);
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  /* JSON.parse que descarta chaves de poluição de protótipo e limita o tamanho. */
  function safeParse(text, maxBytes = LIMITS.importBytes) {
    if (typeof text !== 'string') throw new Error('invalid');
    if (text.length > maxBytes) throw new Error('too_large');
    return JSON.parse(text, (k, v) => (BAD_KEYS.has(k) ? undefined : v));
  }

  /* Neutraliza injeção de fórmula em planilhas (CSV injection, OWASP):
     células que começam com = + - @ TAB ou CR ganham um apóstrofo. */
  function csvCell(value) {
    let s = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  /* metas e direção por indicador: só campos conhecidos, tipos validados. */
  function sanitizeMetrics(raw) {
    const out = Object.create(null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    let n = 0;
    for (const [k, v] of Object.entries(raw)) {
      if (BAD_KEYS.has(k) || typeof k !== 'string' || k.length > 120 || !v || typeof v !== 'object') continue;
      if (++n > LIMITS.metrics) break;
      const m = {};
      if (DIRECTIONS.has(v.direction)) m.direction = v.direction;
      if (v.goal !== null && v.goal !== undefined && v.goal !== '' && Number.isFinite(Number(v.goal))) m.goal = Number(v.goal);
      if (v.goal === null) m.goal = null;
      m.updatedAt = Number.isFinite(Number(v.updatedAt)) ? Number(v.updatedAt) : 0;
      out[k] = m;
    }
    return Object.assign({}, out);
  }

  /* marcações de "sessão feita": chave = data ISO ou m1, m2…, valor = {v:boolean, t:number}. */
  function sanitizeDone(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    let n = 0;
    for (const [k, v] of Object.entries(raw)) {
      if (BAD_KEYS.has(k) || !(ISO.test(k) || /^m\d{1,3}$/.test(k)) || !v || typeof v !== 'object') continue;
      if (++n > LIMITS.done) break;
      out[k] = { v: v.v === true, t: Number.isFinite(Number(v.t)) ? Number(v.t) : 0 };
    }
    return out;
  }

  /* data de início do programa: só ISO válida. */
  function sanitizeProgram(p) {
    if (!p || typeof p !== 'object' || !ISO.test(String(p.start || ''))) return null;
    const d = new Date(p.start + 'T00:00:00Z');
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== p.start) return null;
    return { start: p.start, t: Number.isFinite(Number(p.t)) ? Number(p.t) : 0 };
  }

  /* perfil: enums fixos e números dentro de faixas; qualquer outra coisa é descartada. */
  const SEXOS = new Set(['m', 'f']);
  const ATIVIDADES = new Set(['sedentario', 'leve', 'moderado', 'intenso', 'muito_intenso']);
  const OBJETIVOS = new Set(['perder', 'ganhar', 'recomposicao', 'competicao', 'foco_musculo']);
  const inRange = (v, lo, hi) => { const n = Number(v); return v !== '' && v !== null && v !== undefined && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
  function sanitizePerfil(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    const idade = inRange(p.idade, 18, 90), altura = inRange(p.altura_cm, 120, 230), peso = inRange(p.peso_kg, 30, 300);
    if (!SEXOS.has(p.sexo) || !ATIVIDADES.has(p.atividade) || !OBJETIVOS.has(p.objetivo) || idade === null || altura === null || peso === null) return null;
    const prazo = inRange(p.prazo_semanas, 1, 260);
    return {
      sexo: p.sexo, atividade: p.atividade, objetivo: p.objetivo,
      idade: Math.round(idade), altura_cm: Math.round(altura), peso_kg: peso,
      peso_alvo_kg: inRange(p.peso_alvo_kg, 30, 300),
      prazo_semanas: prazo === null ? null : Math.round(prazo),
      atualizado: ISO.test(String(p.atualizado || '')) ? p.atualizado : null
    };
  }

  /* diário alimentar: refeições com itens; números limitados, textos curtos, enums fixos. */
  const TIPOS = new Set(['cafe', 'almoco', 'lanche', 'jantar', 'extra']);
  const FONTES = new Set(['taco', 'estimado', 'manual']);
  const CAMPOS_N = { kcal: 950, proteina: 100, carbo: 100, gordura: 100, fibra: 60, acucar: 100, sodio: 5000 };
  const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  function sanitizeRefeicoes(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const m of list.slice(0, LIMITS.refeicoes)) {
      if (!m || typeof m !== 'object' || !ISO.test(String(m.date || '')) || !TIPOS.has(m.tipo) || !Array.isArray(m.itens)) continue;
      const itens = [];
      for (const it of m.itens.slice(0, 30)) {
        if (!it || typeof it !== 'object') continue;
        const nome = txt(it.nome, 80), g = inRange(it.quantidade_g, 1, 3000);
        if (!nome || g === null) continue;
        const por100g = {};
        for (const [c, max] of Object.entries(CAMPOS_N)) por100g[c] = inRange(it.por100g && it.por100g[c], 0, max) ?? 0;
        itens.push({
          nome, quantidade_g: Math.round(g), por100g,
          fonte: FONTES.has(it.fonte) ? it.fonte : 'estimado',
          confianca: inRange(it.confianca, 0, 1) ?? 0.5,
          taco_nome: it.taco_nome ? txt(it.taco_nome, 80) : null,
          acucar_estimado: it.acucar_estimado === true, sem_dados: it.sem_dados === true
        });
      }
      if (!itens.length) continue;
      out.push({
        id: txt(m.id, 64) || String(out.length), date: m.date, tipo: m.tipo, itens,
        texto: txt(m.texto, 600), createdAt: Number.isFinite(Number(m.createdAt)) ? Number(m.createdAt) : 0
      });
    }
    return out;
  }

  return { LIMITS, safeParse, csvCell, sanitizeMetrics, sanitizeDone, sanitizeProgram, sanitizePerfil, sanitizeRefeicoes };
});
