// Modules

const Express = require('express');
const { positiveId } = require('../lib/validation');
const { UserPhoto, PositivePercent } = require('../lib/serializers');
const { IsOnline } = require('../services/presence');

function CreateUsersRouter({ db }) {
  const router = Express.Router();

  router.get('/:id', (req, res) => {
    const id = positiveId(req.params.id);
    if (id === null) return res.status(400).json({ error: 'Identificador de usuário inválido.' });

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });

    const stats = db.prepare(
      `SELECT
       (SELECT COUNT(*) FROM products WHERE seller_id = ? AND status = 'Ativo' AND stock > 0) AS products,
       (SELECT COALESCE(SUM(sales_count), 0) FROM products WHERE seller_id = ?) AS sales,
       (SELECT COUNT(*) FROM order_items WHERE seller_id = ? AND status = 'Concluída') AS completed,
       (SELECT AVG(rating) FROM reviews WHERE target_user_id = ?) AS rating,
       (SELECT COUNT(*) FROM reviews WHERE target_user_id = ?) AS reviews`
    ).get(id, id, id, id, id);

    res.json({
      user: {
        id: user.id,
        displayName: user.display_name,
        photo: UserPhoto(user),
        role: user.role,
        verified: Boolean(user.verified),
        createdAt: user.created_at,
        positiveReviews: user.positive_reviews,
        negativeReviews: user.negative_reviews,
        positivePercent: PositivePercent(user.positive_reviews, user.negative_reviews),
        rating: stats.rating === null ? null : Number(stats.rating.toFixed(1)),
        reviewsCount: stats.reviews,
        productsCount: stats.products,
        salesCount: stats.sales,
        completedOrders: stats.completed,
        online: IsOnline(user.id),
      },
    });
  });

  return router;
}

module.exports = CreateUsersRouter;
