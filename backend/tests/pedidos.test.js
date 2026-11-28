// Modules

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NLS_DB_PATH = ':memory:';

const App = require('../server');
const db = require('../db');

// State

let Server;
let Base;
let Buyer;
let Seller;
let Admin;
let Stranger;

// Helpers

async function request(path, token, body, method = body === undefined ? 'GET' : 'POST') {
  const response = await fetch(Base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  return { status: response.status, data: await response.json() };
}

async function login(email) {
  return (await request('/api/auth/login', null, { email, password: '123456' })).data.token;
}

async function createProduct(values = {}) {
  const response = await request('/api/products', Seller, {
    title: 'Produto de teste',
    synopsis: 'Sinopse de teste',
    description: 'Descrição de teste',
    price: 50,
    category: 'Conta',
    game: 'Teste Game',
    stock: 2,
    ...values,
  });
  assert.equal(response.status, 201);

  return response.data.product;
}

async function buyNow(productId, quantity = 1, token = Buyer) {
  return request('/api/checkout', token, { paymentMethod: 'pix', items: [{ productId, quantity }] });
}

function orderItem(orderId) {
  return db.prepare('SELECT * FROM order_items WHERE order_id = ?').get(orderId);
}

function wallet(email) {
  return db.prepare('SELECT balance, withdrawable FROM users WHERE email = ?').get(email);
}

// Setup

before(async () => {
  Server = App.listen(0, '127.0.0.1');
  await new Promise((resolve) => Server.once('listening', resolve));
  Base = `http://127.0.0.1:${Server.address().port}`;

  Buyer = await login('comprador@email.com');
  Seller = await login('admin@email.com');
  Admin = await login('admin@nls.com');
  Stranger = (await request('/api/auth/register', null, { name: 'Outra Pessoa', email: 'outra@test.local', password: 'Ab1!xyza' })).data.token;
});

after(async () => {
  await new Promise((resolve) => Server.close(resolve));
  db.close();
});

// Search

test('busca pagina, filtra por preço e entrega e ordena por menor preço', async () => {
  const first = await request('/api/products?limit=5&page=1&sort=price_asc');
  assert.equal(first.status, 200);
  assert.equal(first.data.products.length, 5);
  assert.ok(first.data.total > 5);
  assert.equal(first.data.pages, Math.ceil(first.data.total / 5));
  assert.ok(first.data.products.every((product, index, list) => index === 0 || list[index - 1].price <= product.price));

  const filtered = await request('/api/products?minPrice=30&maxPrice=50&delivery=automatica');
  assert.ok(filtered.data.products.length > 0);
  assert.ok(filtered.data.products.every((product) => product.price >= 30 && product.price <= 50 && product.deliveryType === 'automatica'));

  assert.equal((await request('/api/products?sort=qualquer')).status, 400);
  assert.equal((await request('/api/products?q=%25')).data.total, 0);
});

test('catálogo e sugestões refletem os anúncios ativos', async () => {
  const catalog = await request('/api/catalog');
  assert.equal(catalog.status, 200);
  const roblox = catalog.data.games.find((game) => game.name === 'Roblox');
  assert.ok(roblox.count >= 3);
  assert.ok(roblox.minPrice > 0);

  const byGame = await request('/api/catalog?game=Roblox');
  assert.ok(byGame.data.categories.some((category) => category.name === 'Moeda'));

  const suggest = await request('/api/catalog/suggest?q=robux');
  assert.ok(suggest.data.products.length > 0);
  assert.equal((await request('/api/catalog/suggest?q=r')).data.products.length, 0);
});

test('anúncio pausado fica invisível para terceiros e visível para o dono', async () => {
  const paused = await createProduct({ status: 'Pausado', title: 'Anúncio pausado de teste' });
  const sellerId = paused.sellerId;

  assert.equal((await request(`/api/products/${paused.id}`)).status, 404);
  assert.equal((await request(`/api/products/${paused.id}`, Seller)).status, 200);
  assert.ok(!(await request(`/api/products?status=&sellerId=${sellerId}`)).data.products.some((product) => product.id === paused.id));
  assert.ok((await request(`/api/products?status=&sellerId=${sellerId}`, Seller)).data.products.some((product) => product.id === paused.id));
});

test('perfil público do vendedor mostra estatísticas reais', async () => {
  const sellerId = db.prepare("SELECT id FROM users WHERE email = 'admin@email.com'").get().id;
  const profile = await request(`/api/users/${sellerId}`);

  assert.equal(profile.status, 200);
  assert.equal(profile.data.user.displayName, 'LuisGuga');
  assert.ok(profile.data.user.reviewsCount > 0);
  assert.equal(profile.data.user.email, undefined);
});

// Buying

test('comprar agora baixa o estoque e recusa quantidade acima do disponível', async () => {
  const product = await createProduct({ stock: 2 });

  assert.equal((await buyNow(product.id, 3)).status, 400);
  assert.equal((await buyNow(product.id, 2)).status, 200);
  assert.equal(db.prepare('SELECT stock, sales_count FROM products WHERE id = ?').get(product.id).stock, 0);
  assert.equal((await buyNow(product.id, 1)).status, 400);
});

test('entrega automática chega no chat assim que o pagamento é aprovado', async () => {
  const product = await createProduct({ deliveryType: 'automatica', deliveryContent: 'Login: teste | Senha: 123', stock: 3 });
  const purchase = await buyNow(product.id);
  const item = orderItem(purchase.data.order.id);

  assert.equal(item.status, 'Entregue');
  assert.ok(item.release_at);

  const messages = db.prepare('SELECT m.body FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.order_id = ?').all(purchase.data.order.id);
  assert.ok(messages.some((message) => message.body.includes('Login: teste')));
  assert.equal((await request(`/api/products/${product.id}`)).data.product.deliveryContent, undefined);
  assert.equal((await request('/api/products', Seller, { title: 'x', description: 'x', price: 5, deliveryType: 'automatica' })).status, 400);
});

test('confirmar o recebimento libera o valor na hora para saque', async () => {
  const before = wallet('admin@email.com');
  const product = await createProduct({ price: 100 });
  const purchase = await buyNow(product.id);
  const item = orderItem(purchase.data.order.id);

  assert.equal((await request(`/api/orders/items/${item.id}/confirm`, Buyer, {})).status, 409);
  assert.equal((await request(`/api/orders/items/${item.id}/deliver`, Buyer, {})).status, 403);
  assert.equal((await request(`/api/orders/items/${item.id}/deliver`, Seller, { message: 'Dados enviados.' })).status, 200);
  assert.equal((await request(`/api/orders/items/${item.id}/confirm`, Seller, {})).status, 403);

  const confirmed = await request(`/api/orders/items/${item.id}/confirm`, Buyer, {});
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.item.status, 'Concluída');
  assert.equal(confirmed.data.item.canReview, true);

  const after = wallet('admin@email.com');
  assert.equal(Number(after.withdrawable - before.withdrawable).toFixed(2), '90.00');
});

