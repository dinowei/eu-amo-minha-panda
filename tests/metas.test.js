'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../shared/metas.js');

const base = { sexo: 'm', idade: 30, altura_cm: 180, peso_kg: 80, atividade: 'moderado', objetivo: 'perder' };
const calc = (o = {}) => M.calcular({ ...base, ...o }, { hoje: '2026-01-01' });

test('Mifflin-St Jeor × atividade (homem 30a, 180 cm, 80 kg, moderado)', () => {
  const r = calc({ objetivo: 'recomposicao' });
  assert.equal(r.tmb, 1780);
  assert.equal(r.gasto_total, 2759);
  assert.equal(r.calorias, 2759);          // recomposição = manutenção
  assert.equal(r.ritmo_semanal_kg, 0);
  assert.equal(r.semanas_estimadas, null);
});

test('mulher usa a constante -161', () => {
  assert.equal(calc({ sexo: 'f', objetivo: 'recomposicao' }).tmb, 1780 - 166);
});

test('perda: ritmo padrão 0,75 %/semana gera déficit de ~660 kcal', () => {
  const r = calc();
  assert.equal(r.direcao, 'perder');
  assert.equal(r.ritmo_pct, 0.75);
  assert.equal(r.ritmo_semanal_kg, -0.6);
  assert.equal(r.calorias, 2759 - 660);
});

test('ganho: superávit pequeno e ritmo dentro de 0,25–0,5 %', () => {
  const r = calc({ objetivo: 'ganhar' });
  assert.ok(r.calorias > r.gasto_total && r.calorias - r.gasto_total < 400);
  assert.ok(r.ritmo_pct >= 0.25 && r.ritmo_pct <= 0.5);
  assert.ok(r.ritmo_semanal_kg > 0);
});

test('macros fecham com as calorias (±10 kcal) e proteína segue o objetivo', () => {
  for (const objetivo of M.OBJETIVOS) {
    const r = calc({ objetivo });
    const soma = r.proteina_g * 4 + r.carbo_g * 4 + r.gordura_g * 9;
    assert.ok(Math.abs(soma - r.calorias) <= 10, objetivo + ' ' + soma + ' vs ' + r.calorias);
  }
  assert.equal(calc({ objetivo: 'perder' }).proteina_g, 160);   // 2,0 g/kg × 80
  assert.equal(calc({ objetivo: 'ganhar' }).proteina_g, 144);   // 1,8 g/kg × 80
});

test('peso-alvo sem prazo: semanas e data estimadas no ritmo padrão', () => {
  const r = calc({ peso_alvo_kg: 72 });                          // 8 kg a 0,6 kg/sem
  assert.equal(r.semanas_estimadas, 14);
  assert.equal(r.data_estimada, '2026-04-09');
  assert.equal(r.prazo.inviavel, false);
});

test('prazo viável é respeitado', () => {
  const r = calc({ peso_alvo_kg: 72, prazo_semanas: 16 });       // 0,5 kg/sem = 0,625 %
  assert.equal(r.prazo.inviavel, false);
  assert.equal(r.semanas_estimadas, 16);
  assert.equal(r.ritmo_pct, 0.63);
});

test('prazo que exige mais de 1 %/semana NÃO é aplicado: mostra o prazo realista', () => {
  const r = calc({ peso_alvo_kg: 60, prazo_semanas: 8 });        // 20 kg em 8 sem = 3,1 %/sem
  assert.equal(r.ok, true);
  assert.equal(r.prazo.inviavel, true);
  assert.equal(r.prazo.pedido, 8);
  assert.equal(r.prazo.minimo_semanas, 25);                      // 20 / 0,8 kg
  assert.equal(r.prazo.realista_semanas, 34);                    // 20 / 0,6 kg
  assert.equal(r.ritmo_pct, 0.75);                               // continua no ritmo seguro
  assert.equal(r.semanas_estimadas, 34);
  assert.ok(r.avisos.some(a => a.codigo === 'prazo_inviavel'));
});

test('ganho: prazo acima de 0,5 %/semana é recusado', () => {
  const r = calc({ objetivo: 'ganhar', peso_alvo_kg: 90, prazo_semanas: 10 }); // 1 kg/sem = 1,25 %
  assert.equal(r.prazo.inviavel, true);
  assert.equal(r.prazo.minimo_semanas, 25);                      // 10 kg / 0,4 kg
});

