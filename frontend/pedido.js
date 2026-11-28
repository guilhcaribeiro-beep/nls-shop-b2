// Settings

const Settings = {
  RefreshTextMs: 30000,
  DisputeMinLength: 10,
  PaymentLabels: {
    saldo: 'Saldo NLS',
    pix: 'Pix',
    cartao: 'Cartão de crédito',
  },
  DeliveryPrefixes: ['Entrega automática:', 'Entrega:'],
};

// Elements

const OrderSummary = document.getElementById('orderSummary');
const OrderItems = document.getElementById('orderItems');
const CrumbCode = document.getElementById('crumbCode');
const CrumbList = document.getElementById('crumbList');

// State

const Params = new URLSearchParams(window.location.search);
const OrderCode = Params.get('code') || '';
const State = {
  order: null,
  items: [],
  deliveries: new Map(),
  autoActionDone: false,
};

// Helpers

function escape(value) {
  return NLS.escapeHtml(value);
}

function dateTime(value) {
  return NLS.formatDate(value, true);
}

function emptyState(icon, title, text, action = '') {
  return `<div class="empty-state"><i class="fa-solid ${icon}"></i><strong>${title}</strong><span>${text}</span>${action}</div>`;
}

// Timeline

function timelineSteps(item) {
  const steps = [{ label: 'Pago', date: item.createdAt, state: 'done', icon: 'fa-credit-card' }];

  if (item.status === 'Cancelada') {
    steps.push({ label: 'Cancelado', date: item.confirmedAt, state: 'closed', icon: 'fa-ban' });
    return steps;
  }

  const delivered = Boolean(item.deliveredAt);
  const waiting = item.status === 'Aguardando entrega';
  steps.push({
    label: 'Entregue',
    date: item.deliveredAt,
    state: delivered ? 'done' : waiting ? 'current' : 'pending',
    icon: 'fa-box-open',
  });

  if (item.disputeOpenedAt) {
    const disputing = item.status === 'Em disputa';
    steps.push({ label: 'Em disputa', date: item.disputeOpenedAt, state: disputing ? 'danger' : 'done', icon: 'fa-scale-balanced' });
  }

  if (item.status === 'Reembolsada') {
    steps.push({ label: 'Reembolsado', date: item.confirmedAt, state: 'closed', icon: 'fa-rotate-left' });
    return steps;
  }

  const finished = item.status === 'Concluída';
  steps.push({
    label: 'Concluído',
    date: item.confirmedAt,
    state: finished ? 'done' : item.status === 'Entregue' ? 'current' : 'pending',
    icon: 'fa-circle-check',
  });

  return steps;
}

function timelineHtml(item) {
  return `<ol class="timeline">${timelineSteps(item).map((step) => `
    <li class="${step.state}">
      <span class="step-icon"><i class="fa-solid ${step.state === 'current' && step.label === 'Entregue' ? 'fa-hourglass-half' : step.icon}"></i></span>
      <strong>${step.label}</strong>
      <small>${step.date ? dateTime(step.date) : step.state === 'current' ? 'em andamento' : ''}</small>
    </li>`).join('')}</ol>`;
}

// Deadlines

