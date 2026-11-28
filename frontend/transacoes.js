// Settings

const Settings = {
  Icons: {
    compra: 'fa-bag-shopping',
    venda: 'fa-store',
    recarga: 'fa-plus',
    saque: 'fa-arrow-up-from-bracket',
    reembolso: 'fa-rotate-left',
  },
  OkStatuses: ['Aprovada', 'Concluída', 'Concluído', 'Creditada'],
  EmptyTexts: {
    all: 'Suas compras, vendas, recargas e saques aparecem aqui.',
    compra: 'Você ainda não comprou nada.',
    venda: 'Nenhuma venda registrada ainda.',
    recarga: 'Nenhuma recarga feita ainda.',
    saque: 'Nenhum saque solicitado ainda.',
    reembolso: 'Nenhum reembolso por aqui, ótimo sinal.',
  },
  MinAmount: 0.01,
};

// Elements

const WalletBalance = document.getElementById('walletBalance');
const WalletWithdrawable = document.getElementById('walletWithdrawable');
const WalletRetained = document.getElementById('walletRetained');
const SummaryGrid = document.getElementById('summaryGrid');
const TypePills = document.getElementById('typePills');
const TxList = document.getElementById('txList');
const RechargeButton = document.getElementById('rechargeButton');
const WithdrawButton = document.getElementById('withdrawButton');

// State

const State = {
  type: 'all',
  summary: null,
};

// Helpers

function escape(value) {
  return NLS.escapeHtml(value);
}

function parseAmount(text) {
  const value = Number(String(text).replace(/\s/g, '').replace('R$', '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(value) ? Number(value.toFixed(2)) : NaN;
}

function statusClass(status) {
  if (status === 'Retida') return 'retida';
  if (Settings.OkStatuses.includes(status)) return 'ok';
  return '';
}

// Rendering

function renderSummary(summary) {
  WalletBalance.textContent = NLS.formatMoney(summary.balance);
  WalletWithdrawable.textContent = NLS.formatMoney(summary.withdrawable);
  WalletRetained.textContent = NLS.formatMoney(summary.retained);
  WithdrawButton.disabled = summary.withdrawable <= 0;

  SummaryGrid.innerHTML = `
    <div class="summary-card in"><i class="fa-solid fa-arrow-down"></i><div><small>Entradas</small><strong>${NLS.formatMoney(summary.income)}</strong></div></div>
    <div class="summary-card out"><i class="fa-solid fa-arrow-up"></i><div><small>Saídas</small><strong>${NLS.formatMoney(summary.outcome)}</strong></div></div>
    <div class="summary-card month"><i class="fa-solid fa-calendar"></i><div><small>Saldo do mês</small><strong>${NLS.formatMoney(summary.monthTotal)}</strong></div></div>
    <div class="summary-card pending"><i class="fa-solid fa-hourglass-half"></i><div><small>Em andamento</small><strong>${summary.pending} ${summary.pending === 1 ? 'item' : 'itens'}</strong></div></div>`;
}

function txRow(tx) {
  const positive = tx.amount > 0;
  const cancelled = tx.status === 'Cancelada';
  const amountClass = cancelled ? 'muted' : positive ? 'positive' : 'negative';
  const links = tx.orderCode
    ? `<div class="tx-links">
        <a href="pedido.html?code=${encodeURIComponent(tx.orderCode)}"><i class="fa-solid fa-receipt"></i> Ver pedido</a>
        <a href="chat.html?pedido=${tx.orderId}"><i class="fa-regular fa-comments"></i> Conversar</a>
      </div>`
    : '';

  return `
    <article class="tx-row">
      <span class="tx-icon ${escape(tx.type)}"><i class="fa-solid ${Settings.Icons[tx.type] || 'fa-circle'}"></i></span>
      <div class="tx-info">
        <strong>${escape(tx.title)}</strong>
        <small>${escape(tx.description)} · ${NLS.formatDate(tx.createdAt, true)}</small>
        ${links}
      </div>
      <div class="tx-side">
        <span class="tx-amount ${amountClass}">${positive ? '+ ' : '- '}${NLS.formatMoney(Math.abs(tx.amount))}</span>
        <span class="tx-status ${statusClass(tx.status)}">${escape(tx.status)}</span>
      </div>
    </article>`;
}

function renderList(transactions) {
  TxList.innerHTML = transactions.length
    ? transactions.map(txRow).join('')
    : `<div class="empty-state"><i class="fa-solid fa-receipt"></i><strong>Nada por aqui</strong><span>${Settings.EmptyTexts[State.type]}</span></div>`;
}

// Data

async function loadTransactions() {
  TxList.innerHTML = '<div class="skeleton" style="height:76px"></div>'.repeat(4);

  try {
    const data = await NLS.request(`/api/transactions?type=${State.type}`);
    State.summary = data.summary;
    renderSummary(data.summary);
    renderList(data.transactions);
  } catch (error) {
    TxList.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i><strong>Não foi possível carregar</strong><span>${escape(error.message)}</span></div>`;
  }
}

// Wallet Actions

async function recharge() {
  const value = await NLS.prompt({
    title: 'Recarregar saldo',
    label: 'Valor da recarga (R$)',
    type: 'text',
    placeholder: 'Ex.: 50,00',
    hint: 'Pagamento via Pix simulado. O valor entra na hora no seu saldo.',
    confirmText: 'Recarregar',
    validate: (text) => (parseAmount(text) >= Settings.MinAmount ? '' : 'Informe um valor válido.'),
  });
  if (value === null) return;

  try {
    const data = await NLS.request('/api/wallet/recharge', { method: 'POST', body: { amount: parseAmount(value) } });
    NLS.updateUser(data.user);
    NLSLayout.setBalance(data.user.balance);
    NLS.toast(data.message, 'success');
    loadTransactions();
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

async function withdraw() {
  const available = State.summary ? State.summary.withdrawable : 0;
  if (available <= 0) return NLS.toast('Você não tem valor disponível para saque.', 'error');

  const value = await NLS.prompt({
    title: 'Sacar via Pix',
    label: 'Valor do saque (R$)',
    type: 'text',
    value: String(available.toFixed(2)).replace('.', ','),
    hint: `Disponível: ${NLS.formatMoney(available)}. Vendas ainda retidas não podem ser sacadas.`,
    confirmText: 'Sacar',
    validate: (text) => {
      const amount = parseAmount(text);
      if (!(amount >= Settings.MinAmount)) return 'Informe um valor válido.';
      if (amount > available) return 'Valor maior que o disponível para saque.';
      return '';
    },
  });
  if (value === null) return;

  try {
    const data = await NLS.request('/api/wallet/withdraw', { method: 'POST', body: { amount: parseAmount(value) } });
    NLS.updateUser(data.user);
    NLSLayout.setBalance(data.user.balance);
    NLS.toast(data.message, 'success');
    loadTransactions();
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

// Core

function init() {
  if (!NLS.requireAuth()) return;

  TypePills.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-type]');
    if (!pill) return;

    State.type = pill.dataset.type;
    TypePills.querySelectorAll('.pill').forEach((item) => item.classList.toggle('active', item === pill));
    loadTransactions();
  });

  RechargeButton.addEventListener('click', recharge);
  WithdrawButton.addEventListener('click', withdraw);

  loadTransactions();
}

init();
