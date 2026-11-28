// Modules

const Express = require('express');
const { positiveId, optionalText } = require('../lib/validation');
const { ItemSelect, SerializeItem } = require('../lib/orderItems');
const Retention = require('../services/retention');

// Settings

const Settings = {
  Decisions: ['reembolsar', 'liberar'],
};

function CreateAdminRouter({ db, auth, adminFeeRate }) {
  const router = Express.Router();

  function adminOnly(req, res, next) {
    auth.authRequired(req, res, () => {
      if (req.user.role !== 'admin') return res.status(403).json({ error: 'Acesso restrito a administradores.' });
      next();
    });
  }

  router.get('/overview', adminOnly, (_req, res) => {
    const count = (sql) => db.prepare(sql).get().c;
    const grossFees = db.prepare(
      "SELECT COALESCE(SUM(unit_price * quantity), 0) AS s FROM order_items WHERE status NOT IN ('Reembolsada', 'Cancelada')"
    ).get().s * adminFeeRate;
    const discounts = db.prepare('SELECT COALESCE(SUM(discount), 0) AS s FROM orders').get().s;

    res.json({
      users: count('SELECT COUNT(*) AS c FROM users'),
      products: count("SELECT COUNT(*) AS c FROM products WHERE status = 'Ativo'"),
      orders: count('SELECT COUNT(*) AS c FROM orders'),
      disputes: count("SELECT COUNT(*) AS c FROM order_items WHERE status = 'Em disputa'"),
      pendingDeliveries: count("SELECT COUNT(*) AS c FROM order_items WHERE status = 'Aguardando entrega'"),
      volume: db.prepare('SELECT COALESCE(SUM(total), 0) AS s FROM orders').get().s,
      revenue: Number((grossFees - discounts).toFixed(2)),
    });
  });

  router.get('/disputes', adminOnly, (req, res) => {
    const rows = db.prepare(`${ItemSelect} WHERE i.status = 'Em disputa' OR i.dispute_reason IS NOT NULL ORDER BY i.dispute_opened_at DESC`).all();
    const messages = db.prepare(
      `SELECT m.body, m.created_at AS createdAt, u.display_name AS senderName FROM messages m
       JOIN users u ON u.id = m.sender_id WHERE m.conversation_id = ? ORDER BY m.id DESC LIMIT 6`
    );

    res.json({
      disputes: rows.map((row) => ({
        ...SerializeItem(row, req.user),
        messages: row.conversation_id ? messages.all(row.conversation_id).reverse() : [],
      })),
    });
  });

  router.post('/disputes/:id/resolve', adminOnly, (req, res) => {
    const id = positiveId(req.params.id);
    const decision = req.body?.decision;
    const note = optionalText(req.body?.note === undefined ? '' : req.body.note, 500);
    if (id === null || !Settings.Decisions.includes(decision) || note === null) return res.status(400).json({ error: 'Decisão inválida.' });

    const item = db.prepare('SELECT * FROM order_items WHERE id = ?').get(id);
    if (!item) return res.status(404).json({ error: 'Item não encontrado.' });
    if (item.status !== 'Em disputa') return res.status(409).json({ error: 'Este item não está em disputa.' });

    const resolution = decision === 'reembolsar'
      ? `Reembolsado ao comprador pela mediação.${note ? ` ${note}` : ''}`
      : `Liberado ao vendedor pela mediação.${note ? ` ${note}` : ''}`;

    db.transaction(() => {
      if (decision === 'reembolsar') Retention.RefundItem(db, item.id, 'Reembolsada');
      else Retention.ReleaseItem(db, item.id);

      db.prepare('UPDATE order_items SET dispute_resolution = ? WHERE id = ?').run(resolution, item.id);

      const conversation = db.prepare('SELECT id FROM conversations WHERE order_id = ? AND seller_id = ?').get(item.order_id, item.seller_id);
      if (conversation) {
        db.prepare('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)').run(conversation.id, req.user.id, `Mediação NLS: ${resolution}`);
      }
    })();

    res.json({ message: resolution, item: SerializeItem(db.prepare(`${ItemSelect} WHERE i.id = ?`).get(item.id), req.user) });
  });

  return router;
}

module.exports = CreateAdminRouter;
