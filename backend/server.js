const { createApp } = require('./app');
const config = require('./config');

const app = createApp();

if (require.main === module) {
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`NLS Shop rodando em http://localhost:${config.port}`);
    console.log(`Frontend: ${config.frontendDir}`);
    if (!config.production) {
      console.log('Contas demo:');
      console.log('  admin@email.com / 123456  (vendedor LuisGuga)');
      console.log('  comprador@email.com / 123456');
      console.log('  admin@nls.com / 123456  (admin)');
    }
  });
}

module.exports = app;
