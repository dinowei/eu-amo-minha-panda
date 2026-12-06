'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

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

test('CSP: meta presente, sem unsafe-inline, sem script/estilo inline', () => {
  const html = fs.readFileSync(path.join(root, 'frontend/index.html'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'frontend/js/atlas.js'), 'utf8');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
  assert.ok(csp, 'meta CSP ausente');
  assert.ok(!/unsafe-inline|unsafe-eval/.test(csp[1]));
  assert.match(csp[1], /script-src 'self'/);
  assert.match(csp[1], /connect-src 'none'/);
  assert.ok(!/\sstyle=/.test(html), 'estilo inline no HTML');
  assert.ok(!/\sstyle="/.test(js), 'estilo inline em template do JS');
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(html), 'script inline');
  assert.ok(!/\son(click|load|error)=/.test(html + js), 'handler inline');
});

/* ---------------- backend ---------------- */
test('login: corpo com operador NoSQL é recusado', () => {
  assert.equal(B.parseLogin({ email: { $gt: '' }, password: { $gt: '' } }), null);
  assert.equal(B.parseLogin({ email: 'a@b.co', password: ['x'] }), null);
  assert.equal(B.parseLogin({ email: 'sem-arroba', password: 'x' }), null);
  assert.equal(B.parseLogin({ email: 'a@b.co', password: 'x'.repeat(129) }), null);
  assert.deepEqual(B.parseLogin({ email: '  A@B.CO ', password: 'x' }), { email: 'a@b.co', password: 'x' });
});

test('chat: só texto de 1 a 2000 caracteres', () => {
  assert.equal(B.parseChatMessage({ content: { $ne: 1 } }), null);
  assert.equal(B.parseChatMessage({ content: '   ' }), null);
  assert.equal(B.parseChatMessage({ content: 'x'.repeat(2001) }), null);
  assert.equal(B.parseChatMessage({ content: ' oi ' }), 'oi');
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
  assert.deepEqual([1, 2, 3, 4].map(() => g.fail('a@b.co')), [1, 2, 4, 8]);
  assert.ok(g.wait('a@b.co') > 0);
  t += 9000; assert.equal(g.wait('a@b.co'), 0);
  for (let i = 0; i < 6; i++) g.fail('a@b.co');
  assert.ok(g.locked('a@b.co'));
  assert.equal(g.wait('a@b.co'), 15 * 60);
  g.success('a@b.co');
  assert.equal(g.wait('a@b.co'), 0);
});

test('CORS: só origens da lista', () => {
  const check = B.corsOriginCheck(['https://dinowei.github.io']);
  let ok; check('https://dinowei.github.io', (e, a) => ok = !e && a); assert.equal(ok, true);
  let err; check('https://evil.example', e => err = e); assert.ok(err instanceof Error);
});

test('startup recusa segredo fraco, "*" no CORS e seed fora de dev', () => {
  const run = (file, env) => spawnSync(process.execPath, [file], { cwd: path.join(root, 'backend'), env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  const weak = run('config/secrets.js', { JWT_SECRET: 'secret', MONGODB_URI: 'mongodb://localhost/x' });
  assert.equal(weak.status, 1); assert.match(weak.stderr, /JWT_SECRET/);
  const star = run('config/secrets.js', { JWT_SECRET: 'x'.repeat(40) + 'Zq9', MONGODB_URI: 'mongodb://localhost/x', CORS_ORIGINS: '*' });
  assert.equal(star.status, 1); assert.match(star.stderr, /CORS/);
  const good = run('config/secrets.js', { JWT_SECRET: 'k7Gh29xQpL0vRt5sWz8mYb3NcD6fJa1E', MONGODB_URI: 'mongodb://localhost/x' });
  assert.equal(good.status, 0);
  const seedProd = run('seed.js', { NODE_ENV: 'production', MONGODB_URI: 'mongodb://localhost/x' });
  assert.equal(seedProd.status, 1); assert.match(seedProd.stderr, /Seed recusado/);
  const seedRemote = run('seed.js', { NODE_ENV: 'development', MONGODB_URI: 'mongodb+srv://u:p@cluster.mongodb.net/x' });
  assert.equal(seedRemote.status, 1); assert.match(seedRemote.stderr, /Seed recusado/);
});
