'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../shared/rotulo');

/* biscoito: porção 30 g = 6 biscoitos, 5 porções na embalagem */
const bruto = (extra = {}) => Object.assign({
  nome_produto: 'Biscoito Teste', porcao_g: 30, porcao_medida_caseira: { quantidade: 6, unidade: 'biscoitos' }, porcoes_embalagem: 5,
  por_porcao: { kcal: 135, proteina: 2, carbo: 21, acucares: 5, gordura: 4.5, fibra: 1, sodio: 120 }
}, extra);
const rot = extra => { const l = R.lerRotulo(bruto(extra)); assert.ok(l.ok); return l.rotulo; };

test('frações e textos viram número', () => {
  assert.equal(R.parseValor('metade'), 0.5);
  assert.equal(R.parseValor('1/3'), 1 / 3);
  assert.equal(R.parseValor('1 1/2'), 1.5);
  assert.equal(R.parseValor('um e meio'), 1.5);
  assert.equal(R.parseValor('1,5'), 1.5);
  assert.equal(R.parseValor('dois terços'), 2 / 3);
  assert.equal(R.parseValor(4), 4);
  assert.equal(R.parseValor('muitos'), null);
  assert.equal(R.parseValor(0), null);
  assert.equal(R.parseValor(''), null);
});

test('unidades -> gramas pela medida caseira (4 biscoitos = 20 g)', () => {
  const r = R.analisar(rot(), { tipo: 'unidades', valor: 4 });
  assert.equal(r.quantidade.ok, true);
  assert.equal(r.quantidade.gramas, 20);
  assert.match(r.quantidade.descricao, /4 biscoitos = 20 g/);
  assert.equal(r.item.quantidade_g, 20);
  assert.equal(r.item.fonte, 'rotulo');
  assert.equal(r.item.por100g.kcal, 450);                         // 135 por 30 g
  assert.equal(Math.round(r.item.por100g.kcal * r.item.quantidade_g / 100), 90);  // proporção direta
});

test('gramas, porções e embalagem inteira', () => {
  assert.equal(R.analisar(rot(), { tipo: 'gramas', valor: 45 }).quantidade.gramas, 45);
  assert.equal(R.analisar(rot(), { tipo: 'porcoes', valor: 2 }).quantidade.gramas, 60);
  assert.equal(R.analisar(rot(), { tipo: 'embalagem', valor: 1 }).quantidade.gramas, 150);   // 30 g × 5
});

test('frações: metade da embalagem, 1/3 da porção, meia porção', () => {
  assert.equal(R.analisar(rot(), { tipo: 'embalagem', valor: 'metade' }).quantidade.gramas, 75);
  assert.equal(R.analisar(rot(), { tipo: 'porcoes', valor: '1/3' }).quantidade.gramas, 10);
  assert.equal(R.analisar(rot(), { tipo: 'porcoes', valor: 'meia' }).quantidade.gramas, 15);
  assert.equal(R.analisar(rot(), { tipo: 'unidades', valor: '1/2' }).quantidade.gramas, 2.5);
});

test('rótulo sem medida caseira: pergunta em vez de chutar', () => {
  const r = R.analisar(rot({ porcao_medida_caseira: null }), { tipo: 'unidades', valor: 4 });
  assert.equal(r.quantidade.ok, false);
  assert.equal(r.quantidade.falta, 'medida_caseira');
  assert.match(r.quantidade.pergunta, /medida caseira/);
  assert.equal(r.item, null);
  // gramas continua funcionando sem a medida
  assert.equal(R.analisar(rot({ porcao_medida_caseira: null }), { tipo: 'gramas', valor: 20 }).quantidade.ok, true);
});

test('embalagem sem porções por embalagem: pergunta', () => {
  const r = R.analisar(rot({ porcoes_embalagem: null }), { tipo: 'embalagem', valor: 1 });
  assert.equal(r.quantidade.falta, 'porcoes_embalagem');
  assert.equal(r.item, null);
});

test('texto vazio: assume 1 porção (e diz que assumiu); sem porção em gramas, pergunta', () => {
  const r = R.analisar(rot(), null);
  assert.equal(r.quantidade.gramas, 30);
  assert.equal(r.quantidade.assumido, true);
  assert.match(r.quantidade.descricao, /assumi 1 porção/);
  const sem = R.analisar(rot({ porcao_g: null, porcao_medida_caseira: null, porcoes_embalagem: null, por_100g: { kcal: 450, proteina: 6.7, carbo: 70, gordura: 15 } }), null);
  assert.equal(sem.quantidade.falta, 'porcao_g');
});

test('consumo que a IA devolveu e não dá para entender: pergunta a quantidade', () => {
  assert.equal(R.analisar(rot(), { tipo: 'unidades', valor: 'vários' }).quantidade.falta, 'quantidade');
  assert.equal(R.analisar(rot(), { tipo: 'xyz', valor: 2 }).quantidade.falta, 'quantidade');
});

test('trava: kcal incoerente com 4P+4C+9G vira aviso (não é rejeitado)', () => {
  const ruim = rot({ por_porcao: { kcal: 300, proteina: 2, carbo: 21, gordura: 4.5 } });   // calculado ≈ 132
  const r = R.analisar(ruim, { tipo: 'porcoes', valor: 1 });
  assert.ok(r.avisos.some(a => a.codigo === 'kcal_incoerente'));
  assert.equal(R.analisar(rot(), { tipo: 'porcoes', valor: 1 }).avisos.length, 0);          // 135 vs 132: dentro de 15%
});

test('trava: por porção e por 100 g incoerentes entre si', () => {
  const r = rot({ por_100g: { kcal: 700, proteina: 10, carbo: 100, gordura: 30 } });        // por porção real seria 210
  assert.ok(R.conferir(r).some(a => a.codigo === 'porcao_100g_incoerente'));
  const ok = rot({ por_100g: { kcal: 450, proteina: 6.7, carbo: 70, gordura: 15 } });
  assert.ok(!R.conferir(ok).some(a => a.codigo === 'porcao_100g_incoerente'));
});

test('leitura estrita: lixo, números negativos, campos obrigatórios e valores impossíveis', () => {
  assert.equal(R.lerRotulo(null).ok, false);
  assert.equal(R.lerRotulo({ nome_produto: 'x' }).ok, false);                               // sem tabela
  assert.equal(R.lerRotulo(bruto({ por_porcao: { kcal: -1, proteina: 1, carbo: 1, gordura: 1 } })).ok, false);
  assert.equal(R.lerRotulo(bruto({ por_porcao: { kcal: 100, proteina: 1, carbo: 1 } })).ok, false);   // falta gordura
  assert.equal(R.lerRotulo(bruto({ porcao_g: 'muito' })).ok, false);
  assert.equal(R.lerRotulo(bruto({ por_100g: { kcal: 5000, proteina: 1, carbo: 1, gordura: 1 } })).erro, 'implausivel');
  assert.equal(R.lerRotulo(bruto({ nome_produto: 42 })).ok, false);
});

test('só por 100 g: deriva a porção; só por porção: deriva os 100 g', () => {
  const a = R.completar(rot({ por_porcao: null, por_100g: { kcal: 450, proteina: 6.7, carbo: 70, gordura: 15 } }));
  assert.equal(a.por_porcao.kcal, 135);
  const b = R.completar(rot());
  assert.equal(b.por_100g.kcal, 450);
  assert.equal(R.completar(rot({ porcao_g: null })).por_100g, null);                        // sem porção não dá para converter
});
