'use strict';
const express = require('express');
const path = require('path');
const os = require('os');
const secrets = require('./config/secrets');           // valida segredos na subida
const session = require('./middleware/session');
const { securityHeaders, sameOrigin } = require('./middleware/security');

const app = express();
const FRONT = path.join(__dirname, '..', 'frontend');

app.set('trust proxy', 1);        // atrás do proxy do Render: req.ip e https corretos
app.disable('x-powered-by');
app.use(securityHeaders);
app.use(sameOrigin);
app.use(express.json({ limit: '8mb' }));   // folga para foto em base64 (a rota de IA impõe 5 MB)

app.get('/health', (req, res) => res.json({ ok: true }));

/* ---------- API ---------- */
app.use('/api', require('./routes/auth'));
app.use('/api', session.requireSession);   // tudo abaixo exige sessão
app.use('/api/nutricao', require('./routes/nutricao'));
app.use('/api/modelo3d', require('./routes/modelo3d'));   // GLB fora do git, só com sessão
app.use('/api', (req, res) => res.status(404).json({ error: 'Não encontrado.' }));

/* ---------- frontend: só a tela de login e seus arquivos são públicos ---------- */
const PUBLIC = new Set(['/login.html', '/js/login.js', '/manifest.json']);   // o navegador busca o manifest sem cookie
const isPublic = p => PUBLIC.has(p) || p.startsWith('/css/') || p.startsWith('/icons/');

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
  const logged = session.verify(req);
  if (req.path === '/login.html' && logged) return res.redirect('/');
  if (logged || isPublic(req.path)) return next();
  const wantsPage = req.path === '/' || req.path.endsWith('.html');
  return wantsPage ? res.redirect('/login.html') : res.status(401).end();
});

app.use('/shared', express.static(path.join(__dirname, '..', 'shared'), { dotfiles: 'ignore' }));
app.use(express.static(FRONT, {
  index: 'index.html', dotfiles: 'ignore', etag: true,
  setHeaders(res, file) { if (/\.(html|js)$/.test(file)) res.set('Cache-Control', 'no-cache'); }
}));

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Conteúdo grande demais.' });
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido.' });
  console.error('erro:', err && err.message);
  res.status(500).json({ error: 'Erro interno.' });
});

if (require.main === module) {
  app.listen(secrets.PORT, '0.0.0.0', () => {
    console.log(`ATLAS no ar — http://localhost:${secrets.PORT}`);
    for (const list of Object.values(os.networkInterfaces()))
      for (const i of list || []) if (i.family === 'IPv4' && !i.internal) console.log(`  no celular (mesmo Wi-Fi): http://${i.address}:${secrets.PORT}`);
    if (!secrets.NVIDIA_API_KEY) console.log('  IA desligada (NVIDIA_API_KEY não definida).');
  });
}

module.exports = app;
