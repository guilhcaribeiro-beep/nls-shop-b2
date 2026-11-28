// Modules

const Express = require('express');
const { positiveId, requiredText } = require('../lib/validation');
const { UserPhoto } = require('../lib/serializers');
const { TouchPresence, ClearPresence, IsOnline } = require('../services/presence');

// Settings

const Settings = {
  MessageMaxLength: 2000,
};

function CreateConversationsRouter({ db, auth }) {
  const router = Express.Router();

  function findConversation(req) {
    const id = positiveId(req.params.id);
    if (id === null) return null;

    return db.prepare('SELECT * FROM conversations WHERE id = ? AND (buyer_id = ? OR seller_id = ?)').get(id, req.user.id, req.user.id);
  }

  router.post('/presence', auth.authRequired, (req, res) => {
    if (req.body?.online === false) ClearPresence(req.user.id);
    else TouchPresence(req.user.id);

    res.json({ ok: true });
  });

  router.get('/', auth.authRequired, (req, res) => {
    const rows = db.prepare(
      `SELECT c.id, c.order_id AS orderId, o.code AS orderCode,
       CASE WHEN c.buyer_id = ? THEN 'purchase' ELSE 'sale' END AS type,
       CASE WHEN c.buyer_id = ? THEN s.id ELSE b.id END AS participantId,
       CASE WHEN c.buyer_id = ? THEN s.display_name ELSE b.display_name END AS participant,
       CASE WHEN c.buyer_id = ? THEN s.photo ELSE b.photo END AS participantPhoto,
       CASE WHEN c.buyer_id = ? THEN s.email ELSE b.email END AS participantEmail,
       (SELECT GROUP_CONCAT(i.title, ' + ') FROM order_items i WHERE i.order_id = c.order_id AND i.seller_id = c.seller_id) AS itemTitle,
       (SELECT i.status FROM order_items i WHERE i.order_id = c.order_id AND i.seller_id = c.seller_id ORDER BY i.id LIMIT 1) AS itemStatus,
       (SELECT m.body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS lastMessage,
       (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS lastMessageAt
       FROM conversations c JOIN orders o ON o.id = c.order_id
       JOIN users b ON b.id = c.buyer_id JOIN users s ON s.id = c.seller_id
       WHERE c.buyer_id = ? OR c.seller_id = ?
       ORDER BY COALESCE(lastMessageAt, o.created_at) DESC, c.id DESC`
    ).all(req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id);

    res.json({
      conversations: rows.map((row) => ({
        id: row.id,
        orderId: row.orderId,
        orderCode: row.orderCode,
        type: row.type,
        participantId: row.participantId,
        participant: row.participant,
        photo: UserPhoto({ photo: row.participantPhoto, email: row.participantEmail }),
        online: IsOnline(row.participantId),
        itemTitle: row.itemTitle,
        itemStatus: row.itemStatus,
        lastMessage: row.lastMessage,
        lastMessageAt: row.lastMessageAt,
      })),
    });
  });

  router.get('/:id/messages', auth.authRequired, (req, res) => {
    const conversation = findConversation(req);
    if (!conversation) return res.status(404).json({ error: 'Conversa não encontrada.' });

    const messages = db.prepare(
      `SELECT m.id, m.sender_id AS senderId, u.display_name AS senderName, u.role AS senderRole,
       m.body, m.created_at AS createdAt FROM messages m JOIN users u ON u.id = m.sender_id
       WHERE m.conversation_id = ? ORDER BY m.id`
    ).all(conversation.id);

    res.json({ messages });
  });

  router.post('/:id/messages', auth.authRequired, (req, res) => {
    const conversation = findConversation(req);
    if (!conversation) return res.status(404).json({ error: 'Conversa não encontrada.' });

    const body = requiredText(req.body?.body, Settings.MessageMaxLength);
    if (!body) return res.status(400).json({ error: `Escreva uma mensagem de até ${Settings.MessageMaxLength} caracteres.` });

    const result = db.prepare('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)').run(conversation.id, req.user.id, body);
    TouchPresence(req.user.id);

    res.status(201).json({ id: result.lastInsertRowid });
  });

  return router;
}

module.exports = CreateConversationsRouter;
