const router  = require('express').Router();
const jwt     = require('jsonwebtoken');
const bcrypt  = require('bcryptjs');
const crypto  = require('crypto');
const User    = require('../models/User');
const protect = require('../middleware/auth');
const secrets = require('../config/secrets');
const { parseLogin, rateLimit, createLoginGuard } = require('../middleware/security');

const guard = createLoginGuard();
// hash falso: mantém o tempo de resposta igual quando o e-mail não existe
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

// por IP: 20 tentativas / 15 min
const ipLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });

// POST /api/auth/login
router.post('/login', ipLimit, async (req, res) => {
  try {
    const creds = parseLogin(req.body);
    if (!creds) return res.status(400).json({ error: 'Email e senha obrigatórios' });

    const wait = guard.wait(creds.email);
    if (wait > 0) {
      res.set('Retry-After', String(wait));
      return res.status(429).json({ error: 'Conta temporariamente bloqueada. Tente novamente mais tarde.' });
    }

    const user = await User.findOne({ email: creds.email });
    const ok = user
      ? await user.comparePassword(creds.password)
      : (await bcrypt.compare(creds.password, DUMMY_HASH), false);

    if (!ok) {
      const delay = guard.fail(creds.email);
      res.set('Retry-After', String(delay));
      return res.status(401).json({ error: 'Credenciais inválidas' });
    }
    guard.success(creds.email);

    const token = jwt.sign(
      { id: user._id, name: user.name, email: user.email },
      secrets.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: secrets.JWT_TTL, jwtid: crypto.randomUUID() }
    );

    res.json({ token, user: { id: user._id, name: user.name, email: user.email, avatar: user.avatar } });
  } catch (err) {
    console.error('login error:', err.message);
    res.status(500).json({ error: 'Erro interno' });
  }
});

// GET /api/auth/me  (rota protegida — valida o token)
router.get('/me', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    if (!user) return res.status(401).json({ error: 'Sessão inválida' });
    res.json(user);
  } catch (err) {
    console.error('me error:', err.message);
    res.status(500).json({ error: 'Erro interno' });
  }
});

module.exports = router;