test('disputa congela a liberação e o admin reembolsa o comprador', async () => {
  const buyerBefore = wallet('comprador@email.com');
  const product = await createProduct({ price: 40 });
  const purchase = await buyNow(product.id);
  const item = orderItem(purchase.data.order.id);

  await request(`/api/orders/items/${item.id}/deliver`, Seller, {});
  assert.equal((await request(`/api/orders/items/${item.id}/dispute`, Buyer, { reason: 'curto' })).status, 400);
  assert.equal((await request(`/api/orders/items/${item.id}/dispute`, Buyer, { reason: 'O item entregue não funciona.' })).status, 200);

  db.prepare("UPDATE order_items SET release_at = '2020-01-01 00:00:00' WHERE id = ?").run(item.id);
  await request('/api/transactions', Seller);
  assert.equal(orderItem(purchase.data.order.id).status, 'Em disputa');

  assert.equal((await request(`/api/admin/disputes/${item.id}/resolve`, Buyer, { decision: 'reembolsar' })).status, 403);
  const disputes = await request('/api/admin/disputes', Admin);
  assert.ok(disputes.data.disputes.some((dispute) => dispute.id === item.id));

  const resolved = await request(`/api/admin/disputes/${item.id}/resolve`, Admin, { decision: 'reembolsar', note: 'Prova enviada pelo comprador.' });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.data.item.status, 'Reembolsada');

  const buyerAfter = wallet('comprador@email.com');
  assert.equal(Number(buyerAfter.balance - buyerBefore.balance).toFixed(2), '40.00');
  assert.equal(db.prepare('SELECT stock FROM products WHERE id = ?').get(product.id).stock, 2);
  assert.equal(db.prepare("SELECT status FROM transactions WHERE order_item_id = ? AND type = 'venda'").get(item.id).status, 'Cancelada');
});

