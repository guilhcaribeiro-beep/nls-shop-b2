const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const apiSource = fs.readFileSync(path.join(__dirname, '..', 'api.js'), 'utf8');

function loadNls(pathname) {
  const values = new Map();
  const context = {
    URL,
    TextEncoder,
    window: { location: { pathname } },
    localStorage: {
      getItem: (key) => values.get(key) || null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
    document: {
      body: { appendChild() {} },
      getElementById: () => null,
    },
    requestAnimationFrame: (callback) => callback(),
    setTimeout,
    clearTimeout,
    fetch,
  };
  vm.createContext(context);
  vm.runInContext(apiSource, context);
  return vm.runInContext('NLS', context);
}

test('escapeHtml protege texto usado em HTML', () => {
  const nls = loadNls('/frontend/index.html');
  assert.equal(
    nls.escapeHtml(`<img src=x onerror="alert(1)">&'`),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;&#39;'
  );
});

test('imagePath permite imagens esperadas e rejeita esquemas inseguros', () => {
  const pageNls = loadNls('/frontend/home.html');
  const menuNls = loadNls('/frontend/menu/anuncio.html');
  assert.equal(pageNls.imagePath('img/produto.png'), 'img/produto.png');
  assert.equal(menuNls.imagePath('img/produto.png'), '../img/produto.png');
  assert.equal(pageNls.imagePath('javascript:alert(1)'), 'img/icone.png');
  assert.equal(pageNls.imagePath('http://example.com/produto.png'), 'img/icone.png');
  assert.equal(menuNls.imagePath('data:text/html;base64,AAAA'), '../img/icone.png');
  assert.equal(pageNls.imagePath('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
});

test('validatePasswordPolicy aplica os requisitos de cadastro e troca', () => {
  const nls = loadNls('/frontend/index.html');
  assert.equal(nls.validatePasswordPolicy('Abcdef1!'), true);
  assert.equal(nls.validatePasswordPolicy('A1!' + 'a'.repeat(69)), true);
  assert.equal(nls.validatePasswordPolicy('A1!' + 'a'.repeat(70)), false);
  for (const password of ['Abc1!x', 'abcdefgh1!', 'Abcdefgh!', 'Abcdefgh1', 'Abcdef1 ', 'Ábcdef1!', 'A1!' + 'a'.repeat(126)]) {
    assert.equal(nls.validatePasswordPolicy(password), false);
  }
});
