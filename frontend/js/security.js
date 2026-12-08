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
    refeicoes: 6000,              // refeições guardadas
    alimentos: 500,               // atalhos em "Meus alimentos"
    combos: 60,                   // refeições salvas
    agua: 4000                    // dias com água registrada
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
  const OBJETIVOS = new Set(['perder', 'ganhar', 'recomposicao', 'competicao', 'foco_musculo', 'manutencao']);
  const MUSCULOS = new Set(['peito', 'costas', 'ombros', 'biceps', 'triceps', 'antebraco', 'abdomen', 'quadriceps', 'posterior', 'gluteos', 'panturrilha', 'trapezio']);
  const inRange = (v, lo, hi) => { const n = Number(v); return v !== '' && v !== null && v !== undefined && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
  function sanitizeMetaManual(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const cal = inRange(o.calorias, 500, 10000), p = inRange(o.proteina_g, 0, 600), c = inRange(o.carbo_g, 0, 1500), g = inRange(o.gordura_g, 0, 500);
    return cal === null || p === null || c === null || g === null ? null : { calorias: Math.round(cal), proteina_g: Math.round(p), carbo_g: Math.round(c), gordura_g: Math.round(g) };
  }
  /* histórico de metas (uma entrada por mudança; "desde" = primeiro dia em que a meta vale) */
  function sanitizeMetasHist(list) {
    if (!Array.isArray(list)) return [];
    const por = new Map();
    for (const h of list.slice(-1000)) {
      if (!h || typeof h !== 'object' || !ISO.test(String(h.desde || '')) || !OBJETIVOS.has(h.objetivo)) continue;
      const m = sanitizeMetaManual(h); if (!m) continue;
      por.set(h.desde, { desde: h.desde, ...m, objetivo: h.objetivo, origem: h.origem === 'manual' ? 'manual' : 'auto', peso_kg: inRange(h.peso_kg, 30, 300) });
    }
    return [...por.values()].sort((a, b) => a.desde.localeCompare(b.desde)).slice(-500);
  }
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
      musculo_foco: MUSCULOS.has(p.musculo_foco) ? p.musculo_foco : null,
      data_competicao: ISO.test(String(p.data_competicao || '')) ? p.data_competicao : null,
      override: sanitizeMetaManual(p.override),
      peso_ref_kg: inRange(p.peso_ref_kg, 30, 300),
      agua_meta_ml: Math.round(inRange(p.agua_meta_ml, 500, 10000) ?? 2000),
      treinos_semana: Math.round(inRange(p.treinos_semana, 1, 7) ?? 3),
      nivel: ['iniciante', 'intermediario', 'avancado'].includes(p.nivel) ? p.nivel : 'intermediario',
      incremento_kg: inRange(p.incremento_kg, 0.5, 10) ?? 2.5,
      atualizado: ISO.test(String(p.atualizado || '')) ? p.atualizado : null
    };
  }

  /* diário alimentar: refeições com itens; números limitados, textos curtos, enums fixos. */
  const TIPOS = new Set(['cafe', 'almoco', 'lanche', 'jantar', 'extra']);
  const FONTES = new Set(['taco', 'estimado', 'manual', 'rotulo']);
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
        id: txt(m.id, 64) || String(out.length), date: m.date, tipo: m.tipo, itens, hora: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(m.hora || '')) ? m.hora : null,
        texto: txt(m.texto, 600), createdAt: Number.isFinite(Number(m.createdAt)) ? Number(m.createdAt) : 0
      });
    }
    return out;
  }

  /* refeições salvas (combos) e água por dia */
  function sanitizeCombos(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const c of list.slice(0, LIMITS.combos)) {
      if (!c || typeof c !== 'object') continue;
      const nome = txt(c.nome, 40);
      const m = sanitizeRefeicoes([{ id: 'x', date: '2000-01-01', tipo: TIPOS.has(c.tipo) ? c.tipo : 'extra', itens: c.itens }])[0];
      if (!nome || !m) continue;
      out.push({ id: txt(c.id, 64) || String(out.length), nome, tipo: m.tipo, itens: m.itens });
    }
    return out;
  }
  function sanitizeAgua(o) {
    const out = {};
    if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
    let n = 0;
    for (const [d, v] of Object.entries(o)) {
      if (BAD_KEYS.has(d) || !ISO.test(d) || ++n > LIMITS.agua) continue;
      const ml = inRange(v, 0, 20000); if (ml !== null && ml > 0) out[d] = Math.round(ml);
    }
    return out;
  }

  /* "Meus alimentos": atalhos reutilizáveis (nome, gramas padrão, nutrientes por 100 g). */
  function sanitizeAlimentos(list) {
    if (!Array.isArray(list)) return [];
    const out = [], vistos = new Set();
    for (const a of list.slice(0, LIMITS.alimentos)) {
      if (!a || typeof a !== 'object') continue;
      const nome = txt(a.nome, 80), g = inRange(a.g_padrao, 1, 3000);
      if (!nome || g === null) continue;
      const chave = nome.toLowerCase();
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      const por100g = {};
      for (const [c, max] of Object.entries(CAMPOS_N)) por100g[c] = inRange(a.por100g && a.por100g[c], 0, max) ?? 0;
      out.push({
        id: txt(a.id, 64) || String(out.length), nome, g_padrao: Math.round(g), por100g,
        fonte: FONTES.has(a.fonte) ? a.fonte : 'estimado',
        porcao_g: inRange(a.porcao_g, 0.1, 3000),
        medida: a.medida && typeof a.medida === 'object' && inRange(a.medida.quantidade, 0.01, 100) !== null && txt(a.medida.unidade, 30)
          ? { quantidade: inRange(a.medida.quantidade, 0.01, 100), unidade: txt(a.medida.unidade, 30) } : null,
        porcoes_embalagem: inRange(a.porcoes_embalagem, 0.1, 500),
        usos: Math.min(100000, Math.max(0, Math.round(Number(a.usos) || 0))),
        atualizado: Number.isFinite(Number(a.atualizado)) ? Number(a.atualizado) : 0
      });
    }
    return out;
  }

  /* treinos: modelos editados, treino em andamento e histórico de treinos concluídos. */
  const UNITS = new Set(['kg', 'reps', 's']);
  function sanitizeExercicios(list, max = 20) {
    const out = [];
    for (const e of (Array.isArray(list) ? list : []).slice(0, max)) {
      if (!e || typeof e !== 'object') continue;
      const nome = txt(e.nome, 60); if (!nome) continue;
      out.push({
        nome, unit: UNITS.has(e.unit) ? e.unit : 'kg',
        series: Math.round(inRange(e.series, 1, 12) ?? 3), reps: txt(e.reps, 14) || '10',
        descanso_s: Math.round(inRange(e.descanso_s, 0, 600) ?? 60)
      });
    }
    return out;
  }
  function sanitizeModelos(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    let n = 0;
    for (const [id, m] of Object.entries(raw)) {
      if (BAD_KEYS.has(id) || !/^[a-z0-9_-]{1,40}$/i.test(id) || !m || typeof m !== 'object' || ++n > 30) continue;
      const dias = (Array.isArray(m.dias) ? m.dias : []).slice(0, 7)
        .map(d => ({ nome: txt(d && d.nome, 40), exercicios: sanitizeExercicios(d && d.exercicios) })).filter(d => d.nome && d.exercicios.length);
      if (dias.length) out[id] = { nome: txt(m.nome, 40) || id, dias };
    }
    return out;
  }
  function sanitizeAtivo(a) {
    if (!a || typeof a !== 'object' || Array.isArray(a) || !ISO.test(String(a.data || ''))) return null;
    const inicio = Number(a.inicio);
    if (!Number.isFinite(inicio) || inicio <= 0) return null;
    const exercicios = [];
    for (const e of (Array.isArray(a.exercicios) ? a.exercicios : []).slice(0, 30)) {
      const [base] = sanitizeExercicios([e]); if (!base) continue;
      const series = (Array.isArray(e.series) ? e.series : []).slice(0, 20).map(s => ({
        carga: s && inRange(s.carga, 0, 1000), reps: s && inRange(s.reps, 0, 1000), ok: !!(s && s.ok === true)
      }));
      exercicios.push({ ...base, series });
    }
    if (!exercicios.length) return null;
    return {
      modeloId: txt(a.modeloId, 40), nome: txt(a.nome, 80) || 'Treino', data: a.data, inicio,
      descanso_fim: Math.max(0, Number(a.descanso_fim) || 0), origem: a.origem === 'atlas' ? 'atlas' : 'modelo', exercicios
    };
  }
  function sanitizeTreinos(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const t of list.slice(-1000)) {
      if (!t || typeof t !== 'object' || !ISO.test(String(t.date || ''))) continue;
      out.push({
        id: txt(t.id, 64) || String(out.length), date: t.date, nome: txt(t.nome, 80) || 'Treino',
        duracao_s: Math.round(inRange(t.duracao_s, 0, 86400) ?? 0), series: Math.round(inRange(t.series, 0, 500) ?? 0),
        volume_kg: Math.round(inRange(t.volume_kg, 0, 10000000) ?? 0),
        prs: (Array.isArray(t.prs) ? t.prs : []).slice(0, 20).map(p => txt(p, 60)).filter(Boolean),
        ex: (Array.isArray(t.ex) ? t.ex : []).slice(0, 30).map(x => x && typeof x === 'object' && txt(x.nome, 60) ? { nome: txt(x.nome, 60), unit: ['kg', 'reps', 's'].includes(x.unit) ? x.unit : 'reps', reps_alvo: txt(x.reps_alvo, 14), series: (Array.isArray(x.series) ? x.series : []).slice(0, 20).map(z => ({ carga: inRange(z && z.carga, 0, 1000) ?? 0, reps: Math.round(inRange(z && z.reps, 0, 1000) ?? 0) })) } : null).filter(Boolean),
        createdAt: Number.isFinite(Number(t.createdAt)) ? Number(t.createdAt) : 0
      });
    }
    return out;
  }

  return { LIMITS, safeParse, csvCell, sanitizeMetrics, sanitizeDone, sanitizeProgram, sanitizePerfil, sanitizeMetasHist, sanitizeRefeicoes, sanitizeAlimentos, sanitizeCombos, sanitizeAgua, sanitizeModelos, sanitizeAtivo, sanitizeTreinos };
});
