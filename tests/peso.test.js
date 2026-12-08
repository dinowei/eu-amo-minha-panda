'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../shared/peso');
const e = (value, date, extra) => ({ name: 'Peso corporal', unit: 'kg', value, date, ...extra });

test('peso: primeiro do dia cria', () => {
  const r = P.planejar([e(80, '2026-12-07')], 78, '2026-12-08');
  assert.equal(r.acao, 'criar'); assert.equal(r.mensagem, 'Peso registrado.');
});
test('peso: mesmo dia substitui e avisa o valor trocado', () => {
  const lista = [e(78, '2026-12-08')];
  const r = P.planejar(lista, 77.4, '2026-12-08');
  assert.equal(r.acao, 'substituir'); assert.equal(r.anterior, 78); assert.equal(r.alvo, lista[0]);
  assert.equal(r.mensagem, 'Peso de hoje substituído: 78 → 77,4 kg.');
});
test('peso: mesmo valor no mesmo dia não muda nada', () => {
  assert.equal(P.planejar([e(78, '2026-12-08')], '78', '2026-12-08').acao, 'igual');
});
test('peso: ignora outras unidades, outros nomes e outros dias', () => {
  const lista = [{ name: 'Peso corporal', unit: 'lb', value: 170, date: '2026-12-08' }, { name: 'Supino', unit: 'kg', value: 60, date: '2026-12-08' }, e(79, '2026-12-07')];
  assert.equal(P.planejar(lista, 78, '2026-12-08').acao, 'criar');
});
test('peso: valores e datas inválidos são recusados', () => {
  for (const v of [null, '', 'abc', 29.9, 300.1, NaN]) assert.equal(P.planejar([], v, '2026-12-08').acao, 'invalido');
  assert.equal(P.planejar([], 70, '08/12/2026').acao, 'invalido');
});
test('peso: unicoPorDia mantém a última medição de cada dia e preserva o resto', () => {
  const sup = { name: 'Supino', unit: 'kg', value: 60, date: '2026-12-08' };
  const r = P.unicoPorDia([e(78, '2026-12-08'), sup, e(77.4, '2026-12-08'), e(80, '2026-12-01')]);
  assert.deepEqual(r.map(x => x.value), [60, 77.4, 80]);
});
