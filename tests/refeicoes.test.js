'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../shared/refeicoes');

const item = (nome, g, kcal, conf = 1, extra = {}) => ({ nome, quantidade_g: g, confianca: conf, fonte: 'taco', por100g: { kcal, proteina: 10, carbo: 20, gordura: 5, fibra: 0, acucar: 0, sodio: 0 }, ...extra });

test('impacto no dia: faltam / passou / proteína / sem metas', () => {
  const metas = { calorias: 2000, proteina_g: 150 };
  const r = R.impacto({ kcal: 800, proteina: 50 }, { kcal: 500, proteina: 40 }, metas);
  assert.equal(r.kcal_faltam, 700); assert.equal(r.proteina_faltam, 60);
  assert.equal(r.texto, 'Depois desta refeição: faltam 700 kcal e faltam 60 g de proteína.');
  const p = R.impacto({ kcal: 1800, proteina: 160 }, { kcal: 320, proteina: 5 }, metas);
  assert.equal(p.passou, true); assert.match(p.texto, /passou 120 kcal/); assert.match(p.texto, /meta de proteína foi atingida/);
  assert.equal(R.impacto({ kcal: 0, proteina: 0 }, { kcal: 100, proteina: 1 }, null).temMetas, false);
});

test('ordem: baixa confiança e sem dados primeiro, estável', () => {
  const a = item('a', 100, 100, 0.9), b = item('b', 100, 100, 0.3), c = item('c', 100, 100, 0.95), d = item('d', 100, 0, 1, { sem_dados: true }), e = item('e', 100, 100, 0.3);
  assert.deepEqual(R.ordenarPorConfianca([a, b, c, d, e]).map(x => x.nome), ['b', 'e', 'd', 'a', 'c']);
});

test('porções rápidas ½, 1×, 2× relativas à quantidade original', () => {
  const it = { quantidade_g: 150, base_g: 150 };
  assert.equal(R.escalar(it, 0.5), 75); assert.equal(R.escalar(it, 1), 150); assert.equal(R.escalar(it, 2), 300);
  assert.equal(R.escalar({ quantidade_g: 7, base_g: 1 }, 0.5), 1);               // mínimo 1 g
  assert.equal(R.escalar({ quantidade_g: 2500, base_g: 2500 }, 2), 3000);        // teto 3 kg
  assert.equal(R.escalar({ quantidade_g: 80 }, 2), 160);                          // sem base_g usa o atual
});

test('combo e repetir: copiam sem ligação com o original e nada é salvo', () => {
  const m = { tipo: 'cafe', itens: [item('pão', 50, 300, 0.4), item('café', 200, 2)] };
  const c = R.comboDe(m, '  Meu café padrão  ', 'c1');
  assert.equal(c.nome, 'Meu café padrão'); assert.equal(c.itens.length, 2); assert.equal(c.itens[0].confianca, 1);
  assert.equal(R.comboDe(m, '   ', 'x'), null); assert.equal(R.comboDe({ tipo: 'cafe', itens: [] }, 'x', 'y'), null);
  const r = R.rascunhoDe(c, { data: '2026-12-08', tipo: 'lanche' });
  assert.equal(r.id, null); assert.equal(r.date, '2026-12-08'); assert.equal(r.tipo, 'lanche');
  r.itens[0].quantidade_g = 999; r.itens[0].por100g.kcal = 1;
  assert.equal(c.itens[0].quantidade_g, 50); assert.equal(c.itens[0].por100g.kcal, 300);
  assert.equal(R.rascunhoDe(c, { data: '2026-12-08' }).tipo, 'cafe');
});

test('hora e água', () => {
  assert.equal(R.horaValida('07:30'), '07:30'); assert.equal(R.horaValida('24:00'), null); assert.equal(R.horaValida('7:30'), null); assert.equal(R.horaValida(null), null);
  let a = {};
  a = R.somarAgua(a, '2026-12-08', 250); a = R.somarAgua(a, '2026-12-08', 500);
  assert.equal(a['2026-12-08'], 750);
  a = R.somarAgua(a, '2026-12-08', -250); assert.equal(a['2026-12-08'], 500);
  a = R.somarAgua(a, '2026-12-08', -9999); assert.equal(a['2026-12-08'], 500);   // valor absurdo ignorado
  a = R.somarAgua(a, '2026-12-08', -600); assert.equal(a['2026-12-08'], 0);      // nunca negativo
  assert.equal(Object.keys(R.somarAgua({}, '2026-12-09', 'x')).length, 0);
});
