'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const bcrypt = require('bcryptjs');

const root = path.join(__dirname, '..');
const SEC = require('../frontend/js/security.js');
const B = require('../backend/middleware/security.js');

/* ---------------- frontend ---------------- */
test('CSV: células que começam com fórmula ganham apóstrofo', () => {
  for (const bad of ['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)', '\t=1']) {
    assert.ok(SEC.csvCell(bad).startsWith('"\''), bad);
  }
  assert.equal(SEC.csvCell('Leg press'), '"Leg press"');
  assert.equal(SEC.csvCell('diz "oi"'), '"diz ""oi"""');
});

test('JSON: chaves de poluição de protótipo são descartadas', () => {
  const data = SEC.safeParse('{"metrics":{"__proto__":{"polluted":true},"a||kg":{"goal":5}},"constructor":{"x":1}}');
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(data.constructor, Object); // chave "constructor" própria foi removida
  assert.deepEqual(Object.keys(data.metrics), ['a||kg']);
});

test('JSON: arquivo acima do limite é recusado', () => {
  assert.throws(() => SEC.safeParse('x'.repeat(SEC.LIMITS.importBytes + 1)), /too_large/);
  assert.throws(() => SEC.safeParse('{quebrado'), SyntaxError);
});

test('metas: só campos e tipos conhecidos', () => {
  const m = SEC.sanitizeMetrics({
    'leg press||kg': { direction: 'up', goal: '80', evil: '<img onerror=1>' },
    'x||kg': { direction: 'sideways', goal: 'abc' },
    '__proto__': { direction: 'up' },
    'y||kg': 'texto'
  });
  assert.deepEqual(Object.keys(m).sort(), ['leg press||kg', 'x||kg']);
  assert.equal(m['leg press||kg'].goal, 80);
  assert.equal(m['leg press||kg'].evil, undefined);
  assert.equal(m['x||kg'].direction, undefined);
  assert.equal(m['x||kg'].goal, undefined);
  assert.deepEqual(SEC.sanitizeMetrics([1, 2]), {});
});

test('sessões feitas e início do programa são validados', () => {
  const d = SEC.sanitizeDone({ '2026-11-09': { v: true, t: 5 }, m1: { v: 'sim' }, 'x y': { v: true }, '__proto__': { v: true } });
  assert.deepEqual(Object.keys(d).sort(), ['2026-11-09', 'm1']);
  assert.equal(d.m1.v, false);
  assert.equal(SEC.sanitizeProgram({ start: '2026-02-31' }), null);
  assert.equal(SEC.sanitizeProgram({ start: '<script>' }), null);
  assert.equal(SEC.sanitizeProgram({ start: '2026-11-09' }).start, '2026-11-09');
});

test('perfil: só enums e faixas válidas; resto é descartado', () => {
  const ok = { sexo: 'm', idade: '30', altura_cm: 180, peso_kg: 80.5, atividade: 'leve', objetivo: 'perder', peso_alvo_kg: '', prazo_semanas: 12, evil: '<x>' };
  assert.deepEqual(SEC.sanitizePerfil(ok), { sexo: 'm', atividade: 'leve', objetivo: 'perder', idade: 30, altura_cm: 180, peso_kg: 80.5, peso_alvo_kg: null, prazo_semanas: 12, atualizado: null });
  for (const bad of [null, [], 'x', { ...ok, sexo: 'x' }, { ...ok, idade: 5 }, { ...ok, peso_kg: 'abc' }, { ...ok, objetivo: { $ne: 1 } }, { ...ok, altura_cm: 999 }])
    assert.equal(SEC.sanitizePerfil(bad), null);
});

test('CSP: meta presente, sem unsafe-inline, sem script/estilo inline', () => {
  const html = fs.readFileSync(path.join(root, 'frontend/index.html'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'frontend/js/atlas.js'), 'utf8');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
  assert.ok(csp, 'meta CSP ausente');
  assert.ok(!/unsafe-inline|unsafe-eval/.test(csp[1]));
  assert.match(csp[1], /script-src 'self'/);
  assert.match(csp[1], /connect-src 'self'/);
  assert.ok(!/\sstyle=/.test(html), 'estilo inline no HTML');
  assert.ok(!/\sstyle="/.test(js), 'estilo inline em template do JS');
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(html), 'script inline');
  assert.ok(!/\son(click|load|error)=/.test(html + js), 'handler inline');
});

/* ---------------- backend ---------------- */
test('login: senha precisa ser string (barra operador NoSQL)', () => {
  assert.equal(B.parsePassword({ senha: { $gt: '' } }), null);
  assert.equal(B.parsePassword({ senha: ['x'] }), null);
  assert.equal(B.parsePassword({ senha: '' }), null);
  assert.equal(B.parsePassword({ senha: 'x'.repeat(129) }), null);
  assert.equal(B.parsePassword(null), null);
  assert.equal(B.parsePassword({ senha: 'abc' }), 'abc');
});

