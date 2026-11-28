// Settings

const Settings = {
  Statuses: ['Aguardando entrega', 'Entregue', 'Em disputa', 'Concluída', 'Reembolsada', 'Cancelada'],
  Tabs: {
    compras: {
      role: 'buyer',
      title: 'Minhas compras',
      subtitle: 'Acompanhe a entrega, confirme o recebimento e avalie seus vendedores.',
      emptyTitle: 'Você ainda não comprou nada',
      emptyText: 'Encontre contas, moedas e skins com o pagamento protegido até a entrega.',
      emptyAction: '<a class="btn btn-primary" href="busca.html"><i class="fa-solid fa-magnifying-glass"></i> Explorar anúncios</a>',
    },
    vendas: {
      role: 'seller',
      title: 'Minhas vendas',
      subtitle: 'Entregue os pedidos no prazo e receba assim que o comprador confirmar.',
      emptyTitle: 'Nenhuma venda por enquanto',
      emptyText: 'Crie um anúncio e ele aparece para todos os compradores na hora.',
      emptyAction: '<a class="btn btn-primary" href="menu/anuncio.html?novo=1"><i class="fa-solid fa-bullhorn"></i> Criar anúncio</a>',
    },
  },
};

// Elements

const OrdersTitle = document.getElementById('ordersTitle');
const OrdersSubtitle = document.getElementById('ordersSubtitle');
const StatusPills = document.getElementById('statusPills');
const OrderList = document.getElementById('orderList');
const AttentionBox = document.getElementById('attentionBox');
const TabButtons = document.querySelectorAll('[data-tab]');

// State

const Params = new URLSearchParams(window.location.search);
const State = {
  tab: Params.get('tab') === 'vendas' ? 'vendas' : 'compras',
  status: Params.get('status') || '',
  items: [],
  counts: {},
};

// Helpers

function escape(value) {
  return NLS.escapeHtml(value);
}

function orderLink(item, action = '') {
  const extra = action ? `&acao=${action}&item=${item.id}` : `&item=${item.id}`;
  return `pedido.html?code=${encodeURIComponent(item.orderCode)}${extra}`;
}

function deadlineHtml(item) {
  if (item.status === 'Aguardando entrega' && item.late) return '<span class="order-deadline danger"><i class="fa-solid fa-triangle-exclamation"></i> Entrega atrasada</span>';
  if (item.status === 'Aguardando entrega') return `<span class="order-deadline warn"><i class="fa-regular fa-clock"></i> Entrega até ${NLS.formatDate(item.deliverBy, true)}</span>`;
  if (item.status === 'Entregue') return `<span class="order-deadline"><i class="fa-solid fa-hourglass-half"></i> Libera em ${NLS.timeLeft(item.releaseAt)}</span>`;
  if (item.status === 'Em disputa') return '<span class="order-deadline danger"><i class="fa-solid fa-scale-balanced"></i> Em mediação</span>';
  if (item.status === 'Concluída') return `<span class="order-deadline ok"><i class="fa-solid fa-circle-check"></i> Concluído em ${NLS.formatDate(item.confirmedAt)}</span>`;

  return `<span class="order-deadline"><i class="fa-solid fa-rotate-left"></i> Valor devolvido ao comprador</span>`;
}

function primaryAction(item) {
  if (item.canDeliver) return `<a class="btn btn-primary btn-sm" href="${orderLink(item, 'entregar')}"><i class="fa-solid fa-paper-plane"></i> Entregar</a>`;
  if (item.canConfirm) return `<a class="btn btn-success btn-sm" href="${orderLink(item, 'confirmar')}"><i class="fa-solid fa-circle-check"></i> Confirmar recebimento</a>`;
  if (item.canCancel) return `<a class="btn btn-promo btn-sm" href="${orderLink(item, 'cancelar')}"><i class="fa-solid fa-ban"></i> Cancelar</a>`;
  if (item.canReview) return `<a class="btn btn-primary btn-sm" href="${orderLink(item, 'avaliar')}"><i class="fa-solid fa-star"></i> Avaliar</a>`;

  return `<a class="btn btn-ghost btn-sm" href="${orderLink(item)}">Ver pedido <i class="fa-solid fa-arrow-right"></i></a>`;
}

function isUrgent(item) {
  return item.canDeliver || item.canConfirm || item.canCancel;
}

// Rendering