test('admin pode liberar a disputa para o vendedor', async () => {
  const product = await createProduct({ price: 30 });
  const purchase = await buyNow(product.id);
  const item = orderItem(purchase.data.order.id);

  await request(`/api/orders/items/${item.id}/deliver`, Seller, {});
  await request(`/api/orders/items/${item.id}/dispute`, Buyer, { reason: 'Não consegui entrar na conta.' });

  const resolved = await request(`/api/admin/disputes/${item.id}/resolve`, Admin, { decision: 'liberar' });
  assert.equal(resolved.data.item.status, 'Concluída');
  assert.match(resolved.data.item.disputeResolution, /Liberado ao vendedor/);
});

test('cancelamento só é liberado depois do prazo de entrega e reembolsa o saldo', async () => {
  const product = await createProduct({ price: 25 });
  const purchase = await buyNow(product.id);
  const item = orderItem(purchase.data.order.id);
  const before = wallet('comprador@email.com');

  assert.equal((await request(`/api/orders/items/${item.id}/cancel`, Buyer, {})).status, 409);
  db.prepare("UPDATE order_items SET deliver_by = '2020-01-01 00:00:00' WHERE id = ?").run(item.id);

  const order = await request(`/api/orders/${purchase.data.order.code}`, Buyer);
  assert.equal(order.data.items[0].canCancel, true);

  const cancelled = await request(`/api/orders/items/${item.id}/cancel`, Buyer, {});
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.item.status, 'Cancelada');
  assert.equal(Number(wallet('comprador@email.com').balance - before.balance).toFixed(2), '25.00');
});

test('pedido só é visível para comprador, vendedor e admin', async () => {
  const product = await createProduct();
  const purchase = await buyNow(product.id);
  const code = purchase.data.order.code;

  assert.equal((await request(`/api/orders/${code}`, Buyer)).data.order.viewerRole, 'buyer');
  assert.equal((await request(`/api/orders/${code}`, Seller)).data.order.total, null);
  assert.equal((await request(`/api/orders/${code}`, Admin)).status, 200);
  assert.equal((await request(`/api/orders/${code}`, Stranger)).status, 404);

  const sales = await request('/api/orders?role=seller', Seller);
  assert.ok(sales.data.items.some((item) => item.orderCode === code && item.canDeliver));
});

test('avaliação recalcula a nota do anúncio e do vendedor', async () => {
  const product = await createProduct();
  const purchase = await buyNow(product.id);
  const item = orderItem(purchase.data.order.id);

  await request(`/api/orders/items/${item.id}/deliver`, Seller, {});
  await request(`/api/orders/items/${item.id}/confirm`, Buyer, {});
  assert.equal((await request(`/api/orders/items/${item.id}/review`, Buyer, { rating: 6, comment: 'x' })).status, 400);
  assert.equal((await request(`/api/orders/items/${item.id}/review`, Buyer, { rating: 4, comment: 'Muito bom.' })).status, 200);

  assert.equal((await request(`/api/products/${product.id}`)).data.product.rating, 4);
  assert.ok((await request(`/api/products/${product.id}/reviews`)).data.reviews.some((review) => review.comment === 'Muito bom.'));
});

