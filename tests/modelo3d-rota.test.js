'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { montar } = require('../scripts/gerar-glb-teste');

async function subir(t, arquivo) {
  process.env.ATLAS_PASSWORD_HASH = bcrypt.hashSync('uma-senha-longa-123', 4);
  process.env.JWT_SECRET = 'k7Gh29xQpL0vRt5sWz8mYb3NcD6fJa1E'; process.env.NUTRI_LOG = 'off';
  if (arquivo) process.env.MODELO_3D_FILE = arquivo; else delete process.env.MODELO_3D_FILE;
  const app = require('../backend/server.js'), srv = app.listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r)); t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha: 'uma-senha-longa-123' }) });
  return { base, cookie: login.headers.get('set-cookie').split(';')[0] };
}

test('modelo 3D: sem sessão não entrega nem diz se existe', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-glb-')), f = path.join(dir, 'm.glb'); fs.writeFileSync(f, montar());
  const { base } = await subir(t, f);
  assert.equal((await fetch(base + '/api/modelo3d')).status, 401);
  assert.equal((await fetch(base + '/api/modelo3d/status')).status, 401);
  assert.equal((await fetch(base + '/m.glb')).status, 401);
});
test('modelo 3D: com sessão entrega o GLB com tipo certo, sem cache público', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-glb-')), f = path.join(dir, 'm.glb'); fs.writeFileSync(f, montar());
  const { base, cookie } = await subir(t, f);
  const st = await (await fetch(base + '/api/modelo3d/status', { headers: { Cookie: cookie } })).json();
  assert.equal(st.presente, true); assert.ok(st.tamanho_mb >= 0);
  const r = await fetch(base + '/api/modelo3d', { headers: { Cookie: cookie } });
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'model/gltf-binary');
  assert.match(r.headers.get('cache-control'), /private/); assert.ok(!/public/.test(r.headers.get('cache-control')));
  const buf = Buffer.from(await r.arrayBuffer()); assert.equal(buf.subarray(0, 4).toString('latin1'), 'glTF'); assert.equal(buf.length, fs.statSync(f).size);
});
test('modelo 3D: arquivo ausente ou que não é GLB conta como "não carregado"', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-glb-')), lixo = path.join(dir, 'x.glb'); fs.writeFileSync(lixo, 'isto nao e um glb, so texto qualquer');
  const { base, cookie } = await subir(t, lixo);
  assert.deepEqual(await (await fetch(base + '/api/modelo3d/status', { headers: { Cookie: cookie } })).json(), { presente: false });
  assert.equal((await fetch(base + '/api/modelo3d', { headers: { Cookie: cookie } })).status, 404);
});
test('modelo 3D: o GLB fica fora do git e do servidor estático', () => {
  const root = path.join(__dirname, '..');
  const gi = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
  assert.match(gi, /^\*\.glb$/m); assert.match(gi, /^backend\/data\/\*\.glb$/m);
  const ls = require('node:child_process').execSync('git ls-files', { cwd: root, encoding: 'utf8' });
  assert.ok(!/\.glb$/m.test(ls), 'há .glb versionado');
});

test('CSP do 3D: só wasm-unsafe-eval e o hash do <style> do model-viewer (sem unsafe-inline); visualizador fixado por hash', () => {
  const root = path.join(__dirname, '..'), crypto = require('node:crypto');
  const hdr = /const APP_CSP = "([^"]+)"/.exec(fs.readFileSync(path.join(root, 'backend/middleware/security.js'), 'utf8'))[1];
  const meta = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(fs.readFileSync(path.join(root, 'frontend/index.html'), 'utf8'))[1];
  for (const csp of [hdr, meta]) {
    assert.match(csp, /script-src 'self' 'wasm-unsafe-eval';/);
    assert.match(csp, /style-src 'self' https:\/\/fonts\.googleapis\.com 'sha256-PXtZZkJMMyc18o\/DN1ZEFOJ2qEGq95IQbVaJFMOXOb0=';/);
    assert.ok(!/'unsafe-inline'|'unsafe-eval'/.test(csp)); assert.match(csp, /connect-src 'self'/);
  }
  assert.equal(hdr, meta.replace(/; frame-ancestors 'none'$/, '') + '; frame-ancestors \'none\'');
  // se atualizar o model-viewer, o hash do <style> pode mudar: recalcule (ver README) e troque aqui e na CSP
  const h = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'frontend/vendor/model-viewer.min.js'))).digest('hex');
  assert.equal(h, '18b2e711035aa4705ee281530a55dc2338ff05eed3d70ae16d54105282a75ed5', 'model-viewer mudou: recalcule o hash do <style> na CSP');
});
