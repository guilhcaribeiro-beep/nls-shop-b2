const Settings = {
  PositiveFromRating: 3,
};

function RecomputeUserReviews(db, userId) {
  const counts = db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN rating >= ? THEN 1 ELSE 0 END), 0) AS positive,
     COALESCE(SUM(CASE WHEN rating < ? THEN 1 ELSE 0 END), 0) AS negative
     FROM reviews WHERE target_user_id = ?`
  ).get(Settings.PositiveFromRating, Settings.PositiveFromRating, userId);

  db.prepare('UPDATE users SET positive_reviews = ?, negative_reviews = ? WHERE id = ?')
    .run(counts.positive, counts.negative, userId);
}

function RecomputeProductRating(db, productId) {
  if (!productId) return;

  const row = db.prepare('SELECT AVG(rating) AS average, COUNT(*) AS total FROM reviews WHERE product_id = ?').get(productId);
  const rating = row.total ? Number(row.average.toFixed(1)) : 0;

  db.prepare('UPDATE products SET rating = ? WHERE id = ?').run(rating, productId);
}

module.exports = { Settings, RecomputeUserReviews, RecomputeProductRating };
