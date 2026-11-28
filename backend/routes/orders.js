// Modules

const Express = require('express');
const { positiveId, integer, requiredText, optionalText } = require('../lib/validation');
const { ItemSelect, SerializeItem } = require('../lib/orderItems');
const { Notify } = require('../services/notifications');
const { RecomputeUserReviews, RecomputeProductRating } = require('../services/reviews');
const Retention = require('../services/retention');

// Settings

const Settings = {
  StatusFilters: ['', 'Aguardando entrega', 'Entregue', 'Concluída', 'Em disputa', 'Reembolsada', 'Cancelada'],
  DisputeMinLength: 10,
  DisputeMaxLength: 1000,
  MessageMaxLength: 2000,
  DefaultDeliveryMessage: 'Pedido entregue! Confira e confirme o recebimento na página do pedido.',
};

function CreateOrdersRouter({ db, auth }) {
  const router = Express.Router();

  function findItem(id) {
    return db.prepare(`${ItemSelect} WHERE i.id = ?`).get(id);
  }

  function itemOrFail(req, res) {
    const id = positiveId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'Identificador de item inválido.' });
      return null;
    }

    const row = findItem(id);
    if (!row) {
      res.status(404).json({ error: 'Item de pedido não encontrado.' });
      return null;
    }

    return row;
  }

  function respondItem(res, id, user, message) {
    res.json({ message, item: SerializeItem(findItem(id), user) });
  }

  function postChat(row, senderId, body) {
    if (!row.conversation_id) return;

    db.prepare('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)').run(row.conversation_id, senderId, body);
  }

  // Listing

  router.get('/', auth.authRequired, (req, res) => {
    const role = req.query.role === undefined ? 'buyer' : req.query.role;
    const status = req.query.status === undefined ? '' : req.query.status;
    if (!['buyer', 'seller'].includes(role) || !Settings.StatusFilters.includes(status)) {
      return res.status(400).json({ error: 'Filtro de pedidos inválido.' });
    }

    Retention.ReleaseMaturedSales(db, null);

    const ownerSql = role === 'buyer' ? 'o.buyer_id = ?' : 'i.seller_id = ?';
    const rows = db.prepare(`${ItemSelect} WHERE ${ownerSql} ${status ? 'AND i.status = ?' : ''} ORDER BY o.created_at DESC, i.id DESC`)
      .all(...(status ? [req.user.id, status] : [req.user.id]));
    const counts = db.prepare(
      `SELECT i.status, COUNT(*) AS total FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${ownerSql} GROUP BY i.status`
    ).all(req.user.id);

    res.json({
      items: rows.map((row) => SerializeItem(row, req.user)),
      counts: Object.fromEntries(counts.map((row) => [row.status, row.total])),
    });
  });

  router.get('/:code', auth.authRequired, (req, res) => {
    const code = optionalText(req.params.code, 60);
    if (!code) return res.status(400).json({ error: 'Código de pedido inválido.' });

    Retention.ReleaseMaturedSales(db, null);

    const order = db.prepare('SELECT o.*, u.display_name AS buyer_name FROM orders o JOIN users u ON u.id = o.buyer_id WHERE o.code = ?').get(code);
    if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });

    const isBuyer = order.buyer_id === req.user.id;
    const isAdmin = req.user.role === 'admin';
    const rows = db.prepare(`${ItemSelect} WHERE i.order_id = ? ${isBuyer || isAdmin ? '' : 'AND i.seller_id = ?'} ORDER BY i.id`)
      .all(...(isBuyer || isAdmin ? [order.id] : [order.id, req.user.id]));
    if (!rows.length) return res.status(404).json({ error: 'Pedido não encontrado.' });

    const showPayment = isBuyer || isAdmin;

    res.json({
      order: {
        id: order.id,
        code: order.code,
        buyerName: order.buyer_name,
        createdAt: order.created_at,
        paymentMethod: order.payment_method,
        subtotal: showPayment ? order.subtotal : null,
        discount: showPayment ? order.discount : null,
        installmentFee: showPayment ? order.installment_fee : null,
        total: showPayment ? order.total : null,
        viewerRole: isBuyer ? 'buyer' : isAdmin ? 'admin' : 'seller',
      },
      items: rows.map((row) => SerializeItem(row, req.user)),
    });
  });

  // Item Actions

  router.post('/items/:id/deliver', auth.authRequired, (req, res) => {
    const row = itemOrFail(req, res);
    if (!row) return;
    if (row.seller_id !== req.user.id) return res.status(403).json({ error: 'Só o vendedor pode entregar este item.' });
    if (row.status !== 'Aguardando entrega') return res.status(409).json({ error: 'Este item não está aguardando entrega.' });

    const message = req.body?.message === undefined || req.body.message === '' ? Settings.DefaultDeliveryMessage : requiredText(req.body.message, Settings.MessageMaxLength);
    if (!message) return res.status(400).json({ error: 'Mensagem de entrega inválida.' });

    Retention.DeliverItem(db, row.id, `Entrega: ${message}`);
    respondItem(res, row.id, req.user, 'Entrega registrada. O comprador foi avisado.');
  });

  router.post('/items/:id/confirm', auth.authRequired, (req, res) => {
    const row = itemOrFail(req, res);
    if (!row) return;
    if (row.buyer_id !== req.user.id) return res.status(403).json({ error: 'Só o comprador pode confirmar o recebimento.' });
    if (row.status !== 'Entregue') return res.status(409).json({ error: 'Só é possível confirmar um item já entregue.' });

    Retention.ReleaseItem(db, row.id);
    postChat(row, req.user.id, 'Recebimento confirmado. Obrigado!');
    respondItem(res, row.id, req.user, 'Recebimento confirmado e pagamento liberado ao vendedor.');
  });

  router.post('/items/:id/dispute', auth.authRequired, (req, res) => {
    const row = itemOrFail(req, res);
    if (!row) return;
    if (row.buyer_id !== req.user.id) return res.status(403).json({ error: 'Só o comprador pode abrir um problema.' });
    if (!['Aguardando entrega', 'Entregue'].includes(row.status)) return res.status(409).json({ error: 'Não é possível abrir um problema para este item.' });

    const reason = requiredText(req.body?.reason, Settings.DisputeMaxLength);
    if (!reason || reason.length < Settings.DisputeMinLength) {
      return res.status(400).json({ error: `Descreva o problema com pelo menos ${Settings.DisputeMinLength} caracteres.` });
    }

    db.prepare("UPDATE order_items SET status = 'Em disputa', dispute_reason = ?, dispute_opened_at = datetime('now') WHERE id = ?").run(reason, row.id);
    postChat(row, req.user.id, `Problema aberto: ${reason}`);
    Notify(db, row.seller_id, 'disputa', `O comprador abriu um problema em "${row.title}".`, `pedido.html?code=${row.order_code}`);
    for (const admin of db.prepare("SELECT id FROM users WHERE role = 'admin'").all()) {
      Notify(db, admin.id, 'disputa', `Nova disputa aberta: ${row.title}.`, 'admin.html');
    }

    respondItem(res, row.id, req.user, 'Problema registrado. O valor fica bloqueado até a mediação.');
  });

  router.post('/items/:id/cancel', auth.authRequired, (req, res) => {
    const row = itemOrFail(req, res);
    if (!row) return;

    const item = SerializeItem(row, req.user);
    if (!item.canCancel) return res.status(409).json({ error: 'O cancelamento fica disponível quando o prazo de entrega vence sem entrega.' });

    const refund = Retention.RefundItem(db, row.id, 'Cancelada');
    postChat(row, req.user.id, 'Pedido cancelado por atraso na entrega. Valor reembolsado.');
    respondItem(res, row.id, req.user, `Pedido cancelado. R$ ${refund.toFixed(2).replace('.', ',')} voltaram para o seu saldo.`);
  });

  router.post('/items/:id/review', auth.authRequired, (req, res) => {
    const row = itemOrFail(req, res);
    if (!row) return;
    if (row.buyer_id !== req.user.id) return res.status(403).json({ error: 'Só o comprador pode avaliar.' });
    if (row.status !== 'Concluída') return res.status(409).json({ error: 'Avalie depois de confirmar o recebimento.' });
    if (row.review_id) return res.status(409).json({ error: 'Você já avaliou esta compra.' });

    const rating = integer(req.body?.rating, 1, 5);
    const comment = requiredText(req.body?.comment, 1000);
    if (rating === null || !comment) return res.status(400).json({ error: 'Escolha de 1 a 5 estrelas e escreva um comentário.' });

    db.transaction(() => {
      db.prepare('INSERT INTO reviews (reviewer_id, target_user_id, product_id, order_item_id, rating, comment) VALUES (?, ?, ?, ?, ?, ?)')
        .run(req.user.id, row.seller_id, row.product_id, row.id, rating, comment);
      RecomputeUserReviews(db, row.seller_id);
      RecomputeProductRating(db, row.product_id);
      Notify(db, row.seller_id, 'avaliacao', `Você recebeu uma avaliação de ${rating} estrela${rating > 1 ? 's' : ''} em "${row.title}".`, `vendedor.html?id=${row.seller_id}`);
    })();

    respondItem(res, row.id, req.user, 'Avaliação publicada. Obrigado!');
  });

  return router;
}

module.exports = CreateOrdersRouter;
