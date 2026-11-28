// Modules

const Express = require('express');
const { positiveId } = require('../lib/validation');

function CreateFavoritesRouter({ db, auth, mapProduct }) {
  const router = Express.Router();

  router.get('/', auth.authRequired, (req, res) => {
    const rows = db.prepare(
      `SELECT p.*, u.display_name AS seller_name, u.photo AS seller_photo, u.email AS seller_email, u.verified AS seller_verified,
       (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) AS reviews_count
       FROM favorites f JOIN products p ON p.id = f.product_id
       JOIN users u ON u.id = p.seller_id WHERE f.user_id = ? ORDER BY f.created_at DESC`
    ).all(req.user.id);

    res.json({ products: rows.map((row) => mapProduct(row, { favorited: true })) });
  });

  router.post('/:productId', auth.authRequired, (req, res) => {
    const productId = positiveId(req.params.productId);
    if (productId === null) return res.status(400).json({ error: 'Identificador de anúncio inválido.' });

    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    if (!product) return res.status(404).json({ error: 'Anúncio não encontrado.' });

    const toggle = db.transaction(() => {
      const exists = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND product_id = ?').get(req.user.id, productId);

      if (exists) {
        db.prepare('DELETE FROM favorites WHERE user_id = ? AND product_id = ?').run(req.user.id, productId);
        db.prepare('UPDATE products SET favorites_count = MAX(favorites_count - 1, 0) WHERE id = ?').run(productId);
        return false;
      }

      db.prepare('INSERT INTO favorites (user_id, product_id) VALUES (?, ?)').run(req.user.id, productId);
      db.prepare('UPDATE products SET favorites_count = favorites_count + 1 WHERE id = ?').run(productId);
      return true;
    });

    res.json({ favorited: toggle() });
  });

  return router;
}

module.exports = CreateFavoritesRouter;
