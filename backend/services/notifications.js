function Notify(db, userId, type, title, link = '') {
  if (!userId) return;

  db.prepare('INSERT INTO notifications (user_id, type, title, link) VALUES (?, ?, ?, ?)')
    .run(userId, type, title, link);
}

module.exports = { Notify };
