'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');
const { createTaco } = require('../backend/lib/taco.js');
const N = require('../backend/lib/nutricao.js');
const { converter } = require('../backend/scripts/importar-taco.js');

/* Dados FICTÍCIOS só para testar a busca e a conta (não são valores da TACO). */
const FIXTURE = [
  { nome: 'Arroz, tipo agulha, cozido', kcal: 128, proteina: 2.5, carbo: 28.1, gordura: 0.2, fibra: 1.6, sodio: 1 },
  { nome: 'Arroz, integral, cozido', kcal: 124, proteina: 2.6, carbo: 25.8, gordura: 1, fibra: 2.7, sodio: 1 },
  { nome: 'Pão de queijo, assado', kcal: 363, proteina: 5, carbo: 34, gordura: 24, fibra: 0.6, sodio: 400 },
  { nome: 'Ovo, de galinha, inteiro, cozido', kcal: 146, proteina: 13, carbo: 0.6, gordura: 9.5, fibra: 0, sodio: 146 },
  { nome: 'Feijão, carioca, cozido', kcal: 76, proteina: 4.8, carbo: 13.6, gordura: 0.5, fibra: 8.5, sodio: 2 },
  { nome: 'Bife, de alcatra, grelhado', kcal: 240, proteina: 31, carbo: 0, gordura: 12, fibra: 0, sodio: 60 }
];
const taco = createTaco(FIXTURE);

test('busca: acentos, plural e ordem das palavras', () => {
  assert.equal(taco.melhor('paes de queijo').nome, 'Pão de queijo, assado');
  assert.equal(taco.melhor('PAO DE QUEIJO').nome, 'Pão de queijo, assado');
  assert.equal(taco.melhor('feijao cozido').nome, 'Feijão, carioca, cozido');
  assert.equal(taco.melhor('ovos cozidos').nome, 'Ovo, de galinha, inteiro, cozido');
  assert.equal(taco.melhor('arroz integral cozido').nome, 'Arroz, integral, cozido');
});

test('busca: aproximada (erro de digitação) e sem falso positivo', () => {
  assert.equal(taco.melhor('feijao carioka cozido').nome, 'Feijão, carioca, cozido');
  assert.equal(taco.melhor('sorvete de morango'), null);
  assert.equal(taco.melhor(''), null);
  assert.deepEqual(taco.buscar('zzz'), []);
});

test('conta: totais saem da tabela, não da IA', () => {
  const itens = N.resolverItens([
    { nome: 'pão de queijo', quantidade_g: 150, confianca: 0.9, por100g: { kcal: 9999, acucar: 2 } },
    { nome: 'suco de laranja', quantidade_g: 200, confianca: 0.7, por100g: { kcal: 45, proteina: 0.7, carbo: 10, gordura: 0.2, fibra: 0.2, acucar: 8.4, sodio: 1 } }
  ], taco);
  assert.equal(itens[0].fonte, 'taco');
  assert.equal(itens[0].nutri.kcal, Math.round(363 * 1.5));       // 545, ignora o 9999 da IA
  assert.equal(itens[0].acucar_estimado, true);
  assert.equal(itens[1].fonte, 'estimado');
  assert.equal(itens[1].nutri.kcal, 90);
  const t = N.somar(itens);
  assert.equal(t.kcal, 545 + 90);
  assert.equal(t.acucar, 3 + 16.8);                                // 2 g/100 g × 1,5 + 8,4 × 2
});

test('item estimado sem números da IA é marcado (não vira zero em silêncio)', () => {
  const [i] = N.resolverItens([{ nome: 'coisa estranha', quantidade_g: 100, confianca: 0.3, por100g: {} }], taco);
  assert.equal(i.sem_dados, true);
});

test('resposta da IA: extrai JSON de ruído e valida o formato', () => {
  const txt = '<think>hum</think>```json\n{"itens":[{"nome":"ovo","quantidade_g":100,"confianca":2,"por100g":{"kcal":-5,"proteina":13}},{"nome":"","quantidade_g":50},{"nome":"x","quantidade_g":"abc"}],"observacoes":"ok"}\n```';
  const v = N.validarResposta(N.extrairJSON(txt));
  assert.equal(v.itens.length, 1);
  assert.equal(v.itens[0].confianca, 1);                           // limitado a 0–1
  assert.deepEqual(v.itens[0].por100g, { proteina: 13 });          // negativo descartado
  assert.equal(N.extrairJSON('sem json'), null);
  assert.equal(N.validarResposta({ itens: 'x' }), null);
  assert.equal(N.validarResposta(null), null);
});

