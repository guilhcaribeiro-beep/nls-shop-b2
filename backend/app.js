// Modules

const Path = require('path');
const Express = require('express');
const Cors = require('cors');
const Config = require('./config');
const db = require('./db');
const { PublicUser, MapProduct } = require('./lib/serializers');
const createAuth = require('./middleware/auth');
const { createLoginRateLimit, securityHeaders, corsOrigin } = require('./middleware/security');
const { apiNotFound, errorHandler } = require('./middleware/errors');
const CreateAuthRouter = require('./routes/auth');
const CreateProfileRouter = require('./routes/profile');
const CreateWalletRouter = require('./routes/wallet');
const CreateProductsRouter = require('./routes/products');
const CreateFavoritesRouter = require('./routes/favorites');
const CreateCartRouter = require('./routes/cart');
const CreateCheckoutRouter = require('./routes/checkout');
const CreateTransactionsRouter = require('./routes/transactions');
const CreateConversationsRouter = require('./routes/conversations');
const CreateReviewsRouter = require('./routes/reviews');
const CreateAdminRouter = require('./routes/admin');
const CreateCatalogRouter = require('./routes/catalog');
const CreateUsersRouter = require('./routes/users');
const CreateQuestionsRouter = require('./routes/questions');
const CreateNotificationsRouter = require('./routes/notifications');
const CreateOrdersRouter = require('./routes/orders');

// Core

function createApp() {
  const app = Express();
  const auth = createAuth({ db, jwtSecret: Config.jwtSecret });
  const loginRateLimit = createLoginRateLimit();
  const dependencies = {
    db,
    auth,
    mapProduct: MapProduct,
    publicUser: PublicUser,
    maxMoney: Config.maxMoney,
    maxImageLength: Config.maxImageLength,
    adminFeeRate: Config.adminFeeRate,
  };

  require('./middleware/metrics')(app);
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(Cors({
    origin: corsOrigin(Config.corsOrigins),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  }));
  app.use(Express.json({ limit: '8mb', strict: true }));
  app.use(Express.urlencoded({ extended: false, limit: '64kb', parameterLimit: 50 }));

  app.use('/api/auth', CreateAuthRouter({ ...dependencies, loginRateLimit }));
  app.use('/api/profile', CreateProfileRouter(dependencies));
  app.use('/api/wallet', CreateWalletRouter(dependencies));
  app.use('/api/products', CreateProductsRouter(dependencies));
  app.use('/api/my/products', CreateProductsRouter.createMyProductsRouter(dependencies));
  app.use('/api/favorites', CreateFavoritesRouter(dependencies));
  app.use('/api/cart', CreateCartRouter(dependencies));
  app.use('/api/checkout', CreateCheckoutRouter(dependencies));
  app.use('/api/transactions', CreateTransactionsRouter(dependencies));
  app.use('/api/conversations', CreateConversationsRouter(dependencies));
  app.use('/api/orders', CreateOrdersRouter(dependencies));
  app.use('/api/catalog', CreateCatalogRouter(dependencies));
  app.use('/api/users', CreateUsersRouter(dependencies));
  app.use('/api/notifications', CreateNotificationsRouter(dependencies));
  app.use('/api', CreateQuestionsRouter(dependencies));
  app.use('/api', CreateReviewsRouter(dependencies));
  app.use('/api/admin', CreateAdminRouter(dependencies));
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'NLS Shop API', time: new Date().toISOString() });
  });

  app.use((req, res, next) => {
    let requestPath = req.path;
    try {
      requestPath = Path.posix.normalize(decodeURIComponent(requestPath));
    } catch {
      return res.status(400).send('Requisição inválida.');
    }
    if (requestPath === '/meu-mundo-main' || requestPath.startsWith('/meu-mundo-main/')) {
      return res.status(404).send('Página não encontrada.');
    }
    next();
  });
  app.use(Express.static(Config.frontendDir, { fallthrough: true, redirect: false }));
  app.use((req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return apiNotFound(req, res, next);
    res.sendFile(Path.join(Config.frontendDir, 'index.html'), (error) => {
      if (error) next(error);
    });
  });
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
