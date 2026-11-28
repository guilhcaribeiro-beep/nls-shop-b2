// Modules

const Express = require('express');
const { positiveId, integer, booleanValue } = require('../lib/validation');
const { FormatMoney } = require('../lib/serializers');
const { ExpireDiscounts } = require('../services/discounts');

// Settings

const Settings = {
  MaxQuantity: 99,
};

function CreateCartRouter({ db, auth, mapProduct }) {
  const router = Express.Router();

  router.get('/', auth.authRequired, (req, res) => {
    ExpireDiscounts(db);

    const rows = db.prepare(
      `SELECT c.quantity, c.selected, p.*, u.display_name AS seller_name, u.photo AS seller_photo,
       u.email AS seller_email, u.verified AS seller_verified,
       (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) AS reviews_count
       FROM cart_items c JOIN products p ON p.id = c.product_id
       JOIN users u ON u.id = p.seller_id WHERE c.user_id = ? ORDER BY c.created_at DESC`
    ).all(req.user.id);

    const items = rows.map((row) => ({
      ...mapProduct(row),
      quantity: row.quantity,
      selected: Boolean(row.selected),
      available: row.status === 'Ativo' && row.stock >= row.quantity,
    }));
    const selected = items.filter((item) => item.selected);
    const subtotal = selected.reduce((sum, item) => sum + item.price * item.quantity, 0);

    res.json({
      items,
      subtotal: FormatMoney(subtotal),
      count: items.length,
      selectedCount: selected.reduce((sum, item) => sum + item.quantity, 0),
    });
  });

  router.post('/', auth.authRequired, (req, res) => {
    const productId = positiveId(req.body?.productId);
    const quantity = req.body?.quantity === undefined ? 1 : integer(req.body.quantity, 1, Settings.MaxQuantity);
    if (productId === null) return res.status(400).json({ error: 'Identificador de produto inválido.' });
    if (quantity === null) return res.status(400).json({ error: `A quantidade deve ser um inteiro entre 1 e ${Settings.MaxQuantity}.` });

    const product = db.prepare("SELECT * FROM products WHERE id = ? AND status = 'Ativo'").get(productId);
    if (!product) return res.status(404).json({ error: 'Produto indisponível.' });
    if (product.seller_id === req.user.id) return res.status(400).json({ error: 'Você não pode comprar seu próprio anúncio.' });

    const existing = db.prepare('SELECT * FROM cart_items WHERE user_id = ? AND product_id = ?').get(req.user.id, productId);
    const nextQuantity = (existing ? existing.quantity : 0) + quantity;
    if (nextQuantity > Settings.MaxQuantity) return res.status(400).json({ error: `Limite de ${Settings.MaxQuantity} unidades por item.` });
    if (nextQuantity > product.stock) return res.status(400).json({ error: `Só há ${product.stock} unidade(s) disponível(is) deste anúncio.` });

    if (existing) {
      db.prepare('UPDATE cart_items SET quantity = ?, selected = 1 WHERE user_id = ? AND product_id = ?').run(nextQuantity, req.user.id, productId);
    } else {
      db.prepare('INSERT INTO cart_items (user_id, product_id, quantity, selected) VALUES (?, ?, ?, 1)').run(req.user.id, productId, quantity);
    }

    res.json({ message: 'Item adicionado ao carrinho.' });
  });

  router.patch('/:productId', auth.authRequired, (req, res) => {
    const productId = positiveId(req.params.productId);
    if (productId === null) return res.status(400).json({ error: 'Identificador de produto inválido.' });

    const item = db.prepare('SELECT c.*, p.stock FROM cart_items c JOIN products p ON p.id = c.product_id WHERE c.user_id = ? AND c.product_id = ?').get(req.user.id, productId);
    if (!item) return res.status(404).json({ error: 'Item não está no carrinho.' });

    const quantity = req.body?.quantity === undefined ? null : integer(req.body.quantity, 1, Settings.MaxQuantity);
    if (req.body?.quantity !== undefined && quantity === null) return res.status(400).json({ error: `A quantidade deve ser um inteiro entre 1 e ${Settings.MaxQuantity}.` });
    if (quantity !== null && quantity > item.stock) return res.status(400).json({ error: `Só há ${item.stock} unidade(s) disponível(is).` });
    if (req.body?.selected !== undefined && booleanValue(req.body.selected) === null) return res.status(400).json({ error: 'A seleção do item é inválida.' });

    if (req.body?.selected !== undefined) {
      db.prepare('UPDATE cart_items SET selected = ? WHERE user_id = ? AND product_id = ?').run(req.body.selected ? 1 : 0, req.user.id, productId);
    }

    if (quantity !== null) {
      db.prepare('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?').run(quantity, req.user.id, productId);
    }

    res.json({ message: 'Carrinho atualizado.' });
  });

  router.delete('/:productId', auth.authRequired, (req, res) => {
    const productId = positiveId(req.params.productId);
    if (productId === null) return res.status(400).json({ error: 'Identificador de produto inválido.' });

    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(req.user.id, productId);
    res.json({ message: 'Item removido.' });
  });

  return router;
}

module.exports = CreateCartRouter;
