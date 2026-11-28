function ExpireDiscounts(db) {
  db.prepare(
    `UPDATE products SET price = original_price, original_price = NULL, discount_percent = 0,
     discount_days = 0, discount_until = NULL, updated_at = datetime('now')
     WHERE discount_until IS NOT NULL AND discount_until <= datetime('now') AND original_price IS NOT NULL`
  ).run();
}

module.exports = { ExpireDiscounts };
