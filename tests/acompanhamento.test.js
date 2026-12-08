'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../shared/acompanhamento.js');

const serie = (inicio, n, passo, v0) => Array.from({ length: n }, (_, i) => ({ date: A.addDias(inicio, i * passo), valor: v0 + i * 0 }));

test('tendência: linha reta de -0,5 kg/semana', () => {
  const pesos = Array.from({ length: 5 }, (_, i) => ({ date: A.addDias('2026-01-01', i * 7), valor: 80 - 0.5 * i }));
  const t = A.tendencia(pesos, { hoje: '2026-01-29' });
  assert.equal(t.kgPorSemana, -0.5);
  assert.equal(t.pesagens, 5);
});

test('tendência: precisa de 2 pesagens cobrindo 7 dias; ignora o que está fora da janela', () => {
  assert.equal(A.tendencia([]), null);
  assert.equal(A.tendencia([{ date: '2026-01-01', valor: 80 }]), null);
  assert.equal(A.tendencia([{ date: '2026-01-01', valor: 80 }, { date: '2026-01-05', valor: 79 }]), null);
  const velhas = [{ date: '2025-01-01', valor: 100 }, { date: '2025-01-20', valor: 99 }];
  assert.equal(A.tendencia(velhas, { hoje: '2026-01-01' }), null);
  assert.equal(A.tendencia([null, { date: 'x', valor: 1 }, { date: '2026-01-01', valor: NaN }]), null);
});

test('projeção: perda constante chega ao alvo na data certa', () => {
  const pesos = Array.from({ length: 5 }, (_, i) => ({ date: A.addDias('2026-01-01', i * 7), valor: 80 - 0.5 * i }));  // atual 78
  const p = A.projetar({ pesos, alvo: 72, hoje: '2026-01-29' });
  assert.equal(p.status, 'ok');
  assert.equal(p.semanas, 12);                       // 6 kg a 0,5 kg/sem
  assert.equal(p.data, A.addDias('2026-01-29', 84));
});

test('projeção: ganho de massa', () => {
  const pesos = Array.from({ length: 5 }, (_, i) => ({ date: A.addDias('2026-01-01', i * 7), valor: 70 + 0.25 * i }));  // atual 71
  const p = A.projetar({ pesos, alvo: 74, hoje: '2026-01-29' });
  assert.equal(p.status, 'ok');
  assert.equal(p.semanas, 12);
});

test('projeção: estados sem previsão', () => {
  const subindo = Array.from({ length: 5 }, (_, i) => ({ date: A.addDias('2026-01-01', i * 7), valor: 80 + 0.5 * i }));
  assert.equal(A.projetar({ pesos: subindo, alvo: 70, hoje: '2026-01-29' }).status, 'oposta');
  const parado = Array.from({ length: 5 }, (_, i) => ({ date: A.addDias('2026-01-01', i * 7), valor: 80 }));
  assert.equal(A.projetar({ pesos: parado, alvo: 70, hoje: '2026-01-29' }).status, 'sem_tendencia');
  assert.equal(A.projetar({ pesos: parado, alvo: 80.1, hoje: '2026-01-29' }).status, 'atingida');
  assert.equal(A.projetar({ pesos: [], alvo: 70 }).status, 'sem_dados');
  assert.equal(A.projetar({ pesos: parado, alvo: null }).status, 'sem_alvo');
  assert.equal(A.projetar({ pesos: [{ date: '2026-01-01', valor: 80 }], alvo: 70 }).status, 'sem_dados');
  const lenta = Array.from({ length: 5 }, (_, i) => ({ date: A.addDias('2026-01-01', i * 7), valor: 100 - 0.06 * i }));
  assert.equal(A.projetar({ pesos: lenta, alvo: 60, hoje: '2026-01-29' }).status, 'muito_longe');
});

test('aderência: dentro, acima, abaixo e sem registro', () => {
  assert.equal(A.aderenciaDia(2000, 2000), 'dentro');
  assert.equal(A.aderenciaDia(2190, 2000), 'dentro');      // +9,5%
  assert.equal(A.aderenciaDia(2300, 2000), 'acima');
  assert.equal(A.aderenciaDia(1700, 2000), 'abaixo');
  for (const v of [0, null, undefined, NaN, -5]) assert.equal(A.aderenciaDia(v, 2000), 'sem_registro');
  assert.equal(A.aderenciaDia(2000, 0), 'sem_registro');
});

test('resumo de dias: quantos registrados e quantos dentro da meta', () => {
  const r = A.resumoDias([{ kcal: 2000 }, { kcal: 2100 }, { kcal: 3000 }, { kcal: 0 }, null, { kcal: 1000 }, { kcal: 1950 }], 2000);
  assert.deepEqual(r, { registrados: 5, dentro: 3, total: 7, pct: 43 });
  assert.deepEqual(A.resumoDias([], 2000), { registrados: 0, dentro: 0, total: 0, pct: 0 });
});