function deadlineHtml(item) {
  const isBuyer = item.role === 'buyer';
  const isSeller = item.role === 'seller';

  if (item.status === 'Aguardando entrega' && item.late) {
    const text = isBuyer
      ? `O prazo de entrega venceu em ${dateTime(item.deliverBy)}. Você pode cancelar e receber o valor de volta no saldo na hora.`
      : `O prazo de entrega venceu em ${dateTime(item.deliverBy)}. Entregue agora: o comprador já pode cancelar o pedido.`;
    return `<div class="info-box danger deadline-box"><i class="fa-solid fa-triangle-exclamation"></i><div><strong>Entrega atrasada</strong>${text}</div></div>`;
  }

  if (item.status === 'Aguardando entrega') {
    const who = isSeller ? 'Você tem' : 'O vendedor tem';
    return `<div class="info-box warning deadline-box"><i class="fa-regular fa-clock"></i><div>
      <strong>Aguardando entrega</strong>
      ${who} até ${dateTime(item.deliverBy)} para entregar <span class="countdown">(faltam ${NLS.timeLeft(item.deliverBy)})</span>. ${isBuyer ? 'Se não entregar no prazo, você pode cancelar com reembolso.' : 'A entrega é feita pelo chat do pedido.'}
    </div></div>`;
  }

  if (item.status === 'Entregue') {
    const text = isBuyer
      ? `Liberação automática em <span class="countdown">${NLS.timeLeft(item.releaseAt)}</span> (${dateTime(item.releaseAt)}). Até lá, confira o item e, se algo estiver errado, abra um problema.`
      : `O pagamento será liberado em <span class="countdown">${NLS.timeLeft(item.releaseAt)}</span> (${dateTime(item.releaseAt)}) ou assim que o comprador confirmar.`;
    return `<div class="info-box blue deadline-box"><i class="fa-solid fa-hourglass-half"></i><div><strong>Entregue, aguardando confirmação</strong>${text}</div></div>`;
  }

  if (item.status === 'Em disputa') {
    return `<div class="info-box danger deadline-box dispute-box"><i class="fa-solid fa-scale-balanced"></i><div>
      <strong>Mediação em andamento</strong>
      O valor está bloqueado até a equipe NLS decidir. Problema aberto em ${dateTime(item.disputeOpenedAt)}.
      <p><em>"${escape(item.disputeReason)}"</em></p>
    </div></div>`;
  }

  if (item.status === 'Concluída') {
    const resolution = item.disputeResolution ? `<p>${escape(item.disputeResolution)}</p>` : '';
    return `<div class="info-box deadline-box"><i class="fa-solid fa-circle-check"></i><div><strong>Pedido concluído</strong>Pagamento liberado ao vendedor em ${dateTime(item.confirmedAt)}.${resolution}</div></div>`;
  }

  const resolution = item.disputeResolution ? `<p>${escape(item.disputeResolution)}</p>` : '';
  const title = item.status === 'Cancelada' ? 'Pedido cancelado' : 'Pedido reembolsado';
  return `<div class="info-box warning deadline-box"><i class="fa-solid fa-rotate-left"></i><div><strong>${title}</strong>O valor foi devolvido ao saldo do comprador em ${dateTime(item.confirmedAt)}.${resolution}</div></div>`;
}

function deliveredHtml(item) {
  const content = State.deliveries.get(item.conversationId);
  if (!content || !item.deliveredAt) return '';

  const label = item.role === 'buyer' ? 'O que você recebeu' : 'O que você entregou';
  return `<div class="delivered-content"><span><i class="fa-solid fa-box-open"></i> ${label}</span><p>${escape(content)}</p></div>`;
}

// Actions

function actionsHtml(item) {
  const buttons = [];

  if (item.canDeliver) buttons.push(`<button type="button" class="btn btn-primary btn-block" data-action="deliver" data-item="${item.id}"><i class="fa-solid fa-paper-plane"></i> Entregar pedido</button>`);
  if (item.canConfirm) buttons.push(`<button type="button" class="btn btn-success btn-block" data-action="confirm" data-item="${item.id}"><i class="fa-solid fa-circle-check"></i> Confirmar recebimento</button>`);
  if (item.canReview) buttons.push(`<button type="button" class="btn btn-primary btn-block" data-action="review" data-item="${item.id}"><i class="fa-solid fa-star"></i> Avaliar compra</button>`);
  if (item.canCancel) buttons.push(`<button type="button" class="btn btn-promo btn-block" data-action="cancel" data-item="${item.id}"><i class="fa-solid fa-ban"></i> Cancelar e receber reembolso</button>`);

  if (item.conversationId && item.role !== 'admin') {
    buttons.push(`<a class="btn btn-secondary btn-block" href="chat.html?conversa=${item.conversationId}"><i class="fa-regular fa-comments"></i> Abrir chat do pedido</a>`);
  }

  if (item.canDispute) buttons.push(`<button type="button" class="btn btn-danger btn-block" data-action="dispute" data-item="${item.id}"><i class="fa-solid fa-flag"></i> Problema com a compra?</button>`);

  if (item.reviewed) buttons.push(`<div class="review-done">${NLS.stars(item.reviewRating)} Você avaliou esta compra</div>`);
  if (item.role === 'admin' && item.status === 'Em disputa') buttons.push('<a class="btn btn-primary btn-block" href="admin.html"><i class="fa-solid fa-scale-balanced"></i> Mediar no painel</a>');

  return buttons.join('');
}

