// Settings

const Settings = {
  OverviewCards: [
    { key: 'disputes', label: 'Disputas abertas', icon: 'fa-flag', tone: 'danger' },
    { key: 'pendingDeliveries', label: 'Entregas pendentes', icon: 'fa-hourglass-half', tone: '' },
    { key: 'orders', label: 'Pedidos', icon: 'fa-receipt', tone: '' },
    { key: 'products', label: 'Anúncios ativos', icon: 'fa-tags', tone: '' },
    { key: 'users', label: 'Usuários', icon: 'fa-users', tone: '' },
    { key: 'volume', label: 'Volume transacionado', icon: 'fa-chart-line', tone: 'gold', money: true },
    { key: 'revenue', label: 'Receita da plataforma', icon: 'fa-sack-dollar', tone: 'gold', money: true },
  ],
};

// Elements

const AdminPage = document.getElementById('adminPage');
const OverviewGrid = document.getElementById('overviewGrid');
const OpenDisputes = document.getElementById('openDisputes');
const ResolvedDisputes = document.getElementById('resolvedDisputes');
const RefreshButton = document.getElementById('refreshAdmin');

// State

const State = {
  disputes: [],
};

// Helpers

function escape(value) {
  return NLS.escapeHtml(value);
}

function emptyState(icon, title, text) {
  return `<div class="empty-state"><i class="fa-solid ${icon}"></i><strong>${title}</strong><span>${text}</span></div>`;
}

// Rendering

function renderOverview(data) {
  OverviewGrid.innerHTML = Settings.OverviewCards.map((card) => `
    <div class="overview-card ${card.tone}">
      <i class="fa-solid ${card.icon}"></i>
      <strong>${card.money ? NLS.formatMoney(data[card.key]) : Number(data[card.key] || 0)}</strong>
      <span>${card.label}</span>
    </div>`).join('');
}

function disputeCard(item) {
  const messages = item.messages.length
    ? item.messages.map((message) => `<div class="chat-line"><small>${escape(message.senderName)} · ${NLS.formatDate(message.createdAt, true)}</small>${escape(message.body)}</div>`).join('')
    : '<div class="chat-line">Nenhuma mensagem no chat deste pedido.</div>';

  return `
    <article class="dispute-card">
      <div>
        <div class="dispute-head">
          <img src="${escape(NLS.imagePath(item.image))}" alt="">
          <div>
            <h3>${escape(item.title)}</h3>
            <div class="dispute-parties">
              <span>Pedido <a href="pedido.html?code=${encodeURIComponent(item.orderCode)}">${escape(item.orderCode)}</a></span>
              <span>Comprador: <strong>${escape(item.buyerName)}</strong></span>
              <span>Vendedor: <strong>${escape(item.sellerName)}</strong></span>
              <span>Valor: <strong>${NLS.formatMoney(item.total)}</strong></span>
            </div>
          </div>
        </div>
        <div class="dispute-reason">
          <span>Motivo informado em ${NLS.formatDate(item.disputeOpenedAt, true)}</span>
          ${escape(item.disputeReason)}
        </div>
        <div class="dispute-actions">
          <button type="button" class="btn btn-promo" data-resolve="reembolsar" data-item="${item.id}"><i class="fa-solid fa-rotate-left"></i> Reembolsar comprador</button>
          <button type="button" class="btn btn-success" data-resolve="liberar" data-item="${item.id}"><i class="fa-solid fa-hand-holding-dollar"></i> Liberar ao vendedor</button>
        </div>
      </div>
      <div class="dispute-chat">
        <h4><i class="fa-regular fa-comments"></i> Últimas mensagens do chat</h4>
        ${messages}
      </div>
    </article>`;
}

function resolvedRow(item) {
  return `
    <div class="resolved-row">
      <div>
        <strong>${escape(item.title)}</strong> · <a href="pedido.html?code=${encodeURIComponent(item.orderCode)}">${escape(item.orderCode)}</a>
        <p>${escape(item.buyerName)} x ${escape(item.sellerName)} · ${escape(item.disputeResolution || item.disputeReason)}</p>
      </div>
      ${NLS.statusBadge(item.status)}
    </div>`;
}

