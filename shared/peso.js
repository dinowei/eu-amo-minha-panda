'use strict';
/* ATLAS — registro de peso: no máximo UMA medição de "Peso corporal" por dia.
   Registrar de novo no mesmo dia substitui a anterior e avisa o valor que foi trocado.
   Módulo puro (window.AtlasPeso / require): não mexe no estado, só diz o que fazer. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasPeso = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const ehPeso = x => !!x && x.unit === 'kg' && String(x.name || '').toLocaleLowerCase('pt-BR') === 'peso corporal';
  const r1 = n => Math.round(n * 10) / 10;
  const fmt = n => String(r1(n)).replace('.', ',');

  /* decide: 'criar' | 'substituir' | 'igual' (mesmo valor, nada muda) | 'invalido' */
  function planejar(entries, valor, data) {
    const v = Number(valor);
    if (valor === null || valor === '' || !Number.isFinite(v) || v < 30 || v > 300) return { acao: 'invalido', mensagem: 'Digite um peso entre 30 e 300 kg.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data))) return { acao: 'invalido', mensagem: 'Data inválida.' };
    const lista = (entries || []).filter(x => ehPeso(x) && x.date === data);
    if (!lista.length) return { acao: 'criar', valor: v, mensagem: 'Peso registrado.' };
    const alvo = lista[lista.length - 1], ant = Number(alvo.value);
    if (ant === v) return { acao: 'igual', valor: v, alvo, anterior: ant, mensagem: `Já havia ${fmt(v)} kg hoje; nada mudou.` };
    return { acao: 'substituir', valor: v, alvo, anterior: ant, mensagem: `Peso de hoje substituído: ${fmt(ant)} → ${fmt(v)} kg.` };
  }

  /* limpa duplicatas antigas (mesmo dia): mantém a última medição de cada dia. Devolve nova lista. */
  function unicoPorDia(entries) {
    const ult = new Map();
    (entries || []).forEach((x, i) => { if (ehPeso(x)) ult.set(x.date, i); });
    return (entries || []).filter((x, i) => !ehPeso(x) || ult.get(x.date) === i);
  }
  return { ehPeso, planejar, unicoPorDia };
});
