// Modules

const Express = require('express');

// Settings

const Settings = {
  ListLimit: 30,
};

function CreateNotificationsRouter({ db, auth }) {
  const router = Express.Router();

  router.get('/', auth.authRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(req.user.id, Settings.ListLimit);
    const unread = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0').get(req.user.id).c;

    res.json({
      notifications: rows.map((row) => ({
        id: row.id,
        type: row.type,
        title: row.title,
        link: row.link,
        read: Boolean(row.read),
        createdAt: row.created_at,
      })),
      unread,
    });
  });

  router.post('/read', auth.authRequired, (req, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user.id);
    res.json({ unread: 0 });
  });

  return router;
}

module.exports = CreateNotificationsRouter;
