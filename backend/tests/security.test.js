const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLoginRateLimit } = require('../middleware/security');

function attempt(limiter, ip, email) {
  const req = { ip, body: { email } };
  const headers = {};
  let status = 200;
  let passed = false;
  const res = {
    set(name, value) {
      headers[name] = String(value);
      return this;
    },
    status(value) {
      status = value;
      return this;
    },
    json() {
      return this;
    },
  };
  limiter(req, res, () => {
    passed = true;
    req.markLoginFailure();
  });
  return { status, passed, headers };
}

test('entradas inválidas e e-mails gigantes compartilham a chave inválida', () => {
  const limiter = createLoginRateLimit({ maxFailures: 5, maxEntries: 20, maxEntriesPerIp: 20 });
  const inputs = [
    'x'.repeat(8 * 1024 * 1024),
    'sem-dominio-1',
    'sem-dominio-2',
    'sem-dominio-3',
    'sem-dominio-4',
  ];
  for (const email of inputs) assert.equal(attempt(limiter, '10.0.0.1', email).status, 200);
  const limited = attempt(limiter, '10.0.0.1', 'sem-dominio-5');
  assert.equal(limited.status, 429);
  assert.equal(limited.headers['Retry-After'], '900');
});

test('limita estados por IP e globalmente sem perder a contagem por e-mail', () => {
  const limiter = createLoginRateLimit({ maxFailures: 2, maxEntries: 3, maxEntriesPerIp: 2 });
  assert.equal(attempt(limiter, '10.0.0.1', 'a1@example.com').status, 200);
  assert.equal(attempt(limiter, '10.0.0.1', 'a2@example.com').status, 200);
  assert.equal(attempt(limiter, '10.0.0.1', 'a3@example.com').status, 200);
  assert.equal(attempt(limiter, '10.0.0.1', 'a4@example.com').status, 429);
  assert.equal(attempt(limiter, '10.0.0.2', 'b@example.com').status, 200);
  assert.equal(attempt(limiter, '10.0.0.3', 'c@example.com').status, 429);
});