// Rendering

function renderSummary() {
  const order = State.order;
  const isSeller = order.viewerRole === 'seller';
  const totals = order.total === null ? '' : `
    <div class="order-totals">
      <div><span>Subtotal</span><span>${NLS.formatMoney(order.subtotal)}</span></div>
      ${order.discount > 0 ? `<div class="discount"><span>Cupom</span><span>- ${NLS.formatMoney(order.discount)}</span></div>` : ''}
      ${order.installmentFee > 0 ? `<div><span>Juros do parcelamento</span><span>${NLS.formatMoney(order.installmentFee)}</span></div>` : ''}
      <div class="total"><span>Total pago</span><span>${NLS.formatMoney(order.total)}</span></div>
    </div>`;

  CrumbCode.textContent = order.code;
  if (isSeller) {
    CrumbList.textContent = 'Minhas vendas';
    CrumbList.href = 'pedidos.html?tab=vendas';
  }

  OrderSummary.innerHTML = `
    <div>
      <span class="section-tag ${isSeller ? 'gold' : ''}"><i class="fa-solid ${isSeller ? 'fa-store' : 'fa-bag-shopping'}"></i> ${isSeller ? 'Venda' : order.viewerRole === 'admin' ? 'Visão do admin' : 'Compra'}</span>
      <h1>Pedido <span class="order-code">${escape(order.code)}</span></h1>
      <div class="order-meta">
        <span><i class="fa-regular fa-calendar"></i> ${dateTime(order.createdAt)}</span>
        <span><i class="fa-solid fa-wallet"></i> ${escape(Settings.PaymentLabels[order.paymentMethod] || order.paymentMethod)}</span>
        ${isSeller || order.viewerRole === 'admin' ? `<span><i class="fa-regular fa-user"></i> Comprador: ${escape(order.buyerName)}</span>` : ''}
        <span><i class="fa-solid fa-layer-group"></i> ${State.items.length} item${State.items.length > 1 ? 's' : ''}</span>
      </div>
    </div>
    ${totals}`;
}

function renderItems() {
  OrderItems.innerHTML = State.items.map((item) => {
    const other = item.role === 'seller'
      ? `Comprador: <strong>${escape(item.buyerName)}</strong>`
      : `Vendedor: <a href="vendedor.html?id=${item.sellerId}">${escape(item.sellerName)}</a>`;
    const delivery = item.deliveryType === 'automatica'
      ? '<span class="chip green"><i class="fa-solid fa-bolt"></i> Entrega automática</span>'
      : '<span class="chip blue"><i class="fa-regular fa-hand"></i> Entrega manual</span>';
    const title = item.productId
      ? `<a href="produto.html?id=${item.productId}">${escape(item.title)}</a>`
      : escape(item.title);

    return `
      <article class="panel order-item" id="item-${item.id}">
        <div>
          <div class="item-head">
            <img src="${escape(NLS.imagePath(item.image))}" alt="">
            <div>
              <h2>${title}</h2>
              <div class="item-sub">${NLS.statusBadge(item.status)} ${delivery} <span>${other}</span></div>
            </div>
          </div>
          ${timelineHtml(item)}
          ${deadlineHtml(item)}
          ${deliveredHtml(item)}
        </div>
        <aside class="item-side">
          <div class="item-price">
            <small>${item.quantity} × ${NLS.formatMoney(item.unitPrice)}</small>
            <strong>${NLS.formatMoney(item.total)}</strong>
            ${item.role === 'seller' ? `<small>Você recebe ${NLS.formatMoney(item.total * 0.9)} (taxa de 10%)</small>` : ''}
          </div>
          <div class="item-actions">${actionsHtml(item)}</div>
        </aside>
      </article>`;
  }).join('');
}

