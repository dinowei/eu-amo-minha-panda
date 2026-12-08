'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../shared/musculos');
const T = require('../shared/treino');

test('catálogo: todos os músculos pedidos, vista válida e 3 objetivos preenchidos', () => {
  const pedidos = ['deltoide_anterior', 'deltoide_lateral', 'deltoide_posterior', 'peitoral', 'trapezio', 'dorsais', 'romboides', 'lombar', 'biceps', 'braquial', 'braquiorradial', 'triceps',
    'antebraco_flexores', 'antebraco_extensores', 'mao_pegada', 'abdomen', 'obliquos', 'gluteos', 'quadriceps', 'posterior_coxa', 'adutores', 'panturrilhas'];
  assert.deepEqual(M.MUSCULOS.map(m => m.id).sort(), pedidos.slice().sort());
  for (const m of M.MUSCULOS) {
    assert.ok(['front', 'back'].includes(m.vista), m.id);
    assert.ok(m.nome && m.onde && m.funcao && m.dicas.length >= 2, m.id);
    for (const o of M.OBJ) {
      assert.ok(m.exercicios[o].length >= 1, `${m.id}/${o}`);
      for (const p of m.exercicios[o]) { assert.ok(p.series >= 1 && p.reps && p.descanso_s >= 0, `${m.id}/${o}/${p.ex}`); }
    }
  }
});

test('anatomia: todo exercício listado num músculo o trabalha como PRINCIPAL (peso 1)', () => {
  for (const m of M.MUSCULOS) for (const o of M.OBJ) for (const p of m.exercicios[o]) {
    const x = M.exercicio(p.ex);
    assert.ok(x, `exercício inexistente: ${p.ex}`);
    assert.equal(x.m[m.id], 1, `${p.ex} não é principal em ${m.id}`);
  }
});

test('anatomia: decisões explícitas (rosca inversa, martelo, punho, pegada)', () => {
  assert.deepEqual(M.exercicioPorNome('Rosca inversa').m, { braquiorradial: 1, antebraco_extensores: 1, braquial: .5 });
  assert.equal(M.exercicioPorNome('Rosca inversa').m.antebraco_flexores, undefined);   // não é flexor
  assert.equal(M.exercicioPorNome('rosca martelo').m.braquial, 1);
  assert.equal(M.exercicioPorNome('Rosca de punho').m.antebraco_flexores, 1);
  assert.equal(M.exercicioPorNome('Rosca de punho inversa').m.antebraco_extensores, 1);
  assert.equal(M.exercicioPorNome('Suspensão na barra').m.mao_pegada, 1);
});

test('biblioteca de treino: todos os exercícios dos modelos padrão existem no catálogo', () => {
  const lib = ['Supino reto', 'Supino inclinado com halteres', 'Supino fechado', 'Desenvolvimento com halteres', 'Elevação lateral', 'Tríceps corda', 'Tríceps testa', 'Tríceps francês', 'Mergulho',
    'Puxada frontal', 'Remada curvada', 'Remada sentada', 'Crucifixo inverso', 'Face pull', 'Rosca direta', 'Rosca martelo', 'Rosca inclinada', 'Rosca concentrada', 'Rosca scott',
    'Agachamento livre', 'Leg press', 'Cadeira extensora', 'Mesa flexora', 'Elevação pélvica', 'Panturrilha em pé', 'Levantamento terra romeno', 'Afundo', 'Prancha'];
  for (const n of lib) assert.ok(M.exercicioPorNome(n), n);
});

test('biblioteca: o grupo grosso do catálogo bate com o do módulo de treino (sem contradição)', () => {
  const GRUPO = { peitoral: 'peito', dorsais: 'costas', triceps: 'triceps', biceps: 'biceps', quadriceps: 'quadriceps', posterior_coxa: 'posterior', gluteos: 'gluteos', panturrilhas: 'panturrilha', abdomen: 'abdomen' };
  for (const n of ['Supino reto', 'Puxada frontal', 'Tríceps corda', 'Rosca direta', 'Leg press', 'Mesa flexora', 'Elevação pélvica', 'Panturrilha em pé', 'Prancha']) {
    const grosso = Object.entries(T.musculosDe(n)).find(([, w]) => w === 1)[0];
    const fino = Object.entries(M.musculosDe(n)).filter(([, w]) => w === 1).map(([k]) => GRUPO[k]);
    assert.ok(fino.includes(grosso), `${n}: ${grosso} vs ${fino}`);
  }
});

test('objetivo do Perfil vira objetivo de treino; exerciciosDe traz nome, unidade e músculos', () => {
  assert.equal(M.objetivoDe('ganhar'), 'hipertrofia'); assert.equal(M.objetivoDe('competicao'), 'resistencia'); assert.equal(M.objetivoDe('???'), 'hipertrofia');
  const l = M.exerciciosDe('biceps', 'forca');
  assert.equal(l[0].nome, 'Rosca direta'); assert.equal(l[0].unit, 'kg'); assert.equal(l[0].series, 4); assert.ok(l[0].m.biceps);
  assert.deepEqual(M.exerciciosDe('biceps', 'invalido'), []); assert.deepEqual(M.exerciciosDe('nada', 'forca'), []);
});

test('volume por músculo fino, níveis, última vez e recordes', () => {
  const por = M.seriesPorMusculo([{ nome: 'Supino reto', series: 4 }, { nome: 'Rosca martelo', series: 3 }, { nome: 'Exercício inventado', series: 5 }, { nome: 'Supino reto', series: 0 }]);
  assert.deepEqual(por, { peitoral: 4, triceps: 2, deltoide_anterior: 2, braquial: 3, braquiorradial: 3, biceps: 1.5 });
  assert.equal(M.nivelVolume(0), 0); assert.equal(M.nivelVolume(3.9), 1); assert.equal(M.nivelVolume(8), 3); assert.equal(M.nivelVolume(20), 4);
  assert.deepEqual(M.musculosDe('Meu supino especial'), { peitoral: 1 });   // palavra-chave
  const treinos = [{ date: '2026-12-01', ex: [{ nome: 'Supino reto', unit: 'kg', series: [{ carga: 60, reps: 10 }, { carga: 70, reps: 5 }] }] },
    { date: '2026-12-05', ex: [{ nome: 'Supino reto', unit: 'kg', series: [{ carga: 80, reps: 1 }] }, { nome: 'Rosca direta', unit: 'kg', series: [{ carga: 20, reps: 10 }] }] }];
  const uv = M.ultimaVez(treinos);
  assert.equal(uv.peitoral, '2026-12-05'); assert.equal(uv.biceps, '2026-12-05'); assert.equal(uv.triceps, undefined);   // tríceps é auxiliar (0,5)
  const rec = M.recordesDoMusculo('peitoral', treinos);
  assert.equal(rec.length, 1); assert.equal(rec[0].carga, 70); assert.equal(rec[0].rm, 81.7); assert.equal(rec[0].date, '2026-12-01');   // 70×5 (81,7) vence 80×1
  assert.deepEqual(M.recordesDoMusculo('triceps', treinos), []);
});
