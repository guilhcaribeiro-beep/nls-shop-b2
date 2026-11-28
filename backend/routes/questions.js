// Modules

const Express = require('express');
const { positiveId, requiredText } = require('../lib/validation');
const { Notify } = require('../services/notifications');

// Settings

const Settings = {
  MaxLength: 500,
};

function serializeQuestion(row) {
  return {
    id: row.id,
    productId: row.product_id,
    body: row.body,
    answer: row.answer,
    answeredAt: row.answered_at,
    createdAt: row.created_at,
    userName: row.user_name,
    sellerName: row.seller_name,
  };
}

function CreateQuestionsRouter({ db, auth }) {
  const router = Express.Router();

  router.get('/products/:id/questions', (req, res) => {
    const productId = positiveId(req.params.id);
    if (productId === null) return res.status(400).json({ error: 'Identificador de anúncio inválido.' });

    const rows = db.prepare(
      `SELECT q.*, u.display_name AS user_name, s.display_name AS seller_name FROM questions q
       JOIN users u ON u.id = q.user_id JOIN products p ON p.id = q.product_id JOIN users s ON s.id = p.seller_id
       WHERE q.product_id = ? ORDER BY q.id DESC`
    ).all(productId);

    res.json({ questions: rows.map(serializeQuestion) });
  });

  router.post('/products/:id/questions', auth.authRequired, (req, res) => {
    const productId = positiveId(req.params.id);
    const body = requiredText(req.body?.body, Settings.MaxLength);
    if (productId === null || !body) return res.status(400).json({ error: `Escreva uma pergunta de até ${Settings.MaxLength} caracteres.` });

    const product = db.prepare("SELECT * FROM products WHERE id = ? AND status = 'Ativo'").get(productId);
    if (!product) return res.status(404).json({ error: 'Anúncio não encontrado.' });
    if (product.seller_id === req.user.id) return res.status(400).json({ error: 'Você não pode perguntar no próprio anúncio.' });

    const result = db.prepare('INSERT INTO questions (product_id, user_id, body) VALUES (?, ?, ?)').run(productId, req.user.id, body);
    Notify(db, product.seller_id, 'pergunta', `Nova pergunta em "${product.title}".`, `produto.html?id=${product.id}#perguntas`);

    res.status(201).json({ id: result.lastInsertRowid });
  });

  router.post('/questions/:id/answer', auth.authRequired, (req, res) => {
    const id = positiveId(req.params.id);
    const answer = requiredText(req.body?.answer, Settings.MaxLength);
    if (id === null || !answer) return res.status(400).json({ error: `Escreva uma resposta de até ${Settings.MaxLength} caracteres.` });

    const question = db.prepare(
      'SELECT q.*, p.seller_id, p.title FROM questions q JOIN products p ON p.id = q.product_id WHERE q.id = ?'
    ).get(id);
    if (!question) return res.status(404).json({ error: 'Pergunta não encontrada.' });
    if (question.seller_id !== req.user.id) return res.status(403).json({ error: 'Só o vendedor do anúncio pode responder.' });

    db.prepare("UPDATE questions SET answer = ?, answered_at = datetime('now') WHERE id = ?").run(answer, id);
    Notify(db, question.user_id, 'pergunta', `Sua pergunta em "${question.title}" foi respondida.`, `produto.html?id=${question.product_id}#perguntas`);

    res.json({ message: 'Resposta publicada.' });
  });

  return router;
}

module.exports = CreateQuestionsRouter;
