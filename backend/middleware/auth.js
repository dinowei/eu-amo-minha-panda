const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/secrets');

module.exports = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Sem token de autenticação' });
  }

  const token = header.slice(7);
  try {
    // algoritmo fixado: impede ataque de "alg: none" / troca de algoritmo
    req.user = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    next();
  } catch {
    res.status(401).json({ error: 'Token inválido ou expirado' });
  }
};
