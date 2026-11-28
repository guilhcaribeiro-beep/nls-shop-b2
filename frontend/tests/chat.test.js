const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function conversa(id, extra = {}) {
  return {
    id,
    orderId: id,
    orderCode: `NLS-PED${id}`,
    participant: `Pessoa ${id}`,
    type: 'purchase',
    photo: 'img/perfil.png',
    online: false,
    itemTitle: `Item ${id}`,
    itemStatus: 'Entregue',
    lastMessage: null,
    lastMessageAt: null,
    ...extra,
  };
}

function elemento(tag = 'div') {
  return {
    tag,
    value: '',
    textContent: '',
    className: '',
    hidden: false,
    disabled: false,
    children: [],
    eventos: {},
    atributos: {},
    style: {},
    scrollHeight: 100,
    scrollTop: 0,
    clientHeight: 100,
    classList: {
      classes: new Set(),
      toggle(nome, ligado) {
        if (ligado) this.classes.add(nome);
        else this.classes.delete(nome);
      },
    },
    append(...itens) { this.children.push(...itens); },
    replaceChildren(...itens) { this.children = itens; },
    setAttribute(nome, valor) { this.atributos[nome] = valor; },
    addEventListener(nome, fn) { this.eventos[nome] = fn; },
    focus() {},
  };
}

function textos(no) {
  return [no.textContent, ...no.children.flatMap(textos)].filter(Boolean);
}

function procurar(no, teste) {
  if (teste(no)) return no;
  for (const filho of no.children) {
    const achado = procurar(filho, teste);
    if (achado) return achado;
  }
  return null;
}

function preparar(busca = '?pedido=999', conversas = [conversa(1), conversa(2)]) {
  const html = fs.readFileSync(path.join(__dirname, '../chat.html'), 'utf8');
  const ids = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map((match) => [match[1], elemento()]));
  const pendentes = [];
  const avisos = [];

  const contexto = vm.createContext({
    document: { getElementById: (id) => ids[id], createElement: elemento, hidden: false },
    window: { location: { search: busca }, innerWidth: 0 },
    URLSearchParams,
    Date,
    Math,
    setInterval() {},
    NLS: {
      requireAuth: () => true,
      getUser: () => ({ id: 1 }),
      imagePath: (valor) => valor,
      parseDate: (valor) => (valor ? new Date(String(valor).replace(' ', 'T') + 'Z') : null),
      toast: (mensagem, tipo) => avisos.push({ mensagem, tipo }),
      request(url, opcoes = {}) {
        if (url === '/api/conversations') return Promise.resolve({ conversations: conversas });
        return new Promise((resolve, reject) => pendentes.push({ url, opcoes, resolve, reject }));
      },
    },
  });

  vm.runInContext(fs.readFileSync(process.env.CHAT_SOURCE || path.join(__dirname, '../chat.js'), 'utf8'), contexto);
  return { ids, pendentes, avisos };
}

const aguardar = () => new Promise((resolve) => setImmediate(resolve));
const enviar = (ids) => ids.messageForm.eventos.submit({ preventDefault() {} });

test('trocar de conversa ignora a resposta atrasada da conversa anterior', async () => {
  const { ids, pendentes } = preparar();
  await aguardar();

  ids.conversations.children[0].eventos.click();
  ids.conversations.children[1].eventos.click();
  assert.equal(pendentes.length, 2);

  pendentes[1].resolve({ messages: [{ senderId: 2, senderName: 'Novo', body: 'Pedido 2', createdAt: '2026-09-20 12:00:00' }] });
  await aguardar();
  pendentes[0].resolve({ messages: [{ senderId: 2, senderName: 'Antigo', body: 'Pedido 1', createdAt: '2026-09-20 12:00:00' }] });
  await aguardar();

  const conteudo = textos(ids.messages);
  assert.ok(conteudo.includes('Pedido 2'));
  assert.ok(!conteudo.includes('Pedido 1'));
  assert.equal(ids.chatTitle.textContent, 'Pessoa 2');
});

test('envio de outro pedido não apaga o rascunho ativo', async () => {
  const { ids, pendentes } = preparar();
  await aguardar();

  ids.conversations.children[0].eventos.click();
  pendentes[0].resolve({ messages: [] });
  await aguardar();

  ids.messageInput.value = 'Mensagem 1';
  enviar(ids);
  assert.equal(pendentes[1].opcoes.body.body, 'Mensagem 1');

  ids.conversations.children[1].eventos.click();
  ids.messageInput.value = 'Rascunho 2';
  pendentes[1].resolve({ id: 10 });
  await aguardar();

  assert.equal(ids.messageInput.value, 'Rascunho 2');
  ids.conversations.children[0].eventos.click();
  assert.equal(ids.messageInput.value, '');
});

test('envio bem-sucedido limpa a caixa e recarrega as mensagens', async () => {
  const { ids, pendentes } = preparar('?conversa=1');
  await aguardar();
  pendentes[0].resolve({ messages: [] });
  await aguardar();

  ids.messageInput.value = '  Olá, vendedor  ';
  enviar(ids);
  assert.equal(pendentes[1].url, '/api/conversations/1/messages');
  assert.equal(pendentes[1].opcoes.method, 'POST');
  assert.equal(pendentes[1].opcoes.body.body, 'Olá, vendedor');

  pendentes[1].resolve({ id: 5 });
  await aguardar();
  assert.equal(ids.messageInput.value, '');
  assert.equal(pendentes[2].url, '/api/conversations/1/messages');
  assert.equal(pendentes[2].opcoes.method, undefined);
});