function render() {
  renderSummary();
  renderItems();
}

// Data

async function loadDeliveries() {
  const ids = [...new Set(State.items.filter((item) => item.conversationId && item.deliveredAt && item.role !== 'admin').map((item) => item.conversationId))];

  await Promise.all(ids.map(async (id) => {
    try {
      const data = await NLS.request(`/api/conversations/${id}/messages`);
      const delivery = [...data.messages].reverse().find((message) => Settings.DeliveryPrefixes.some((prefix) => message.body.startsWith(prefix)));
      if (!delivery) return;

      const prefix = Settings.DeliveryPrefixes.find((item) => delivery.body.startsWith(item));
      State.deliveries.set(id, delivery.body.slice(prefix.length).trim());
    } catch {
      State.deliveries.delete(id);
    }
  }));
}

async function loadOrder() {
  try {
    const data = await NLS.request(`/api/orders/${encodeURIComponent(OrderCode)}`);
    State.order = data.order;
    State.items = data.items;
    document.title = `Pedido ${data.order.code} - NLS Shop`;

    await loadDeliveries();
    render();
    runAutoAction();
  } catch (error) {
    OrderSummary.innerHTML = emptyState('fa-receipt', 'Pedido não encontrado', escape(error.message), '<a class="btn btn-secondary" href="pedidos.html">Ver meus pedidos</a>');
    OrderItems.innerHTML = '';
  }
}

function updateItem(item) {
  State.items = State.items.map((current) => (current.id === item.id ? item : current));
}

async function runItemAction(itemId, path, body, successMessage) {
  try {
    const data = await NLS.request(`/api/orders/items/${itemId}/${path}`, { method: 'POST', body });
    updateItem(data.item);
    NLS.toast(successMessage || data.message, 'success');
    NLSLayout.refreshBalance();
    await loadDeliveries();
    render();
    return true;
  } catch (error) {
    NLS.toast(error.message, 'error');
    return false;
  }
}

// Modals

function findItem(id) {
  return State.items.find((item) => item.id === id);
}

function openDeliver(item) {
  return NLS.modal({
    title: `Entregar "${item.title}"`,
    confirmText: 'Confirmar entrega',
    body: `
      <p class="modal-hint">Escreva o que o comprador precisa para receber o item (login, código, instruções). A mensagem vai para o chat do pedido e o prazo de liberação começa a contar.</p>
      <div class="field">
        <label for="deliverMessage">Mensagem de entrega</label>
        <textarea id="deliverMessage" placeholder="Ex.: Login: usuario@email.com | Senha: ****"></textarea>
      </div>`,
    onConfirm: (root) => runItemAction(item.id, 'deliver', { message: root.querySelector('#deliverMessage').value.trim() }),
  });
}

function openConfirm(item) {
  return NLS.modal({
    title: 'Confirmar recebimento?',
    confirmText: 'Sim, recebi tudo certo',
    variant: 'success',
    body: `<p>Ao confirmar, o pagamento de <strong>${NLS.formatMoney(item.total)}</strong> é liberado na hora para <strong>${escape(item.sellerName)}</strong> e não será mais possível abrir um problema. Confirme só se o item está funcionando.</p>`,
    onConfirm: async () => {
      const ok = await runItemAction(item.id, 'confirm', {});
      if (ok && findItem(item.id).canReview) setTimeout(() => openReview(findItem(item.id)), 400);
      return ok;
    },
  });
}

