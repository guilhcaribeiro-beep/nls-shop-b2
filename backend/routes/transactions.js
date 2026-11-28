// Modules

const Express = require('express');
const { ReleaseMaturedSales } = require('../services/retention');

// Settings

const Settings = {
  Types: ['all', 'compra', 'venda', 'recarga', 'saque', 'reembolso'],
  NotSettledStatuses: ['Retida', 'Cancelada'],
  PendingPattern: /retida|pendente|processando/i,
};

function CreateTransactionsRouter({ db, auth }) {
  const router = Express.Router();

  router.get('/', auth.authRequired, (req, res) => {
    const type = req.query.type === undefined ? 'all' : req.query.type;
    if (typeof type !== 'string' || !Settings.Types.includes(type)) return res.status(400).json({ error: 'Tipo de transação inválido.' });

    ReleaseMaturedSales(db, req.user.id);

    const all = db.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY datetime(created_at) DESC, id DESC').all(req.user.id);
    const rows = type === 'all' ? all : all.filter((row) => row.type === type);
    const settled = all.filter((row) => !Settings.NotSettledStatuses.includes(row.status));
    const monthPrefix = new Date().toISOString().slice(0, 7);
    const thisMonth = settled.filter((row) => String(row.created_at).startsWith(monthPrefix));

    const sum = (list) => Number(list.reduce((total, row) => total + row.amount, 0).toFixed(2));
    const income = sum(settled.filter((row) => row.amount > 0));
    const outcome = Math.abs(sum(settled.filter((row) => row.amount < 0)));
    const recharges = sum(settled.filter((row) => row.type === 'recarga'));
    const retained = sum(all.filter((row) => row.status === 'Retida'));
    const pending = all.filter((row) => Settings.PendingPattern.test(row.status)).length;
    const orderCodes = new Map(db.prepare('SELECT o.id, o.code FROM orders o JOIN transactions t ON t.order_id = o.id WHERE t.user_id = ?').all(req.user.id).map((row) => [row.id, row.code]));
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

    res.json({
      transactions: rows.map((row) => ({
        id: row.id,
        type: row.type,
        title: row.title,
        description: row.description,
        amount: row.amount,
        status: row.status,
        orderId: row.order_id,
        orderCode: orderCodes.get(row.order_id) || null,
        createdAt: row.created_at,
      })),
      summary: {
        balance: user.balance,
        withdrawable: user.withdrawable,
        income,
        outcome,
        recharges,
        retained,
        pending,
        monthTotal: sum(thisMonth),
        count: rows.length,
      },
    });
  });

  return router;
}

module.exports = CreateTransactionsRouter;
