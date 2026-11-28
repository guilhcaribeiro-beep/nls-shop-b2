// Modules

const Express = require('express');
const { ExpireDiscounts } = require('../services/discounts');
const {
  optionalText,
  requiredText,
  positiveId,
  integer,
  money,
  safeImage,
} = require('../lib/validation');

// Settings

const Settings = {
  Categories: ['Conta', 'Moeda', 'Item', 'Skin', 'Serviço'],
  DeliveryTypes: ['automatica', 'manual'],
  ItemTypes: ['', 'Arma', 'Roupa', 'Acessório', 'Personagem', 'Veículo', 'Moeda do jogo', 'Outro'],
  Rarities: ['', 'Comum', 'Incomum', 'Rara', 'Épica', 'Lendária'],
  MaxSynopsis: 160,
  Sorts: ['relevance', 'featured', 'price_asc', 'price_desc', 'rating', 'best_selling', 'recent'],
  DefaultLimit: 24,
  MaxLimit: 60,
  MaxStock: 9999,
  MaxDiscountPercent: 90,
};

const ProductSelect = `
  SELECT p.*, u.display_name AS seller_name, u.photo AS seller_photo, u.email AS seller_email,
  u.verified AS seller_verified,
  (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) AS reviews_count
  FROM products p JOIN users u ON u.id = p.seller_id
`;

const SortSql = {
  price_asc: 'p.price ASC, p.id DESC',
  price_desc: 'p.price DESC, p.id DESC',
  rating: 'p.rating DESC, reviews_count DESC, p.id DESC',
  best_selling: 'p.sales_count DESC, p.id DESC',
  recent: 'p.created_at DESC, p.id DESC',
  relevance: 'p.featured DESC, p.sales_count DESC, p.views DESC, p.id DESC',
};

// Helpers

function escapeLike(text) {
  return text.replace(/[\\%_]/g, (match) => `\\${match}`);
}

function isOwner(user, product) {
  return Boolean(user) && (product.seller_id === user.id || user.role === 'admin');
}

