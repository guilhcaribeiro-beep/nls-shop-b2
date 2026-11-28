// Modules

const Express = require('express');
const Bcrypt = require('bcryptjs');
const { PublicUser } = require('../lib/serializers');
const { optionalText, requiredText, validEmail, strongPassword, safeImage } = require('../lib/validation');

function CreateProfileRouter({ db, auth, maxImageLength }) {
  const router = Express.Router();

  router.patch('/', auth.authRequired, (req, res, next) => {
    try {
      const input = req.body || {};
      const values = {};
      if (input.name !== undefined && input.name !== null) values.name = requiredText(input.name, 120);
      if (input.displayName !== undefined && input.displayName !== null) values.displayName = requiredText(input.displayName, 80);
      if (input.photo !== undefined && input.photo !== null) values.photo = safeImage(input.photo, maxImageLength);
      if (input.phone !== undefined && input.phone !== null) values.phone = optionalText(input.phone, 30);
      if (input.birthDate !== undefined && input.birthDate !== null) values.birthDate = optionalText(input.birthDate, 20);

      if ((input.name !== undefined && input.name !== null && !values.name) ||
          (input.displayName !== undefined && input.displayName !== null && !values.displayName) ||
          (input.photo !== undefined && input.photo !== null && !values.photo) ||
          (input.phone !== undefined && input.phone !== null && values.phone === null) ||
          (input.birthDate !== undefined && input.birthDate !== null && values.birthDate === null)) {
        return res.status(400).json({ error: 'Dados de perfil inválidos.' });
      }

      db.prepare(
        `UPDATE users SET
          name = COALESCE(?, name),
          display_name = COALESCE(?, display_name),
          photo = COALESCE(?, photo),
          phone = COALESCE(?, phone),
          birth_date = COALESCE(?, birth_date)
         WHERE id = ?`
      ).run(
        values.name ?? null,
        values.displayName ?? null,
        values.photo ?? null,
        values.phone ?? null,
        values.birthDate ?? null,
        req.user.id
      );

      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      return res.json({ user: PublicUser(user) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/password', auth.authRequired, (req, res) => {
    const currentPassword = req.body?.currentPassword;
    const newPassword = req.body?.newPassword;
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Informe a senha atual e a nova senha.' });
    }
    if (!strongPassword(newPassword)) {
      return res.status(400).json({ error: 'A nova senha deve ter pelo menos 8 caracteres, uma letra maiúscula, um número e um caractere especial.' });
    }
    if (!Bcrypt.compareSync(currentPassword, req.user.password_hash)) {
      return res.status(400).json({ error: 'A senha atual está incorreta.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      Bcrypt.hashSync(newPassword, 10),
      req.user.id
    );
    res.json({ message: 'Senha alterada com sucesso.' });
  });

  router.post('/email-request', auth.authRequired, (req, res) => {
    const newEmail = validEmail(req.body?.newEmail);
    if (!newEmail) return res.status(400).json({ error: 'Informe um novo e-mail válido.' });
    res.json({ message: `Enviamos um e-mail de verificação para ${newEmail}. Confirme por lá para concluir a alteração (simulado).` });
  });

  router.post('/verify', auth.authRequired, (req, res) => {
    if (!String(req.user.phone || '').replace(/\D/g, '').length) {
      return res.status(400).json({ error: 'Cadastre um telefone em "Dados da conta" antes de verificar a conta.' });
    }

    db.prepare('UPDATE users SET verified = 1 WHERE id = ?').run(req.user.id);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ user: PublicUser(user), message: 'Conta verificada com sucesso (simulado; nenhuma validação externa foi realizada).' });
  });

  return router;
}

module.exports = CreateProfileRouter;