function openDispute(item) {
  return NLS.modal({
    title: 'Problema com a compra?',
    confirmText: 'Abrir problema',
    variant: 'danger',
    body: `
      <p class="modal-hint">O valor fica bloqueado e a equipe NLS analisa o chat do pedido. Conte o que aconteceu com detalhes e envie provas pelo chat.</p>
      <div class="field">
        <label for="disputeReason">O que aconteceu?</label>
        <textarea id="disputeReason" placeholder="Ex.: A conta entregue está com a senha errada e o vendedor não responde."></textarea>
        <small>Mínimo de ${Settings.DisputeMinLength} caracteres.</small>
      </div>`,
    onConfirm: (root) => {
      const reason = root.querySelector('#disputeReason').value.trim();
      if (reason.length < Settings.DisputeMinLength) {
        NLS.toast(`Descreva o problema com pelo menos ${Settings.DisputeMinLength} caracteres.`, 'error');
        return false;
      }
      return runItemAction(item.id, 'dispute', { reason });
    },
  });
}

function openCancel(item) {
  return NLS.modal({
    title: 'Cancelar pedido atrasado?',
    confirmText: 'Cancelar e reembolsar',
    variant: 'promo',
    body: `<p>O vendedor não entregou dentro do prazo. Ao cancelar, <strong>${NLS.formatMoney(item.total)}</strong> voltam para o seu saldo NLS na hora e o vendedor não recebe nada.</p>`,
    onConfirm: () => runItemAction(item.id, 'cancel', {}),
  });
}

function openReview(item) {
  let rating = 5;

  return NLS.modal({
    title: 'Avaliar compra',
    confirmText: 'Publicar avaliação',
    body: `
      <p class="modal-hint">Como foi comprar "${escape(item.title)}" de ${escape(item.sellerName)}?</p>
      <div class="star-picker" role="radiogroup" aria-label="Nota">
        ${[1, 2, 3, 4, 5].map((value) => `<button type="button" class="on" data-star="${value}" aria-label="${value} estrela${value > 1 ? 's' : ''}"><i class="fa-solid fa-star"></i></button>`).join('')}
      </div>
      <div class="field">
        <label for="reviewComment">Comentário</label>
        <textarea id="reviewComment" placeholder="Conte como foi a entrega e o atendimento."></textarea>
      </div>`,
    onOpen: (root) => {
      const picker = root.querySelector('.star-picker');
      picker.addEventListener('click', (event) => {
        const star = event.target.closest('[data-star]');
        if (!star) return;

        rating = Number(star.dataset.star);
        picker.querySelectorAll('[data-star]').forEach((button) => button.classList.toggle('on', Number(button.dataset.star) <= rating));
      });
    },
    onConfirm: (root) => {
      const comment = root.querySelector('#reviewComment').value.trim();
      if (!comment) {
        NLS.toast('Escreva um comentário curto sobre a compra.', 'error');
        return false;
      }
      return runItemAction(item.id, 'review', { rating, comment });
    },
  });
}

const Actions = {
  deliver: openDeliver,
  confirm: openConfirm,
  dispute: openDispute,
  cancel: openCancel,
  review: openReview,
};

const UrlActions = {
  entregar: ['deliver', 'canDeliver'],
  confirmar: ['confirm', 'canConfirm'],
  avaliar: ['review', 'canReview'],
  problema: ['dispute', 'canDispute'],
  cancelar: ['cancel', 'canCancel'],
};

function runAutoAction() {
  if (State.autoActionDone) return;
  State.autoActionDone = true;

  const config = UrlActions[Params.get('acao')];
  const item = findItem(Number(Params.get('item')));
  if (!item) return;

  document.getElementById(`item-${item.id}`)?.scrollIntoView({ behavior: 'smooth' });
  if (!config || !item[config[1]]) return;

  Actions[config[0]](item);
}

// Core

function init() {
  if (!NLS.requireAuth()) return;

  if (!OrderCode) {
    OrderSummary.innerHTML = emptyState('fa-receipt', 'Nenhum pedido informado', 'Abra um pedido pela lista de compras ou vendas.', '<a class="btn btn-secondary" href="pedidos.html">Ver meus pedidos</a>');
    return;
  }

  OrderItems.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;

    const item = findItem(Number(button.dataset.item));
    if (item) Actions[button.dataset.action](item);
  });

  loadOrder();

  setInterval(() => {
    if (!document.hidden && State.order) renderItems();
  }, Settings.RefreshTextMs);
}

init();
