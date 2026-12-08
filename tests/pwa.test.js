'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const root = path.join(__dirname, '..');
const lerF = p => fs.readFileSync(path.join(root, 'frontend', p), 'utf8');

test('manifest: instalável, com ícones PNG reais e start_url na aba Hoje', () => {
  const m = JSON.parse(lerF('manifest.json'));
  assert.equal(m.display, 'standalone'); assert.equal(m.start_url, '/#hoje'); assert.equal(m.scope, '/');
  const tam = m.icons.map(i => i.sizes); assert.ok(tam.includes('192x192') && tam.includes('512x512'));
  assert.ok(m.icons.some(i => i.purpose === 'maskable'));
  for (const i of m.icons) {
    const arq = fs.readFileSync(path.join(root, 'frontend', i.src));
    assert.deepEqual([...arq.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], i.src + ' não é PNG');
    const n = Number(i.sizes.split('x')[0]);
    assert.equal(arq.readUInt32BE(16), n); assert.equal(arq.readUInt32BE(20), n);
  }
});

test('service worker: nunca toca em /api, só GET da própria origem, cache versionado', () => {
  const sw = lerF('sw.js');
  assert.match(sw, /url\.pathname\.startsWith\('\/api'\)/);
  assert.match(sw, /req\.method !== 'GET'/); assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.match(sw, /const VERSAO = 'atlas-estatico-v\d+'/);
  assert.match(sw, /!res\.redirected/);                                 // não guarda a página de login no lugar do app
  assert.ok(!/\/api\/nutricao/.test(sw.replace(/\/\*[\s\S]*?\*\//, '')), 'sw não deve citar rotas da API em código');
  const pre = /const PRE = \[([^\]]*)\]/.exec(sw)[1];
  assert.ok(!/api/.test(pre), 'pré-cache não pode incluir /api');
});

test('CSP continua estrita e agora libera só manifest e worker da própria origem', () => {
  const meta = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(lerF('index.html'))[1];
  const hdr = /const APP_CSP = "([^"]+)"/.exec(fs.readFileSync(path.join(root, 'backend/middleware/security.js'), 'utf8'))[1];
  for (const csp of [meta, hdr]) {
    assert.match(csp, /manifest-src 'self'/); assert.match(csp, /worker-src 'self'/);
    assert.match(csp, /default-src 'none'/); assert.match(csp, /connect-src 'self'/); assert.ok(!/unsafe-inline|unsafe-eval(?!\w)/.test(csp.replace(/wasm-unsafe-eval/g, '')));   // só 'wasm-unsafe-eval' (meshopt do 3D)
  }
  assert.match(lerF('index.html'), /<script src="js\/pwa\.js"><\/script>/);       // registro por arquivo, sem script inline
});

test('servidor: manifest e ícones abrem sem login; sw.js e app não', async t => {
  process.env.ATLAS_PASSWORD_HASH = bcrypt.hashSync('uma-senha-longa-123', 4);
  process.env.JWT_SECRET = 'k7Gh29xQpL0vRt5sWz8mYb3NcD6fJa1E'; process.env.NUTRI_LOG = 'off';
  const app = require('../backend/server.js'), srv = app.listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r)); t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  assert.equal((await fetch(base + '/manifest.json')).status, 200);
  const ic = await fetch(base + '/icons/icon-192.png'); assert.equal(ic.status, 200); assert.equal(ic.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(base + '/sw.js')).status, 401);                    // código do app só para quem entrou
  assert.equal((await fetch(base + '/js/atlas.js')).status, 401);
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha: 'uma-senha-longa-123' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const sw = await fetch(base + '/sw.js', { headers: { Cookie: cookie } }); assert.equal(sw.status, 200);
  assert.match(sw.headers.get('content-type'), /javascript/);
  assert.equal(sw.headers.get('cache-control'), 'no-cache');                   // sw sempre revalidado
});
