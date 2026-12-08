'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarCadeia, parseCadeia, provedoresDoEnv } = require('../backend/lib/cadeia');
const N = require('../backend/lib/nutricao');

const resp = content => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const A = { provedor: 'a', modelo: 'm1', id: 'a:m1' }, B = { provedor: 'b', modelo: 'm2', id: 'b:m2' };
const provs = { a: { url: 'https://a', chave: 'k' }, b: { url: 'https://b', chave: 'k' } };
const aceita = t => t === 'ok' ? { valor: 'v' } : { erro: 'formato' };

test('parseCadeia e provedoresDoEnv', () => {
  assert.deepEqual(parseCadeia('nvidia:nvidia/x-vl, gemini:flash ,lixo,:x,nvidia:nvidia/x-vl').map(e => e.id), ['nvidia:nvidia/x-vl', 'gemini:flash']);
  const p = provedoresDoEnv({ GEMINI_API_KEY: 'k', GEMINI_BASE_URL: 'https://g/v1', OUTRO_API_KEY: 'k', OUTRO_BASE_URL: 'http://evil.com' }, { url: 'https://n', chave: '' });
  assert.deepEqual(Object.keys(p).sort(), ['gemini', 'nvidia']);   // http não-local é recusado
});

test('cai para o próximo modelo e registra no log (sem foto)', async () => {
  const logs = [];
  const f = async url => url === 'https://a' ? { ok: false, status: 500, json: async () => ({}) } : resp('ok');
  const c = criarCadeia({ provedores: provs, fetchImpl: f, log: r => logs.push(r) });
  const r = await c.executar({ cadeia: [A, B], mensagens: [{ role: 'user', content: 'FOTO-SECRETA' }], interpretar: aceita, tipo: 'foto' });
  assert.equal(r.modelo, 'b:m2');
  assert.equal(logs.length, 3);                       // 2 falhas em A + 1 sucesso em B
  assert.ok(!JSON.stringify(logs).includes('FOTO-SECRETA'));
  assert.deepEqual(logs.map(l => l.ok), [false, false, true]);
});

test('timeout de 25 s por chamada (aqui encurtado) e disjuntor de 3 falhas por 30 min', async () => {
  let agora = 1000, chamadas = 0;
  const f = (url, { signal }) => { chamadas++; return new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' })))); };
  const c = criarCadeia({ provedores: provs, fetchImpl: f, timeoutMs: 20, agora: () => agora });
  await assert.rejects(c.executar({ cadeia: [A], mensagens: [], interpretar: aceita, tipo: 'texto' }), e => e.status === 504);
  assert.equal(chamadas, 2);                          // 1 chamada + 1 nova tentativa
  await assert.rejects(c.executar({ cadeia: [A], mensagens: [], interpretar: aceita, tipo: 'texto' }));
  assert.equal(chamadas, 3);                          // 3ª falha seguida abriu o disjuntor
  assert.equal(c.aberto('a:m1'), true);
  await assert.rejects(c.executar({ cadeia: [A], mensagens: [], interpretar: aceita, tipo: 'texto' }), e => e.motivo === 'disjuntor' && e.voltaEmS === 1800 && /30 min/.test(e.message));
  assert.equal(chamadas, 3);                          // nem tentou
  agora += 30 * 60 * 1000 + 1;
  assert.equal(c.aberto('a:m1'), false);
});

test('provedor sem chave fica fora; corrente vazia = IA desligada', async () => {
  const c = criarCadeia({ provedores: {}, fetchImpl: async () => resp('ok') });
  await assert.rejects(c.executar({ cadeia: [A], mensagens: [], interpretar: aceita, tipo: 'texto' }), e => e.status === 503 && e.motivo === 'desligada');
});

test('validador por código: esquema estrito, gramas, teto de calorias, fonte', () => {
  assert.equal(N.esquemaEstrito({ itens: [{ nome: 'ovo', quantidade_g: 50 }] }), true);
  assert.equal(N.esquemaEstrito({ itens: [{ nome: 'ovo', quantidade_g: 'muito' }] }), false);
  assert.equal(N.esquemaEstrito({ itens: [{ nome: '', quantidade_g: 5 }] }), false);
  assert.equal(N.esquemaEstrito({ itens: 'x' }), false);
  const item = (g, kcal, fonte = 'estimado') => ({ fonte, quantidade_g: g, nutri: { kcal } });
  assert.equal(N.validarSaida([item(150, 200)]).ok, true);
  assert.equal(N.validarSaida([]).ok, true);
  assert.equal(N.validarSaida([item(2500, 100)]).ok, false);                 // gramas implausíveis
  assert.equal(N.validarSaida([item(1000, 2600)]).ok, false);                // item acima de 2500 kcal
  assert.equal(N.validarSaida([item(900, 2000), item(900, 2000), item(100, 100)]).ok, false);  // refeição > 4000
  assert.equal(N.validarSaida([item(100, 100, 'inventado')]).ok, false);
});
