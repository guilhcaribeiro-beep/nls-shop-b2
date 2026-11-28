// Modules

const Path = require('path');
const Fs = require('fs');
const Database = require('better-sqlite3');
const Bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');
const Retention = require('./services/retention');
const { RecomputeUserReviews, RecomputeProductRating } = require('./services/reviews');

// Settings

const Settings = {
  DemoPassword: '123456',
  AdminFeeRate: 0.1,
};

// Connection

const DataDir = Path.join(__dirname, 'data');
if (!Fs.existsSync(DataDir)) Fs.mkdirSync(DataDir, { recursive: true });

const DbPath = process.env.NLS_DB_PATH || Path.join(DataDir, 'nls.sqlite');
const db = new Database(DbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Schema

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      display_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT DEFAULT '',
      birth_date TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'buyer',
      balance REAL NOT NULL DEFAULT 0,
      withdrawable REAL NOT NULL DEFAULT 0,
      photo TEXT DEFAULT 'img/perfil.png',
      verified INTEGER NOT NULL DEFAULT 0,
      positive_reviews INTEGER NOT NULL DEFAULT 0,
      negative_reviews INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      seller_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      price REAL NOT NULL,
      original_price REAL,
      category TEXT NOT NULL,
      game TEXT DEFAULT '',
      image TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Ativo',
      rating REAL NOT NULL DEFAULT 0,
      views INTEGER NOT NULL DEFAULT 0,
      favorites_count INTEGER NOT NULL DEFAULT 0,
      featured INTEGER NOT NULL DEFAULT 0,
      discount_percent INTEGER DEFAULT 0,
      discount_days INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (seller_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, product_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      selected INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, product_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      buyer_id INTEGER NOT NULL,
      subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      fee REAL NOT NULL DEFAULT 0,
      installment_fee REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      payment_method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Aprovada',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (buyer_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER,
      title TEXT NOT NULL,
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      seller_id INTEGER,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Aprovada',
      order_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (order_id) REFERENCES orders(id)
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      buyer_id INTEGER NOT NULL REFERENCES users(id),
      seller_id INTEGER NOT NULL REFERENCES users(id),
      UNIQUE(order_id, seller_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id),
      sender_id INTEGER NOT NULL REFERENCES users(id),
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS messages_conversation ON messages(conversation_id, id);

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reviewer_id INTEGER NOT NULL,
      target_user_id INTEGER NOT NULL,
      product_id INTEGER,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (reviewer_id) REFERENCES users(id),
      FOREIGN KEY (target_user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      body TEXT NOT NULL,
      answer TEXT,
      answered_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS questions_product ON questions(product_id, id);

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      link TEXT DEFAULT '',
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, id);
  `);
}

// Migrations

function hasColumn(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column);
}

function addColumn(table, column, definition) {
  if (hasColumn(table, column)) return false;

  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  return true;
}

function migrate() {
  addColumn('products', 'stock', 'INTEGER NOT NULL DEFAULT 1');
  addColumn('products', 'delivery_type', "TEXT NOT NULL DEFAULT 'manual'");
  addColumn('products', 'delivery_content', "TEXT DEFAULT ''");
  addColumn('products', 'sales_count', 'INTEGER NOT NULL DEFAULT 0');
  addColumn('products', 'discount_until', 'TEXT');
  addColumn('products', 'synopsis', "TEXT NOT NULL DEFAULT ''");
  addColumn('products', 'item_type', "TEXT NOT NULL DEFAULT ''");
  addColumn('products', 'rarity', "TEXT NOT NULL DEFAULT ''");
  addColumn('products', 'market_price', 'REAL');
  db.exec("UPDATE products SET synopsis = substr(description, 1, 160) WHERE synopsis = ''");

  addColumn('order_items', 'category', "TEXT DEFAULT 'Item'");
  const addedStatus = addColumn('order_items', 'status', "TEXT NOT NULL DEFAULT 'Aguardando entrega'");
  addColumn('order_items', 'deliver_by', 'TEXT');
  addColumn('order_items', 'delivered_at', 'TEXT');
  addColumn('order_items', 'release_at', 'TEXT');
  addColumn('order_items', 'confirmed_at', 'TEXT');
  addColumn('order_items', 'dispute_reason', 'TEXT');
  addColumn('order_items', 'dispute_opened_at', 'TEXT');
  addColumn('order_items', 'dispute_resolution', 'TEXT');
  if (addedStatus) db.exec("UPDATE order_items SET status = 'Concluída'");

  addColumn('transactions', 'order_item_id', 'INTEGER');
  addColumn('reviews', 'order_item_id', 'INTEGER');

  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS reviews_order_item ON reviews(order_item_id) WHERE order_item_id IS NOT NULL');
  db.exec('CREATE INDEX IF NOT EXISTS order_items_status ON order_items(status, release_at)');
}

// Seed Data

const SeedUsers = [
  {
    key: 'luis',
    name: 'Luis Gustavo Brandão',
    display_name: 'LuisGuga',
    email: 'admin@email.com',
    role: 'seller',
    balance: 120,
    withdrawable: 120,
    photo: 'img/vendedor.jpg',
    verified: 1,
    joined: 420,
  },
  {
    key: 'comprador',
    name: 'Comprador Demo',
    display_name: 'CompradorNLS',
    email: 'comprador@email.com',
    role: 'buyer',
    balance: 250,
    withdrawable: 0,
    photo: 'img/compradorr.jpg',
    verified: 1,
    joined: 200,
  },
  {
    key: 'admin',
    name: 'Admin NLS',
    display_name: 'AdminNLS',
    email: 'admin@nls.com',
    role: 'admin',
    balance: 0,
    withdrawable: 0,
    photo: 'img/adm.png',
    verified: 1,
    joined: 500,
  },
  {
    key: 'choko',
    name: 'Choko Santos',
    display_name: 'ChokoStore',
    email: 'choko@email.com',
    role: 'seller',
    balance: 80,
    withdrawable: 80,
    photo: 'img/perfil1.jpg',
    verified: 1,
    joined: 610,
  },
  {
    key: 'caiu',
    name: 'Caio Lima',
    display_name: 'CaiuGames',
    email: 'caiu@email.com',
    role: 'seller',
    balance: 45,
    withdrawable: 45,
    photo: 'img/perfil2.jpg',
    verified: 0,
    joined: 150,
  },
  {
    key: 'guizin',
    name: 'Guilherme Rocha',
    display_name: 'GuizinShop',
    email: 'guizin@email.com',
    role: 'seller',
    balance: 60,
    withdrawable: 60,
    photo: 'img/perfil4.jpg',
    verified: 1,
    joined: 330,
  },
  {
    key: 'davi',
    name: 'Davi Martins',
    display_name: 'DaviBoost',
    email: 'davi@email.com',
    role: 'seller',
    balance: 95,
    withdrawable: 95,
    photo: 'img/perfil5.jpg',
    verified: 1,
    joined: 280,
  },
  {
    key: 'joao',
    name: 'João Pedro Alves',
    display_name: 'JoaoKeys',
    email: 'joao@email.com',
    role: 'seller',
    balance: 30,
    withdrawable: 30,
    photo: 'img/perfil6.jpg',
    verified: 0,
    joined: 90,
  },
  {
    key: 'lucas',
    name: 'Lucas Ribeiro',
    display_name: 'Lucas_R',
    email: 'lucas@email.com',
    role: 'buyer',
    balance: 60,
    withdrawable: 0,
    photo: 'img/perfil.png',
    verified: 0,
    joined: 120,
  },
  {
    key: 'mari',
    name: 'Mariana Souza',
    display_name: 'MariGamer',
    email: 'mari@email.com',
    role: 'buyer',
    balance: 40,
    withdrawable: 0,
    photo: 'img/perfil.png',
    verified: 1,
    joined: 260,
  },
  {
    key: 'pedro',
    name: 'Pedro Henrique',
    display_name: 'PedroHS',
    email: 'pedro@email.com',
    role: 'buyer',
    balance: 20,
    withdrawable: 0,
    photo: 'img/perfil.png',
    verified: 0,
    joined: 75,
  },
];

const SeedClassification = {
  ak: { itemType: 'Arma', rarity: 'Épica', marketPrice: 79.9 },
  brawlskin: { itemType: 'Personagem', rarity: 'Lendária', marketPrice: 39.9 },
  lux: { itemType: 'Personagem', rarity: 'Lendária', marketPrice: 54.9 },
  octane: { itemType: 'Veículo', rarity: 'Épica', marketPrice: 59.9 },
  robux800: { marketPrice: 39.9 },
  robux1700: { marketPrice: 79.9 },
  minecoins: { marketPrice: 41.9 },
  vp: { marketPrice: 49.9 },
  rp: { marketPrice: 32.9 },
  gemas: { marketPrice: 29.9 },
  mammoth: { marketPrice: 24.9 },
};

const SeedProducts = [
  {
    key: 'mine',
    seller: 'luis',
    title: 'Conta Minecraft Original Java + Bedrock',
    category: 'Conta',
    game: 'Minecraft',
    image: 'img/mine original.png',
    price: 69.9,
    original: 89.9,
    discountDays: 3,
    delivery: 'automatica',
    stock: 5,
    featured: 1,
    views: 890,
    sales: 37,
    description: 'Conta original com Java e Bedrock, e-mail de criação incluso e troca de nick liberada. Entrega automática assim que o pagamento é aprovado.',
  },
  {
    key: 'elovava',
    seller: 'luis',
    title: 'Elo Job Valorant - Ferro ao Platina',
    category: 'Serviço',
    game: 'Valorant',
    image: 'img/Elo vava.png',
    price: 42.5,
    delivery: 'manual',
    stock: 10,
    featured: 1,
    views: 640,
    sales: 21,
    description: 'Serviço de elo job por divisão, jogado por players Imortal. Acompanhamento pelo chat do pedido e prazo médio de 2 dias por divisão.',
  },
  {
    key: 'ak',
    seller: 'luis',
    title: 'Skin AK-47 | Vulcan (Testada em Campo)',
    category: 'Skin',
    game: 'Counter-Strike',
    image: 'img/promoção 1.png',
    price: 59.9,
    original: 74.9,
    discountDays: 5,
    delivery: 'manual',
    stock: 1,
    views: 410,
    sales: 3,
    description: 'Skin enviada por proposta de troca na Steam. Envie seu link de troca no chat do pedido logo após a compra.',
  },
  {
    key: 'clash',
    seller: 'luis',
    title: 'Conta Clash Royale Rei Nível 14',
    category: 'Conta',
    game: 'Clash Royale',
    image: 'img/anuncio 3.png',
    price: 79.9,
    delivery: 'manual',
    stock: 1,
    views: 205,
    sales: 2,
    description: 'Conta com rei nível 14, 9 cartas evoluídas e todas as lendárias. Vinculada ao Supercell ID, que é transferido para você.',
  },
  {
    key: 'bedrock',
    seller: 'luis',
    title: 'Conta Minecraft Bedrock (pausado)',
    category: 'Conta',
    game: 'Minecraft',
    image: 'img/minecraft.jpg',
    price: 39.9,
    delivery: 'manual',
    stock: 2,
    status: 'Pausado',
    views: 40,
    sales: 0,
    description: 'Anúncio pausado para reposição de estoque.',
  },
  {
    key: 'robux800',
    seller: 'choko',
    title: '800 Robux - Entrega Automática 24h',
    category: 'Moeda',
    game: 'Roblox',
    image: 'img/robux.png',
    price: 19.9,
    original: 24.9,
    discountDays: 4,
    delivery: 'automatica',
    stock: 50,
    featured: 1,
    views: 1204,
    sales: 312,
    description: 'Código de 800 Robux entregue automaticamente no chat do pedido. Resgate em roblox.com/redeem.',
  },
  {
    key: 'robux1700',
    seller: 'choko',
    title: '1.700 Robux - Código de Resgate',
    category: 'Moeda',
    game: 'Roblox',
    image: 'img/promoção 3.png',
    price: 39.9,
    delivery: 'automatica',
    stock: 30,
    views: 760,
    sales: 158,
    description: 'Código oficial de 1.700 Robux. Entrega imediata e suporte pelo chat caso tenha dúvida no resgate.',
  },
  {
    key: 'robloxconta',
    seller: 'choko',
    title: 'Conta Roblox 2016 com Itens Limitados',
    category: 'Conta',
    game: 'Roblox',
    image: 'img/roblox.jpg',
    price: 149.9,
    delivery: 'manual',
    stock: 1,
    views: 330,
    sales: 4,
    description: 'Conta antiga de 2016 com 6 itens limitados e mais de 12 mil Robux gastos. Dados de recuperação entregues no chat.',
  },
  {
    key: 'minecoins',
    seller: 'choko',
    title: '1.720 Minecoins - Minecraft Bedrock',
    category: 'Moeda',
    game: 'Minecraft',
    image: 'img/promoção 5.png',
    price: 34.9,
    delivery: 'automatica',
    stock: 20,
    views: 290,
    sales: 64,
    description: 'Código de 1.720 Minecoins para usar no Marketplace do Minecraft Bedrock em qualquer plataforma.',
  },
  {
    key: 'vavaprata',
    seller: 'caiu',
    title: 'Conta Valorant Prata com 12 Skins',
    category: 'Conta',
    game: 'Valorant',
    image: 'img/promoção 4.png',
    price: 74.9,
    original: 99.9,
    discountDays: 2,
    delivery: 'manual',
    stock: 3,
    featured: 1,
    views: 580,
    sales: 18,
    description: 'Conta Prata 2 com 12 skins, incluindo Reaver Vandal. Full acesso, e-mail trocável e competitivo liberado.',
  },
  {
    key: 'vavasmurf',
    seller: 'caiu',
    title: 'Conta Valorant Smurf Nível 20 - Competitivo Liberado',
    category: 'Conta',
    game: 'Valorant',
    image: 'img/valorant.png',
    price: 29.9,
    delivery: 'automatica',
    stock: 15,
    views: 470,
    sales: 95,
    description: 'Conta nível 20 pronta para ranqueada, sem rank definido. Entrega automática com login e senha.',
  },
  {
    key: 'vp',
    seller: 'caiu',
    title: '1.000 Valorant Points (VP)',
    category: 'Moeda',
    game: 'Valorant',
    image: 'img/valorant.png',
    price: 39.9,
    delivery: 'automatica',
    stock: 40,
    views: 350,
    sales: 120,
    description: 'Código de 1.000 VP para a região BR. Entrega automática no chat do pedido.',
  },
  {
    key: 'brawlskin',
    seller: 'caiu',
    title: 'Skin Brawlhalla Lendária - Código',
    category: 'Skin',
    game: 'Brawlhalla',
    image: 'img/anuncio 1.png',
    price: 29.9,
    delivery: 'automatica',
    stock: 8,
    views: 190,
    sales: 27,
    description: 'Código de skin lendária para Brawlhalla, resgatável na Steam, PlayStation, Xbox ou Switch.',
  },
  {
    key: 'elolol',
    seller: 'guizin',
    title: 'Elo Job LoL - Qualquer Fila',
    category: 'Serviço',
    game: 'League of Legends',
    image: 'img/elo Lol.png',
    price: 35.9,
    delivery: 'manual',
    stock: 10,
    featured: 1,
    views: 520,
    sales: 44,
    description: 'Elo job por vitória ou por divisão em Solo/Duo e Flex, com players Diamante+. Status atualizado no chat.',
  },
  {
    key: 'lux',
    seller: 'guizin',
    title: 'Skin Lux Elementalista (Presente)',
    category: 'Skin',
    game: 'League of Legends',
    image: 'img/promoção 2.png',
    price: 40.9,
    original: 49.9,
    discountDays: 6,
    delivery: 'manual',
    stock: 4,
    views: 300,
    sales: 11,
    description: 'Skin enviada como presente na loja do LoL. É preciso me adicionar como amigo há 24h, combinamos tudo no chat.',
  },
  {
    key: 'lolsmurf',
    seller: 'guizin',
    title: 'Conta LoL Smurf Nível 30 Unranked',
    category: 'Conta',
    game: 'League of Legends',
    image: 'img/Lol.jpg',
    price: 24.9,
    delivery: 'automatica',
    stock: 12,
    views: 260,
    sales: 73,
    description: 'Conta nível 30 pronta para ranqueada, upada à mão, com mais de 40 mil de Essência Azul.',
  },
  {
    key: 'rp',
    seller: 'guizin',
    title: '1.380 RP - League of Legends',
    category: 'Moeda',
    game: 'League of Legends',
    image: 'img/Lol.jpg',
    price: 44.9,
    delivery: 'automatica',
    stock: 25,
    views: 210,
    sales: 52,
    description: 'Cartão de 1.380 Riot Points para o servidor BR. Código entregue automaticamente.',
  },
  {
    key: 'elocs',
    seller: 'davi',
    title: 'Elo Job CS2 Premier - Até 15k',
    category: 'Serviço',
    game: 'Counter-Strike',
    image: 'img/elo job cs.png',
    price: 54.9,
    delivery: 'manual',
    stock: 10,
    featured: 1,
    views: 450,
    sales: 29,
    description: 'Subida de rating no Premier com players FPL. Pacotes de mil pontos e atualizações por print no chat.',
  },
  {
    key: 'coach',
    seller: 'davi',
    title: 'Coach Valorant 1h ao Vivo',
    category: 'Serviço',
    game: 'Valorant',
    image: 'img/Elo vava.png',
    price: 25,
    delivery: 'manual',
    stock: 20,
    views: 180,
    sales: 16,
    description: 'Aula de 1 hora por chamada no Discord, com análise de replay, mira e posicionamento. Horário combinado no chat.',
  },
  {
    key: 'csprime',
    seller: 'davi',
    title: 'Conta CS2 Prime - Pronta para Premier',
    category: 'Conta',
    game: 'Counter-Strike',
    image: 'img/cs.jpg',
    price: 39.9,
    delivery: 'automatica',
    stock: 6,
    views: 240,
    sales: 38,
    description: 'Conta Steam com status Prime ativo e CS2 pronto para o Premier. E-mail de criação incluso.',
  },
  {
    key: 'octane',
    seller: 'joao',
    title: 'Octane Titanium White - Rocket League',
    category: 'Item',
    game: 'Rocket League',
    image: 'img/anuncio 2.png',
    price: 44.9,
    delivery: 'manual',
    stock: 2,
    views: 160,
    sales: 6,
    description: 'Carro Octane Titanium White entregue por troca dentro do jogo. Combine o horário pelo chat do pedido.',
  },
  {
    key: 'rlcredits',
    seller: 'joao',
    title: '1.100 Créditos Rocket League',
    category: 'Moeda',
    game: 'Rocket League',
    image: 'img/anuncio 2.png',
    price: 32.9,
    delivery: 'automatica',
    stock: 15,
    views: 120,
    sales: 22,
    description: 'Código de 1.100 créditos para Rocket League (Epic Games). Entrega automática.',
  },
  {
    key: 'minejava',
    seller: 'joao',
    title: 'Conta Minecraft Java Full Acesso',
    category: 'Conta',
    game: 'Minecraft',
    image: 'img/minecraft.jpg',
    price: 79.9,
    delivery: 'automatica',
    stock: 4,
    views: 150,
    sales: 9,
    description: 'Conta Minecraft Java com e-mail e senha trocáveis, sem banimentos. Entrega automática.',
  },
  {
    key: 'gemas',
    seller: 'joao',
    title: '500 Gemas Clash Royale',
    category: 'Moeda',
    game: 'Clash Royale',
    image: 'img/anuncio 3.png',
    price: 24.9,
    delivery: 'automatica',
    stock: 30,
    views: 140,
    sales: 41,
    description: 'Recarga de 500 gemas pelo Supercell Store usando apenas sua tag. Entrega em minutos.',
  },
  {
    key: 'mammoth',
    seller: 'joao',
    title: '1.000 Mammoth Coins - Brawlhalla',
    category: 'Moeda',
    game: 'Brawlhalla',
    image: 'img/anuncio 1.png',
    price: 19.9,
    delivery: 'automatica',
    stock: 25,
    views: 110,
    sales: 33,
    description: 'Código de 1.000 Mammoth Coins para comprar skins, lendas e bundles no Brawlhalla.',
  },
];

const SeedReviews = [
  {
    buyer: 'lucas',
    product: 'mine',
    rating: 5,
    comment: 'Conta chegou na hora, tudo certinho.',
    daysAgo: 40,
  },
  {
    buyer: 'mari',
    product: 'elovava',
    rating: 5,
    comment: 'Subiu meu elo em 2 dias, muito atencioso.',
    daysAgo: 33,
  },
  {
    buyer: 'pedro',
    product: 'ak',
    rating: 4,
    comment: 'Demorou um pouco para aceitar a troca, mas veio certa.',
    daysAgo: 25,
  },
  {
    buyer: 'mari',
    product: 'mine',
    rating: 5,
    comment: 'Recomendo, vendedor confiável.',
    daysAgo: 12,
  },
  {
    buyer: 'pedro',
    product: 'clash',
    rating: 2,
    comment: 'Respondeu só no dia seguinte.',
    daysAgo: 60,
  },
  {
    buyer: 'lucas',
    product: 'robux800',
    rating: 5,
    comment: 'Código funcionou de primeira.',
    daysAgo: 8,
  },
  {
    buyer: 'mari',
    product: 'robux1700',
    rating: 5,
    comment: 'Entrega automática mesmo, muito rápido.',
    daysAgo: 15,
  },
  {
    buyer: 'pedro',
    product: 'minecoins',
    rating: 5,
    comment: 'Perfeito, já resgatei.',
    daysAgo: 20,
  },
  {
    buyer: 'lucas',
    product: 'vavasmurf',
    rating: 4,
    comment: 'Conta boa, competitivo liberado.',
    daysAgo: 18,
  },
  {
    buyer: 'mari',
    product: 'vavaprata',
    rating: 5,
    comment: 'Skins exatamente como no anúncio.',
    daysAgo: 9,
  },
  {
    buyer: 'pedro',
    product: 'vp',
    rating: 1,
    comment: 'Veio para a região errada, mas resolveram.',
    daysAgo: 30,
  },
  {
    buyer: 'lucas',
    product: 'elolol',
    rating: 5,
    comment: 'Mandava print de cada vitória, top.',
    daysAgo: 22,
  },
  {
    buyer: 'mari',
    product: 'lolsmurf',
    rating: 4,
    comment: 'Conta nível 30 certinha.',
    daysAgo: 14,
  },
  {
    buyer: 'lucas',
    product: 'elocs',
    rating: 5,
    comment: 'Subiu 3 mil de rating no prazo.',
    daysAgo: 11,
  },
  {
    buyer: 'pedro',
    product: 'csprime',
    rating: 5,
    comment: 'Prime ativo, entrega imediata.',
    daysAgo: 6,
  },
  {
    buyer: 'mari',
    product: 'coach',
    rating: 5,
    comment: 'Aula excelente, aprendi muito.',
    daysAgo: 4,
  },
  {
    buyer: 'lucas',
    product: 'gemas',
    rating: 4,
    comment: 'Gemas caíram em 10 minutos.',
    daysAgo: 16,
  },
  {
    buyer: 'pedro',
    product: 'octane',
    rating: 5,
    comment: 'Troca rápida e segura.',
    daysAgo: 27,
  },
];

const SeedQuestions = [
  {
    product: 'mine',
    user: 'lucas',
    body: 'A conta vem com o e-mail de recuperação?',
    answer: 'Vem sim! Você recebe o e-mail de criação e pode trocar tudo.',
    daysAgo: 10,
  },
  {
    product: 'robux800',
    user: 'mari',
    body: 'A entrega é na hora mesmo de madrugada?',
    answer: 'Sim, a entrega é automática 24h por dia.',
    daysAgo: 6,
  },
  {
    product: 'vavaprata',
    user: 'pedro',
    body: 'Dá para trocar o nick?',
    answer: 'Dá sim, a troca de Riot ID está liberada.',
    daysAgo: 3,
  },
  {
    product: 'clash',
    user: 'lucas',
    body: 'Qual o nível das torres?',
    answer: null,
    daysAgo: 1,
  },
];

// Seed Helpers

function hoursAgo(hours) {
  return Retention.SqliteDate(new Date(Date.now() - hours * 3600000));
}

function deliveryText(product) {
  const code = randomUUID().slice(0, 8).toUpperCase();

  if (product.category === 'Conta') return `Login: demo_${code.toLowerCase()}@nls.gg | Senha: Nls#${code.slice(0, 4)} - troque a senha ao entrar.`;
  if (product.category === 'Moeda') return `Código de resgate: ${code.slice(0, 4)}-${code.slice(4)}-NLS (simulado).`;

  return `Código: ${code} (simulado). Qualquer dúvida responda aqui no chat.`;
}

function createSeedOrder({ buyerId, product, quantity = 1, paymentMethod = 'pix', stage, createdHoursAgo, deliveredHoursAgo, disputeHoursAgo, disputeReason, messages = [] }) {
  const subtotal = Number((product.price * quantity).toFixed(2));
  const fee = Number((subtotal * Settings.AdminFeeRate).toFixed(2));
  const code = `NLS-${randomUUID().slice(0, 8).toUpperCase()}`;
  const createdAt = hoursAgo(createdHoursAgo);

  const orderId = db.prepare(
    `INSERT INTO orders (code, buyer_id, subtotal, discount, fee, installment_fee, total, payment_method, status, created_at)
     VALUES (?, ?, ?, 0, ?, 0, ?, ?, 'Aprovada', ?)`
  ).run(code, buyerId, subtotal, fee, subtotal, paymentMethod, createdAt).lastInsertRowid;

  const deliveredAt = deliveredHoursAgo === undefined ? null : hoursAgo(deliveredHoursAgo);
  const releaseHours = Retention.ReleaseDaysFor(product.category) * 24;
  const releaseAt = deliveredHoursAgo === undefined ? null : hoursAgo(deliveredHoursAgo - releaseHours);
  const confirmedAt = stage === 'Concluída' ? hoursAgo(Math.max(deliveredHoursAgo - 2, 0)) : null;

  const itemId = db.prepare(
    `INSERT INTO order_items (order_id, product_id, title, unit_price, quantity, seller_id, category, status,
     deliver_by, delivered_at, release_at, confirmed_at, dispute_reason, dispute_opened_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    orderId, product.id, product.title, product.price, quantity, product.seller_id, product.category, stage,
    hoursAgo(createdHoursAgo - Retention.Settings.DeliveryHours), deliveredAt, releaseAt, confirmedAt,
    disputeReason || null, disputeHoursAgo === undefined ? null : hoursAgo(disputeHoursAgo)
  ).lastInsertRowid;

  const conversationId = db.prepare('INSERT INTO conversations (order_id, buyer_id, seller_id) VALUES (?, ?, ?)')
    .run(orderId, buyerId, product.seller_id).lastInsertRowid;

  const insertMessage = db.prepare('INSERT INTO messages (conversation_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)');
  for (const message of messages) {
    insertMessage.run(conversationId, message.fromSeller ? product.seller_id : buyerId, message.body, hoursAgo(message.hoursAgo));
  }

  const saleAmount = Retention.SellerAmount(product.price, quantity, Settings.AdminFeeRate);
  const saleStatus = stage === 'Concluída' ? 'Concluída' : 'Retida';

  db.prepare(
    `INSERT INTO transactions (user_id, type, title, description, amount, status, order_id, order_item_id, created_at)
     VALUES (?, 'compra', ?, ?, ?, 'Aprovada', ?, ?, ?)`
  ).run(buyerId, `Compra de ${product.title}`, `Pedido ${code} - pagamento ${paymentMethod} aprovado.`, -subtotal, orderId, itemId, createdAt);

  db.prepare(
    `INSERT INTO transactions (user_id, type, title, description, amount, status, order_id, order_item_id, created_at)
     VALUES (?, 'venda', ?, ?, ?, ?, ?, ?, ?)`
  ).run(product.seller_id, `Venda de ${product.title}`, `Pedido ${code} - valor protegido até a confirmação do comprador.`, saleAmount, saleStatus, orderId, itemId, createdAt);

  if (stage === 'Concluída') {
    db.prepare('UPDATE users SET balance = balance + ?, withdrawable = withdrawable + ? WHERE id = ?')
      .run(saleAmount, saleAmount, product.seller_id);
  }

  return { orderId, itemId, code, conversationId };
}

// Seed

function seed() {
  if (process.env.NODE_ENV === 'production') return;
  if (db.prepare('SELECT COUNT(*) AS c FROM users').get().c > 0) return;

  const hash = Bcrypt.hashSync(Settings.DemoPassword, 10);
  const users = {};
  const products = {};

  const insertUser = db.prepare(
    `INSERT INTO users (name, display_name, email, password_hash, phone, birth_date, role, balance, withdrawable, photo, verified, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const user of SeedUsers) {
    users[user.key] = insertUser.run(
      user.name, user.display_name, user.email, hash, '18999990000', '2000-01-15',
      user.role, user.balance, user.withdrawable, user.photo, user.verified, hoursAgo(user.joined * 24)
    ).lastInsertRowid;
  }

  const insertProduct = db.prepare(
    `INSERT INTO products (seller_id, title, description, price, original_price, category, game, image, status, rating,
     views, featured, discount_percent, discount_days, discount_until, stock, delivery_type, delivery_content, sales_count, created_at,
     synopsis, item_type, rarity, market_price)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  SeedProducts.forEach((product, index) => {
    const classification = SeedClassification[product.key] || {};
    const discountPercent = product.original ? Math.round((1 - product.price / product.original) * 100) : 0;
    const discountUntil = product.original ? hoursAgo(-product.discountDays * 24) : null;
    const id = insertProduct.run(
      users[product.seller], product.title, product.description, product.price, product.original || null,
      product.category, product.game, product.image, product.status || 'Ativo', product.views, product.featured || 0,
      discountPercent, product.discountDays || 0, discountUntil, product.stock, product.delivery,
      product.delivery === 'automatica' ? deliveryText(product) : '', product.sales, hoursAgo((SeedProducts.length - index) * 30),
      product.description.split('. ')[0].replace(/\.$/, '') + '.', classification.itemType || '', classification.rarity || '',
      classification.marketPrice || null
    ).lastInsertRowid;
    products[product.key] = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  });

  for (const review of SeedReviews) {
    const product = products[review.product];
    const order = createSeedOrder({
      buyerId: users[review.buyer],
      product,
      stage: 'Concluída',
      createdHoursAgo: review.daysAgo * 24 + 30,
      deliveredHoursAgo: review.daysAgo * 24 + 26,
      messages: [
        { body: 'Oi! Acabei de comprar.', hoursAgo: review.daysAgo * 24 + 29 },
        { body: 'Olá! Já te envio por aqui.', hoursAgo: review.daysAgo * 24 + 28, fromSeller: true },
      ],
    });
    db.prepare('INSERT INTO reviews (reviewer_id, target_user_id, product_id, order_item_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(users[review.buyer], product.seller_id, product.id, order.itemId, review.rating, review.comment, hoursAgo(review.daysAgo * 24));
  }

  const buyerId = users.comprador;

  const reviewed = createSeedOrder({
    buyerId,
    product: products.mine,
    stage: 'Concluída',
    createdHoursAgo: 20 * 24,
    deliveredHoursAgo: 20 * 24 - 1,
    messages: [{ body: `Entrega automática: ${products.mine.delivery_content}`, hoursAgo: 20 * 24 - 1, fromSeller: true }],
  });
  db.prepare('INSERT INTO reviews (reviewer_id, target_user_id, product_id, order_item_id, rating, comment, created_at) VALUES (?, ?, ?, ?, 5, ?, ?)')
    .run(buyerId, products.mine.seller_id, products.mine.id, reviewed.itemId, 'Entrega automática funcionou na hora. Recomendo!', hoursAgo(19 * 24));

  createSeedOrder({
    buyerId,
    product: products.robux800,
    stage: 'Entregue',
    createdHoursAgo: 5,
    deliveredHoursAgo: 5,
    messages: [{ body: `Entrega automática: ${products.robux800.delivery_content}`, hoursAgo: 5, fromSeller: true }],
  });

  createSeedOrder({
    buyerId,
    product: products.elovava,
    stage: 'Aguardando entrega',
    createdHoursAgo: 2,
    messages: [{ body: 'Oi! Comprei o elo job, estou no Ferro 3. Quando podemos começar?', hoursAgo: 1.8 }],
  });

  createSeedOrder({
    buyerId,
    product: products.coach,
    stage: 'Aguardando entrega',
    createdHoursAgo: 60,
    messages: [{ body: 'Olá, qual horário fica bom para a aula?', hoursAgo: 59 }],
  });

  createSeedOrder({
    buyerId,
    product: products.lux,
    stage: 'Em disputa',
    createdHoursAgo: 40,
    deliveredHoursAgo: 30,
    disputeHoursAgo: 20,
    disputeReason: 'Recebi a skin Lux Cosmos, não a Elementalista que estava no anúncio.',
    messages: [
      { body: 'Presente enviado! Confere aí na sua coleção.', hoursAgo: 30, fromSeller: true },
      { body: 'Chegou a skin errada, era a Elementalista.', hoursAgo: 21 },
    ],
  });

  const insertQuestion = db.prepare('INSERT INTO questions (product_id, user_id, body, answer, answered_at, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  for (const question of SeedQuestions) {
    const askedAt = hoursAgo(question.daysAgo * 24);
    insertQuestion.run(products[question.product].id, users[question.user], question.body, question.answer, question.answer ? askedAt : null, askedAt);
  }

  db.prepare("INSERT OR IGNORE INTO cart_items (user_id, product_id, quantity, selected) VALUES (?, ?, 1, 1), (?, ?, 1, 0)")
    .run(buyerId, products.vavasmurf.id, buyerId, products.gemas.id);
  for (const key of ['robux1700', 'elocs', 'vavaprata', 'octane']) {
    db.prepare('INSERT INTO favorites (user_id, product_id) VALUES (?, ?)').run(buyerId, products[key].id);
    db.prepare('UPDATE products SET favorites_count = favorites_count + 1 WHERE id = ?').run(products[key].id);
  }

  db.prepare(
    `INSERT INTO transactions (user_id, type, title, description, amount, status, created_at)
     VALUES (?, 'recarga', 'Recarga de saldo via Pix', 'Saldo adicionado à conta (pagamento simulado).', 250, 'Creditada', ?)`
  ).run(buyerId, hoursAgo(26 * 24));
  db.prepare(
    `INSERT INTO transactions (user_id, type, title, description, amount, status, created_at)
     VALUES (?, 'saque', 'Saque via Pix', 'Transferência para a conta cadastrada (simulada).', -50, 'Concluído', ?)`
  ).run(users.luis, hoursAgo(9 * 24));

  const insertNotification = db.prepare('INSERT INTO notifications (user_id, type, title, link, created_at) VALUES (?, ?, ?, ?, ?)');
  insertNotification.run(users.luis, 'venda', 'Nova venda: Elo Job Valorant - Ferro ao Platina. Entregue em até 48h.', 'pedidos.html?tab=vendas', hoursAgo(2));
  insertNotification.run(users.luis, 'pergunta', 'Nova pergunta em "Conta Clash Royale Rei Nível 14".', `produto.html?id=${products.clash.id}#perguntas`, hoursAgo(24));
  insertNotification.run(buyerId, 'pedido', '"800 Robux - Entrega Automática 24h" foi entregue. Confira e confirme o recebimento.', 'pedidos.html', hoursAgo(5));
  insertNotification.run(users.admin, 'disputa', 'Nova disputa aberta: Skin Lux Elementalista (Presente).', 'admin.html', hoursAgo(20));

  db.exec('UPDATE users SET balance = ROUND(balance, 2), withdrawable = ROUND(withdrawable, 2)');

  for (const id of Object.values(users)) RecomputeUserReviews(db, id);
  for (const product of Object.values(products)) RecomputeProductRating(db, product.id);
}

// Core

initSchema();
migrate();
db.transaction(seed)();

module.exports = db;
