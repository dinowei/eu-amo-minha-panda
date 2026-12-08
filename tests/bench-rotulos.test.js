'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../bench/rotulo-lib');

/* respostas SIMULADAS de modelos (nada de rede) */
const real = { porcao_g: 30, por_porcao: { kcal: 140, proteina: 2, carbo: 20, gordura: 5 }, por_100g: { kcal: 467 } };
const resp = rot => JSON.stringify({ modo: 'rotulo', rotulo: rot, consumo: { tipo: 'porcoes', valor: 1 } });
const certo = { nome_produto: 'Biscoito', porcao_g: 30, porcao_medida_caseira: { quantidade: 3, unidade: 'biscoitos' }, por_porcao: { kcal: 140, proteina: 2, carbo: 20, gordura: 5 }, por_100g: { kcal: 467, proteina: 6.7, carbo: 66.7, gordura: 16.7 } };

test('leitura exata: erro zero em todos os campos conferidos', () => {
  const a = L.avaliarResposta(resp(certo), real);
  assert.equal(a.json_valido, true);
  assert.deepEqual(Object.keys(a.campos).sort(), ['por_100g.kcal', 'por_porcao.carbo', 'por_porcao.gordura', 'por_porcao.kcal', 'por_porcao.proteina', 'porcao_g']);
  for (const x of Object.values(a.campos)) assert.equal(x.erro, 0);
});

test('erro por campo e campo não lido', () => {
  const errado = { ...certo, por_porcao: { kcal: 154, proteina: 2, carbo: 20, gordura: 5 }, porcao_g: undefined };
  const a = L.avaliarResposta(resp(errado), real);
  assert.equal(a.campos['por_porcao.kcal'].erro, 14); assert.equal(Math.round(a.campos['por_porcao.kcal'].erro_pct), 10);
  assert.equal(a.campos['porcao_g'].lido, null);
});

test('JSON inválido: sem JSON, modo errado, formato fora do esquema', () => {
  assert.equal(L.avaliarResposta('não consegui ler', real).motivo, 'json');
  assert.equal(L.avaliarResposta(JSON.stringify({ itens: [{ nome: 'arroz', quantidade_g: 100 }] }), real).motivo, 'modo');
  assert.equal(L.avaliarResposta(resp({ nome_produto: 'x', por_porcao: { kcal: 'muito' } }), real).json_valido, false);
  assert.equal(L.avaliarResposta('```json\n' + resp(certo) + '\n```', real).json_valido, true);     // cerca de código é tolerada
});

test('resumo por modelo: taxa de JSON inválido e erro médio por campo', () => {
  const avs = [L.avaliarResposta(resp(certo), real), L.avaliarResposta(resp({ ...certo, por_porcao: { ...certo.por_porcao, kcal: 160 } }), real), L.avaliarResposta('lixo', real), L.avaliarResposta('', real)];
  const r = L.resumir(avs);
  assert.equal(r.total, 4); assert.equal(r.json_invalido, 2); assert.equal(r.taxa_json_invalido, 0.5);
  assert.equal(r.campos['por_porcao.kcal'].erro_medio, 10); assert.equal(r.campos['por_porcao.kcal'].n, 2);
  assert.deepEqual(L.resumir([]), { total: 0, json_invalido: 0, taxa_json_invalido: 0, campos: {} });
});