test('importador: CSV com vírgula decimal, Tr e NA', () => {
  const csv = '﻿Descrição dos alimentos;Energia (kcal);Proteína (g);Lipídeos (g);Carboidrato (g);Fibra Alimentar (g);Sódio (mg)\r\nArroz, cozido;128;2,5;0,2;28,1;1,6;Tr\r\nSal;NA;NA;NA;NA;NA;38758\r\n';
  const r = converter(csv);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0], { nome: 'Arroz, cozido', kcal: 128, proteina: 2.5, carbo: 28.1, gordura: 0.2, fibra: 1.6, sodio: 0 });
});

/* ---- rota, com um "NVIDIA" falso local: nenhuma chamada real ---- */
const JPG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]).toString('base64');

test('rota /api/nutricao: validação, nova tentativa e erros amigáveis', async t => {
  let chamadas = 0, ultimo = null, modo = 'ok';
  const fake = http.createServer((req, res) => {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      chamadas++; ultimo = { auth: req.headers.authorization, body: JSON.parse(b) };
      if (modo === '401') { res.writeHead(401); return res.end('{}'); }
      const content = modo === 'lixo' || (modo === 'retry' && chamadas === 1) ? 'não sei' :
        '{"itens":[{"nome":"ovo cozido","quantidade_g":100,"confianca":0.8,"por100g":{"kcal":146,"proteina":13,"carbo":0.6,"gordura":9.5}}],"observacoes":""}';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  t.after(() => fake.close());

  process.env.ATLAS_PASSWORD_HASH = bcrypt.hashSync('uma-senha-longa-123', 4);
  process.env.JWT_SECRET = 'k7Gh29xQpL0vRt5sWz8mYb3NcD6fJa1E';
  process.env.NUTRI_LOG = 'off';
  process.env.NVIDIA_API_KEY = 'chave-falsa-de-teste';
  process.env.NVIDIA_BASE_URL = `http://127.0.0.1:${fake.address().port}/v1/chat/completions`;
  const app = require('../backend/server.js');
  const srv = app.listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;

  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha: 'uma-senha-longa-123' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const post = body => fetch(base + '/api/nutricao/analisar', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });

  // sem sessão
  assert.equal((await fetch(base + '/api/nutricao/analisar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  // entradas ruins: nada chega à IA
  assert.equal((await post({})).status, 400);
  assert.equal((await post({ imagem: { x: 1 } })).status, 400);
  assert.equal((await post({ imagem: 'data:image/gif;base64,R0lGOD' })).status, 400);
  assert.equal((await post({ imagem: 'data:image/jpeg;base64,' + Buffer.from('isto não é jpeg').toString('base64') })).status, 400);
  assert.equal((await post({ imagem: 'data:image/jpeg;base64,' + 'A'.repeat(7_100_000) })).status, 413);
  assert.equal(chamadas, 0);

  // texto
  const r1 = await post({ texto: 'comi um ovo cozido', refeicao: 'cafe' });
  assert.equal(r1.status, 200);
  const j1 = await r1.json();
  assert.equal(j1.itens[0].nutri.kcal, 146);
  assert.equal(j1.total.kcal, 146);
  assert.equal(ultimo.auth, 'Bearer chave-falsa-de-teste');
  assert.equal(ultimo.body.model, 'nvidia/nemotron-nano-12b-v2-vl');
  assert.equal(typeof ultimo.body.messages[1].content, 'string');   // texto puro, sem imagem

  // foto
  chamadas = 0;
  assert.equal((await post({ imagem: JPG })).status, 200);
  assert.equal(ultimo.body.messages[1].content[1].type, 'image_url');

  // JSON inválido uma vez: tenta de novo e funciona
  modo = 'retry'; chamadas = 0;
  assert.equal((await post({ texto: 'ovo' })).status, 200);
  assert.equal(chamadas, 2);
  // sempre inválido: erro amigável após 2 tentativas
  modo = 'lixo'; chamadas = 0;
  const r3 = await post({ texto: 'ovo' });
  assert.equal(r3.status, 502); assert.equal(chamadas, 2);
  assert.match((await r3.json()).error, /não bate/);
  // chave recusada: mensagem útil e sem vazar a chave
  modo = '401';
  const r4 = await post({ texto: 'ovo' });
  assert.equal(r4.status, 502);
  assert.ok(!JSON.stringify(await r4.json()).includes('chave-falsa'));

  // status e busca
  const st = await (await fetch(base + '/api/nutricao/status', { headers: { Cookie: cookie } })).json();
  assert.deepEqual(st, { ia: true });                                   // só sim/não, nenhum dado
  assert.equal((await fetch(base + '/api/nutricao/status')).status, 401); // sem login não responde
});

/* ---- modo rótulo na rota (IA simulada) ---- */
test('rota /api/nutricao: modo rótulo calcula por código e trava incoerências', async t => {
  let resposta = null;
  const fake = http.createServer((req, res) => {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: typeof resposta === 'string' ? resposta : JSON.stringify(resposta) } }] }));
    });
  });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  t.after(() => fake.close());
  process.env.NUTRI_LOG = 'off';
  process.env.NVIDIA_BASE_URL = `http://127.0.0.1:${fake.address().port}/v1/chat/completions`;
  delete require.cache[require.resolve('../backend/config/secrets.js')];
  for (const k of Object.keys(require.cache)) if (/backend[\\/](server|routes|lib[\\/]cadeia|middleware)/.test(k)) delete require.cache[k];
  process.env.ATLAS_PASSWORD_HASH = bcrypt.hashSync('uma-senha-longa-123', 4);
  process.env.JWT_SECRET = 'k7Gh29xQpL0vRt5sWz8mYb3NcD6fJa1E';
  process.env.NVIDIA_API_KEY = 'chave-falsa-de-teste';
  const app = require('../backend/server.js');
  const srv = app.listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha: 'uma-senha-longa-123' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const post = body => fetch(base + '/api/nutricao/analisar', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  const rotulo = { nome_produto: 'Biscoito Teste', porcao_g: 30, porcao_medida_caseira: { quantidade: 6, unidade: 'biscoitos' }, porcoes_embalagem: 5,
    por_porcao: { kcal: 135, proteina: 2, carbo: 21, acucares: 5, gordura: 4.5, fibra: 1, sodio: 120 } };

  // 4 unidades -> 20 g, calculado pelo código; a IA só interpretou o texto
  resposta = { modo: 'rotulo', rotulo, consumo: { tipo: 'unidades', valor: 4 }, observacoes: '' };
  const j1 = await (await post({ imagem: JPG, texto: 'comi 4 biscoitos' })).json();
  assert.equal(j1.modo, 'rotulo');
  assert.equal(j1.quantidade.gramas, 20);
  assert.equal(j1.item.fonte, 'rotulo');
  assert.equal(j1.item.quantidade_g, 20);
  assert.equal(j1.item.por100g.kcal, 450);

  // metade da embalagem (fração em texto)
  resposta = { modo: 'rotulo', rotulo, consumo: { tipo: 'embalagem', valor: 'metade' } };
  assert.equal((await (await post({ imagem: JPG, texto: 'metade do pacote' })).json()).quantidade.gramas, 75);

  // sem texto do usuário: a IA não decide a quantidade (mesmo que invente); assume 1 porção
  resposta = { modo: 'rotulo', rotulo, consumo: { tipo: 'embalagem', valor: 3 } };
  const j3 = await (await post({ imagem: JPG })).json();
  assert.equal(j3.quantidade.gramas, 30); assert.equal(j3.quantidade.assumido, true);

  // rótulo sem medida caseira + "unidades": pergunta o dado que falta
  resposta = { modo: 'rotulo', rotulo: { ...rotulo, porcao_medida_caseira: null }, consumo: { tipo: 'unidades', valor: 4 } };
  const j4 = await (await post({ imagem: JPG, texto: '4 biscoitos' })).json();
  assert.equal(j4.quantidade.falta, 'medida_caseira'); assert.equal(j4.item, null);

  // kcal incoerente: volta 200 com aviso para o usuário corrigir
  resposta = { modo: 'rotulo', rotulo: { ...rotulo, por_porcao: { ...rotulo.por_porcao, kcal: 400 } }, consumo: null };
  const j5 = await (await post({ imagem: JPG })).json();
  assert.ok(j5.avisos.some(a => a.codigo === 'kcal_incoerente'));

  // prato continua igual
  resposta = { itens: [{ nome: 'ovo cozido', quantidade_g: 100, confianca: 0.8, por100g: { kcal: 146, proteina: 13, carbo: 0.6, gordura: 9.5 } }], observacoes: '' };
  const j7 = await (await post({ imagem: JPG, texto: 'só comi metade' })).json();
  assert.equal(j7.modo, 'prato'); assert.equal(j7.itens[0].nutri.kcal, 146);

  // (as recusas ficam por último: cada uma conta falhas no disjuntor)
  // sem foto não existe modo rótulo; tabela impossível é recusada
  resposta = { modo: 'rotulo', rotulo, consumo: null };
  assert.equal((await post({ texto: 'biscoito' })).status, 502);
  resposta = { modo: 'rotulo', rotulo: { ...rotulo, por_100g: { kcal: 9000, proteina: 1, carbo: 1, gordura: 1 } } };
  assert.equal((await post({ imagem: JPG })).status, 502);

});