function renderDisputes() {
  const open = State.disputes.filter((item) => item.status === 'Em disputa');
  const resolved = State.disputes.filter((item) => item.status !== 'Em disputa');

  OpenDisputes.innerHTML = open.length
    ? open.map(disputeCard).join('')
    : emptyState('fa-circle-check', 'Nenhuma disputa aberta', 'Quando um comprador abrir um problema, ele aparece aqui.');
  ResolvedDisputes.innerHTML = resolved.length
    ? resolved.map(resolvedRow).join('')
    : emptyState('fa-clock-rotate-left', 'Sem histórico ainda', 'As disputas resolvidas ficam registradas aqui.');
}

// Data

async function loadAll() {
  OverviewGrid.innerHTML = '<div class="skeleton" style="height:110px"></div>'.repeat(4);
  OpenDisputes.innerHTML = '<div class="skeleton" style="height:180px"></div>';

  try {
    const [overview, disputes] = await Promise.all([
      NLS.request('/api/admin/overview'),
      NLS.request('/api/admin/disputes'),
    ]);

    State.disputes = disputes.disputes;
    renderOverview(overview);
    renderDisputes();
  } catch (error) {
    if (error.status === 403) return showRestricted();
    OpenDisputes.innerHTML = emptyState('fa-triangle-exclamation', 'Não foi possível carregar', escape(error.message));
  }
}

function showRestricted() {
  AdminPage.innerHTML = `
    <section class="panel restricted">
      <div class="empty-state">
        <i class="fa-solid fa-lock"></i>
        <strong>Área restrita a administradores</strong>
        <span>Sua conta não tem acesso ao painel de mediação. Se tiver um problema com uma compra, abra pelo próprio pedido.</span>
        <a class="btn btn-secondary" href="pedidos.html">Ver meus pedidos</a>
      </div>
    </section>`;
}

// Actions

function openResolve(item, decision) {
  const refund = decision === 'reembolsar';
  const text = refund
    ? `<p><strong>${NLS.formatMoney(item.total)}</strong> voltam para o saldo de <strong>${escape(item.buyerName)}</strong> e a venda de ${escape(item.sellerName)} é cancelada.</p>`
    : `<p>O pagamento é liberado para <strong>${escape(item.sellerName)}</strong> e o pedido é concluído para ${escape(item.buyerName)}.</p>`;

  return NLS.modal({
    title: refund ? 'Reembolsar o comprador?' : 'Liberar ao vendedor?',
    confirmText: refund ? 'Reembolsar' : 'Liberar pagamento',
    variant: refund ? 'promo' : 'success',
    body: `${text}
      <div class="field">
        <label for="resolveNote">Nota para as partes (opcional)</label>
        <textarea id="resolveNote" placeholder="Ex.: O vendedor comprovou a entrega com print do jogo."></textarea>
      </div>`,
    onConfirm: async (root) => {
      try {
        const data = await NLS.request(`/api/admin/disputes/${item.id}/resolve`, {
          method: 'POST',
          body: { decision, note: root.querySelector('#resolveNote').value.trim() },
        });
        NLS.toast(data.message, 'success');
        loadAll();
        return true;
      } catch (error) {
        NLS.toast(error.message, 'error');
        return false;
      }
    },
  });
}

// Core

function init() {
  if (!NLS.requireAuth()) return;

  const user = NLS.getUser();
  if (user && user.role !== 'admin') return showRestricted();

  OpenDisputes.addEventListener('click', (event) => {
    const button = event.target.closest('[data-resolve]');
    if (!button) return;

    const item = State.disputes.find((dispute) => dispute.id === Number(button.dataset.item));
    if (item) openResolve(item, button.dataset.resolve);
  });

  RefreshButton.addEventListener('click', loadAll);
  loadAll();
}

init();