test('piso calórico: nunca abaixo de 1200 (mulher) / 1500 (homem)', () => {
  const r = calc({ sexo: 'f', idade: 60, altura_cm: 150, peso_kg: 50, atividade: 'sedentario', peso_alvo_kg: 47, objetivo: 'perder' });
  assert.equal(r.calorias, 1200);
  assert.equal(r.piso_aplicado, true);
  assert.ok(r.ritmo_pct < 0.75 && r.ritmo_pct >= 0);
  assert.ok(r.avisos.some(a => a.codigo === 'piso_calorico'));
  const m = calc({ idade: 70, altura_cm: 160, peso_kg: 55, atividade: 'sedentario', peso_alvo_kg: 52 });
  assert.ok(m.calorias >= 1500);
});

test('avisos de saúde: meta grande, IMC alto e IMC baixo', () => {
  assert.ok(calc({ peso_kg: 120, peso_alvo_kg: 90 }).avisos.some(a => a.codigo === 'meta_grande'));
  assert.ok(calc({ peso_kg: 130, altura_cm: 170 }).avisos.some(a => a.codigo === 'consulte_profissional'));
  assert.ok(calc({ peso_kg: 52, objetivo: 'ganhar' }).avisos.some(a => a.codigo === 'consulte_profissional'));
});

test('alvo abaixo de IMC 18,5 e objetivo incoerente são erros', () => {
  const baixo = calc({ peso_alvo_kg: 55 });                      // 180 cm → IMC 17
  assert.equal(baixo.ok, false);
  assert.equal(baixo.erros[0].codigo, 'alvo_abaixo_do_saudavel');
  assert.equal(calc({ peso_alvo_kg: 90 }).erros[0].codigo, 'objetivo_incoerente');
  assert.equal(calc({ objetivo: 'ganhar', peso_alvo_kg: 70 }).erros[0].codigo, 'objetivo_incoerente');
  assert.equal(calc({ peso_kg: 55, altura_cm: 180 }).erros[0].codigo, 'abaixo_do_peso');
});

test('competição mantém o peso, ou segue a categoria de peso se houver alvo', () => {
  const m = calc({ objetivo: 'competicao' });
  assert.equal(m.direcao, 'manter');
  assert.ok(m.avisos.some(a => a.codigo === 'competicao'));
  const c = calc({ objetivo: 'competicao', peso_alvo_kg: 76, prazo_semanas: 12 });
  assert.equal(c.direcao, 'perder');
  assert.equal(c.semanas_estimadas, 12);
});

test('entradas inválidas são rejeitadas, sem lançar exceção', () => {
  const ruins = [
    undefined, null, 'texto', {}, [],
    { ...base, idade: 17 }, { ...base, idade: 'abc' }, { ...base, idade: NaN },
    { ...base, altura_cm: 90 }, { ...base, altura_cm: -170 },
    { ...base, peso_kg: 0 }, { ...base, peso_kg: 1000 }, { ...base, peso_kg: Infinity },
    { ...base, sexo: 'x' }, { ...base, atividade: 'extremo' }, { ...base, objetivo: 'virar_hulk' },
    { ...base, prazo_semanas: 0 }, { ...base, prazo_semanas: 2.5 }, { ...base, prazo_semanas: 999 },
    { ...base, peso_alvo_kg: 5 }, { ...base, sexo: { $ne: 1 } }
  ];
  for (const e of ruins) {
    const r = M.calcular(e);
    assert.equal(r.ok, false, JSON.stringify(e));
    assert.ok(Array.isArray(r.erros) && r.erros.length > 0);
  }
});

test('campos numéricos vindos de formulário (string) funcionam', () => {
  const r = calc({ idade: '30', altura_cm: '180', peso_kg: '80', peso_alvo_kg: '72', prazo_semanas: '' });
  assert.equal(r.ok, true);
  assert.equal(r.semanas_estimadas, 14);
});

test('saída é sempre finita e não negativa', () => {
  for (const objetivo of M.OBJETIVOS)
    for (const atividade of Object.keys(M.ATIVIDADE))
      for (const sexo of ['m', 'f']) {
        const r = M.calcular({ sexo, idade: 45, altura_cm: 165, peso_kg: 95, atividade, objetivo });
        assert.equal(r.ok, true);
        for (const k of ['calorias', 'proteina_g', 'carbo_g', 'gordura_g'])
          assert.ok(Number.isFinite(r[k]) && r[k] >= 0, `${objetivo}/${atividade}/${sexo}/${k}`);
      }
});
