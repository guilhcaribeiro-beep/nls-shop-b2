// Settings

const Settings = {
  InstallmentRates: [0, 4.9, 8.9, 12.9, 18.9],
  MaxQuantity: 99,
};

// Elements

const CartList = document.getElementById('cartList');
const CartLayout = document.getElementById('cartLayout');
const CartCount = document.getElementById('cartCount');
const CartItemsHead = document.getElementById('cartItemsHead');
const SelectAll = document.getElementById('selectAll');
const SelectedInfo = document.getElementById('selectedInfo');
const SubtotalLabel = document.getElementById('subtotalLabel');
const SubtotalValue = document.getElementById('subtotalValue');
const DiscountLine = document.getElementById('discountLine');
const DiscountValue = document.getElementById('discountValue');
const InstallmentLine = document.getElementById('installmentLine');
const InstallmentValue = document.getElementById('installmentValue');
const TotalValue = document.getElementById('totalValue');
const CouponForm = document.getElementById('couponForm');
const CouponInput = document.getElementById('couponInput');
const CouponApplied = document.getElementById('couponApplied');
const PaymentOptions = document.getElementById('paymentOptions');
const BalanceInfo = document.getElementById('balanceInfo');
const PixDetails = document.getElementById('pixDetails');
const CardDetails = document.getElementById('cardDetails');
const CardNumber = document.getElementById('cardNumber');
const CardName = document.getElementById('cardName');
const Installments = document.getElementById('installments');
const CheckoutButton = document.getElementById('checkoutButton');

// State

const State = {
  items: [],
  coupon: null,
  balance: 0,
  busy: false,
};

// Helpers

function selectedItems() {
  return State.items.filter((item) => item.selected && item.available);
}

function subtotal() {
  return Number(selectedItems().reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2));
}

function paymentMethod() {
  return PaymentOptions.querySelector('input:checked').value;
}

function installmentCount() {
  return paymentMethod() === 'cartao' ? Number(Installments.value) || 1 : 1;
}

function installmentFee() {
  return Settings.InstallmentRates[installmentCount() - 1];
}

function couponDiscount() {
  if (!State.coupon) return 0;

  return Math.min(State.coupon.discount, subtotal());
}

function total() {
  return Number(Math.max(0, subtotal() - couponDiscount() + installmentFee()).toFixed(2));
}

// Rendering

function renderEmpty() {
  CartLayout.innerHTML = `
    <section class="panel" style="grid-column:1 / -1">
      <div class="empty-state">
        <i class="fa-solid fa-cart-shopping"></i>
        <strong>Seu carrinho está vazio</strong>
        <span>Encontre contas, moedas, skins e serviços dos seus jogos favoritos.</span>
        <a class="btn btn-primary" href="busca.html"><i class="fa-solid fa-magnifying-glass"></i> Explorar anúncios</a>
      </div>
    </section>`;
  CartCount.textContent = '';
}

function itemTemplate(item) {
  const maxQuantity = Math.min(item.stock, Settings.MaxQuantity);
  const delivery = item.deliveryType === 'automatica'
    ? '<span class="chip green"><i class="fa-solid fa-bolt"></i> Entrega automática</span>'
    : '<span class="chip blue"><i class="fa-regular fa-clock"></i> Entrega em até 48h</span>';
  const warning = item.available
    ? ''
    : `<span class="cart-warning"><i class="fa-solid fa-triangle-exclamation"></i> ${item.status !== 'Ativo' ? 'Anúncio pausado pelo vendedor' : `Só ${item.stock} disponível(is)`}</span>`;

  return `
    <article class="cart-item ${item.available ? '' : 'unavailable'}" data-id="${item.id}">
      <input type="checkbox" data-select ${item.selected ? 'checked' : ''} ${item.available ? '' : 'disabled'} aria-label="Selecionar item">
      <a class="cart-thumb" href="produto.html?id=${item.id}"><img src="${NLS.escapeHtml(NLS.imagePath(item.image))}" alt=""></a>
      <div class="cart-info">
        <a class="cart-name" href="produto.html?id=${item.id}">${NLS.escapeHtml(item.title)}</a>
        <div class="cart-meta">
          <span><i class="fa-solid fa-gamepad"></i> ${NLS.escapeHtml(item.game || 'Outros')} · ${NLS.escapeHtml(item.category)}</span>
          <span><i class="fa-solid fa-store"></i> <a href="vendedor.html?id=${item.sellerId}">${NLS.escapeHtml(item.sellerName)}</a>${item.sellerVerified ? ' <i class="fa-solid fa-circle-check verified-badge"></i>' : ''}</span>
        </div>
        <div class="cart-meta">${delivery}</div>
        ${warning}
      </div>
      <div class="cart-side">
        <strong>${NLS.formatMoney(item.price * item.quantity)}</strong>
        <small>${NLS.formatMoney(item.price)} cada</small>
        <div class="qty-control">
          <button type="button" data-qty="-1" ${item.quantity <= 1 ? 'disabled' : ''} aria-label="Diminuir">−</button>
          <span>${item.quantity}</span>
          <button type="button" data-qty="1" ${item.quantity >= maxQuantity ? 'disabled' : ''} aria-label="Aumentar">+</button>
        </div>
        <button type="button" class="remove-btn" data-remove><i class="fa-regular fa-trash-can"></i> Remover</button>
      </div>
    </article>`;
}