test('rate limit: 429 com Retry-After após estourar a janela', () => {
  let t = 1000;
  const limiter = B.rateLimit({ windowMs: 10000, max: 3, key: () => 'ip', now: () => t });
  const res = { headers: {}, code: 200, set(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json() { return this; } };
  let passed = 0;
  for (let i = 0; i < 5; i++) limiter({}, res, () => passed++);
  assert.equal(passed, 3);
  assert.equal(res.code, 429);
  assert.ok(Number(res.headers['Retry-After']) >= 1);
  t += 11000; // janela passou
  res.code = 200; limiter({}, res, () => passed++);
  assert.equal(passed, 4);
});

test('login: backoff 1s,2s,4s,8s e trava após 10 falhas', () => {
  let t = 0;
  const g = B.createLoginGuard({ now: () => t });
  assert.deepEqual([1, 2, 3, 4].map(() => g.fail('k')), [1, 2, 4, 8]);
  assert.ok(g.wait('k') > 0);
  t += 9000; assert.equal(g.wait('k'), 0);
  for (let i = 0; i < 6; i++) g.fail('k');
  assert.ok(g.locked('k'));
  assert.equal(g.wait('k'), 15 * 60);
  g.success('k');
  assert.equal(g.wait('k'), 0);
});

test('mesma origem: POST de outro site é barrado', () => {
  const run = (origin, host) => {
    let code = 0, nexted = false;
    const req = { method: 'POST', get: h => (h === 'origin' ? origin : host) };
    const res = { status(c) { code = c; return this; }, json() { return this; } };
    B.sameOrigin(req, res, () => { nexted = true; });
    return { code, nexted };
  };
  assert.equal(run('https://evil.example', 'atlas.local').code, 403);
  assert.equal(run('http://atlas.local', 'atlas.local').nexted, true);
  assert.equal(run(undefined, 'atlas.local').nexted, true);
});

test('startup recusa hash inválido e segredo fraco', () => {
  const run = env => spawnSync(process.execPath, ['config/secrets.js'], { cwd: path.join(root, 'backend'), env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  const hash = bcrypt.hashSync('uma-senha-longa-123', 4);
  const strong = 'k7Gh29xQpL0vRt5sWz8mYb3NcD6fJa1E';
  const noHash = run({ JWT_SECRET: strong });
  assert.equal(noHash.status, 1); assert.match(noHash.stderr, /ATLAS_PASSWORD_HASH/);
  const weak = run({ ATLAS_PASSWORD_HASH: hash, JWT_SECRET: 'secret' });
  assert.equal(weak.status, 1); assert.match(weak.stderr, /JWT_SECRET/);
  assert.equal(run({ ATLAS_PASSWORD_HASH: hash, JWT_SECRET: strong }).status, 0);
});

/* ---------------- servidor de ponta a ponta ---------------- */
test('servidor: tudo exige login; sessão em cookie httpOnly/SameSite=Strict', async t => {
  process.env.ATLAS_PASSWORD_HASH = bcrypt.hashSync('uma-senha-longa-123', 4);
  process.env.JWT_SECRET = 'k7Gh29xQpL0vRt5sWz8mYb3NcD6fJa1E';
  const app = require('../backend/server.js');
  const srv = app.listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  const post = (url, body, headers = {}) => fetch(base + url, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

  // sem sessão
  assert.equal((await fetch(base + '/', { redirect: 'manual' })).status, 302);
  assert.equal((await fetch(base + '/js/atlas.js', { redirect: 'manual' })).status, 401);
  assert.equal((await fetch(base + '/api/qualquer', { redirect: 'manual' })).status, 401);
  assert.equal((await fetch(base + '/login.html')).status, 200);
  assert.equal((await fetch(base + '/health')).status, 200);

  // senha errada e injeção
  assert.equal((await post('/api/login', { senha: 'errada' })).status, 401);
  assert.equal((await post('/api/login', { senha: { $ne: '' } })).status, 400);
  // origem externa
  assert.equal((await post('/api/login', { senha: 'uma-senha-longa-123' }, { Origin: 'https://evil.example' })).status, 403);

  // backoff: logo após a falha a conta espera 1 s
  assert.equal((await post('/api/login', { senha: 'uma-senha-longa-123' })).status, 429);
  await new Promise(r => setTimeout(r, 1100));

  // acerto
  const ok = await post('/api/login', { senha: 'uma-senha-longa-123' });
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie');
  assert.match(cookie, /atlas_sessao=/); assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=Strict/i);
  const sess = cookie.split(';')[0];
  assert.equal((await fetch(base + '/js/atlas.js', { headers: { Cookie: sess } })).status, 200);
  assert.equal((await fetch(base + '/api/sessao', { headers: { Cookie: sess } })).status, 200);

  const h = (await fetch(base + '/login.html')).headers;
  assert.equal(h.get('x-content-type-options'), 'nosniff');
  assert.match(h.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(h.get('x-powered-by'), null);
});
