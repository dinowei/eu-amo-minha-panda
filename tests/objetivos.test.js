'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../shared/objetivos');
const M = require('../shared/metas');

const perfil = { sexo: 'm', peso_kg: 80 };
const cods = a => a.map(x => x.codigo);

test('ajuste manual é aceito, mas avisa fora das faixas seguras', () => {
  assert.deepEqual(O.avisosDaMeta({ calorias: 2500, proteina_g: 160, carbo_g: 280, gordura_g: 80 }, perfil, 2600), []);
  const a = O.avisosDaMeta({ calorias: 1200, proteina_g: 60, carbo_g: 100, gordura_g: 30 }, perfil, 2600);
  assert.ok(cods(a).includes('piso_calorico'));
  assert.ok(cods(a).includes('ritmo_perda_alto'));        // déficit de 1400 kcal/dia ≈ 1,3 kg/sem ≈ 1,6%
  assert.ok(cods(a).includes('proteina_baixa'));          // 0,75 g/kg
  assert.ok(cods(O.avisosDaMeta({ calorias: 4000, proteina_g: 160, carbo_g: 400, gordura_g: 90 }, perfil, 2600)).includes('ritmo_ganho_alto'));
  assert.ok(cods(O.avisosDaMeta({ calorias: 2500, proteina_g: 300, carbo_g: 200, gordura_g: 70 }, perfil, 2600)).includes('proteina_alta'));
  assert.ok(cods(O.avisosDaMeta({ calorias: 2500, proteina_g: 160, carbo_g: 200, gordura_g: 20 }, perfil, 2600)).includes('gordura_baixa'));
  assert.ok(cods(O.avisosDaMeta({ calorias: 2500, proteina_g: 100, carbo_g: 100, gordura_g: 50 }, perfil, 2600)).includes('macros_incoerentes'));
  assert.ok(cods(O.avisosDaMeta({ calorias: 1250, proteina_g: 100, carbo_g: 100, gordura_g: 50 }, { sexo: 'f', peso_kg: 60 }, 1900)).includes('piso_calorico') === false);   // mulher: piso 1200
});

test('lerOverride rejeita lixo e arredonda', () => {
  assert.deepEqual(O.lerOverride({ calorias: '2100.4', proteina_g: 150, carbo_g: 200, gordura_g: 70 }), { calorias: 2100, proteina_g: 150, carbo_g: 200, gordura_g: 70 });
  for (const ruim of [null, {}, { calorias: -5, proteina_g: 1, carbo_g: 1, gordura_g: 1 }, { calorias: 100, proteina_g: 1, carbo_g: 1, gordura_g: 1 }, { calorias: 2000, proteina_g: 'x', carbo_g: 1, gordura_g: 1 }, { calorias: 99999, proteina_g: 1, carbo_g: 1, gordura_g: 1 }])
    assert.equal(O.lerOverride(ruim), null);
});

test('histórico: meta vigente em cada dia, mudança no mesmo dia substitui, igual não duplica', () => {
  const m = (cal, extra = {}) => ({ calorias: cal, proteina_g: 150, carbo_g: 200, gordura_g: 70, objetivo: 'perder', origem: 'auto', peso_kg: 80, ...extra });
  let h = [];
  h = O.registrarMeta(h, m(2200), '2026-12-01');
  h = O.registrarMeta(h, m(2200), '2026-12-03');                 // igual: não cria entrada
  assert.equal(h.length, 1);
  h = O.registrarMeta(h, m(2000, { origem: 'manual' }), '2026-12-10');
  h = O.registrarMeta(h, m(1900, { origem: 'manual' }), '2026-12-10');   // mesmo dia: substitui
  assert.equal(h.length, 2);
  assert.equal(O.metaVigente(h, '2026-11-30'), null);            // antes da primeira meta
  assert.equal(O.metaVigente(h, '2026-12-05').calorias, 2200);
  assert.equal(O.metaVigente(h, '2026-12-10').calorias, 1900);
  assert.equal(O.metaVigente(h, '2027-01-01').calorias, 1900);
  assert.equal(O.metaVigente([], '2026-12-10'), null);
  // fora de ordem na entrada: continua certo
  assert.equal(O.metaVigente([m(1, { desde: '2026-12-10' }), m(2, { desde: '2026-12-01' })], '2026-12-05').calorias, 2);
});

test('recálculo: sugere a partir de ~2% de variação, nunca por conta própria', () => {
  assert.equal(O.sugerirRecalculo(80, 81).sugerir, false);       // 1,25%
  assert.equal(O.sugerirRecalculo(80, 78.4).sugerir, true);      // -2%
  assert.equal(O.sugerirRecalculo(80, 82).sugerir, true);
  assert.equal(O.sugerirRecalculo(80, 78.4).variacao_pct, -2);
  assert.equal(O.sugerirRecalculo(null, 80).sugerir, false);
});

test('competição: contagem regressiva, fases e aviso; nada de desidratação', () => {
  const f = (alvo, hoje = '2026-12-08') => O.competicao(alvo, hoje);
  assert.equal(f('2027-06-01').fase.id, 'construcao');
  assert.equal(f('2027-02-01').fase.id, 'refinamento');          // 55 dias
  assert.equal(f('2026-12-30').fase.id, 'ajuste_final');         // 22 dias
  assert.equal(f('2026-12-12').fase.id, 'semana_da_prova');      // 4 dias
  assert.equal(f('2026-12-08').dias, 0);
  assert.equal(f('2026-12-01').passou, true);
  assert.equal(f('lixo'), null);
  assert.equal(f('2026-12-22').dias, 14);
  const tudo = JSON.stringify([f('2027-06-01'), f('2027-02-01'), f('2026-12-30'), f('2026-12-12'), O.AVISO_COMPETICAO]).toLowerCase();
  assert.match(tudo, /acompanhamento/);
  // o aviso cita o que NÃO fazemos; nenhuma fase recomenda isso
  for (const x of [f('2027-06-01'), f('2027-02-01'), f('2026-12-30'), f('2026-12-12')]) assert.doesNotMatch(x.fase.texto.toLowerCase(), /desidrat|cortar? .*água|jejum|secar|diurético/);
});

test('metas: manutenção existe e mantém o peso', () => {
  const r = M.calcular({ sexo: 'm', atividade: 'moderado', objetivo: 'manutencao', idade: 30, altura_cm: 175, peso_kg: 75 });
  assert.equal(r.ok, true); assert.equal(r.direcao, 'manter'); assert.equal(r.calorias, r.gasto_total);
  const c = M.calcular({ sexo: 'm', atividade: 'moderado', objetivo: 'manutencao', idade: 30, altura_cm: 175, peso_kg: 75, peso_alvo_kg: 70 });
  assert.equal(c.ok, true); assert.equal(c.semanas_estimadas, null);        // alvo ignorado na manutenção
});
