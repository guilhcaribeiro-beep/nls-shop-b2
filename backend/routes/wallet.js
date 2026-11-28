// Modules

const Express = require('express');
const { PublicUser } = require('../lib/serializers');
const { money } = require('../lib/validation');
const { ReleaseMaturedSales } = require('../services/retention');

// Helpers

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function CreateWalletRouter({ db, auth, maxMoney }) {
  const router = Express.Router();

  function currentUser(id) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  }

  router.post('/recharge', auth.authRequired, (req, res) => {
    const amount = money(req.body?.amount, { min: 0.01, max: maxMoney });
    if (amount === null) return res.status(400).json({ error: 'Informe um valor válido entre R$ 0,01 e R$ 1.000.000,00.' });

    db.transaction(() => {
      db.prepare('UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(amount, req.user.id);
      db.prepare(
        `INSERT INTO transactions (user_id, type, title, description, amount, status)
         VALUES (?, 'recarga', 'Recarga de saldo via Pix', 'Saldo adicionado à conta (pagamento simulado).', ?, 'Creditada')`
      ).run(req.user.id, amount);
    })();

    res.json({ user: PublicUser(currentUser(req.user.id)), message: 'Recarga simulada com sucesso.' });
  });

  router.post('/withdraw', auth.authRequired, (req, res, next) => {
    try {
      ReleaseMaturedSales(db, req.user.id);

      const current = currentUser(req.user.id);
      if (req.body?.amount === undefined && Number(current.withdrawable) <= 0) return res.status(400).json({ error: 'Nenhum valor disponível para saque.' });

      const amount = req.body?.amount === undefined
        ? money(current.withdrawable, { min: 0.01, max: maxMoney })
        : money(req.body.amount, { min: 0.01, max: maxMoney });

      if (amount === null) return res.status(400).json({ error: 'Informe um valor de saque válido.' });
      if (amount > Number(current.withdrawable)) return res.status(400).json({ error: 'Valor maior que o disponível para saque.' });
      if (amount > Number(current.balance)) return res.status(400).json({ error: 'Saldo insuficiente.' });

      db.transaction(() => {
        const update = db.prepare(
          'UPDATE users SET balance = ROUND(balance - ?, 2), withdrawable = ROUND(withdrawable - ?, 2) WHERE id = ? AND balance >= ? AND withdrawable >= ?'
        ).run(amount, amount, req.user.id, amount, amount);
        if (!update.changes) throw httpError(400, 'Saldo insuficiente ou valor indisponível.');

        db.prepare(
          `INSERT INTO transactions (user_id, type, title, description, amount, status)
           VALUES (?, 'saque', 'Saque via Pix', 'Transferência para a conta cadastrada (simulada).', ?, 'Concluído')`
        ).run(req.user.id, -amount);
      })();

      res.json({ user: PublicUser(currentUser(req.user.id)), message: 'Saque enviado via Pix (simulado).' });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = CreateWalletRouter;
