'use strict';
/* ATLAS — lógica pura do registro de refeições: impacto no dia, porções rápidas, ordem por confiança,
   combos ("Meu café padrão"), repetir refeição e água. Sem DOM, sem relógio implícito. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasRefeicoes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const CAMPOS = ['kcal', 'proteina', 'carbo', 'gordura', 'fibra', 'acucar', 'sodio'];
  const BAIXA_CONFIANCA = 0.6;
  const r1 = n => Math.round(n * 10) / 10;

  function nutriDe(it) {
    const f = it.quantidade_g / 100, o = {};
    for (const c of CAMPOS) o[c] = c === 'kcal' || c === 'sodio' ? Math.round((it.por100g[c] || 0) * f) : r1((it.por100g[c] || 0) * f);
    return o;
  }
  function somar(itens) {
    const t = {};
    for (const c of CAMPOS) { const s = itens.reduce((a, i) => a + nutriDe(i)[c], 0); t[c] = c === 'kcal' || c === 'sodio' ? Math.round(s) : r1(s); }
    return t;
  }

  /* Depois desta refeição: quanto falta (ou passou) em calorias e proteína.
     dia = totais do dia SEM esta refeição; refeicao = totais desta refeição; metas = { calorias, proteina_g } ou null. */
  function impacto(dia, refeicao, metas) {
    const depois = { kcal: dia.kcal + refeicao.kcal, proteina: r1(dia.proteina + refeicao.proteina) };
    if (!metas || !(metas.calorias > 0)) return { temMetas: false, depois };
    const kcal = Math.round(metas.calorias - depois.kcal);
    const prot = metas.proteina_g > 0 ? r1(metas.proteina_g - depois.proteina) : null;
    const partes = [kcal >= 0 ? `faltam ${kcal} kcal` : `passou ${-kcal} kcal`];
    if (prot !== null) partes.push(prot > 0 ? `faltam ${prot} g de proteína` : 'a meta de proteína foi atingida');
    return { temMetas: true, depois, kcal_faltam: kcal, proteina_faltam: prot, passou: kcal < 0, texto: 'Depois desta refeição: ' + partes.join(' e ') + '.' };
  }

  /* itens de baixa confiança primeiro (estável); "sem dados" também sobe */
  const baixa = it => it.sem_dados === true || (Number.isFinite(it.confianca) && it.confianca < BAIXA_CONFIANCA);
  function ordenarPorConfianca(itens) {
    return itens.map((it, i) => ({ it, i })).sort((a, b) => (baixa(b.it) - baixa(a.it)) || (a.it.confianca - b.it.confianca) || (a.i - b.i)).map(x => x.it);
  }

  /* porção rápida: sempre relativa à quantidade ORIGINAL do item (base_g), nunca acumula arredondamento */
  function escalar(item, fator) {
    const base = item.base_g > 0 ? item.base_g : item.quantidade_g;
    return Math.min(3000, Math.max(1, Math.round(base * fator)));
  }

  const limpar = it => ({ nome: it.nome, quantidade_g: it.quantidade_g, confianca: 1, fonte: it.fonte, taco_nome: it.taco_nome || null, acucar_estimado: !!it.acucar_estimado, sem_dados: !!it.sem_dados, por100g: { ...it.por100g } });

  /* refeição -> combo salvo */
  function comboDe(refeicao, nome, id) {
    const n = String(nome || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);
    return n && refeicao.itens.length ? { id, nome: n, tipo: refeicao.tipo, itens: refeicao.itens.map(limpar) } : null;
  }
  /* combo ou refeição antiga -> rascunho para a tela de confirmação (nada é salvo aqui) */
  function rascunhoDe(origem, { data, tipo }) {
    return { id: null, date: data, tipo: tipo || origem.tipo, itens: origem.itens.map(limpar), texto: '', foto: null };
  }

  /* hora "HH:MM" válida ou null */
  const horaValida = h => (typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? h : null);

  /* água em ml por dia: { 'AAAA-MM-DD': ml } */
  function somarAgua(mapa, dia, ml, max = 20000) {
    const v = Math.round(Number(ml));
    if (!Number.isFinite(v) || v === 0 || Math.abs(v) > 5000) return mapa;
    const atual = Number(mapa[dia]) || 0;
    return { ...mapa, [dia]: Math.max(0, Math.min(max, atual + v)) };
  }

  return { CAMPOS, BAIXA_CONFIANCA, nutriDe, somar, impacto, ordenarPorConfianca, escalar, comboDe, rascunhoDe, horaValida, somarAgua, baixa };
});
