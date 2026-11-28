// Modules

const Express = require('express');
const Bcrypt = require('bcryptjs');
const { PublicUser } = require('../lib/serializers');
const { requiredText, optionalText, validEmail, strongPassword } = require('../lib/validation');
const { ReleaseMaturedSales } = require('../services/retention');

function CreateAuthRouter({ db, auth, loginRateLimit }) {
  const router = Express.Router();

  router.post('/register', (req, res, next) => {
    try {
      const name = requiredText(req.body?.name, 120);
      const email = validEmail(req.body?.email);
      const password = req.body?.password;
      const phone = req.body?.phone === undefined ? '' : optionalText(req.body.phone, 30);
      const birthDate = req.body?.birthDate === undefined ? '' : optionalText(req.body.birthDate, 20);
      const role = req.body?.role === undefined ? 'buyer' : req.body.role;

      if (!name || !email || typeof password !== 'string' || phone === null || birthDate === null) {
        return res.status(400).json({ error: 'Nome, e-mail e senha são obrigatórios.' });
      }
      if (!strongPassword(password)) {
        return res.status(400).json({ error: 'A senha deve ter pelo menos 8 caracteres, uma letra maiúscula, um número e um caractere especial.' });
      }

      if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
        return res.status(409).json({ error: 'Este e-mail já está cadastrado.' });
      }

      const displayName = name.split(/\s+/)[0] || 'Usuario';
      const passwordHash = Bcrypt.hashSync(password, 10);
      const safeRole = role === 'seller' ? 'seller' : 'buyer';
      const result = db.prepare(
        `INSERT INTO users (name, display_name, email, password_hash, phone, birth_date, role, balance)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
      ).run(name, displayName, email, passwordHash, phone, birthDate, safeRole);
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
      return res.status(201).json({ token: auth.signToken(user), user: PublicUser(user) });
    } catch (error) {
      if (error.code && error.code.startsWith('SQLITE_CONSTRAINT')) {
        return res.status(409).json({ error: 'Este e-mail já está cadastrado.' });
      }
      next(error);
    }
  });

  router.post('/login', loginRateLimit, (req, res) => {
    const email = validEmail(req.body?.email);
    const password = req.body?.password;
    if (!email || typeof password !== 'string' || !password) {
      req.markLoginFailure();
      return res.status(400).json({ error: 'E-mail e senha são obrigatórios.' });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !Bcrypt.compareSync(password, user.password_hash)) {
      req.markLoginFailure();
      return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
    }

    req.clearLoginFailures();
    ReleaseMaturedSales(db, user.id);
    const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    return res.json({ token: auth.signToken(freshUser), user: PublicUser(freshUser) });
  });

  router.get('/me', auth.authRequired, (req, res) => {
    ReleaseMaturedSales(db, req.user.id);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ user: PublicUser(user) });
  });

  router.post('/forgot', (req, res) => {
    const email = validEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: 'Informe um e-mail válido.' });
    res.json({ message: `Se existir uma conta para ${email}, enviamos um link de recuperação (simulado).` });
  });

  return router;
}

module.exports = CreateAuthRouter;