function CreateProductsRouter({ db, auth, mapProduct, maxMoney, maxImageLength }) {
  const router = Express.Router();

  function findProduct(id) {
    return db.prepare(`${ProductSelect} WHERE p.id = ?`).get(id);
  }

  function ownerView(row) {
    return mapProduct(row, { deliveryContent: row.delivery_content || '' });
  }

  function productValues(input, current = {}) {
    const pick = (key, fallback) => (input[key] === undefined ? fallback : input[key]);

    const title = requiredText(pick('title', current.title), 200);
    const synopsis = requiredText(pick('synopsis', current.synopsis), Settings.MaxSynopsis);
    const description = requiredText(pick('description', current.description), 5000);
    const price = money(pick('price', current.price), { min: 0.01, max: maxMoney });
    const category = pick('category', current.category || 'Item');
    const game = optionalText(pick('game', current.game || ''), 80);
    const image = safeImage(pick('image', current.image || 'img/icone.png'), maxImageLength);
    const status = pick('status', current.status || 'Ativo');
    const stock = integer(pick('stock', current.stock === undefined ? 1 : current.stock), 0, Settings.MaxStock);
    const deliveryType = pick('deliveryType', current.delivery_type || 'manual');
    const deliveryContent = optionalText(pick('deliveryContent', current.delivery_content || ''), 2000);
    const itemType = pick('itemType', current.item_type || '');
    const rarity = pick('rarity', current.rarity || '');
    const rawMarketPrice = pick('marketPrice', current.market_price == null ? null : current.market_price);
    const marketPrice = rawMarketPrice === null || rawMarketPrice === '' ? null : money(rawMarketPrice, { min: 0.01, max: maxMoney });

    if (!title || !synopsis || !description || price === null || game === null || !image || stock === null || deliveryContent === null) return null;
    if (!Settings.Categories.includes(category)) return null;
    if (!['Ativo', 'Pausado'].includes(status)) return null;
    if (!Settings.DeliveryTypes.includes(deliveryType)) return null;
    if (deliveryType === 'automatica' && !deliveryContent) return null;
    if (!Settings.ItemTypes.includes(itemType) || !Settings.Rarities.includes(rarity)) return null;
    if (rawMarketPrice !== null && rawMarketPrice !== '' && marketPrice === null) return null;

    return { title, synopsis, description, price, category, game, image, status, stock, deliveryType, deliveryContent, itemType, rarity, marketPrice };
  }

  // Listing

  router.get('/', auth.authOptional, (req, res) => {
    ExpireDiscounts(db);

    const query = req.query;
    const q = query.q === undefined ? '' : optionalText(query.q, 100);
    const category = query.category === undefined ? '' : optionalText(query.category, 80);
    const game = query.game === undefined ? '' : optionalText(query.game, 80);
    const featured = query.featured === undefined ? '' : query.featured;
    const delivery = query.delivery === undefined ? '' : query.delivery;
    const sellerIdValue = query.sellerId === undefined ? '' : query.sellerId;
    const sellerId = sellerIdValue === '' ? null : positiveId(sellerIdValue);
    const status = query.status === undefined ? 'Ativo' : query.status;
    const sort = query.sort === undefined ? 'relevance' : query.sort;
    const page = query.page === undefined ? 1 : integer(query.page, 1, 10000);
    const limit = query.limit === undefined ? Settings.DefaultLimit : integer(query.limit, 1, Settings.MaxLimit);
    const minPrice = query.minPrice === undefined || query.minPrice === '' ? null : money(query.minPrice);
    const maxPrice = query.maxPrice === undefined || query.maxPrice === '' ? null : money(query.maxPrice);

    const invalid = q === null || category === null || game === null || page === null || limit === null ||
      !['', '0', '1', 'true', 'false'].includes(featured) ||
      !['', ...Settings.DeliveryTypes].includes(delivery) ||
      (sellerIdValue !== '' && sellerId === null) ||
      !['', 'Ativo', 'Pausado'].includes(status) ||
      !Settings.Sorts.includes(sort) ||
      (query.minPrice !== undefined && query.minPrice !== '' && minPrice === null) ||
      (query.maxPrice !== undefined && query.maxPrice !== '' && maxPrice === null);
    if (invalid) return res.status(400).json({ error: 'Filtros inválidos.' });

    const ownsListing = Boolean(req.user) && (req.user.role === 'admin' || (sellerId !== null && sellerId === req.user.id));
    const where = [];
    const params = [];

    if (!ownsListing) {
      where.push("p.status = 'Ativo' AND p.stock > 0");
    } else if (status) {
      where.push('p.status = ?');
      params.push(status);
    }

    if (q) {
      const like = `%${escapeLike(q)}%`;
      where.push("(p.title LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\' OR p.game LIKE ? ESCAPE '\\' OR p.category LIKE ? ESCAPE '\\' OR u.display_name LIKE ? ESCAPE '\\')");
      params.push(like, like, like, like, like);
    }

    if (category && category !== 'Todos' && category !== 'all') {
      where.push('p.category = ?');
      params.push(category);
    }

    if (game) {
      where.push('p.game = ?');
      params.push(game);
    }

    if (delivery) {
      where.push('p.delivery_type = ?');
      params.push(delivery);
    }

    if (featured === '1' || featured === 'true') where.push('p.featured = 1');

    if (sellerId !== null) {
      where.push('p.seller_id = ?');
      params.push(sellerId);
    }

    if (minPrice !== null) {
      where.push('p.price >= ?');
      params.push(minPrice);
    }

    if (maxPrice !== null) {
      where.push('p.price <= ?');
      params.push(maxPrice);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const summary = db.prepare(
      `SELECT COUNT(*) AS total, MIN(p.price) AS minPrice FROM products p JOIN users u ON u.id = p.seller_id ${whereSql}`
    ).get(...params);
    const pages = Math.max(1, Math.ceil(summary.total / limit));
    const orderSql = SortSql[sort] || SortSql.relevance;
    const rows = db.prepare(`${ProductSelect} ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`)
      .all(...params, limit, (page - 1) * limit);

    let favoriteSet = new Set();
    if (req.user) {
      const favorites = db.prepare('SELECT product_id FROM favorites WHERE user_id = ?').all(req.user.id);
      favoriteSet = new Set(favorites.map((favorite) => favorite.product_id));
    }

    res.json({
      products: rows.map((row) => mapProduct(row, { favorited: favoriteSet.has(row.id) })),
      total: summary.total,
      minPrice: summary.minPrice === null ? null : Number(summary.minPrice),
      page,
      pages,
      limit,
    });
  });

  // Detail

  router.get('/:id', auth.authOptional, (req, res) => {
    const id = positiveId(req.params.id);
    if (id === null) return res.status(400).json({ error: 'Identificador de anúncio inválido.' });

    ExpireDiscounts(db);

    const row = findProduct(id);
    if (!row) return res.status(404).json({ error: 'Anúncio não encontrado.' });
    if (row.status !== 'Ativo' && !isOwner(req.user, row)) return res.status(404).json({ error: 'Este anúncio está pausado no momento.' });

    db.prepare('UPDATE products SET views = views + 1 WHERE id = ?').run(row.id);
    row.views += 1;

    const favorited = req.user
      ? Boolean(db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND product_id = ?').get(req.user.id, row.id))
      : false;
    const extra = { favorited, isOwner: isOwner(req.user, row) };
    if (extra.isOwner) extra.deliveryContent = row.delivery_content || '';

    res.json({ product: mapProduct(row, extra) });
  });

  // Seller Actions

  router.post('/', auth.authRequired, (req, res) => {
    const body = req.body || {};
    const values = productValues({
      title: body.title,
      synopsis: body.synopsis,
      description: body.description,
      price: body.price,
      category: body.category === undefined ? 'Item' : body.category,
      game: body.game === undefined ? '' : body.game,
      image: body.image === undefined ? 'img/icone.png' : body.image,
      status: body.status === undefined ? 'Ativo' : body.status,
      stock: body.stock === undefined ? 1 : body.stock,
      deliveryType: body.deliveryType === undefined ? 'manual' : body.deliveryType,
      deliveryContent: body.deliveryContent === undefined ? '' : body.deliveryContent,
      itemType: body.itemType === undefined ? '' : body.itemType,
      rarity: body.rarity === undefined ? '' : body.rarity,
      marketPrice: body.marketPrice === undefined ? null : body.marketPrice,
    });
    if (!values) return res.status(400).json({ error: 'Preencha título, sinopse, descrição, preço, categoria e estoque válidos. Na entrega automática informe o conteúdo entregue.' });

    const result = db.prepare(
      `INSERT INTO products (seller_id, title, synopsis, description, price, category, game, image, status, rating, stock,
       delivery_type, delivery_content, item_type, rarity, market_price)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`
    ).run(
      req.user.id, values.title, values.synopsis, values.description, values.price, values.category, values.game,
      values.image, values.status, values.stock, values.deliveryType, values.deliveryContent,
      values.itemType, values.rarity, values.marketPrice
    );
    if (req.user.role === 'buyer') db.prepare("UPDATE users SET role = 'seller' WHERE id = ?").run(req.user.id);

    res.status(201).json({ product: ownerView(findProduct(result.lastInsertRowid)) });
  });

  router.put('/:id', auth.authRequired, (req, res) => {
    const id = positiveId(req.params.id);
    if (id === null) return res.status(400).json({ error: 'Identificador de anúncio inválido.' });

    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!product) return res.status(404).json({ error: 'Anúncio não encontrado.' });
    if (!isOwner(req.user, product)) return res.status(403).json({ error: 'Você não pode editar este anúncio.' });

    const values = productValues(req.body || {}, product);
    if (!values) return res.status(400).json({ error: 'Preencha título, sinopse, descrição, preço positivo e estoque válidos.' });

    const priceChanged = values.price !== Number(product.price);
    db.prepare(
      `UPDATE products SET title = ?, synopsis = ?, description = ?, price = ?, category = ?, game = ?, image = ?, status = ?,
       stock = ?, delivery_type = ?, delivery_content = ?, item_type = ?, rarity = ?, market_price = ?,
       updated_at = datetime('now') WHERE id = ?`
    ).run(
      values.title, values.synopsis, values.description, values.price, values.category, values.game, values.image, values.status,
      values.stock, values.deliveryType, values.deliveryContent, values.itemType, values.rarity, values.marketPrice, product.id
    );
    if (priceChanged && product.original_price != null) {
      db.prepare('UPDATE products SET original_price = NULL, discount_percent = 0, discount_days = 0, discount_until = NULL WHERE id = ?').run(product.id);
    }

    res.json({ product: ownerView(findProduct(product.id)) });
  });

  router.post('/:id/discount', auth.authRequired, (req, res) => {
    const id = positiveId(req.params.id);
    if (id === null) return res.status(400).json({ error: 'Identificador de anúncio inválido.' });

    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!product) return res.status(404).json({ error: 'Anúncio não encontrado.' });
    if (!isOwner(req.user, product)) return res.status(403).json({ error: 'Sem permissão.' });

    const percent = req.body?.percent === undefined ? 0 : integer(req.body.percent, 0, Settings.MaxDiscountPercent);
    const days = req.body?.days === undefined ? (percent ? 1 : 0) : integer(req.body.days, 0, 365);
    if (percent === null || days === null || (percent > 0 && days < 1)) return res.status(400).json({ error: 'Desconto inválido.' });

    const base = money(product.original_price != null ? product.original_price : product.price, { min: 0.01, max: maxMoney });
    if (base === null) return res.status(400).json({ error: 'Preço do anúncio inválido.' });

    if (percent <= 0) {
      db.prepare(
        `UPDATE products SET price = ?, original_price = NULL, discount_percent = 0, discount_days = 0,
         discount_until = NULL, updated_at = datetime('now') WHERE id = ?`
      ).run(base, product.id);
    } else {
      const newPrice = Math.max(0.01, Number((base * (1 - percent / 100)).toFixed(2)));
      db.prepare(
        `UPDATE products SET original_price = ?, price = ?, discount_percent = ?, discount_days = ?,
         discount_until = datetime('now', ?), updated_at = datetime('now') WHERE id = ?`
      ).run(base, newPrice, percent, days, `+${days} days`, product.id);
    }

    res.json({ product: ownerView(findProduct(product.id)) });
  });

  router.delete('/:id', auth.authRequired, (req, res) => {
    const id = positiveId(req.params.id);
    if (id === null) return res.status(400).json({ error: 'Identificador de anúncio inválido.' });

    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!product) return res.status(404).json({ error: 'Anúncio não encontrado.' });
    if (!isOwner(req.user, product)) return res.status(403).json({ error: 'Sem permissão.' });

    db.prepare('DELETE FROM products WHERE id = ?').run(product.id);
    res.json({ message: 'Anúncio excluído.' });
  });

  return router;
}

function CreateMyProductsRouter({ db, auth, mapProduct }) {
  const router = Express.Router();

  router.get('/', auth.authRequired, (req, res) => {
    ExpireDiscounts(db);

    const rows = db.prepare(`${ProductSelect} WHERE p.seller_id = ? ORDER BY p.updated_at DESC`).all(req.user.id);
    const pending = db.prepare(
      "SELECT product_id, COUNT(*) AS total FROM order_items WHERE seller_id = ? AND status = 'Aguardando entrega' GROUP BY product_id"
    ).all(req.user.id);
    const pendingByProduct = new Map(pending.map((row) => [row.product_id, row.total]));

    res.json({
      products: rows.map((row) => mapProduct(row, {
        deliveryContent: row.delivery_content || '',
        pendingOrders: pendingByProduct.get(row.id) || 0,
      })),
    });
  });

  return router;
}

module.exports = CreateProductsRouter;
module.exports.Settings = Settings;
module.exports.createMyProductsRouter = CreateMyProductsRouter;
