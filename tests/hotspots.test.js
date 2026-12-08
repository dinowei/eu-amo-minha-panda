'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../shared/hotspots');
const M = require('../shared/musculos');
const IDS = M.MUSCULOS.map(m => m.id);

test('hotspots: aceita ponto válido, normaliza a normal e arredonda', () => {
  const r = H.sanitizar({ peitoral: { p: [0.123456, 1.2, 0.1], n: [0, 0, 2] } }, IDS);
  assert.deepEqual(r, { peitoral: { p: [0.1235, 1.2, 0.1], n: [0, 0, 1] } });
});
test('hotspots: descarta id desconhecido, chaves perigosas, vetores inválidos e normal nula', () => {
  const raw = JSON.parse('{"__proto__":{"p":[0,0,0],"n":[0,0,1]},"nada":{"p":[0,0,0],"n":[0,0,1]},"triceps":{"p":[0,0],"n":[0,0,1]},"biceps":{"p":[0,0,"x"],"n":[0,0,1]},"dorsais":{"p":[0,0,0],"n":[0,0,0]},"lombar":{"p":[0,2000,0],"n":[0,0,1]},"gluteos":{"p":[0,1,0],"n":[0,1,0]}}');
  assert.deepEqual(Object.keys(H.sanitizar(raw, IDS)), ['gluteos']);
  assert.deepEqual(H.sanitizar(null, IDS), {}); assert.deepEqual(H.sanitizar([1], IDS), {}); assert.deepEqual(H.sanitizar('x', IDS), {});
  assert.equal({}.p, undefined);   // sem poluição de protótipo
});
test('hotspots: o ponto salvo pelo usuário vence o padrão; faltando lista o resto; atributos em metros', () => {
  const padrao = { peitoral: { p: [0, 1, 0], n: [0, 0, 1] }, abdomen: { p: [0, 0.8, 0], n: [0, 0, 1] } };
  const meu = { peitoral: { p: [0.1, 1.1, 0.2], n: [0, 0, 1] } };
  const c = H.combinar(padrao, meu, IDS);
  assert.deepEqual(c.peitoral.p, [0.1, 1.1, 0.2]); assert.deepEqual(c.abdomen.p, [0, 0.8, 0]);
  assert.equal(H.faltando(c, IDS).length, IDS.length - 2); assert.ok(!H.faltando(c, IDS).includes('abdomen'));
  assert.deepEqual(H.atributos(c.peitoral), { position: '0.1m 1.1m 0.2m', normal: '0 0 1' });
});
