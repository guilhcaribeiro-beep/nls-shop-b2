const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NLS_DB_PATH = ':memory:';

const app = require('../server');
const db = require('../db');

let server;
let base;
let sequence = 0;

async function request(path, token, body, method = 'POST') {
  const response = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  return { status: response.status, data: await response.json() };
}

function nextEmail() {
  sequence += 1;
  return `senha-teste-${sequence}@test.local`;
}

async function register(password) {
  return request('/api/auth/register', null, {
    name: 'Usuário de Teste',
    email: nextEmail(),
    password,
    phone: '11999999999',
    birthDate: '2000-01-01',
  });
}

async function registerWithToken(password = 'Ab1!xyza') {
  const result = await register(password);
  assert.equal(result.status, 201);
  return result.data.token;
}

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

test('login autentica uma senha armazenada e rejeita senha incorreta', async () => {
  const valid = await request('/api/auth/login', null, {
    email: 'comprador@email.com',
    password: '123456',
  });
  assert.equal(valid.status, 200);
  assert.ok(valid.data.token);

  const invalid = await request('/api/auth/login', null, {
    email: 'comprador@email.com',
    password: 'senha-incorreta',
  });
  assert.equal(invalid.status, 401);
});

test('cadastro aceita senha com os quatro requisitos', async () => {
  const result = await register('Ab1!xyza');
  assert.equal(result.status, 201);
  assert.ok(result.data.token);
});

test('cadastro rejeita senha com menos de 8 caracteres', async () => {
  const result = await register('Ab1!xyz');
  assert.equal(result.status, 400);
});

test('cadastro rejeita senha sem letra maiúscula', async () => {
  const result = await register('ab1!xyza');
  assert.equal(result.status, 400);
});

test('cadastro rejeita senha sem número', async () => {
  const result = await register('Abc!xyza');
  assert.equal(result.status, 400);
});

test('cadastro rejeita senha sem caractere especial', async () => {
  const result = await register('Ab1axyza');
  assert.equal(result.status, 400);
});

test('troca de senha aceita nova senha com os quatro requisitos', async () => {
  const token = await registerWithToken();
  const result = await request('/api/profile/password', token, {
    currentPassword: 'Ab1!xyza',
    newPassword: 'Cd2@wxyz',
  });
  assert.equal(result.status, 200);
});

test('troca de senha rejeita nova senha com menos de 8 caracteres', async () => {
  const token = await registerWithToken();
  const result = await request('/api/profile/password', token, {
    currentPassword: 'Ab1!xyza',
    newPassword: 'Cd2@wxy',
  });
  assert.equal(result.status, 400);
});

test('troca de senha rejeita nova senha sem letra maiúscula', async () => {
  const token = await registerWithToken();
  const result = await request('/api/profile/password', token, {
    currentPassword: 'Ab1!xyza',
    newPassword: 'cd2@wxyz',
  });
  assert.equal(result.status, 400);
});

test('troca de senha rejeita nova senha sem número', async () => {
  const token = await registerWithToken();
  const result = await request('/api/profile/password', token, {
    currentPassword: 'Ab1!xyza',
    newPassword: 'Cdca@wxyz',
  });
  assert.equal(result.status, 400);
});

test('troca de senha rejeita nova senha sem caractere especial', async () => {
  const token = await registerWithToken();
  const result = await request('/api/profile/password', token, {
    currentPassword: 'Ab1!xyza',
    newPassword: 'Cd2awxyz',
  });
  assert.equal(result.status, 400);
});

test('troca de senha continua exigindo a senha atual correta', async () => {
  const token = await registerWithToken();
  const result = await request('/api/profile/password', token, {
    currentPassword: 'senha-incorreta',
    newPassword: 'Cd2@wxyz',
  });
  assert.equal(result.status, 400);
});

test('troca de senha invalida o token da sessão anterior', async () => {
  const token = await registerWithToken();
  const changed = await request('/api/profile/password', token, {
    currentPassword: 'Ab1!xyza',
    newPassword: 'Cd2@wxyz',
  });
  assert.equal(changed.status, 200);
  assert.equal((await request('/api/auth/me', token, undefined, 'GET')).status, 401);
});

test('senha excedendo o limite do bcrypt é rejeitada', async () => {
  const result = await register(`${'A1!'.repeat(24)}x`);
  assert.equal(result.status, 400);
});
