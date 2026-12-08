'use strict';
/* ATLAS — acompanhamento: tendência de peso, projeção da meta e aderência à dieta.
   Módulo puro (sem DOM/fetch/relógio): funciona no navegador (window.AtlasAcomp) e no Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasAcomp = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DIA = 86400000;
  const ts = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const addDias = (iso, n) => new Date(ts(iso) + n * DIA).toISOString().slice(0, 10);
  const r2 = n => Math.round(n * 100) / 100;

  /* Tendência por regressão linear dos pesos da janela (padrão: últimos 28 dias).
     Exige 2+ pesagens que cubram 7+ dias. Retorna kg por semana (negativo = perdendo). */
  function tendencia(pesos, { dias = 28, hoje } = {}) {
    const lista = (Array.isArray(pesos) ? pesos : []).filter(p => p && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.valor));
    const fim = hoje || (lista.length ? lista.map(p => p.date).sort().at(-1) : null);
    if (!fim) return null;
    const ini = addDias(fim, -dias);
    const jan = lista.filter(p => p.date >= ini && p.date <= fim).sort((a, b) => a.date.localeCompare(b.date));
    if (jan.length < 2) return null;
    const x0 = ts(jan[0].date);
    const xs = jan.map(p => (ts(p.date) - x0) / DIA), ys = jan.map(p => p.valor);
    const span = xs.at(-1);
    if (span < 7) return null;
    const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
    const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    if (sxx === 0) return null;
    const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx;   // kg por dia
    return { kgPorSemana: r2(slope * 7), pesagens: n, dias: Math.round(span) };
  }

  /* Quando chego ao peso-alvo mantendo o ritmo atual? */
  function projetar({ pesos, alvo, hoje, dias = 28 }) {
    const lista = (Array.isArray(pesos) ? pesos : []).filter(p => p && Number.isFinite(p.valor)).sort((a, b) => a.date.localeCompare(b.date));
    if (!Number.isFinite(alvo)) return { status: 'sem_alvo' };
    if (!lista.length) return { status: 'sem_dados' };
    const atual = lista.at(-1).valor;
    if (Math.abs(atual - alvo) < 0.3) return { status: 'atingida', atual };
    const t = tendencia(lista, { dias, hoje });
    if (!t) return { status: 'sem_dados', atual };
    const falta = alvo - atual;
    if (Math.abs(t.kgPorSemana) < 0.05) return { status: 'sem_tendencia', atual, kgPorSemana: t.kgPorSemana };
    if (Math.sign(t.kgPorSemana) !== Math.sign(falta)) return { status: 'oposta', atual, kgPorSemana: t.kgPorSemana };
    const semanas = Math.ceil(falta / t.kgPorSemana - 1e-9);
    if (semanas > 520) return { status: 'muito_longe', atual, kgPorSemana: t.kgPorSemana };
    const base = hoje || lista.at(-1).date;
    return { status: 'ok', atual, kgPorSemana: t.kgPorSemana, semanas, data: addDias(base, semanas * 7) };
  }

  /* Dia em relação à meta de calorias: dentro (±tolerância), acima, abaixo ou sem registro. */
  function aderenciaDia(kcal, meta, tol = 0.1) {
    if (!Number.isFinite(kcal) || kcal <= 0 || !Number.isFinite(meta) || meta <= 0) return 'sem_registro';
    const r = kcal / meta;
    return r > 1 + tol ? 'acima' : r < 1 - tol ? 'abaixo' : 'dentro';
  }

  /* Resumo de uma lista de dias [{ kcal }] contra a meta: quantos registrados e quantos dentro da meta. */
  function resumoDias(dias, meta, tol = 0.1) {
    let registrados = 0, dentro = 0;
    for (const d of dias) {
      const s = aderenciaDia(d && d.kcal, d && Number.isFinite(d.meta) ? d.meta : meta, tol);
      if (s !== 'sem_registro') registrados++;
      if (s === 'dentro') dentro++;
    }
    return { registrados, dentro, total: dias.length, pct: dias.length ? Math.round(dentro / dias.length * 100) : 0 };
  }

  return { tendencia, projetar, aderenciaDia, resumoDias, addDias };
});
