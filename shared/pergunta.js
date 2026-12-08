'use strict';
/* ATLAS — "Pergunte ao ATLAS": o que é número sai de CÓDIGO (resposta exata a partir do resumo);
   o resto vai à IA só com um RESUMO agregado (sem fotos, sem nomes, sem texto livre do diário).
   Sem diagnóstico nem prescrição médica: perguntas desse tipo nem chegam à IA. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasPergunta = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const fmt = n => String(Math.round(n * 10) / 10).replace('.', ',');
  const MAX_PERGUNTA = 300;

  /* resumo: só números conhecidos, dentro de faixas plausíveis; qualquer outra chave é descartada */
  const CAMPOS = {
    kcal_hoje: [0, 20000], proteina_hoje: [0, 1000], carbo_hoje: [0, 2000], gordura_hoje: [0, 1000],
    meta_kcal: [500, 10000], meta_proteina: [0, 1000], meta_carbo: [0, 2000], meta_gordura: [0, 1000],
    agua_hoje_ml: [0, 20000], agua_meta_ml: [500, 10000], peso_kg: [30, 300], peso_delta_7d: [-30, 30],
    treinos_7d: [0, 50], series_7d: [0, 1000], volume_7d_kg: [0, 10000000], dias_na_meta_7d: [0, 7]
  };
  function limparResumo(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return {};
    const out = {};
    for (const [k, [min, max]] of Object.entries(CAMPOS)) { const v = r[k]; if (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max) out[k] = Math.round(v * 10) / 10; }
    if (typeof r.objetivo === 'string' && /^[a-z_]{3,20}$/.test(r.objetivo)) out.objetivo = r.objetivo;
    return out;
  }

  /* perguntas médicas / de prescrição: resposta fixa, sem IA */
  const MEDICA = /diagnostic|doenc|sintoma|remedio|medicament|receita medica|prescri|dosagem|dose de|diabet|hipertens|pressao alta|colesterol alto|gravid|gestan|amament|anorexia|bulimia|jejum prolongado|desidrat|cortar (a )?agua|laxante|diuretic|anabolizante|esteroide|hormonio|suplement\w* (para|pra) (curar|tratar)/;
  const AVISO_MEDICO = 'Isso é uma questão de saúde, e o ATLAS não faz diagnóstico nem prescrição. Converse com um médico ou nutricionista. Posso ajudar com os seus números de treino, calorias e água.';
  const bloqueada = texto => MEDICA.test(norm(texto));
  /* a resposta da IA também passa por aqui: se soar como diagnóstico ou prescrição, é descartada */
  const respostaSegura = t => typeof t === 'string' && t.trim().length > 0 && t.length <= 1200 && !/diagnostic|prescrev|prescri|receita\b|receito|tome \d|\d+ ?mg\b|dose de/.test(norm(t));

  /* respostas numéricas exatas */
  function responderPorCodigo(texto, r) {
    r = limparResumo(r); const t = norm(texto), tem = k => r[k] !== undefined;
    const faltam = (rotulo, un, feito, meta) => (!tem(meta) ? `Você ainda não definiu a meta de ${rotulo} (veja o Perfil).` : r[meta] - (r[feito] || 0) >= 0
      ? `Faltam ${fmt(r[meta] - (r[feito] || 0))} ${un} de ${rotulo} hoje (${fmt(r[feito] || 0)} de ${fmt(r[meta])}).` : `Você passou ${fmt((r[feito] || 0) - r[meta])} ${un} de ${rotulo} hoje (${fmt(r[feito] || 0)} de ${fmt(r[meta])}).`);
    if (/prote\w*/.test(t) && /(falta|resta|sobra|bati|atingi)/.test(t)) return faltam('proteína', 'g', 'proteina_hoje', 'meta_proteina');
    if (/(caloria|kcal)/.test(t) && /(falta|resta|sobra|passei|estourei)/.test(t)) return faltam('calorias', 'kcal', 'kcal_hoje', 'meta_kcal');
    if (/(quanto|quantas|total).*(comi|consumi|caloria|kcal)|caloria\w* (de )?hoje/.test(t)) return `Hoje você registrou ${fmt(r.kcal_hoje || 0)} kcal, ${fmt(r.proteina_hoje || 0)} g de proteína, ${fmt(r.carbo_hoje || 0)} g de carboidrato e ${fmt(r.gordura_hoje || 0)} g de gordura.`;
    if (/agua/.test(t)) return `Água hoje: ${fmt(r.agua_hoje_ml || 0)} ml${tem('agua_meta_ml') ? ' de ' + fmt(r.agua_meta_ml) + ' ml' : ''}.`;
    if (/(peso|pesei|kg)/.test(t) && !/(carga|supino|agach)/.test(t)) return tem('peso_kg') ? `Seu último peso é ${fmt(r.peso_kg)} kg${tem('peso_delta_7d') ? `; em 7 dias a variação foi de ${r.peso_delta_7d > 0 ? '+' : ''}${fmt(r.peso_delta_7d)} kg` : ''}.` : 'Ainda não há peso registrado.';
    if (/(treino|serie|volume)/.test(t) && /(semana|7 dias|sete dias|ultimos dias)/.test(t)) return `Nos últimos 7 dias: ${fmt(r.treinos_7d || 0)} treino(s), ${fmt(r.series_7d || 0)} séries e ${fmt(r.volume_7d_kg || 0)} kg de volume.`;
    return null;
  }

  /* texto compacto para a IA (só números do resumo limpo) */
  function resumoParaIA(r) {
    r = limparResumo(r); const L = [];
    if (r.objetivo) L.push('Objetivo: ' + r.objetivo.replace(/_/g, ' '));
    if (r.kcal_hoje !== undefined) L.push(`Hoje: ${fmt(r.kcal_hoje)} kcal${r.meta_kcal ? ' (meta ' + fmt(r.meta_kcal) + ')' : ''}, proteína ${fmt(r.proteina_hoje || 0)} g${r.meta_proteina ? ' (meta ' + fmt(r.meta_proteina) + ')' : ''}, carbo ${fmt(r.carbo_hoje || 0)} g, gordura ${fmt(r.gordura_hoje || 0)} g`);
    if (r.agua_hoje_ml !== undefined) L.push(`Água hoje: ${fmt(r.agua_hoje_ml)} ml${r.agua_meta_ml ? ' (meta ' + fmt(r.agua_meta_ml) + ')' : ''}`);
    if (r.peso_kg !== undefined) L.push(`Peso: ${fmt(r.peso_kg)} kg${r.peso_delta_7d !== undefined ? ', variação 7 dias ' + fmt(r.peso_delta_7d) + ' kg' : ''}`);
    if (r.treinos_7d !== undefined) L.push(`Últimos 7 dias: ${fmt(r.treinos_7d)} treinos, ${fmt(r.series_7d || 0)} séries, volume ${fmt(r.volume_7d_kg || 0)} kg${r.dias_na_meta_7d !== undefined ? ', ' + fmt(r.dias_na_meta_7d) + ' dias na meta de calorias' : ''}`);
    return L.join('\n');
  }

  return { MAX_PERGUNTA, norm, limparResumo, bloqueada, AVISO_MEDICO, respostaSegura, responderPorCodigo, resumoParaIA };
});
