'use strict';
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const secrets = require('../config/secrets');
const session = require('../middleware/session');
const { parsePassword, rateLimit, createLoginGuard } = require('../middleware/security');

const guard = createLoginGuard();
const KEY = 'atlas'; // uma única conta: o bloqueio vale para o app inteiro
const ipLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });

// POST /api/login { senha }
router.post('/login', ipLimit, async (req, res) => {
  try {
    const senha = parsePassword(req.body);
    if (!senha) return res.status(400).json({ error: 'Informe a senha.' });

    const wait = guard.wait(KEY);
    if (wait > 0) {
      res.set('Retry-After', String(wait));
      return res.status(429).json({ error: 'Bloqueado temporariamente por tentativas erradas. Tente mais tarde.' });
    }

    // sempre compara com o hash (tempo constante, mesmo custo de bcrypt em acerto e erro)
    const ok = await bcrypt.compare(senha, secrets.ATLAS_PASSWORD_HASH);
    if (!ok) {
      const delay = guard.fail(KEY);
      res.set('Retry-After', String(delay));
      return res.status(401).json({ error: 'Senha incorreta.' });
    }
    guard.success(KEY);
    session.issue(req, res);
    res.json({ ok: true });
  } catch (err) {
    console.error('login error:', err.message);
    res.status(500).json({ error: 'Erro interno.' });
  }
});

router.post('/logout', (req, res) => { session.clear(res); res.json({ ok: true }); });

router.get('/sessao', (req, res) => {
  if (session.verify(req)) return res.json({ ok: true });
  res.status(401).json({ error: 'Sem sessão.' });
});

module.exports = router;
