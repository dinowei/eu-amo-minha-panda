'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');

test('rota /api/nutricao/pergunta: código, regra médica e IA só com resumo (IA simulada)', async t => {
  let chamadas = 0, ultimo = null, resposta = 'Seu volume está bom. Suba 2,5 kg quando completar as repetições.';
  const fake = http.createServer((req, res) => {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      chamadas++; ultimo = JSON.parse(b);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: resposta } }] }));
    });
  });
  await new Promise(r => fake.listen(0, '127.0.0.1', r)); t.after(() => fake.close());
  process.env.ATLAS_PASSWORD_HASH = bcrypt.hashSync('uma-senha-longa-123', 4);
  process.env.JWT_SECRET = 'k7Gh29xQpL0vRt5sWz8mYb3NcD6fJa1E'; process.env.NUTRI_LOG = 'off';
  process.env.NVIDIA_API_KEY = 'chave-falsa-de-teste'; process.env.NVIDIA_BASE_URL = `http://127.0.0.1:${fake.address().port}/v1/chat/completions`;
  const app = require('../backend/server.js'), srv = app.listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r)); t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha: 'uma-senha-longa-123' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const post = body => fetch(base + '/api/nutricao/pergunta', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  const R = { kcal_hoje: 1800, meta_kcal: 2300, proteina_hoje: 90, meta_proteina: 160, treinos_7d: 3, series_7d: 54, volume_7d_kg: 12000, objetivo: 'ganhar' };

  assert.equal((await fetch(base + '/api/nutricao/pergunta', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  assert.equal((await post({ pergunta: 'oi' })).status, 400);                         // curta demais: nada chega à IA
  assert.equal((await post({ pergunta: { $gt: '' } })).status, 400);

  let j = await (await post({ pergunta: 'Quantas calorias faltam hoje?', resumo: R })).json();   // número: código, sem IA
  assert.equal(j.origem, 'codigo'); assert.match(j.resposta, /Faltam 500 kcal/); assert.equal(chamadas, 0);

  j = await (await post({ pergunta: 'tenho diabetes, o que posso comer?', resumo: R })).json();  // médico: regra, sem IA
  assert.equal(j.origem, 'regra'); assert.match(j.resposta, /médico ou nutricionista/); assert.equal(chamadas, 0);

  const r = await post({ pergunta: 'Como melhorar meu treino de peito?', resumo: { ...R, nome: 'Maria', diario: 'comi pizza com o fulano', peso_kg: 9999 } });
  j = await r.json();
  assert.equal(j.origem, 'ia'); assert.match(j.resposta, /2,5 kg/); assert.equal(chamadas, 1);
  const enviado = JSON.stringify(ultimo.messages);
  assert.ok(!/Maria|pizza|fulano/.test(enviado), 'só o resumo numérico pode ir à IA');
  assert.match(enviado, /meta 2300/); assert.ok(!/9999/.test(enviado), 'valor implausível é descartado'); assert.match(enviado, /não faça diagnóstico|NÃO faça diagnóstico/);

  resposta = 'Isso parece anemia, é um diagnóstico claro. Tome 500 mg de ferro.';             // IA fora da linha: descartada
  const ruim = await post({ pergunta: 'Por que me sinto cansado nos treinos?', resumo: R });
  assert.ok(ruim.status >= 500); const txt = JSON.stringify(await ruim.json()); assert.ok(!/anemia|diagnóstico|500 mg/.test(txt));
});
