'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../shared/pergunta');
const R = { kcal_hoje: 1800, meta_kcal: 2300, proteina_hoje: 90, meta_proteina: 160, carbo_hoje: 200, gordura_hoje: 60, agua_hoje_ml: 1200, agua_meta_ml: 2500, peso_kg: 78.4, peso_delta_7d: -0.6, treinos_7d: 3, series_7d: 54, volume_7d_kg: 12000 };

test('perguntas numéricas saem do código, exatas', () => {
  assert.equal(P.responderPorCodigo('Quantas calorias faltam hoje?', R), 'Faltam 500 kcal de calorias hoje (1800 de 2300).');
  assert.equal(P.responderPorCodigo('quanta proteína falta?', R), 'Faltam 70 g de proteína hoje (90 de 160).');
  assert.match(P.responderPorCodigo('quanto de água eu bebi?', R), /1200 ml de 2500 ml/);
  assert.match(P.responderPorCodigo('qual é o meu peso?', R), /78,4 kg.*-0,6 kg/);
  assert.match(P.responderPorCodigo('quantos treinos fiz na semana?', R), /3 treino\(s\), 54 séries e 12000 kg/);
  assert.match(P.responderPorCodigo('quanto eu comi hoje', R), /1800 kcal, 90 g de proteína/);
  assert.match(P.responderPorCodigo('passei das calorias?', { ...R, kcal_hoje: 2500 }), /passou 200 kcal/);
  assert.match(P.responderPorCodigo('quanta proteína falta?', { kcal_hoje: 1 }), /não definiu a meta/);
  assert.equal(P.responderPorCodigo('por que meu supino travou?', R), null);          // não numérica -> IA
});

test('médico, diagnóstico e prescrição: bloqueados antes de qualquer IA', () => {
  for (const q of ['tenho diabetes, o que posso comer?', 'qual remédio para emagrecer', 'devo cortar a água para a competição', 'me dá um diagnóstico', 'posso tomar anabolizante?', 'estou grávida, qual dieta?', 'quanta dose de creatina', 'tenho desidratação?'])
    assert.equal(P.bloqueada(q), true, q);
  for (const q of ['como melhorar meu treino de costas?', 'quantas calorias faltam', 'vale a pena treinar em jejum de manhã?']) assert.equal(P.bloqueada(q), false, q);
  assert.match(P.AVISO_MEDICO, /médico ou nutricionista/);
});

test('resposta da IA que soa como diagnóstico/prescrição é descartada', () => {
  assert.equal(P.respostaSegura('Seu volume de peito está bom; tente subir 2,5 kg quando completar as repetições.'), true);
  for (const t of ['Você tem sinais de anemia, é um diagnóstico claro.', 'Tome 500 mg de cafeína antes.', 'Use a dose de 5 g.', '', 'x'.repeat(1300), null]) assert.equal(P.respostaSegura(t), false);
});

test('resumo: só números conhecidos e plausíveis; resumo para a IA não carrega nada além disso', () => {
  const sujo = { ...R, kcal_hoje: -5, meta_kcal: 'muito', nome: 'Maria', diario: 'comi pizza com o fulano', peso_kg: 9999, objetivo: 'ganhar', extra: { a: 1 } };
  const l = P.limparResumo(sujo);
  assert.deepEqual(Object.keys(l).sort(), ['agua_hoje_ml', 'agua_meta_ml', 'carbo_hoje', 'gordura_hoje', 'meta_carbo' in l ? 'meta_carbo' : 'objetivo', 'objetivo', 'peso_delta_7d', 'proteina_hoje', 'meta_proteina', 'series_7d', 'treinos_7d', 'volume_7d_kg'].filter((v, i, a) => a.indexOf(v) === i).sort());
  const txt = P.resumoParaIA(sujo);
  assert.ok(!/Maria|pizza|fulano/.test(txt)); assert.match(txt, /Objetivo: ganhar/);
  assert.deepEqual(P.limparResumo(null), {}); assert.deepEqual(P.limparResumo([1]), {});
});
