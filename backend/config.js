const path = require('path');
const { randomBytes } = require('crypto');

const environment = process.env.NODE_ENV || 'development';
const production = environment === 'production';
const configuredSecret = process.env.JWT_SECRET;

if (production && (!configuredSecret || configuredSecret.length < 32)) {
  throw new Error('JWT_SECRET deve ter pelo menos 32 caracteres em produção.');
}

const jwtSecret = configuredSecret || randomBytes(32).toString('hex');
const portValue = Number(process.env.PORT || 3847);
const port = Number.isInteger(portValue) && portValue > 0 && portValue < 65536 ? portValue : 3847;
const configuredOrigins = String(process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

module.exports = {
  environment,
  production,
  jwtSecret,
  port,
  adminFeeRate: 0.1,
  frontendDir: path.join(__dirname, '..', 'frontend'),
  corsOrigins: configuredOrigins.length
    ? configuredOrigins
    : ['http://localhost:3847', 'http://127.0.0.1:3847', 'http://localhost:5500', 'http://127.0.0.1:5500'],
  maxMoney: 1000000,
  maxImageLength: 6000000,
};
