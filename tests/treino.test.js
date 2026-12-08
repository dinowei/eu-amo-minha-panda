'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../shared/treino');

test('músculos por exercício: biblioteca, acentos e palavras-chave', () => {
  assert.deepEqual(T.musculosDe('Supino reto'), { peito: 1, triceps: 0.5, ombros: 0.5 });
  assert.deepEqual(T.musculosDe('  ELEVAÇÃO PÉLVICA '), { gluteos: 1, posterior: 0.5 });
  assert.deepEqual(T.musculosDe('Supino declinado na máquina'), { peito: 1 });     // palavra-chave
  assert.deepEqual(T.musculosDe('Exercício inventado'), {});
  const lib = ['Supino reto', 'Supino inclinado com halteres', 'Desenvolvimento com halteres', 'Elevação lateral', 'Tríceps corda', 'Tríceps testa', 'Puxada frontal', 'Remada curvada', 'Remada sentada', 'Crucifixo inverso', 'Rosca direta', 'Rosca martelo', 'Agachamento livre', 'Leg press', 'Cadeira extensora', 'Mesa flexora', 'Elevação pélvica', 'Panturrilha em pé', 'Face pull', 'Levantamento terra romeno', 'Prancha', 'Afundo', 'Rosca inclinada', 'Tríceps francês', 'Rosca concentrada', 'Rosca scott', 'Supino fechado', 'Mergulho'];
  for (const n of lib) assert.ok(Object.keys(T.musculosDe(n)).length > 0, n);
});

test('séries por músculo e nível de volume', () => {
  const s = T.seriesPorMusculo([{ nome: 'Supino reto', series: 4 }, { nome: 'Tríceps corda', series: 3 }, { nome: 'Nada', series: 5 }, { nome: 'Rosca direta', series: 0 }]);
  assert.deepEqual(s, { peito: 4, triceps: 5, ombros: 2 });
  assert.deepEqual([0, 2, 5, 9, 14].map(T.nivelVolume), [0, 1, 2, 3, 4]);
});

test('faixa de repetições', () => {
  assert.deepEqual(T.faixaReps('8–10'), { min: 8, max: 10 }); assert.deepEqual(T.faixaReps('8-10'), { min: 8, max: 10 }); assert.deepEqual(T.faixaReps('10'), { min: 10, max: 10 });
  for (const x of ['máx', '30–45 s', '10 por perna', '', '12–8']) assert.equal(T.faixaReps(x), null);
});

const ses = (...reps) => ({ series: reps.map(r => ({ carga: r[0], reps: r[1] })) });
test('dupla progressão: completou o máximo em todas as séries -> +2,5 kg', () => {
  const r = T.sugerirProgressao({ faixa: { min: 8, max: 10 }, sessoes: [ses([50, 10], [50, 10], [50, 10])] });
  assert.equal(r.acao, 'aumentar'); assert.equal(r.carga, 52.5); assert.equal(r.reps, 8);
  assert.equal(T.sugerirProgressao({ faixa: { min: 8, max: 10 }, sessoes: [ses([50, 10], [50, 10])], incremento: 1 }).carga, 51);   // incremento configurável
});
test('dupla progressão: máximo só em parte das séries -> mantém a carga', () => {
  const r = T.sugerirProgressao({ faixa: { min: 8, max: 10 }, sessoes: [ses([50, 10], [50, 9], [50, 8])] });
  assert.equal(r.acao, 'manter'); assert.equal(r.carga, 50); assert.equal(r.reps, 9);
});
test('dupla progressão: abaixo do mínimo em 2 sessões seguidas -> mantém ou reduz', () => {
  const r = T.sugerirProgressao({ faixa: { min: 8, max: 10 }, sessoes: [ses([50, 7], [50, 8]), ses([50, 6], [50, 7])] });
  assert.equal(r.acao, 'reduzir'); assert.equal(r.carga, 50); assert.equal(r.carga_reduzir, 47.5);
  // uma falha só (ou cargas diferentes) não reduz
  assert.equal(T.sugerirProgressao({ faixa: { min: 8, max: 10 }, sessoes: [ses([50, 9]), ses([50, 6])] }).acao, 'manter');
  assert.equal(T.sugerirProgressao({ faixa: { min: 8, max: 10 }, sessoes: [ses([45, 6]), ses([50, 6])] }).acao, 'manter');
  assert.equal(T.sugerirProgressao({ faixa: { min: 8, max: 10 }, sessoes: [] }), null);
  assert.equal(T.sugerirProgressao({ faixa: null, sessoes: [ses([50, 8])] }), null);
});

test('sugestão de modelo por objetivo, dias e nível', () => {
  const m = (o, d, n = 'intermediario', musculo) => T.sugerirModelo({ objetivo: o, dias: d, nivel: n, musculo }).id;
  assert.equal(m('ganhar', 2), 'fullbody'); assert.equal(m('ganhar', 3), 'abc'); assert.equal(m('ganhar', 4), 'upperlower'); assert.equal(m('ganhar', 6), 'ppl');
  assert.equal(m('ganhar', 3, 'iniciante'), 'fullbody'); assert.equal(m('ganhar', 6, 'iniciante'), 'upperlower');
  assert.equal(m('foco_musculo', 4, 'avancado', 'biceps'), 'braco'); assert.equal(m('foco_musculo', 4, 'avancado', 'gluteos'), 'perna');
  assert.equal(m('foco_musculo', 2, 'avancado', 'biceps'), 'fullbody');
  assert.ok(T.sugerirModelo({ objetivo: 'perder', dias: 5 }).motivo.length > 10);
});

test('comparação com a sessão anterior', () => {
  const c = T.comparar({ duracao_s: 3000, volume_kg: 5500, series: 20 }, { duracao_s: 3300, volume_kg: 5000, series: 18 });
  assert.deepEqual(c, { duracao_s: -300, volume_kg: 500, volume_pct: 10, series: 2 });
  assert.equal(T.comparar({ volume_kg: 1 }, null), null);
});

test('calendário do mês (semana na segunda) e dias planejados do ATLAS', () => {
  const sem = T.calendarioMes(2026, 12);                         // 1/12/2026 é terça-feira
  assert.equal(sem[0][0], null); assert.equal(sem[0][1].iso, '2026-12-01');
  assert.equal(sem.flat().filter(Boolean).length, 31); assert.ok(sem.every(s => s.length === 7));
  assert.equal(sem.flat().filter(Boolean).at(-1).iso, '2026-12-31');
  const p = T.planejadosATLAS('2026-12-07');                      // segunda
  assert.equal(p.has('2026-12-07'), true); assert.equal(p.has('2026-12-11'), false); assert.equal(p.has('2026-12-13'), false); assert.equal(p.has('2026-12-12'), true);
  assert.equal(p.size, 12 * 5); assert.equal(T.planejadosATLAS('lixo').size, 0);
});