// Questions And Notifications

test('perguntas: qualquer logado pergunta e só o vendedor responde', async () => {
  const product = await createProduct();

  assert.equal((await request(`/api/products/${product.id}/questions`, null, { body: 'Tem garantia?' })).status, 401);
  assert.equal((await request(`/api/products/${product.id}/questions`, Seller, { body: 'Pergunta minha' })).status, 400);

  const asked = await request(`/api/products/${product.id}/questions`, Buyer, { body: 'Tem garantia?' });
  assert.equal(asked.status, 201);
  assert.equal((await request(`/api/questions/${asked.data.id}/answer`, Stranger, { answer: 'Sim' })).status, 403);
  assert.equal((await request(`/api/questions/${asked.data.id}/answer`, Seller, { answer: 'Sim, 7 dias.' })).status, 200);

  const list = await request(`/api/products/${product.id}/questions`);
  assert.equal(list.data.questions[0].answer, 'Sim, 7 dias.');

  const notifications = await request('/api/notifications', Buyer);
  assert.ok(notifications.data.unread > 0);
  assert.ok(notifications.data.notifications.some((notification) => notification.type === 'pergunta'));
  assert.equal((await request('/api/notifications/read', Buyer, {})).data.unread, 0);
});

// Product Details

test('anúncio exige sinopse e valida tipo, raridade e valor de mercado', async () => {
  const base = { title: 'Skin de teste', description: 'Descrição de teste', price: 30, category: 'Skin', game: 'Teste Game' };
  assert.equal((await request('/api/products', Seller, base)).status, 400);
  assert.equal((await request('/api/products', Seller, { ...base, synopsis: 'Skin rara', rarity: 'Mítica' })).status, 400);
  assert.equal((await request('/api/products', Seller, { ...base, synopsis: 'Skin rara', itemType: 'Nave' })).status, 400);
  assert.equal((await request('/api/products', Seller, { ...base, synopsis: 'Skin rara', marketPrice: -5 })).status, 400);
  assert.equal((await request('/api/products', Seller, { ...base, synopsis: 'x'.repeat(161) })).status, 400);

  const created = await request('/api/products', Seller, { ...base, synopsis: 'Skin rara', itemType: 'Arma', rarity: 'Lendária', marketPrice: 45 });
  assert.equal(created.status, 201);
  assert.equal(created.data.product.synopsis, 'Skin rara');
  assert.equal(created.data.product.itemType, 'Arma');
  assert.equal(created.data.product.rarity, 'Lendária');
  assert.equal(created.data.product.marketPrice, 45);

  const edited = await request(`/api/products/${created.data.product.id}`, Seller, { marketPrice: '', rarity: '' }, 'PUT');
  assert.equal(edited.status, 200);
  assert.equal(edited.data.product.marketPrice, null);
  assert.equal(edited.data.product.synopsis, 'Skin rara');

  const listed = await request(`/api/products/${created.data.product.id}`);
  assert.equal(listed.data.product.itemType, 'Arma');
});

// Wallet And Summary

test('cupom é validado pelo servidor e resumo do mês desconta as saídas', async () => {
  assert.equal((await request('/api/checkout/coupon', Buyer, { code: 'nls10', subtotal: 5 })).data.discount, 5);
  assert.equal((await request('/api/checkout/coupon', Buyer, { code: 'FALSO', subtotal: 50 })).status, 404);

  const summary = (await request('/api/transactions', Buyer)).data.summary;
  assert.ok(summary.monthTotal <= summary.income);
});

test('admin vê o resumo da plataforma e usuários comuns não', async () => {
  assert.equal((await request('/api/admin/overview', Buyer)).status, 403);

  const overview = await request('/api/admin/overview', Admin);
  assert.equal(overview.status, 200);
  assert.ok(overview.data.orders > 0);
  assert.ok(overview.data.revenue >= 0);
});
