// Modules

const Express = require('express');
const { randomUUID } = require('crypto');
const { PublicUser } = require('../lib/serializers');
const { positiveId, integer, money, booleanValue, optionalText } = require('../lib/validation');
const { CouponDiscount, CouponInfo } = require('../services/coupons');
const { ExpireDiscounts } = require('../services/discounts');
const { Notify } = require('../services/notifications');
const Retention = require('../services/retention');

// Settings

const Settings = {
  PaymentMethods: ['saldo', 'pix', 'cartao'],
  InstallmentRates: [0, 4.9, 8.9, 12.9, 18.9],
  MaxQuantity: 99,
  MaxBuyNowItems: 10,
};

// Helpers

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function formatMoney(value) {
  return `R$ ${Number(value).toFixed(2).replace('.', ',')}`;
}

function CreateCheckoutRouter({ db, auth, adminFeeRate, maxMoney }) {
  const router = Express.Router();

  function buyNowItems(input) {
    if (!Array.isArray(input) || !input.length || input.length > Settings.MaxBuyNowItems) return null;

    const items = [];
    for (const entry of input) {
      const productId = positiveId(entry?.productId);
      const quantity = entry?.quantity === undefined ? 1 : integer(entry.quantity, 1, Settings.MaxQuantity);
      if (productId === null || quantity === null) return null;

      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
      if (!product) throw httpError(404, 'Anúncio não encontrado.');

      items.push({ ...product, quantity });
    }

    return items;
  }

  function cartItems(userId, onlySelected) {
    const rows = db.prepare(
      `SELECT c.quantity, c.selected, p.* FROM cart_items c
       JOIN products p ON p.id = c.product_id WHERE c.user_id = ?`
    ).all(userId);

    return rows.filter((row) => (onlySelected ? row.selected : true));
  }

  function validateItems(items, userId) {
    for (const item of items) {
      if (item.status !== 'Ativo') throw httpError(400, `"${item.title}" não está disponível no momento.`);
      if (item.seller_id === userId) throw httpError(400, 'Você não pode comprar seu próprio anúncio.');
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > Settings.MaxQuantity) throw httpError(400, 'Quantidade inválida.');
      if (item.quantity > item.stock) throw httpError(400, `Estoque insuficiente para "${item.title}". Disponível: ${item.stock}.`);
      if (money(item.price, { min: 0.01, max: maxMoney }) === null) throw httpError(400, 'Há um item com preço inválido.');
    }
  }

  // Coupons

  router.post('/coupon', auth.authRequired, (req, res) => {
    const code = optionalText(req.body?.code === undefined ? '' : req.body.code, 100);
    const subtotal = money(req.body?.subtotal === undefined ? 0 : req.body.subtotal, { min: 0, max: maxMoney });
    if (code === null || subtotal === null) return res.status(400).json({ error: 'Cupom inválido.' });

    const coupon = CouponInfo(code);
    if (!coupon) return res.status(404).json({ error: 'Cupom não encontrado ou expirado.' });

    res.json({ code: code.toUpperCase(), label: coupon.Label, discount: CouponDiscount(code, subtotal) });
  });

  // Checkout

  router.post('/', auth.authRequired, (req, res, next) => {
    try {
      ExpireDiscounts(db);

      const body = req.body || {};
      const paymentMethod = body.paymentMethod === undefined ? 'saldo' : body.paymentMethod;
      const installmentFee = money(body.installmentFee === undefined ? 0 : body.installmentFee, { min: 0, max: maxMoney });
      const installments = integer(body.installments === undefined ? 1 : body.installments, 1, Settings.InstallmentRates.length);
      const coupon = optionalText(body.coupon === undefined ? '' : body.coupon, 100);
      const onlySelected = body.onlySelected === undefined ? true : booleanValue(body.onlySelected);

      if (!Settings.PaymentMethods.includes(paymentMethod) || installmentFee === null || installments === null || coupon === null || onlySelected === null) {
        return res.status(400).json({ error: 'Forma de pagamento ou parcelamento inválido.' });
      }

      const expectedFee = paymentMethod === 'cartao' ? Settings.InstallmentRates[installments - 1] : 0;
      if (installmentFee !== 0 && installmentFee !== expectedFee) return res.status(400).json({ error: 'Taxa de parcelamento inválida.' });

      const fromCart = body.items === undefined;
      const items = fromCart ? cartItems(req.user.id, onlySelected) : buyNowItems(body.items);
      if (items === null) return res.status(400).json({ error: 'Itens da compra inválidos.' });
      if (!items.length) return res.status(400).json({ error: 'Selecione ao menos um item para comprar.' });

      validateItems(items, req.user.id);

      const subtotal = Number(items.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0).toFixed(2));
      if (!Number.isFinite(subtotal) || subtotal < 0.01 || subtotal > maxMoney) return res.status(400).json({ error: 'O valor total excede o limite permitido.' });

      const discount = CouponDiscount(coupon, subtotal);
      const fee = Number((subtotal * adminFeeRate).toFixed(2));
      const total = Number(Math.max(0, subtotal - discount + expectedFee).toFixed(2));
      const currentUser = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

      if (paymentMethod === 'saldo' && Number(currentUser.balance) < total) {
        return res.status(400).json({
          error: `Saldo insuficiente. Você tem ${formatMoney(currentUser.balance)} e o total é ${formatMoney(total)}. Use Pix/Cartão (simulados) ou recarregue o saldo.`,
        });
      }

      const code = `NLS-${randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date();
      const deliverBy = Retention.SqliteDate(Retention.AddHours(now, Retention.Settings.DeliveryHours));

      const createOrder = db.transaction(() => {
        const orderId = db.prepare(
          `INSERT INTO orders (code, buyer_id, subtotal, discount, fee, installment_fee, total, payment_method, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Aprovada')`
        ).run(code, req.user.id, subtotal, discount, fee, expectedFee, total, paymentMethod).lastInsertRowid;

        for (const item of items) {
          const stockUpdate = db.prepare('UPDATE products SET stock = stock - ?, sales_count = sales_count + ? WHERE id = ? AND stock >= ?')
            .run(item.quantity, item.quantity, item.id, item.quantity);
          if (!stockUpdate.changes) throw httpError(400, `Estoque insuficiente para "${item.title}".`);

          const itemId = db.prepare(
            `INSERT INTO order_items (order_id, product_id, title, unit_price, quantity, seller_id, category, status, deliver_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'Aguardando entrega', ?)`
          ).run(orderId, item.id, item.title, item.price, item.quantity, item.seller_id, item.category, deliverBy).lastInsertRowid;

          db.prepare('INSERT OR IGNORE INTO conversations (order_id, buyer_id, seller_id) VALUES (?, ?, ?)').run(orderId, req.user.id, item.seller_id);

          db.prepare(
            `INSERT INTO transactions (user_id, type, title, description, amount, status, order_id, order_item_id)
             VALUES (?, 'venda', ?, ?, ?, 'Retida', ?, ?)`
          ).run(
            item.seller_id,
            `Venda de ${item.title}`,
            `Pedido ${code} - valor protegido até a confirmação do comprador.`,
            Retention.SellerAmount(Number(item.price), item.quantity, adminFeeRate),
            orderId,
            itemId
          );

          if (fromCart) db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(req.user.id, item.id);

          Notify(db, item.seller_id, 'venda', `Nova venda: ${item.title} (x${item.quantity}).`, `pedido.html?code=${code}`);

          if (item.delivery_type === 'automatica' && item.delivery_content) {
            Retention.DeliverItem(db, itemId, `Entrega automática: ${item.delivery_content}`, now);
          }
        }

        if (paymentMethod === 'saldo') {
          const debit = db.prepare(
            'UPDATE users SET balance = ROUND(balance - ?, 2), withdrawable = MAX(0, MIN(withdrawable, ROUND(balance - ?, 2))) WHERE id = ? AND balance >= ?'
          ).run(total, total, req.user.id, total);
          if (!debit.changes) throw httpError(400, 'Saldo insuficiente.');
        }

        db.prepare(
          `INSERT INTO transactions (user_id, type, title, description, amount, status, order_id)
           VALUES (?, 'compra', ?, ?, ?, 'Aprovada', ?)`
        ).run(req.user.id, `Compra ${code}`, `Pagamento ${paymentMethod} simulado. Seu dinheiro fica protegido até você confirmar o recebimento.`, -total, orderId);

        return orderId;
      });

      const orderId = createOrder();
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

      res.json({
        message: 'Compra finalizada com sucesso! (pagamento simulado)',
        order: { id: orderId, code, subtotal, discount, fee, installmentFee: expectedFee, total, paymentMethod, status: 'Aprovada' },
        user: PublicUser(user),
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = CreateCheckoutRouter;
module.exports.Settings = Settings;