function renderItems() {
  if (!State.items.length) return renderEmpty();

  CartItemsHead.hidden = false;
  CartList.innerHTML = State.items.map(itemTemplate).join('');

  const available = State.items.filter((item) => item.available);
  SelectAll.checked = available.length > 0 && available.every((item) => item.selected);
  CartCount.textContent = `${State.items.length} anúncio${State.items.length > 1 ? 's' : ''}`;
}

function renderSummary() {
  const selected = selectedItems();
  const units = selected.reduce((sum, item) => sum + item.quantity, 0);
  const discount = couponDiscount();
  const fee = installmentFee();
  const method = paymentMethod();

  SelectedInfo.textContent = `${units} ite${units === 1 ? 'm' : 'ns'} selecionado${units === 1 ? '' : 's'}`;
  SubtotalLabel.textContent = `Subtotal (${units} ite${units === 1 ? 'm' : 'ns'})`;
  SubtotalValue.textContent = NLS.formatMoney(subtotal());

  DiscountLine.hidden = !discount;
  DiscountValue.textContent = `- ${NLS.formatMoney(discount)}`;

  InstallmentLine.hidden = !fee;
  InstallmentValue.textContent = NLS.formatMoney(fee);

  TotalValue.textContent = NLS.formatMoney(total());

  PixDetails.hidden = method !== 'pix';
  CardDetails.hidden = method !== 'cartao';

  const balanceOk = State.balance >= total();
  const balanceOption = PaymentOptions.querySelector('input[value="saldo"]').closest('.payment-option');
  balanceOption.classList.toggle('disabled', !balanceOk);
  BalanceInfo.textContent = balanceOk
    ? `Disponível: ${NLS.formatMoney(State.balance)}`
    : `Saldo insuficiente (${NLS.formatMoney(State.balance)})`;

  renderInstallments();
  CheckoutButton.disabled = State.busy || !selected.length || (method === 'saldo' && !balanceOk);
}

function renderInstallments() {
  const current = Installments.value || '1';
  const base = Math.max(0, subtotal() - couponDiscount());

  Installments.innerHTML = Settings.InstallmentRates.map((rate, index) => {
    const count = index + 1;
    const amount = (base + rate) / count;
    const label = rate ? `${count}x de ${NLS.formatMoney(amount)} (juros ${NLS.formatMoney(rate)})` : `${count}x de ${NLS.formatMoney(amount)} sem juros`;
    return `<option value="${count}">${label}</option>`;
  }).join('');
  Installments.value = current;
}

function renderCoupon() {
  CouponApplied.innerHTML = State.coupon
    ? `<span class="chip green removable" data-remove-coupon title="Remover cupom"><i class="fa-solid fa-ticket"></i> ${NLS.escapeHtml(State.coupon.code)} · ${NLS.escapeHtml(State.coupon.label)} <i class="fa-solid fa-xmark"></i></span>`
    : '';
}

function render() {
  renderItems();
  if (State.items.length) renderSummary();
}

// Data

