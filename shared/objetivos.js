'use strict';
/* ATLAS — objetivos e metas: ajuste manual com avisos, histórico de metas (meta vigente em cada dia),
   recálculo sugerido e contagem regressiva/fases de competição. Módulo puro (window.AtlasObjetivos / require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasObjetivos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MUSCULOS = {
    peito: 'Peito', costas: 'Costas', ombros: 'Ombros', biceps: 'Bíceps', triceps: 'Tríceps', antebraco: 'Antebraço',
    abdomen: 'Abdômen', quadriceps: 'Quadríceps', posterior: 'Posterior de coxa', gluteos: 'Glúteos', panturrilha: 'Panturrilha', trapezio: 'Trapézio'
  };
  const PISO = { m: 1500, f: 1200 };
  const KCAL_POR_KG = 7700;
  const LIMITE_RECALCULO = 0.02;
  const DIA = 86400000;
  const r1 = n => Math.round(n * 10) / 10;
  const ts = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };

  /* Ajuste manual: SEMPRE aceito; devolve avisos quando sai das faixas seguras.
     meta = { calorias, proteina_g, carbo_g, gordura_g }; perfil = { sexo, peso_kg }; gasto_total = do cálculo automático. */
  function avisosDaMeta(meta, perfil, gastoTotal) {
    const av = [], peso = perfil.peso_kg;
    const add = (codigo, nivel, texto) => av.push({ codigo, nivel, texto });
    const piso = PISO[perfil.sexo] || 1500;
    if (meta.calorias < piso) add('piso_calorico', 'alto', `${meta.calorias} kcal está abaixo do piso de ${piso} kcal do app. Só faça isso com acompanhamento de médico ou nutricionista.`);
    if (Number.isFinite(gastoTotal) && peso > 0) {
      const kgSem = (gastoTotal - meta.calorias) * 7 / KCAL_POR_KG, pct = Math.abs(kgSem) / peso * 100;
      if (kgSem > 0 && pct > 1) add('ritmo_perda_alto', 'alto', `Esse déficit perde cerca de ${r1(pct)}% do peso por semana, acima do limite seguro de 1%.`);
      if (kgSem < 0 && pct > 0.5) add('ritmo_ganho_alto', 'atencao', `Esse superávit ganha cerca de ${r1(pct)}% do peso por semana, acima de 0,5%; parte tende a virar gordura.`);
    }
    const kgProt = peso > 0 ? meta.proteina_g / peso : null;
    if (kgProt !== null && kgProt < 1.2) add('proteina_baixa', 'atencao', `Proteína de ${r1(kgProt)} g/kg é baixa para quem treina (o app usa cerca de 1,8 a 2,0 g/kg).`);
    if (kgProt !== null && kgProt > 3) add('proteina_alta', 'atencao', `Proteína de ${r1(kgProt)} g/kg é muito alta; sem necessidade e pesada para os rins em quem já tem problema renal.`);
    if (peso > 0 && meta.gordura_g / peso < 0.5) add('gordura_baixa', 'atencao', 'Gordura abaixo de 0,5 g/kg pode afetar hormônios e absorção de vitaminas.');
    const soma = 4 * meta.proteina_g + 4 * meta.carbo_g + 9 * meta.gordura_g;
    if (meta.calorias > 0 && Math.abs(soma - meta.calorias) / meta.calorias > 0.1) add('macros_incoerentes', 'atencao', `Os macros somam ${Math.round(soma)} kcal, diferente das ${meta.calorias} kcal da meta.`);
    return av;
  }

  /* Meta manual (texto -> números) ou null se estiver fora de qualquer lógica (negativo, vazio, absurdo). */
  function lerOverride(o) {
    if (!o || typeof o !== 'object') return null;
    const n = (v, max) => { const x = Number(v); return v !== '' && v !== null && v !== undefined && Number.isFinite(x) && x >= 0 && x <= max ? Math.round(x) : null; };
    const calorias = n(o.calorias, 10000), p = n(o.proteina_g, 600), c = n(o.carbo_g, 1500), g = n(o.gordura_g, 500);
    return calorias && calorias >= 500 && p !== null && c !== null && g !== null ? { calorias, proteina_g: p, carbo_g: c, gordura_g: g } : null;
  }

  /* ---------- histórico de metas: [{ desde, calorias, proteina_g, carbo_g, gordura_g, objetivo, origem, peso_kg }] ---------- */
  const mesmaMeta = (a, b) => a && b && a.calorias === b.calorias && a.proteina_g === b.proteina_g && a.carbo_g === b.carbo_g && a.gordura_g === b.gordura_g && a.objetivo === b.objetivo && a.origem === b.origem;
  function registrarMeta(hist, nova, dia, max = 500) {
    const lista = (Array.isArray(hist) ? hist : []).slice().sort((a, b) => a.desde.localeCompare(b.desde));
    const entrada = { ...nova, desde: dia };
    const ult = lista.at(-1);
    if (ult && mesmaMeta(ult, entrada)) return lista;
    if (ult && ult.desde === dia) lista[lista.length - 1] = entrada; else lista.push(entrada);
    return lista.slice(-max);
  }
  /* meta que valia NAQUELE dia (a última com desde <= dia); antes da primeira não há meta */
  function metaVigente(hist, dia) {
    let alvo = null;
    for (const h of Array.isArray(hist) ? hist : []) if (h.desde <= dia && (!alvo || h.desde >= alvo.desde)) alvo = h;
    return alvo;
  }

  /* peso mudou ~2% desde o último cálculo? Só SUGERE. */
  function sugerirRecalculo(pesoReferencia, pesoAtual) {
    if (!(pesoReferencia > 0) || !(pesoAtual > 0)) return { sugerir: false };
    const v = (pesoAtual - pesoReferencia) / pesoReferencia;
    return { sugerir: Math.round(Math.abs(v) * 10000) / 10000 >= LIMITE_RECALCULO, variacao_pct: r1(v * 100) };
  }

  /* ---------- competição ---------- */
  const AVISO_COMPETICAO = 'Preparação para competição deve ter acompanhamento de treinador, nutricionista e médico. O ATLAS não sugere desidratação, corte de água, jejum ou déficits extremos.';
  const FASES = [
    { id: 'construcao', min: 85, nome: 'Construção', texto: 'Foque em volume de treino, progressão de cargas e boa recuperação. Calorias na meta, proteína em dia, sono regular.' },
    { id: 'refinamento', min: 29, nome: 'Refinamento', texto: 'Mantenha o treino pesado e ajuste a alimentação aos poucos, no ritmo seguro do app. Observe energia, sono e desempenho.' },
    { id: 'ajuste_final', min: 8, nome: 'Ajuste final', texto: 'Treino estável, sem novidades. Qualquer ajuste de dieta ou peso deve ser combinado com seu treinador e nutricionista.' },
    { id: 'semana_da_prova', min: 0, nome: 'Semana da prova', texto: 'Repita o que já funciona: alimentação habitual, hidratação normal, sono e descanso. Nada de experimentos.' }
  ];
  function competicao(dataAlvo, hoje) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dataAlvo || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(hoje || ''))) return null;
    const dias = Math.round((ts(dataAlvo) - ts(hoje)) / DIA);
    if (dias < 0) return { dias, passou: true, fase: null, aviso: AVISO_COMPETICAO };
    const f = FASES.find(x => dias >= x.min);
    return { dias, semanas: Math.floor(dias / 7), passou: false, fase: { id: f.id, nome: f.nome, texto: f.texto }, aviso: AVISO_COMPETICAO };
  }

  return { MUSCULOS, PISO, LIMITE_RECALCULO, AVISO_COMPETICAO, avisosDaMeta, lerOverride, registrarMeta, metaVigente, sugerirRecalculo, competicao };
});
