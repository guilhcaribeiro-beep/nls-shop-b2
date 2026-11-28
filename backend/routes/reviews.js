// Modules

const Express = require('express');
const { positiveId } = require('../lib/validation');
const { UserPhoto } = require('../lib/serializers');

// Settings

const Settings = {
  RecentLimit: 8,
};

const ReviewSelect = `
  SELECT r.*, u.display_name AS reviewer_name, u.photo AS reviewer_photo, u.email AS reviewer_email,
  p.title AS product_title, t.display_name AS target_name
  FROM reviews r
  JOIN users u ON u.id = r.reviewer_id
  JOIN users t ON t.id = r.target_user_id
  LEFT JOIN products p ON p.id = r.product_id
`;

function serializeReview(row) {
  return {
    id: row.id,
    rating: row.rating,
    comment: row.comment,
    reviewerName: row.reviewer_name,
    reviewerPhoto: UserPhoto({ photo: row.reviewer_photo, email: row.reviewer_email }),
    targetUserId: row.target_user_id,
    targetName: row.target_name,
    productId: row.product_id,
    productTitle: row.product_title || null,
    createdAt: row.created_at,
  };
}

function CreateReviewsRouter({ db }) {
  const router = Express.Router();

  router.get('/users/:id/reviews', (req, res) => {
    const targetUserId = positiveId(req.params.id);
    if (targetUserId === null) return res.status(400).json({ error: 'Identificador de usuário inválido.' });

    const rows = db.prepare(`${ReviewSelect} WHERE r.target_user_id = ? ORDER BY r.created_at DESC, r.id DESC`).all(targetUserId);
    res.json({ reviews: rows.map(serializeReview) });
  });

  router.get('/products/:id/reviews', (req, res) => {
    const productId = positiveId(req.params.id);
    if (productId === null) return res.status(400).json({ error: 'Identificador de anúncio inválido.' });

    const rows = db.prepare(`${ReviewSelect} WHERE r.product_id = ? ORDER BY r.created_at DESC, r.id DESC`).all(productId);
    res.json({ reviews: rows.map(serializeReview) });
  });

  router.get('/reviews/recent', (_req, res) => {
    const rows = db.prepare(`${ReviewSelect} WHERE r.rating >= 4 ORDER BY r.created_at DESC, r.id DESC LIMIT ?`).all(Settings.RecentLimit);
    res.json({ reviews: rows.map(serializeReview) });
  });

  return router;
}

module.exports = CreateReviewsRouter;
