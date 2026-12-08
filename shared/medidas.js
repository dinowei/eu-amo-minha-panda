'use strict';
/* ATLAS — medidas corporais com fita métrica. Cada medida é uma entrada do diário
   (name, unit 'cm', category 'Corpo'): assim ela já aparece no Painel, no histórico e no backup.
   No máximo um registro por medida por dia (registrar de novo substitui e avisa).
   Módulo puro (window.AtlasMedidas / require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasMedidas = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const r1 = n => Math.round(n * 10) / 10;
  const fmt = n => String(r1(n)).replace('.', ',');
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

  /* músculos (ids de AtlasMusculos) ligados a cada medida */
  const MEDIDAS = [
    { id: 'braco_relaxado', nome: 'Braço (relaxado)', musculos: ['biceps', 'triceps', 'braquial'], dica: 'Meio entre ombro e cotovelo, braço solto ao lado do corpo.' },
    { id: 'braco_contraido', nome: 'Braço (contraído)', musculos: ['biceps', 'triceps', 'braquial'], dica: 'Cotovelo dobrado a 90°, bíceps contraído, no ponto mais largo.' },
    { id: 'antebraco', nome: 'Antebraço', musculos: ['antebraco_flexores', 'antebraco_extensores', 'braquiorradial', 'mao_pegada'], dica: 'No ponto mais grosso, perto do cotovelo, braço relaxado.' },
    { id: 'peito', nome: 'Peito', musculos: ['peitoral', 'deltoide_anterior', 'dorsais'], dica: 'Na linha dos mamilos, depois de expirar normalmente.' },
    { id: 'cintura', nome: 'Cintura', musculos: ['abdomen', 'obliquos', 'lombar'], dica: 'Na altura do umbigo, sem encolher a barriga.' },
    { id: 'quadril', nome: 'Quadril', musculos: ['gluteos', 'adutores'], dica: 'No ponto mais largo dos glúteos, pés juntos.' },
    { id: 'coxa', nome: 'Coxa', musculos: ['quadriceps', 'posterior_coxa', 'adutores'], dica: 'No meio da coxa, em pé e com o peso nas duas pernas.' },
    { id: 'panturrilha', nome: 'Panturrilha', musculos: ['panturrilhas'], dica: 'No ponto mais grosso, em pé.' }
  ];
  const POR_ID = Object.fromEntries(MEDIDAS.map(m => [m.id, m]));
  const medida = id => POR_ID[id] || null;
  const ehMedida = (x, id) => !!x && x.unit === 'cm' && norm(x.name) === norm(POR_ID[id] && POR_ID[id].nome);
  const idDaEntrada = x => { const m = MEDIDAS.find(k => ehMedida(x, k.id)); return m ? m.id : null; };
  const doMusculo = idMusc => MEDIDAS.filter(m => m.musculos.includes(idMusc));

  /* decide: criar | substituir | igual | invalido (faixa realista: 10–250 cm) */
  function planejar(entries, id, valor, data) {
    const m = POR_ID[id]; if (!m) return { acao: 'invalido', mensagem: 'Medida desconhecida.' };
    const v = Number(String(valor).replace(',', '.'));
    if (valor === null || valor === '' || !Number.isFinite(v) || v < 10 || v > 250) return { acao: 'invalido', mensagem: 'Digite uma medida entre 10 e 250 cm.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data))) return { acao: 'invalido', mensagem: 'Data inválida.' };
    const valorR = r1(v);
    const hoje = (entries || []).filter(x => ehMedida(x, id) && x.date === data);
    if (!hoje.length) return { acao: 'criar', valor: valorR, nome: m.nome, mensagem: `${m.nome}: ${fmt(valorR)} cm registrado.` };
    const alvo = hoje[hoje.length - 1], ant = Number(alvo.value);
    if (ant === valorR) return { acao: 'igual', valor: valorR, alvo, anterior: ant, nome: m.nome, mensagem: `${m.nome} já era ${fmt(valorR)} cm nesse dia; nada mudou.` };
    return { acao: 'substituir', valor: valorR, alvo, anterior: ant, nome: m.nome, mensagem: `${m.nome} do dia substituído: ${fmt(ant)} → ${fmt(valorR)} cm.` };
  }

  /* série cronológica (um ponto por dia: o último registrado) */
  function serie(entries, id) {
    const por = new Map();
    (entries || []).filter(x => ehMedida(x, id)).sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0)).forEach(x => por.set(x.date, Number(x.value)));
    return [...por].map(([date, valor]) => ({ date, valor }));
  }
  /* resumo: último valor e variação em relação ao primeiro e ao registro anterior */
  function resumo(entries, id) {
    const s = serie(entries, id); if (!s.length) return null;
    const ult = s.at(-1), prim = s[0], ant = s.length > 1 ? s.at(-2) : null;
    return { ultimo: ult.valor, data: ult.date, n: s.length, desde_inicio: r1(ult.valor - prim.valor), desde_anterior: ant ? r1(ult.valor - ant.valor) : null };
  }
  /* razão cintura/quadril é só uma conta; sem leitura clínica */
  function razaoCinturaQuadril(entries) {
    const c = resumo(entries, 'cintura'), q = resumo(entries, 'quadril');
    return c && q && q.ultimo > 0 ? Math.round(c.ultimo / q.ultimo * 100) / 100 : null;
  }
  return { MEDIDAS, medida, ehMedida, idDaEntrada, doMusculo, planejar, serie, resumo, razaoCinturaQuadril };
});
