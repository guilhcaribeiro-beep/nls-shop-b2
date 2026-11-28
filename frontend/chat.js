// Settings

const Settings = {
  PollMs: 5000,
  ListRefreshMs: 20000,
  MobileBreakpoint: 860,
  StickToBottomPx: 90,
  StatusClasses: {
    'Aguardando entrega': 'status-waiting',
    'Entregue': 'status-delivered',
    'Concluída': 'status-done',
    'Em disputa': 'status-dispute',
    'Reembolsada': 'status-closed',
    'Cancelada': 'status-closed',
  },
  SpecialMessages: [
    { prefix: 'Entrega automática:', kind: 'delivery', label: 'Entrega automática', icon: 'fa-bolt' },
    { prefix: 'Entrega:', kind: 'delivery', label: 'Entrega', icon: 'fa-box-open' },
    { prefix: 'Problema aberto:', kind: 'dispute', label: 'Problema aberto', icon: 'fa-flag' },
    { prefix: 'Mediação NLS:', kind: 'mediation', label: 'Mediação NLS', icon: 'fa-scale-balanced' },
  ],
};

// Elements

const ChatLayout = document.getElementById('chatLayout');
const ConversationList = document.getElementById('conversations');
const ContactSearch = document.getElementById('contactSearch');
const ChatEmpty = document.getElementById('chatEmpty');
const ChatEmptyTitle = document.getElementById('chatEmptyTitle');
const ChatEmptyText = document.getElementById('chatEmptyText');
const ChatHeader = document.getElementById('chatHeader');
const ChatBack = document.getElementById('chatBack');
const ChatAvatar = document.getElementById('chatAvatar');
const ChatTitle = document.getElementById('chatTitle');
const ChatOnline = document.getElementById('chatOnline');
const ChatSubtitle = document.getElementById('chatSubtitle');
const ChatItemStatus = document.getElementById('chatItemStatus');
const ChatOrderLink = document.getElementById('chatOrderLink');
const ChatStatus = document.getElementById('chatStatus');
const MessagesBox = document.getElementById('messages');
const MessageForm = document.getElementById('messageForm');
const MessageInput = document.getElementById('messageInput');
const SendButton = document.getElementById('sendMessage');

// State

const State = {
  me: NLS.getUser(),
  conversations: [],
  activeId: null,
  drafts: new Map(),
  loadToken: 0,
  query: '',
  rendered: false,
};

// Helpers