function renderTabs() {
  const tab = Settings.Tabs[State.tab];

  TabButtons.forEach((button) => button.classList.toggle('active', button.dataset.tab === State.tab));
  OrdersTitle.textContent = tab.title;
  OrdersSubtitle.textContent = tab.subtitle;
  document.title = `${tab.title} - NLS Shop`;
}

function renderPills() {
  const total = Object.values(State.counts).reduce((sum, value) => sum + value, 0);
  const pills = [`<button type="button" class="pill ${State.status ? '' : 'active'}" data-status="">Todos <b>${total}</b></button>`];

  for (const status of Settings.Statuses) {
    const count = State.counts[status] || 0;
    if (!count && State.status !== status) continue;
    pills.push(`<button type="button" class="pill ${State.status === status ? 'active' : ''}" data-status="${escape(status)}">${escape(status)} <b>${count}</b></button>`);
  }

  StatusPills.innerHTML = pills.join('');
}

function renderAttention() {
  const pending = State.items.filter(isUrgent);
  AttentionBox.hidden = !pending.length || Boolean(State.status);
  if (AttentionBox.hidden) return;

  const text = State.tab === 'vendas'
    ? `Você tem ${pending.length} venda${pending.length > 1 ? 's' : ''} para entregar. Entregue no prazo para evitar cancelamento.`
    : `Você tem ${pending.length} pedido${pending.length > 1 ? 's' : ''} esperando uma ação sua.`;
  AttentionBox.innerHTML = `<i class="fa-solid fa-bell"></i><span>${text}</span>`;
}

function renderList() {
  const tab = Settings.Tabs[State.tab];

  if (!State.items.length) {
    const filtered = Boolean(State.status);
    OrderList.innerHTML = `<div class="panel"><div class="empty-state">
      <i class="fa-solid ${filtered ? 'fa-filter' : 'fa-receipt'}"></i>
      <strong>${filtered ? `Nenhum pedido com status "${escape(State.status)}"` : tab.emptyTitle}</strong>
      <span>${filtered ? 'Escolha outro filtro para ver os demais pedidos.' : tab.emptyText}</span>
      ${filtered ? '' : tab.emptyAction}
    </div></div>`;
    return;
  }

  OrderList.innerHTML = State.items.map((item) => {
    const other = State.tab === 'vendas' ? `Comprador: ${escape(item.buyerName)}` : `Vendedor: ${escape(item.sellerName)}`;

    return `
      <article class="order-card ${isUrgent(item) ? 'urgent' : ''}">
        <a href="${orderLink(item)}"><img src="${escape(NLS.imagePath(item.image))}" alt=""></a>
        <div class="order-card-main">
          <h3><a href="${orderLink(item)}">${escape(item.title)}</a></h3>
          <div class="order-card-meta">
            ${NLS.statusBadge(item.status)}
            <span class="code">${escape(item.orderCode)}</span>
            <span>${other}</span>
            <span>${NLS.formatDate(item.createdAt)}</span>
          </div>
          ${deadlineHtml(item)}
        </div>
        <div class="order-card-side">
          <strong>${NLS.formatMoney(item.total)}</strong>
          ${primaryAction(item)}
        </div>
      </article>`;
  }).join('');
}

// Data

async function loadOrders() {
  OrderList.innerHTML = '<div class="skeleton" style="height:104px"></div>'.repeat(3);

  try {
    const role = Settings.Tabs[State.tab].role;
    const status = State.status ? `&status=${encodeURIComponent(State.status)}` : '';
    const data = await NLS.request(`/api/orders?role=${role}${status}`);

    State.items = data.items;
    State.counts = data.counts;
    renderPills();
    renderAttention();
    renderList();
  } catch (error) {
    OrderList.innerHTML = `<div class="panel"><div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i><strong>Não foi possível carregar</strong><span>${escape(error.message)}</span></div></div>`;
  }
}

function syncUrl() {
  const params = new URLSearchParams();
  if (State.tab === 'vendas') params.set('tab', 'vendas');
  if (State.status) params.set('status', State.status);

  const query = params.toString();
  history.replaceState(null, '', `pedidos.html${query ? `?${query}` : ''}`);
}

// Core

function init() {
  if (!NLS.requireAuth()) return;

  TabButtons.forEach((button) => button.addEventListener('click', () => {
    if (button.dataset.tab === State.tab) return;

    State.tab = button.dataset.tab;
    State.status = '';
    renderTabs();
    syncUrl();
    loadOrders();
  }));

  StatusPills.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-status]');
    if (!pill) return;

    State.status = pill.dataset.status;
    syncUrl();
    loadOrders();
  });

  renderTabs();
  loadOrders();
}

init();
