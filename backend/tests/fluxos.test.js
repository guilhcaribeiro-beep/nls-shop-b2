const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.NLS_DB_PATH = ':memory:';
const app = require('../server');
const db = require('../db');
let server, base, buyer, seller, stranger;
async function request(path, token, body, method = 'POST') {
  const response = await fetch(base + path, {method, headers: {'Content-Type':'application/json', ...(token ? {Authorization:`Bearer ${token}`} : {})}, ...(body === undefined ? {} : {body:JSON.stringify(body)})});
  return {status:response.status, data:await response.json()};
}
async function login(email) { return (await request('/api/auth/login', null, {email,password:'123456'})).data.token; }
async function product(price = 20) {
  const r = await request('/api/products',seller,{title:'Item de teste',synopsis:'Sinopse de teste',description:'Descrição de teste',price});
  assert.equal(r.status,201); return r.data.product.id;
}
async function cart(price = 20) {
  db.prepare('DELETE FROM cart_items').run();
  const id = await product(price);
  assert.equal((await request('/api/cart',buyer,{productId:id})).status,200);
  return id;
}
before(async () => {
  server = app.listen(0,'127.0.0.1'); await new Promise(resolve => server.once('listening',resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  buyer = await login('comprador@email.com'); seller = await login('admin@email.com');
  stranger = (await request('/api/auth/register',null,{name:'Terceiro',email:'terceiro@test.local',password:'Ab1!xyza'})).data.token;
});
after(async () => {await new Promise(resolve => server.close(resolve)); db.close();});
test('anúncios rejeitam preço negativo e texto vazio', async () => {
  for (const body of [{title:'x',description:'x',price:-1},{title:'   ',description:'x',price:10}])
    assert.equal((await request('/api/products',seller,body)).status,400);
});
test('checkout rejeita método desconhecido sem gerar pedido', async () => {
  await cart(); const before = db.prepare('SELECT COUNT(*) n FROM orders').get().n;
  assert.equal((await request('/api/checkout',buyer,{paymentMethod:'invalido'})).status,400);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM orders').get().n,before);
});
test('checkout rejeita taxa negativa', async () => {
  await cart(); assert.equal((await request('/api/checkout',buyer,{installmentFee:-100})).status,400);
});
test('cupom nunca gera total negativo nem aumenta saldo do comprador', async () => {
  await cart(5); const old = db.prepare("SELECT balance FROM users WHERE email='comprador@email.com'").get().balance;
  const r = await request('/api/checkout',buyer,{paymentMethod:'saldo',coupon:'NLS10'});
  assert.equal(r.status,200); assert.equal(r.data.order.total,0); assert.equal(r.data.user.balance,old);
});
test('produto pausado depois de entrar no carrinho não pode ser comprado', async () => {
  const id=await cart(); await request(`/api/products/${id}`,seller,{status:'Pausado'},'PUT');
  assert.equal((await request('/api/checkout',buyer,{paymentMethod:'pix'})).status,400);
});
test('quantidades fracionárias são rejeitadas', async () => {
  const id=await product(); assert.equal((await request('/api/cart',buyer,{productId:id,quantity:1.5})).status,400);
});
test('compra, chat persistente e acesso restrito aos participantes', async () => {
  await cart(); const purchase=await request('/api/checkout',buyer,{paymentMethod:'pix'});
  assert.equal(purchase.status,200); const order=purchase.data.order.id;
  const list=await request('/api/conversations',buyer,undefined,'GET'); assert.equal(list.status,200);
  const chat=list.data.conversations.find(c=>c.orderId===order); assert.ok(chat);
  assert.equal(chat.type, 'purchase');
  assert.ok(Number.isInteger(chat.participantId));
  assert.equal((await request('/api/conversations/presence', null, { online: true })).status, 401);
  await request('/api/conversations/presence', seller, { online: true });
  let presenceList = await request('/api/conversations', buyer, undefined, 'GET');
  assert.equal(presenceList.data.conversations.find(c => c.id === chat.id).online, true);
  await request('/api/conversations/presence', seller, { online: false });
  presenceList = await request('/api/conversations', buyer, undefined, 'GET');
  assert.equal(presenceList.data.conversations.find(c => c.id === chat.id).online, false);
  const sellerList = await request('/api/conversations', seller, undefined, 'GET');
  assert.equal(sellerList.data.conversations.find(c => c.id === chat.id).type, 'sale');
  assert.equal((await request(`/api/conversations/${chat.id}/messages`,buyer,{body:'Olá, como recebo o item?'})).status,201);
  assert.equal((await request(`/api/conversations/${chat.id}/messages`,seller,{body:'Vou enviar por aqui.'})).status,201);
  const messages=await request(`/api/conversations/${chat.id}/messages`,buyer,undefined,'GET');
  assert.equal(messages.data.messages.length,2);
  assert.equal((await request(`/api/conversations/${chat.id}/messages`,stranger,undefined,'GET')).status,404);
  assert.equal((await request(`/api/conversations/${chat.id}/messages`,stranger,{body:'intruso'})).status,404);
  assert.equal((await request(`/api/conversations/${chat.id}/messages`,buyer,{body:'   '})).status,400);
  assert.equal((await request(`/api/conversations/${chat.id}/messages`,null,undefined,'GET')).status,401);
});
test('saldo insuficiente mantém carrinho e não cria pedido', async () => {
  await cart(10000); const count=db.prepare('SELECT COUNT(*) n FROM orders').get().n;
  assert.equal((await request('/api/checkout',buyer,{paymentMethod:'saldo'})).status,400);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM orders').get().n,count);
  assert.equal((await request('/api/cart',buyer,undefined,'GET')).data.items.length,1);
});
test('cartão usa juros calculados pelo servidor', async () => {
  await cart(); const r=await request('/api/checkout',buyer,{paymentMethod:'cartao',installments:3});
  assert.equal(r.status,200); assert.equal(r.data.order.installmentFee,8.9); assert.equal(r.data.order.total,28.9);
});
test('cupom vazio não dá desconto e Pix não aceita juros de cartão', async () => {
  await cart(); assert.equal((await request('/api/checkout',buyer,{paymentMethod:'pix',installmentFee:4.9})).status,400);
  const r=await request('/api/checkout',buyer,{paymentMethod:'pix',coupon:''}); assert.equal(r.data.order.total,20);
});
test('edição de anúncio inválido é rejeitada sem alterar preço', async () => {
  const id=await product(); assert.equal((await request(`/api/products/${id}`,seller,{price:-2},'PUT')).status,400);
  assert.equal(db.prepare('SELECT price FROM products WHERE id=?').get(id).price,20);
});
test('favoritar e desfavoritar mantém consistência', async () => {
  const id=await product(); assert.equal((await request(`/api/favorites/${id}`,buyer,{})).data.favorited,true);
  assert.equal((await request(`/api/favorites/${id}`,buyer,{})).data.favorited,false);
});
test('comprador não compra o próprio anúncio e não edita anúncio alheio', async () => {
  const id=await product(); assert.equal((await request('/api/cart',seller,{productId:id})).status,400);
  assert.equal((await request(`/api/products/${id}`,buyer,{title:'Alterado'},'PUT')).status,403);
});
test('compra gera transações para comprador e vendedor', async () => {
  await cart(); const p=await request('/api/checkout',buyer,{paymentMethod:'pix'});
  for (const token of [buyer,seller]) {
    const r=await request('/api/transactions',token,undefined,'GET');
    assert.ok(r.data.transactions.some(t=>t.orderId===p.data.order.id));
  }
});

test('venda fica retida e só libera após entrega e prazo de liberação', async () => {
  const sellerId = db.prepare("SELECT id FROM users WHERE email = 'admin@email.com'").get().id;
  const before = db.prepare('SELECT balance, withdrawable FROM users WHERE id = ?').get(sellerId);
  await cart(20);
  const purchase = await request('/api/checkout', buyer, { paymentMethod: 'pix' });
  assert.equal(purchase.status, 200);
  const sale = db.prepare("SELECT * FROM transactions WHERE order_id = ? AND user_id = ? AND type = 'venda'").get(purchase.data.order.id, sellerId);
  assert.equal(sale.status, 'Retida');
  assert.deepEqual(db.prepare('SELECT balance, withdrawable FROM users WHERE id = ?').get(sellerId), before);

  const item = db.prepare('SELECT id FROM order_items WHERE order_id = ?').get(purchase.data.order.id);
  assert.equal((await request(`/api/orders/items/${item.id}/deliver`, seller, { message: 'Segue o item.' })).status, 200);
  db.prepare("UPDATE order_items SET release_at = '2020-01-01 00:00:00' WHERE id = ?").run(item.id);

  const released = await request('/api/transactions', seller, undefined, 'GET');
  assert.equal(released.data.transactions.find((row) => row.id === sale.id).status, 'Concluída');
  const final = db.prepare('SELECT balance, withdrawable FROM users WHERE id = ?').get(sellerId);
  assert.equal(Number(final.balance - before.balance).toFixed(2), '18.00');
  assert.equal(Number(final.withdrawable - before.withdrawable).toFixed(2), '18.00');
});

test('checkout preserva withdrawable como subconjunto do saldo', async () => {
  const buyerId = db.prepare("SELECT id FROM users WHERE email = 'comprador@email.com'").get().id;
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(buyerId);
  db.prepare('UPDATE users SET balance = 100, withdrawable = 100 WHERE id = ?').run(buyerId);
  await cart(20);
  const purchase = await request('/api/checkout', buyer, { paymentMethod: 'saldo' });
  assert.equal(purchase.status, 200);
  let wallet = db.prepare('SELECT balance, withdrawable FROM users WHERE id = ?').get(buyerId);
  assert.equal(wallet.balance, 80);
  assert.equal(wallet.withdrawable, 80);

  assert.equal((await request('/api/wallet/recharge', buyer, { amount: 100 })).status, 200);
  wallet = db.prepare('SELECT balance, withdrawable FROM users WHERE id = ?').get(buyerId);
  assert.equal(wallet.balance, 180);
  assert.equal(wallet.withdrawable, 80);
  assert.equal((await request('/api/wallet/withdraw', buyer, { amount: 80 })).status, 200);
  wallet = db.prepare('SELECT balance, withdrawable FROM users WHERE id = ?').get(buyerId);
  assert.equal(wallet.balance, 100);
  assert.equal(wallet.withdrawable, 0);
});

test('avaliação exige compra concluída e só vale uma vez', async () => {
  await cart(20);
  const purchase = await request('/api/checkout', buyer, { paymentMethod: 'pix' });
  const item = db.prepare('SELECT id FROM order_items WHERE order_id = ?').get(purchase.data.order.id);
  const review = { rating: 5, comment: 'Entrega correta.' };
  assert.equal((await request(`/api/orders/items/${item.id}/review`, buyer, review)).status, 409);
  await request(`/api/orders/items/${item.id}/deliver`, seller, {});
  assert.equal((await request(`/api/orders/items/${item.id}/review`, stranger, review)).status, 403);
  assert.equal((await request(`/api/orders/items/${item.id}/confirm`, buyer, {})).status, 200);
  assert.equal((await request(`/api/orders/items/${item.id}/review`, buyer, review)).status, 200);
  assert.equal((await request(`/api/orders/items/${item.id}/review`, buyer, review)).status, 409);
});

test('login limita tentativas e erros de API permanecem em JSON', async () => {
  const email = 'limite-login@test.local';
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await request('/api/auth/login', null, { email, password: 'errada' })).status, 401);
  }
  const limited = await request('/api/auth/login', null, { email, password: 'errada' });
  assert.equal(limited.status, 429);
  const unknown = await fetch(base + '/api/nao-existe');
  assert.equal(unknown.status, 404);
  assert.match(unknown.headers.get('content-type'), /application\/json/);
  assert.equal((await unknown.json()).error, 'Rota não encontrada.');
  assert.equal((await fetch(base + '/api/health')).headers.get('x-content-type-options'), 'nosniff');
});

test('pasta histórica do frontend não é publicada', async () => {
  const response = await fetch(base + '/meu-mundo-main/meu-mundo-main/index.html');
  assert.equal(response.status, 404);
});
