// Modules

const Express = require('express');
const { optionalText } = require('../lib/validation');
const { UserPhoto } = require('../lib/serializers');

// Settings

const Settings = {
  GameCovers: {
    'Minecraft': 'img/minecraft.jpg',
    'Roblox': 'img/roblox.jpg',
    'Valorant': 'img/valorant.png',
    'League of Legends': 'img/Lol.jpg',
    'Counter-Strike': 'img/cs.jpg',
  },
  SuggestProducts: 5,
  SuggestSellers: 3,
};

const ActiveFilter = "p.status = 'Ativo' AND p.stock > 0";

function CreateCatalogRouter({ db }) {
  const router = Express.Router();

  router.get('/', (req, res) => {
    const game = req.query.game === undefined ? '' : optionalText(req.query.game, 80);
    if (game === null) return res.status(400).json({ error: 'Jogo inválido.' });

    const games = db.prepare(
      `SELECT p.game AS name, COUNT(*) AS count, MIN(p.price) AS minPrice, SUM(p.sales_count) AS sales,
       (SELECT image FROM products x WHERE x.game = p.game AND x.status = 'Ativo' ORDER BY x.featured DESC, x.sales_count DESC LIMIT 1) AS image
       FROM products p WHERE ${ActiveFilter} AND p.game <> '' GROUP BY p.game ORDER BY sales DESC, count DESC`
    ).all();

    const categoryParams = game ? [game] : [];
    const categories = db.prepare(
      `SELECT p.category AS name, COUNT(*) AS count, MIN(p.price) AS minPrice
       FROM products p WHERE ${ActiveFilter} ${game ? 'AND p.game = ?' : ''}
       GROUP BY p.category ORDER BY count DESC`
    ).all(...categoryParams);

    const totals = db.prepare(`SELECT COUNT(*) AS total, MIN(price) AS minPrice FROM products p WHERE ${ActiveFilter}`).get();

    res.json({
      games: games.map((row) => ({
        name: row.name,
        count: row.count,
        minPrice: Number(row.minPrice),
        cover: Settings.GameCovers[row.name] || row.image,
        image: row.image,
      })),
      categories: categories.map((row) => ({ name: row.name, count: row.count, minPrice: Number(row.minPrice) })),
      total: totals.total,
      minPrice: totals.minPrice === null ? null : Number(totals.minPrice),
    });
  });

  router.get('/suggest', (req, res) => {
    const q = optionalText(req.query.q === undefined ? '' : req.query.q, 100);
    if (q === null) return res.status(400).json({ error: 'Busca inválida.' });
    if (q.length < 2) return res.json({ games: [], products: [], sellers: [] });

    const like = `%${q.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;

    const games = db.prepare(
      `SELECT p.game AS name, COUNT(*) AS count FROM products p
       WHERE ${ActiveFilter} AND p.game LIKE ? ESCAPE '\\' GROUP BY p.game ORDER BY count DESC LIMIT 4`
    ).all(like);

    const products = db.prepare(
      `SELECT p.id, p.title, p.price, p.image, p.game FROM products p
       WHERE ${ActiveFilter} AND (p.title LIKE ? ESCAPE '\\' OR p.game LIKE ? ESCAPE '\\')
       ORDER BY p.sales_count DESC LIMIT ?`
    ).all(like, like, Settings.SuggestProducts);

    const sellers = db.prepare(
      `SELECT u.id, u.display_name, u.photo, u.email, u.verified FROM users u
       WHERE u.display_name LIKE ? ESCAPE '\\' AND EXISTS (SELECT 1 FROM products p WHERE p.seller_id = u.id AND ${ActiveFilter})
       LIMIT ?`
    ).all(like, Settings.SuggestSellers);

    res.json({
      games: games.map((row) => ({ name: row.name, count: row.count, cover: Settings.GameCovers[row.name] || null })),
      products: products.map((row) => ({ id: row.id, title: row.title, price: Number(row.price), image: row.image, game: row.game })),
      sellers: sellers.map((row) => ({ id: row.id, displayName: row.display_name, photo: UserPhoto(row), verified: Boolean(row.verified) })),
    });
  });

  return router;
}

module.exports = CreateCatalogRouter;