function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function icon(name) {
  return element('i', `fa-solid ${name}`);
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function timeLabel(value) {
  const date = NLS.parseDate(value);
  if (!date) return '';

  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (sameDay(date, new Date())) return time;

  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${time}`;
}

function shortTime(value) {
  const date = NLS.parseDate(value);
  if (!date) return '';
  if (sameDay(date, new Date())) return `${pad(date.getHours())}:${pad(date.getMinutes())}`;

  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
}

function dayLabel(date) {
  if (sameDay(date, new Date())) return 'Hoje';

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (sameDay(date, yesterday)) return 'Ontem';

  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

function specialFor(body) {
  return Settings.SpecialMessages.find((special) => body.startsWith(special.prefix)) || null;
}

function findConversation(id) {
  return State.conversations.find((conversation) => conversation.id === id) || null;
}

function isDesktop() {
  return Number(window.innerWidth) > Settings.MobileBreakpoint;
}

// Conversation List

function contactNode(conversation) {
  const button = element('button', `contact${conversation.id === State.activeId ? ' active' : ''}`);
  button.setAttribute('type', 'button');
  button.setAttribute('role', 'listitem');

  const avatar = element('span', 'contact-avatar');
  const photo = element('img');
  photo.src = NLS.imagePath(conversation.photo);
  photo.alt = '';
  avatar.append(photo, element('span', `online-dot${conversation.online ? ' on' : ''}`));

  const info = element('span', 'contact-info');
  const name = element('strong', '', conversation.participant);
  const purchase = conversation.type === 'purchase';
  name.append(element('span', `contact-type ${purchase ? 'purchase' : 'sale'}`, purchase ? 'Compra' : 'Venda'));
  info.append(
    name,
    element('small', 'contact-item', conversation.itemTitle || `Pedido ${conversation.orderCode}`),
    element('small', '', conversation.lastMessage || 'Sem mensagens ainda')
  );

  button.append(avatar, info, element('span', 'contact-time', shortTime(conversation.lastMessageAt)));
  button.addEventListener('click', () => openConversation(conversation.id));

  return button;
}

function emptyListNode() {
  const box = element('div', 'list-empty');
  const filtered = Boolean(State.query);
  box.append(
    icon(filtered ? 'fa-magnifying-glass' : 'fa-comments'),
    element('span', '', filtered ? 'Nenhuma conversa encontrada para essa busca.' : 'Você ainda não tem conversas. Elas aparecem aqui quando você compra ou vende algo.')
  );

  if (!filtered) {
    const link = element('a', 'btn btn-secondary btn-sm', 'Explorar anúncios');
    link.href = 'busca.html';
    box.append(link);
  }

  return box;
}

function renderList() {
  const query = State.query.toLowerCase();
  const visible = State.conversations.filter((conversation) => {
    if (!query) return true;
    return [conversation.participant, conversation.itemTitle, conversation.orderCode]
      .some((value) => String(value || '').toLowerCase().includes(query));
  });

  ConversationList.replaceChildren(...(visible.length ? visible.map(contactNode) : [emptyListNode()]));
}

// Header

function renderHeader(conversation) {
  const purchase = conversation.type === 'purchase';

  ChatAvatar.src = NLS.imagePath(conversation.photo);
  ChatTitle.textContent = conversation.participant;
  ChatOnline.className = `online-dot${conversation.online ? ' on' : ''}`;
  ChatOnline.setAttribute('title', conversation.online ? 'Online agora' : 'Offline');
  ChatSubtitle.textContent = `${purchase ? 'Compra' : 'Venda'} · ${conversation.itemTitle || 'Pedido'} · ${conversation.orderCode}`;
  ChatItemStatus.className = `status-badge ${Settings.StatusClasses[conversation.itemStatus] || 'status-closed'}`;
  ChatItemStatus.textContent = conversation.itemStatus || '';
  ChatOrderLink.href = `pedido.html?code=${encodeURIComponent(conversation.orderCode)}`;
}

function showEmpty(title, text) {
  ChatEmptyTitle.textContent = title;
  ChatEmptyText.textContent = text;
  ChatEmpty.hidden = false;
  ChatHeader.hidden = true;
  MessageForm.hidden = true;
  MessagesBox.replaceChildren();
}

// Messages

function messageNode(message) {
  const special = specialFor(message.body);
  const mine = Boolean(State.me) && message.senderId === State.me.id;
  const classes = ['message'];
  if (mine) classes.push('mine');
  if (special) classes.push(`special-${special.kind}`);

  const node = element('div', classes.join(' '));
  const sender = message.senderRole === 'admin' ? 'Equipe NLS' : mine ? 'Você' : message.senderName;
  const body = special ? message.body.slice(special.prefix.length).trim() : message.body;

  if (special) {
    const tag = element('span', 'message-tag');
    tag.append(icon(special.icon), element('span', '', special.label));
    node.append(tag);
  }

  node.append(element('small', 'message-meta', `${sender} · ${timeLabel(message.createdAt)}`), element('p', 'message-body', body));

  return node;
}

function renderMessages(messages) {
  const distance = MessagesBox.scrollHeight - MessagesBox.scrollTop - MessagesBox.clientHeight;
  const stick = !State.rendered || distance < Settings.StickToBottomPx;

  if (!messages.length) {
    MessagesBox.replaceChildren(element('div', 'messages-empty', 'Nenhuma mensagem ainda. Diga olá e combine a entrega por aqui.'));
    State.rendered = true;
    return;
  }

  const nodes = [];
  let lastDay = '';

  for (const message of messages) {
    const date = NLS.parseDate(message.createdAt);
    const label = date ? dayLabel(date) : '';

    if (label && label !== lastDay) {
      nodes.push(element('div', 'day-divider', label));
      lastDay = label;
    }

    nodes.push(messageNode(message));
  }

  MessagesBox.replaceChildren(...nodes);
  if (stick) MessagesBox.scrollTop = MessagesBox.scrollHeight;
  State.rendered = true;
}

async function loadMessages() {
  const id = State.activeId;
  if (id === null) return;

  const token = ++State.loadToken;

  try {
    const data = await NLS.request(`/api/conversations/${id}/messages`);
    if (token !== State.loadToken || id !== State.activeId) return;

    ChatStatus.textContent = '';
    renderMessages(data.messages);
  } catch {
    if (id !== State.activeId) return;
    ChatStatus.textContent = 'Não foi possível carregar as mensagens. Tentaremos novamente em instantes.';
  }
}

// Conversation

function openConversation(id) {
  const conversation = findConversation(id);
  if (!conversation) return;

  if (State.activeId !== null) State.drafts.set(State.activeId, MessageInput.value);

  State.activeId = id;
  State.rendered = false;
  MessageInput.value = State.drafts.get(id) || '';

  renderHeader(conversation);
  ChatEmpty.hidden = true;
  ChatHeader.hidden = false;
  MessageForm.hidden = false;
  ChatStatus.textContent = '';
  MessagesBox.replaceChildren();
  ChatLayout.classList.toggle('show-conversation', true);

  renderList();
  loadMessages();
}

async function sendMessage(event) {
  event.preventDefault();

  const body = MessageInput.value.trim();
  const id = State.activeId;
  if (!body || id === null) return;

  SendButton.disabled = true;

  try {
    await NLS.request(`/api/conversations/${id}/messages`, { method: 'POST', body: { body } });

    if (State.activeId === id) MessageInput.value = '';
    else State.drafts.delete(id);

    const conversation = findConversation(id);
    if (conversation) {
      conversation.lastMessage = body;
      conversation.lastMessageAt = new Date().toISOString();
    }

    if (State.activeId === id) loadMessages();
  } catch (error) {
    NLS.toast(error.message, 'error');
  } finally {
    SendButton.disabled = false;
  }
}

// Data

async function loadConversations() {
  const data = await NLS.request('/api/conversations');
  State.conversations = data.conversations;
  renderList();

  if (State.activeId !== null) {
    const active = findConversation(State.activeId);
    if (active) renderHeader(active);
  }
}

function openFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const conversationId = Number(params.get('conversa'));
  const orderId = Number(params.get('pedido'));

  if (conversationId) {
    if (findConversation(conversationId)) return openConversation(conversationId);
    return showEmpty('Conversa não encontrada', 'Ela pode não pertencer à sua conta. Escolha outra na lista.');
  }

  if (orderId) {
    const matches = State.conversations.filter((conversation) => conversation.orderId === orderId);
    if (matches.length === 1) return openConversation(matches[0].id);

    if (matches.length > 1) {
      showEmpty('Pedido com mais de um vendedor', 'Cada vendedor tem a sua conversa.');
      ChatStatus.textContent = 'Selecione o vendedor deste pedido na lista ao lado.';
      return;
    }

    return showEmpty('Conversa não encontrada', 'Esse pedido não tem conversa com a sua conta.');
  }

  if (!State.conversations.length) return showEmpty('Nenhuma conversa ainda', 'Quando você comprar ou vender algo, o chat do pedido aparece aqui.');
  if (isDesktop()) openConversation(State.conversations[0].id);
}

// Core

async function init() {
  if (!NLS.requireAuth()) return;

  MessageForm.addEventListener('submit', sendMessage);

  MessageInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    sendMessage(event);
  });

  MessageInput.addEventListener('input', () => {
    MessageInput.style.height = 'auto';
    MessageInput.style.height = `${Math.min(MessageInput.scrollHeight, 140)}px`;
  });

  ContactSearch.addEventListener('input', () => {
    State.query = ContactSearch.value.trim();
    renderList();
  });

  ChatBack.addEventListener('click', () => ChatLayout.classList.toggle('show-conversation', false));

  try {
    await loadConversations();
    openFromUrl();
  } catch (error) {
    showEmpty('Não foi possível carregar as conversas', error.message);
  }

  setInterval(() => {
    if (!document.hidden) loadMessages();
  }, Settings.PollMs);

  setInterval(() => {
    if (!document.hidden) loadConversations().catch(() => {});
  }, Settings.ListRefreshMs);
}

init();
