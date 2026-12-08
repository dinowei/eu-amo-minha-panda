'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../shared/medidas');
const M = require('../shared/musculos');
const e = (nome, value, date, extra) => ({ name: nome, unit: 'cm', category: 'Corpo', value, date, ...extra });

test('medidas: 8 medidas pedidas e todos os músculos ligados existem no catálogo', () => {
  assert.deepEqual(D.MEDIDAS.map(m => m.id), ['braco_relaxado', 'braco_contraido', 'antebraco', 'peito', 'cintura', 'quadril', 'coxa', 'panturrilha']);
  for (const m of D.MEDIDAS) for (const id of m.musculos) assert.ok(M.musculo(id), `${m.id} → ${id}`);
  assert.deepEqual(D.doMusculo('panturrilhas').map(m => m.id), ['panturrilha']);
  assert.deepEqual(D.doMusculo('biceps').map(m => m.id), ['braco_relaxado', 'braco_contraido']);
  assert.deepEqual(D.doMusculo('dorsais').map(m => m.id), ['peito']);
});
test('medidas: planejar cria, substitui com aviso, ignora igual e recusa inválido', () => {
  assert.equal(D.planejar([], 'cintura', '82,5', '2026-12-08').acao, 'criar');
  const l = [e('Cintura', 83, '2026-12-08')];
  const r = D.planejar(l, 'cintura', 82.5, '2026-12-08');
  assert.equal(r.acao, 'substituir'); assert.equal(r.alvo, l[0]); assert.equal(r.mensagem, 'Cintura do dia substituído: 83 → 82,5 cm.');
  assert.equal(D.planejar(l, 'cintura', 83, '2026-12-08').acao, 'igual');
  assert.equal(D.planejar(l, 'cintura', 83, '2026-12-09').acao, 'criar');           // outro dia
  assert.equal(D.planejar(l, 'quadril', 83, '2026-12-08').acao, 'criar');           // outra medida
  for (const v of [null, '', 'x', 9.9, 250.1]) assert.equal(D.planejar([], 'coxa', v, '2026-12-08').acao, 'invalido');
  assert.equal(D.planejar([], 'pescoco', 40, '2026-12-08').acao, 'invalido');
  assert.equal(D.planejar([], 'coxa', 55, '08/12').acao, 'invalido');
});
test('medidas: série, resumo e reconhecimento de entrada (acentos e caixa)', () => {
  const l = [e('braço (relaxado)', 33, '2026-11-01'), e('Braço (relaxado)', 34, '2026-12-01', { createdAt: 1 }), e('Braço (relaxado)', 34.5, '2026-12-01', { createdAt: 2 }), { name: 'Braço (relaxado)', unit: 'kg', value: 1, date: '2026-12-02' }];
  assert.deepEqual(D.serie(l, 'braco_relaxado'), [{ date: '2026-11-01', valor: 33 }, { date: '2026-12-01', valor: 34.5 }]);
  assert.deepEqual(D.resumo(l, 'braco_relaxado'), { ultimo: 34.5, data: '2026-12-01', n: 2, desde_inicio: 1.5, desde_anterior: 1.5 });
  assert.equal(D.resumo(l, 'coxa'), null); assert.equal(D.idDaEntrada(l[0]), 'braco_relaxado'); assert.equal(D.idDaEntrada(l[3]), null);
  assert.equal(D.razaoCinturaQuadril([e('Cintura', 80, '2026-12-01'), e('Quadril', 100, '2026-12-01')]), 0.8); assert.equal(D.razaoCinturaQuadril([]), null);
});
