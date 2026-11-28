// Modules

const { Notify } = require('./notifications');

// Settings

const Settings = {
  LegacyHoldBusinessDays: 7,
  DeliveryHours: 48,
  LongReleaseDays: 7,
  ShortReleaseDays: 4,
  LongReleaseCategories: ['Conta', 'Serviço'],
};

// Dates

function ParseSqliteDate(value) {
  if (typeof value !== 'string') return null;

  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const date = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(normalized) ? normalized : `${normalized}Z`);

  return Number.isNaN(date.getTime()) ? null : date;
}

function SqliteDate(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function AddHours(date, hours) {
  return new Date(date.getTime() + hours * 3600000);
}

function AddBusinessDays(date, days) {
  const result = new Date(date.getTime());
  let remaining = days;

  while (remaining > 0) {
    result.setUTCDate(result.getUTCDate() + 1);
    const weekday = result.getUTCDay();
    if (weekday !== 0 && weekday !== 6) remaining -= 1;
  }

  return result;
}

function ReleaseDaysFor(category) {
  return Settings.LongReleaseCategories.includes(category) ? Settings.LongReleaseDays : Settings.ShortReleaseDays;
}

function SellerAmount(price, quantity, adminFeeRate) {
  return Number((price * quantity * (1 - adminFeeRate)).toFixed(2));
}

function formatMoney(value) {
  return `R$ ${Number(value).toFixed(2).replace('.', ',')}`;
}

// Order Item Lifecycle

function ReleaseItem(db, itemId, now = new Date()) {
  const run = db.transaction(() => {
    const item = db.prepare('SELECT * FROM order_items WHERE id = ?').get(itemId);
    if (!item || !['Entregue', 'Em disputa'].includes(item.status)) return false;

    db.prepare("UPDATE order_items SET status = 'Concluída', confirmed_at = COALESCE(confirmed_at, ?) WHERE id = ?")
      .run(SqliteDate(now), item.id);

    const sale = db.prepare("SELECT * FROM transactions WHERE order_item_id = ? AND type = 'venda' AND status = 'Retida'").get(item.id);
    if (!sale) return true;

    db.prepare("UPDATE transactions SET status = 'Concluída', description = ? WHERE id = ?")
      .run(`${item.title} - valor liberado para saque.`, sale.id);
    db.prepare('UPDATE users SET balance = ROUND(balance + ?, 2), withdrawable = ROUND(withdrawable + ?, 2) WHERE id = ?')
      .run(sale.amount, sale.amount, item.seller_id);

    Notify(db, item.seller_id, 'venda', `Pagamento de "${item.title}" liberado para saque.`, 'transacoes.html');

    return true;
  });

  return run();
}

function RefundItem(db, itemId, finalStatus, now = new Date()) {
  const run = db.transaction(() => {
    const item = db.prepare('SELECT * FROM order_items WHERE id = ?').get(itemId);
    if (!item || ['Concluída', 'Reembolsada', 'Cancelada'].includes(item.status)) return 0;

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(item.order_id);
    const itemValue = Number(item.unit_price) * item.quantity;
    const share = order.subtotal > 0 ? itemValue / order.subtotal : 0;
    const refund = Number((order.total * share).toFixed(2));
    const orderLink = `pedido.html?code=${order.code}`;

    db.prepare('UPDATE order_items SET status = ?, confirmed_at = ? WHERE id = ?').run(finalStatus, SqliteDate(now), item.id);
    db.prepare("UPDATE transactions SET status = 'Cancelada' WHERE order_item_id = ? AND type = 'venda' AND status = 'Retida'").run(item.id);

    if (item.product_id) {
      db.prepare('UPDATE products SET stock = stock + ?, sales_count = MAX(sales_count - ?, 0) WHERE id = ?')
        .run(item.quantity, item.quantity, item.product_id);
    }

    if (refund > 0) {
      db.prepare('UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(refund, order.buyer_id);
      db.prepare(
        `INSERT INTO transactions (user_id, type, title, description, amount, status, order_id, order_item_id)
         VALUES (?, 'reembolso', ?, ?, ?, 'Creditada', ?, ?)`
      ).run(order.buyer_id, `Reembolso de ${item.title}`, `Pedido ${order.code} - valor devolvido ao seu saldo.`, refund, order.id, item.id);
    }

    const sellerVerb = finalStatus === 'Cancelada' ? 'cancelada' : 'reembolsada';
    Notify(db, order.buyer_id, 'pedido', `Reembolso de ${formatMoney(refund)} creditado: ${item.title}.`, orderLink);
    Notify(db, item.seller_id, 'venda', `A venda de "${item.title}" foi ${sellerVerb}.`, orderLink);

    return refund;
  });

  return run();
}

function DeliverItem(db, itemId, message, now = new Date()) {
  const run = db.transaction(() => {
    const item = db.prepare('SELECT * FROM order_items WHERE id = ?').get(itemId);
    if (!item || item.status !== 'Aguardando entrega') return false;

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(item.order_id);
    const conversation = db.prepare('SELECT * FROM conversations WHERE order_id = ? AND seller_id = ?').get(item.order_id, item.seller_id);
    const releaseAt = AddHours(now, ReleaseDaysFor(item.category) * 24);

    if (conversation && message) {
      db.prepare('INSERT INTO messages (conversation_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)')
        .run(conversation.id, item.seller_id, message, SqliteDate(now));
    }

    db.prepare("UPDATE order_items SET status = 'Entregue', delivered_at = ?, release_at = ? WHERE id = ?")
      .run(SqliteDate(now), SqliteDate(releaseAt), item.id);

    Notify(db, order.buyer_id, 'pedido', `"${item.title}" foi entregue. Confira e confirme o recebimento.`, `pedido.html?code=${order.code}`);

    return true;
  });

  return run();
}

// Automatic Release

function releaseLegacySales(db, userId, now) {
  const rows = db.prepare(
    `SELECT id, amount, created_at FROM transactions
     WHERE user_id = ? AND type = 'venda' AND status = 'Retida' AND order_item_id IS NULL
     ORDER BY id`
  ).all(userId);

  let released = 0;

  for (const row of rows) {
    const createdAt = ParseSqliteDate(row.created_at);
    if (!createdAt || now < AddBusinessDays(createdAt, Settings.LegacyHoldBusinessDays)) continue;

    const result = db.prepare("UPDATE transactions SET status = 'Concluída' WHERE id = ? AND status = 'Retida'").run(row.id);
    if (result.changes && Number(row.amount) > 0) released += Number(row.amount);
  }

  if (released <= 0) return 0;

  const amount = Number(released.toFixed(2));
  db.prepare('UPDATE users SET balance = balance + ?, withdrawable = MIN(balance + ?, withdrawable + ?) WHERE id = ?')
    .run(amount, amount, amount, userId);

  return amount;
}

function ReleaseMaturedSales(db, userId, now = new Date()) {
  const due = db.prepare("SELECT id FROM order_items WHERE status = 'Entregue' AND release_at IS NOT NULL AND release_at <= ?")
    .all(SqliteDate(now));

  for (const item of due) ReleaseItem(db, item.id, now);

  if (!userId) return 0;

  return db.transaction(() => releaseLegacySales(db, userId, now))();
}

module.exports = {
  Settings,
  ParseSqliteDate,
  SqliteDate,
  AddHours,
  AddBusinessDays,
  ReleaseDaysFor,
  SellerAmount,
  ReleaseItem,
  RefundItem,
  DeliverItem,
  ReleaseMaturedSales,
};
