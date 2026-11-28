const { createHmac } = require('crypto');
const jwt = require('jsonwebtoken');
const { positiveId } = require('../lib/validation');

function createAuth({ db, jwtSecret }) {
  function passwordFingerprint(user) {
    return createHmac('sha256', jwtSecret).update(String(user.password_hash)).digest('hex');
  }

  function signToken(user) {
    return jwt.sign(
      { sub: user.id, role: user.role, session: passwordFingerprint(user) },
      jwtSecret,
      { expiresIn: '7d', algorithm: 'HS256' }
    );
  }

  function authOptional(req, _res, next) {
    const header = req.get('authorization') || '';
    const match = /^Bearer\s+(\S+)$/.exec(header);
    req.user = null;
    if (!match) return next();

    try {
      const payload = jwt.verify(match[1], jwtSecret, { algorithms: ['HS256'] });
      const id = positiveId(payload.sub);
      if (!id) return next();
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
      if (!user) return next();
      if (!payload.session || payload.session !== passwordFingerprint(user)) return next();
      req.user = user;
    } catch {
      req.user = null;
    }
    next();
  }

  function authRequired(req, res, next) {
    authOptional(req, res, () => {
      if (!req.user) return res.status(401).json({ error: 'Faça login para continuar.' });
      next();
    });
  }

  return { authOptional, authRequired, signToken, passwordFingerprint };
}

module.exports = createAuth;