async function loadCart() {
  try {
    const data = await NLS.request('/api/cart');
    State.items = data.items;
    await refreshCoupon();
    render();
  } catch (error) {
    CartList.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i><strong>Não foi possível carregar o carrinho</strong><span>${NLS.escapeHtml(error.message)}</span></div>`;
  }
}

async function loadBalance() {
  const user = await NLS.refreshMe();
  if (!user) return;

  State.balance = Number(user.balance) || 0;
  if (State.items.length) renderSummary();
}

async function updateItem(id, body) {
  try {
    await NLS.request(`/api/cart/${id}`, { method: 'PATCH', body });
    await loadCart();
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

async function removeItem(id) {
  const item = State.items.find((entry) => entry.id === id);
  const confirmed = await NLS.confirm(`Remover "${item.title}" do carrinho?`, { title: 'Remover item', confirmText: 'Remover', variant: 'danger' });
  if (!confirmed) return;

  try {
    await NLS.request(`/api/cart/${id}`, { method: 'DELETE' });
    NLS.toast('Item removido do carrinho.', 'success');
    NLSLayout.refreshCart();
    await loadCart();
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

// Coupon

async function validateCoupon(code) {
  const data = await NLS.request('/api/checkout/coupon', { method: 'POST', body: { code, subtotal: subtotal() } });
  return { code: data.code, label: data.label, discount: data.discount };
}

async function refreshCoupon() {
  if (!State.coupon) return;

  try {
    State.coupon = await validateCoupon(State.coupon.code);
  } catch {
    State.coupon = null;
  }

  renderCoupon();
}

async function applyCoupon(event) {
  event.preventDefault();

  const code = CouponInput.value.trim();
  if (!code) return NLS.toast('Digite um cupom.', 'error');

  try {
    State.coupon = await validateCoupon(code);
    CouponInput.value = '';
    renderCoupon();
    renderSummary();
    NLS.toast('Cupom aplicado!', 'success');
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

// Checkout

function validatePayment() {
  if (paymentMethod() !== 'cartao') return '';

  const digits = CardNumber.value.replace(/\D/g, '');
  if (digits.length < 13) return 'Informe um número de cartão válido (simulado).';
  if (CardName.value.trim().length < 3) return 'Informe o nome impresso no cartão.';

  return '';
}

async function checkout() {
  const error = validatePayment();
  if (error) return NLS.toast(error, 'error');

  const method = paymentMethod();
  const confirmed = await NLS.confirm(
    `Confirmar a compra de ${NLS.formatMoney(total())} via ${method === 'saldo' ? 'saldo NLS' : method === 'pix' ? 'Pix' : `cartão em ${installmentCount()}x`}? O valor fica protegido até você confirmar o recebimento.`,
    { title: 'Finalizar compra', confirmText: 'Pagar agora' }
  );
  if (!confirmed) return;

  State.busy = true;
  renderSummary();

  try {
    const data = await NLS.request('/api/checkout', {
      method: 'POST',
      body: {
        paymentMethod: method,
        coupon: State.coupon ? State.coupon.code : '',
        installments: installmentCount(),
        installmentFee: installmentFee(),
      },
    });
    NLS.updateUser(data.user);
    NLS.toast('Compra realizada! Acompanhe a entrega no pedido.', 'success');
    NLSLayout.refreshCart();
    NLSLayout.refreshBalance();
    window.location.href = `pedido.html?code=${encodeURIComponent(data.order.code)}`;
  } catch (failure) {
    NLS.toast(failure.message, 'error');
    State.busy = false;
    await loadCart();
  }
}

// Events

function bindEvents() {
  CartList.addEventListener('click', (event) => {
    const row = event.target.closest('.cart-item');
    if (!row) return;

    const id = Number(row.dataset.id);
    const item = State.items.find((entry) => entry.id === id);
    const qtyButton = event.target.closest('[data-qty]');

    if (qtyButton) return updateItem(id, { quantity: item.quantity + Number(qtyButton.dataset.qty) });
    if (event.target.closest('[data-remove]')) return removeItem(id);
  });

  CartList.addEventListener('change', (event) => {
    if (!event.target.matches('[data-select]')) return;

    updateItem(Number(event.target.closest('.cart-item').dataset.id), { selected: event.target.checked });
  });

  SelectAll.addEventListener('change', async () => {
    const targets = State.items.filter((item) => item.available && item.selected !== SelectAll.checked);
    await Promise.all(targets.map((item) => NLS.request(`/api/cart/${item.id}`, { method: 'PATCH', body: { selected: SelectAll.checked } })));
    loadCart();
  });

  CouponForm.addEventListener('submit', applyCoupon);
  CouponApplied.addEventListener('click', (event) => {
    if (!event.target.closest('[data-remove-coupon]')) return;

    State.coupon = null;
    renderCoupon();
    renderSummary();
  });

  PaymentOptions.addEventListener('change', renderSummary);
  Installments.addEventListener('change', renderSummary);
  CardNumber.addEventListener('input', () => {
    CardNumber.value = CardNumber.value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
  });
  CheckoutButton.addEventListener('click', checkout);
}

// Core

if (NLS.requireAuth()) {
  bindEvents();
  loadCart().then(loadBalance);
}