test('mensagem vazia não é enviada', async () => {
  const { ids, pendentes } = preparar('?conversa=1');
  await aguardar();

  ids.messageInput.value = '   ';
  enviar(ids);
  assert.equal(pendentes.length, 1);
});

test('falha no envio preserva o texto para tentar novamente', async () => {
  const { ids, pendentes, avisos } = preparar();
  await aguardar();

  ids.conversations.children[0].eventos.click();
  pendentes[0].resolve({ messages: [] });
  await aguardar();

  ids.messageInput.value = 'Não perder';
  enviar(ids);
  assert.equal(ids.sendMessage.disabled, true);

  pendentes[1].reject(new Error('Sem conexão'));
  await aguardar();

  assert.equal(ids.messageInput.value, 'Não perder');
  assert.equal(ids.sendMessage.disabled, false);
  assert.deepEqual(avisos.at(-1), { mensagem: 'Sem conexão', tipo: 'error' });
});

test('troca de pedido mantém rascunhos separados', async () => {
  const { ids } = preparar();
  await aguardar();

  ids.conversations.children[0].eventos.click();
  ids.messageInput.value = 'Primeiro';
  ids.conversations.children[1].eventos.click();
  assert.equal(ids.messageInput.value, '');

  ids.messageInput.value = 'Segundo';
  ids.conversations.children[0].eventos.click();
  assert.equal(ids.messageInput.value, 'Primeiro');
});

test('link com ?conversa= abre a conversa e o cabeçalho do pedido', async () => {
  const { ids, pendentes } = preparar('?conversa=2', [conversa(1), conversa(2, { itemStatus: 'Em disputa', online: true })]);
  await aguardar();

  assert.equal(pendentes[0].url, '/api/conversations/2/messages');
  assert.equal(ids.chatTitle.textContent, 'Pessoa 2');
  assert.equal(ids.chatOrderLink.href, 'pedido.html?code=NLS-PED2');
  assert.equal(ids.chatItemStatus.textContent, 'Em disputa');
  assert.match(ids.chatItemStatus.className, /status-dispute/);
  assert.match(ids.chatOnline.className, /\bon\b/);
  assert.equal(ids.chatHeader.hidden, false);
});

test('link com ?pedido= abre a conversa daquele pedido', async () => {
  const { ids, pendentes } = preparar('?pedido=2');
  await aguardar();

  assert.equal(pendentes[0].url, '/api/conversations/2/messages');
  assert.equal(ids.chatTitle.textContent, 'Pessoa 2');
});

test('pedido com dois vendedores exige selecionar a conversa', async () => {
  const { ids, pendentes } = preparar('?pedido=9', [conversa(1, { orderId: 9 }), conversa(2, { orderId: 9 })]);
  await aguardar();

  assert.equal(pendentes.length, 0);
  assert.match(ids.chatStatus.textContent, /Selecione o vendedor/);
});

test('falha de leitura informa estado e mantém a conversa visível', async () => {
  const { ids, pendentes } = preparar('?pedido=1');
  await aguardar();

  pendentes[0].reject(new Error('Sem rede'));
  await aguardar();

  assert.match(ids.chatStatus.textContent, /Tentaremos novamente/);
  assert.equal(ids.messageForm.hidden, false);
});

test('mensagens de entrega, disputa e mediação ganham destaque e as minhas ficam à direita', async () => {
  const { ids, pendentes } = preparar('?conversa=1');
  await aguardar();

  pendentes[0].resolve({ messages: [
    { senderId: 2, senderName: 'Vendedor', body: 'Entrega automática: Código ABC-123', createdAt: '2026-09-20 12:00:00' },
    { senderId: 1, senderName: 'Eu', body: 'Problema aberto: não funcionou', createdAt: '2026-09-20 12:05:00' },
    { senderId: 3, senderName: 'AdminNLS', senderRole: 'admin', body: 'Mediação NLS: Reembolsado.', createdAt: '2026-09-20 13:00:00' },
  ] });
  await aguardar();

  const entrega = procurar(ids.messages, (no) => /special-delivery/.test(no.className));
  const disputa = procurar(ids.messages, (no) => /special-dispute/.test(no.className));
  const mediacao = procurar(ids.messages, (no) => /special-mediation/.test(no.className));

  assert.ok(textos(entrega).includes('Código ABC-123'));
  assert.match(disputa.className, /\bmine\b/);
  assert.ok(textos(mediacao).some((texto) => texto.startsWith('Equipe NLS')));
  assert.ok(procurar(ids.messages, (no) => no.className === 'day-divider'));
});

test('busca filtra a lista de conversas', async () => {
  const { ids } = preparar();
  await aguardar();

  ids.contactSearch.value = 'item 2';
  ids.contactSearch.eventos.input();
  assert.equal(ids.conversations.children.length, 1);
  assert.ok(textos(ids.conversations).includes('Pessoa 2'));

  ids.contactSearch.value = 'ninguém';
  ids.contactSearch.eventos.input();
  assert.match(ids.conversations.children[0].className, /list-empty/);
});

test('sem conversas mostra orientação em vez de contatos falsos', async () => {
  const { ids, pendentes } = preparar('', []);
  await aguardar();

  assert.equal(pendentes.length, 0);
  assert.equal(ids.chatEmptyTitle.textContent, 'Nenhuma conversa ainda');
  assert.equal(ids.messageForm.hidden, true);
  assert.match(ids.conversations.children[0].className, /list-empty/);
});
