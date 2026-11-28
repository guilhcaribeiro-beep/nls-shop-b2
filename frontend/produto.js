// Settings

const Settings = {
  ReleaseDays: {
    Conta: 7,
    Serviço: 7,
    Moeda: 4,
    Item: 4,
    Skin: 4,
  },
  InstallmentRates: [0, 4.9, 8.9, 12.9, 18.9],
  MoreLimit: 5,
  MaxQuantity: 99,
  CategoryLabels: {
    Conta: 'Contas',
    Moeda: 'Moedas',
    Item: 'Itens',
    Skin: 'Skins',
    Serviço: 'Serviços',
  },
};

// Elements

const Breadcrumb = document.getElementById('breadcrumb');
const ProductRoot = document.getElementById('productRoot');
const MoreSection = document.getElementById('moreSection');
const MoreTitle = document.getElementById('moreTitle');
const MoreLink = document.getElementById('moreLink');
const MoreGrid = document.getElementById('moreGrid');

// State

const ProductId = Number(new URLSearchParams(window.location.search).get('id'));
const State = {
  product: null,
  seller: null,
  quantity: 1,
};

// Helpers

function escape(value) {
  return NLS.escapeHtml(value);
}

function plural(count, singular, pluralWord) {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

function releaseDays(category) {
  return Settings.ReleaseDays[category] || 4;
}

function memberSince(value) {
  const date = NLS.parseDate(value);
  if (!date) return '-';

  return date.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' });
}

function errorState(title, text) {
  return `
    <div class="panel empty-state">
      <i class="fa-solid fa-ghost"></i>
      <strong>${escape(title)}</strong>
      <span>${escape(text)}</span>
      <a class="btn btn-primary" href="busca.html">Ver outros anúncios</a>
    </div>`;
}

// Templates

function headingTemplate(product) {
  const delivery = product.deliveryType === 'automatica'
    ? '<span class="chip green"><i class="fa-solid fa-bolt"></i> Entrega automática</span>'
    : '<span class="chip blue"><i class="fa-regular fa-comments"></i> Entrega manual pelo chat</span>';
  const paused = product.status !== 'Ativo' ? '<span class="chip" style="color:#ffb4a8"><i class="fa-solid fa-pause"></i> Pausado</span>' : '';

  return `
    <div class="product-heading">
      <div class="product-badges">
        <span class="chip"><i class="fa-solid fa-gamepad"></i> ${escape(product.game || 'Outros')}</span>
        <span class="chip blue">${escape(product.category)}</span>
        ${product.itemType ? `<span class="chip blue"><i class="fa-solid fa-tag"></i> ${escape(product.itemType)}</span>` : ''}
        ${NLS.rarityChip(product.rarity)}
        ${delivery}
        ${paused}
      </div>
      <h1>${escape(product.title)}</h1>
      ${product.synopsis ? `<p class="product-synopsis">${escape(product.synopsis)}</p>` : ''}
      <span class="rating-line">${product.reviewsCount ? `${NLS.stars(product.rating)} ${Number(product.rating).toFixed(1)} · ${plural(product.reviewsCount, 'avaliação', 'avaliações')}` : 'Anúncio sem avaliações ainda'}</span>
    </div>`;
}

function galleryTemplate(product) {
  return `
    <div class="product-gallery">
      <img src="${escape(NLS.imagePath(product.image))}" alt="${escape(product.title)}">
      ${product.discountPercent > 0 && product.originalPrice ? `<span class="discount-tag">-${product.discountPercent}%</span>` : ''}
    </div>`;
}

function statsTemplate(product) {
  return `
    <div class="product-stats">
      <div class="product-stat"><strong>${product.reviewsCount || 0}</strong><span>Avaliações</span></div>
      <div class="product-stat"><strong>${product.salesCount}</strong><span>Vendidos</span></div>
      <div class="product-stat"><strong>${product.stock}</strong><span>Disponíveis</span></div>
    </div>`;
}

function descriptionTemplate(product) {
  const days = releaseDays(product.category);
  const delivery = product.deliveryType === 'automatica'
    ? ['fa-bolt', 'Entrega', 'Automática, no chat do pedido assim que o pagamento é aprovado']
    : ['fa-comments', 'Entrega', 'Manual pelo vendedor, em até 48h pelo chat do pedido'];

  return `
    <section class="panel">
      <div class="section-header"><div><span class="section-tag"><i class="fa-solid fa-align-left"></i> Descrição</span><h2>Sobre este anúncio</h2></div></div>
      <p class="product-description">${escape(product.description)}</p>
      <div class="feature-list">
        <div class="feature-item"><i class="fa-solid ${delivery[0]}"></i><div><small>${delivery[1]}</small><strong>${delivery[2]}</strong></div></div>
        <div class="feature-item"><i class="fa-solid fa-lock"></i><div><small>Pagamento protegido</small><strong>Liberado ao vendedor ${days} dias após a entrega ou quando você confirmar</strong></div></div>
        <div class="feature-item"><i class="fa-solid fa-tag"></i><div><small>Classificação</small><strong>${escape([product.category, product.itemType, product.rarity].filter(Boolean).join(' · '))} de ${escape(product.game || 'outros jogos')}</strong></div></div>
        <div class="feature-item"><i class="fa-solid fa-rotate-left"></i><div><small>Garantia NLS</small><strong>Reembolso se o item não for entregue ou vier diferente</strong></div></div>
      </div>
      <div class="meta-line">
        <span><i class="fa-regular fa-calendar"></i> Publicado em ${NLS.formatDate(product.createdAt)}</span>
        <span><i class="fa-regular fa-eye"></i> ${product.views} visualizações</span>
        <span><i class="fa-regular fa-heart"></i> ${product.favoritesCount} favoritos</span>
      </div>
    </section>`;
}

function marketTemplate(product) {
  if (!product.marketPrice) return '';

  const saving = Math.round((1 - product.price / product.marketPrice) * 100);
  const verdict = saving > 0
    ? `<strong class="market-good">${saving}% abaixo do mercado</strong>`
    : '<strong>No preço de mercado ou acima</strong>';

  return `
    <div class="market-compare">
      <i class="fa-solid fa-scale-balanced"></i>
      <div><small>Valor de mercado: ${NLS.formatMoney(product.marketPrice)}</small>${verdict}</div>
    </div>`;
}

function buyBoxTemplate(product) {
  const price = `
    <div class="buy-price">
      ${product.originalPrice ? `<small>${NLS.formatMoney(product.originalPrice)}</small>` : ''}
      <strong>${NLS.formatMoney(product.price)}</strong>
      ${product.discountUntil ? `<span class="discount-until"><i class="fa-regular fa-clock"></i> Desconto termina em ${NLS.timeLeft(product.discountUntil)}</span>` : ''}
    </div>
    ${marketTemplate(product)}`;

  if (product.isOwner) {
    return `
      <section class="panel buy-box">
        ${price}
        <div class="info-box blue"><i class="fa-solid fa-circle-info"></i><span>Este anúncio é seu. Compradores veem aqui os botões de compra.</span></div>
        <div class="buy-actions">
          <a class="btn btn-primary btn-lg" href="menu/anuncio.html?editar=${product.id}"><i class="fa-solid fa-pen"></i> Editar anúncio</a>
          <a class="btn btn-secondary" href="pedidos.html?tab=vendas"><i class="fa-solid fa-store"></i> Ver minhas vendas</a>
        </div>
      </section>`;
  }

  const available = product.stock > 0 && product.status === 'Ativo';
  const maxQuantity = Math.min(product.stock, Settings.MaxQuantity);
  const actions = available
    ? `
      <div class="qty-row">
        <span>Quantidade <small class="muted">(${plural(product.stock, 'disponível', 'disponíveis')})</small></span>
        <div class="qty-control">
          <button type="button" data-qty="-1" aria-label="Diminuir">−</button>
          <input type="number" id="qtyInput" value="1" min="1" max="${maxQuantity}" aria-label="Quantidade">
          <button type="button" data-qty="1" aria-label="Aumentar">+</button>
        </div>
      </div>
      <div class="buy-total"><span>Total</span><strong id="buyTotal">${NLS.formatMoney(product.price)}</strong></div>
      <div class="buy-actions">
        <button type="button" class="btn btn-promo btn-lg" id="buyNow"><i class="fa-solid fa-bolt"></i> Comprar agora</button>
        <div class="buy-secondary">
          <button type="button" class="btn btn-secondary" id="addCart"><i class="fa-solid fa-cart-plus"></i> Adicionar ao carrinho</button>
          <button type="button" class="btn btn-ghost favorite-toggle ${product.favorited ? 'on' : ''}" id="favoriteToggle" aria-label="Favoritar"><i class="fa-${product.favorited ? 'solid' : 'regular'} fa-heart"></i></button>
        </div>
      </div>`
    : '<div class="sold-out"><i class="fa-solid fa-box-open"></i> Esgotado no momento</div>';

  return `<section class="panel buy-box">${price}${actions}</section>`;
}

function guaranteeTemplate(product) {
  return `
    <div class="info-box guarantee">
      <i class="fa-solid fa-shield-halved"></i>
      <div>
        <strong>Compra garantida</strong>
        Seu dinheiro fica retido pela NLS até você confirmar o recebimento. Não recebeu ou veio diferente? Abra um problema no pedido e reembolsamos.
        <a href="ajuda.html#disputas" class="link-more" style="margin-top:6px">Como funciona</a>
      </div>
    </div>
    <div class="info-box blue guarantee">
      <i class="fa-solid fa-hourglass-half"></i>
      <div>
        <strong>Prazos deste anúncio</strong>
        ${product.deliveryType === 'automatica' ? 'Entrega imediata após o pagamento.' : 'Entrega em até 48h; se atrasar, você pode cancelar e receber de volta.'}
        Liberação ao vendedor em ${releaseDays(product.category)} dias após a entrega.
      </div>
    </div>`;
}

function sellerTemplate(product) {
  return `
    <section class="panel seller-card" id="sellerCard">
      <a class="seller-top" href="vendedor.html?id=${product.sellerId}">
        <img src="${escape(NLS.imagePath(product.sellerPhoto))}" alt="">
        <div>
          <strong>${escape(product.sellerName)} ${product.sellerVerified ? '<i class="fa-solid fa-circle-check verified-badge" title="Vendedor verificado"></i>' : ''}</strong>
          <small><span class="online-dot" id="sellerOnline"></span> <span id="sellerOnlineText">Carregando...</span></small>
        </div>
      </a>
      <div class="seller-facts" id="sellerFacts"><div class="skeleton" style="height:80px"></div></div>
      <a class="btn btn-ghost btn-sm" href="vendedor.html?id=${product.sellerId}">Ver perfil e avaliações</a>
    </section>`;
}

function questionsTemplate() {
  return `
    <section class="panel" id="perguntas">
      <div class="section-header"><div><span class="section-tag"><i class="fa-regular fa-circle-question"></i> Perguntas</span><h2>Tire suas dúvidas com o vendedor</h2><p>As respostas ficam públicas e ajudam outros compradores.</p></div></div>
      <div id="questionFormArea"></div>
      <div class="question-list" id="questionList"><div class="skeleton" style="height:90px"></div></div>
    </section>`;
}

function reviewsTemplate() {
  return `
    <section class="panel" id="avaliacoes">
      <div class="section-header"><div><span class="section-tag gold"><i class="fa-solid fa-star"></i> Avaliações</span><h2>O que dizem os compradores</h2></div></div>
      <div id="reviewArea"><div class="skeleton" style="height:90px"></div></div>
    </section>`;
}

// Rendering

function renderBreadcrumb(product) {
  const crumbs = ['<a href="home.html">Início</a>', '<a href="busca.html">Anúncios</a>'];
  if (product.game) crumbs.push(`<a href="busca.html?game=${encodeURIComponent(product.game)}">${escape(product.game)}</a>`);
  crumbs.push(`<a href="busca.html?${product.game ? `game=${encodeURIComponent(product.game)}&` : ''}category=${encodeURIComponent(product.category)}">${escape(Settings.CategoryLabels[product.category] || product.category)}</a>`);
  crumbs.push(`<span>${escape(product.title)}</span>`);

  Breadcrumb.innerHTML = crumbs.join('<i class="fa-solid fa-chevron-right"></i>');
}

function renderProduct(product) {
  document.title = `${product.title} | NLS Shop`;
  renderBreadcrumb(product);

  ProductRoot.innerHTML = `
    <div class="product-layout">
      <div class="product-main">
        ${headingTemplate(product)}
        ${galleryTemplate(product)}
        ${statsTemplate(product)}
        ${descriptionTemplate(product)}
        ${questionsTemplate()}
        ${reviewsTemplate()}
      </div>
      <aside class="product-side">
        ${buyBoxTemplate(product)}
        ${sellerTemplate(product)}
        ${guaranteeTemplate(product)}
      </aside>
    </div>`;

  bindBuyBox();
}

// Seller

async function loadSeller(product) {
  try {
    const { user } = await NLS.request(`/api/users/${product.sellerId}`);
    State.seller = user;

    document.getElementById('sellerOnline').classList.toggle('on', user.online);
    document.getElementById('sellerOnlineText').textContent = user.online ? 'Online agora' : 'Offline';
    document.getElementById('sellerFacts').innerHTML = `
      <div><span>Membro desde</span><strong>${memberSince(user.createdAt)}</strong></div>
      <div><span>Avaliações positivas</span><strong class="${user.positivePercent >= 80 ? 'good' : ''}">${user.positivePercent === null ? 'Sem avaliações' : `${user.positivePercent}%`}</strong></div>
      <div><span>Nota média</span><strong>${user.rating === null ? '-' : `${user.rating.toFixed(1)} ★ (${user.reviewsCount})`}</strong></div>
      <div><span>Vendas</span><strong>${user.salesCount}</strong></div>
      <div><span>Identidade</span><strong class="${user.verified ? 'good' : ''}">${user.verified ? 'Verificada' : 'Não verificada'}</strong></div>`;

    MoreTitle.textContent = `Mais anúncios de ${user.displayName}`;
    MoreLink.href = `vendedor.html?id=${user.id}`;
  } catch {
    document.getElementById('sellerFacts').innerHTML = '<span class="muted">Não foi possível carregar o vendedor.</span>';
  }
}

async function loadMoreFromSeller(product) {
  try {
    const data = await NLS.request(`/api/products?sellerId=${product.sellerId}&limit=${Settings.MoreLimit}&sort=best_selling`);
    const others = data.products.filter((item) => item.id !== product.id).slice(0, Settings.MoreLimit - 1);
    if (!others.length) return;

    MoreGrid.innerHTML = others.map(NLS.productCard).join('');
    MoreSection.classList.remove('hidden');
  } catch {
    MoreSection.classList.add('hidden');
  }
}

// Questions

function renderQuestionForm(product) {
  const area = document.getElementById('questionFormArea');
  const user = NLS.getUser();

  if (product.isOwner) {
    area.innerHTML = '<div class="info-box blue" style="margin-bottom:18px"><i class="fa-solid fa-reply"></i><span>Responda as perguntas abaixo: respostas rápidas aumentam suas vendas.</span></div>';
    return;
  }

  if (!user || !NLS.getToken()) {
    const next = encodeURIComponent(`produto.html?id=${product.id}#perguntas`);
    area.innerHTML = `<div class="info-box blue" style="margin-bottom:18px"><i class="fa-solid fa-right-to-bracket"></i><span><a href="index.html?next=${next}" class="link-more">Entre na sua conta</a> para fazer uma pergunta ao vendedor.</span></div>`;
    return;
  }

  area.innerHTML = `
    <form class="question-form" id="questionForm">
      <input class="input" id="questionInput" maxlength="500" placeholder="Escreva sua pergunta (ex.: a conta tem e-mail de recuperação?)" aria-label="Sua pergunta">
      <button type="submit" class="btn btn-primary"><i class="fa-regular fa-paper-plane"></i> Perguntar</button>
    </form>`;

  document.getElementById('questionForm').addEventListener('submit', async (event) => {
    event.preventDefault();

    const input = document.getElementById('questionInput');
    const body = input.value.trim();
    if (body.length < 3) {
      NLS.toast('Escreva uma pergunta um pouco maior.', 'error');
      return;
    }

    const button = event.submitter;
    button.disabled = true;
    try {
      await NLS.request(`/api/products/${product.id}/questions`, { method: 'POST', body: { body } });
      input.value = '';
      NLS.toast('Pergunta enviada! O vendedor foi notificado.', 'success');
      loadQuestions(product);
    } catch (error) {
      NLS.toast(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
}

function questionTemplate(question, product) {
  const answer = question.answer
    ? `<div class="answer"><small><i class="fa-solid fa-store"></i> Resposta de ${escape(question.sellerName)} · ${NLS.timeAgo(question.answeredAt)}</small>${escape(question.answer)}</div>`
    : product.isOwner
      ? `<form class="answer-form" data-answer="${question.id}"><input class="input" maxlength="500" placeholder="Escreva sua resposta" aria-label="Resposta"><button type="submit" class="btn btn-primary btn-sm">Responder</button></form>`
      : '<span class="answer-pending">Aguardando resposta do vendedor</span>';

  return `
    <article class="question-item">
      <header><strong>${escape(question.userName)}</strong><span>${NLS.timeAgo(question.createdAt)}</span></header>
      <p class="question-body">${escape(question.body)}</p>
      ${answer}
    </article>`;
}

async function loadQuestions(product) {
  const list = document.getElementById('questionList');

  try {
    const data = await NLS.request(`/api/products/${product.id}/questions`);
    list.innerHTML = data.questions.length
      ? data.questions.map((question) => questionTemplate(question, product)).join('')
      : '<div class="empty-state" style="padding:24px"><i class="fa-regular fa-comment-dots"></i><span>Ninguém perguntou nada ainda. Seja o primeiro!</span></div>';
  } catch {
    list.innerHTML = '<span class="muted">Não foi possível carregar as perguntas.</span>';
  }
}

function bindAnswers(product) {
  document.getElementById('questionList').addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-answer]');
    if (!form) return;

    event.preventDefault();
    const answer = form.querySelector('input').value.trim();
    if (!answer) return;

    try {
      await NLS.request(`/api/questions/${form.dataset.answer}/answer`, { method: 'POST', body: { answer } });
      NLS.toast('Resposta publicada.', 'success');
      loadQuestions(product);
    } catch (error) {
      NLS.toast(error.message, 'error');
    }
  });
}

// Reviews

async function loadReviews(product) {
  const area = document.getElementById('reviewArea');

  try {
    const data = await NLS.request(`/api/products/${product.id}/reviews`);
    if (!data.reviews.length) {
      area.innerHTML = '<div class="empty-state" style="padding:24px"><i class="fa-regular fa-star"></i><span>Este anúncio ainda não tem avaliações. Elas aparecem depois que o comprador confirma o recebimento.</span></div>';
      return;
    }

    const average = data.reviews.reduce((sum, review) => sum + review.rating, 0) / data.reviews.length;
    area.innerHTML = `
      <div class="reviews-summary">
        <span class="big">${average.toFixed(1)}</span>
        <div>${NLS.stars(average)}<div class="muted" style="font-size:13px">${plural(data.reviews.length, 'avaliação', 'avaliações')} de compras confirmadas</div></div>
      </div>
      <div class="review-list">
        ${data.reviews.map((review) => `
          <article class="review-item">
            <img src="${escape(NLS.imagePath(review.reviewerPhoto))}" alt="">
            <div>
              <header><strong>${escape(review.reviewerName)}</strong>${NLS.stars(review.rating)}<small>${NLS.timeAgo(review.createdAt)}</small></header>
              <p>${escape(review.comment)}</p>
            </div>
          </article>`).join('')}
      </div>`;
  } catch {
    area.innerHTML = '<span class="muted">Não foi possível carregar as avaliações.</span>';
  }
}

// Buy Box

function setQuantity(value) {
  const product = State.product;
  const max = Math.min(product.stock, Settings.MaxQuantity);
  const quantity = Math.min(Math.max(1, Math.round(Number(value) || 1)), max);

  State.quantity = quantity;
  document.getElementById('qtyInput').value = quantity;
  document.getElementById('buyTotal').textContent = NLS.formatMoney(product.price * quantity);
  document.querySelector('[data-qty="-1"]').disabled = quantity <= 1;
  document.querySelector('[data-qty="1"]').disabled = quantity >= max;
}

function bindBuyBox() {
  const product = State.product;
  const qtyInput = document.getElementById('qtyInput');
  if (!qtyInput) return;

  setQuantity(1);

  document.querySelectorAll('[data-qty]').forEach((button) => {
    button.addEventListener('click', () => setQuantity(State.quantity + Number(button.dataset.qty)));
  });
  qtyInput.addEventListener('change', () => setQuantity(qtyInput.value));

  document.getElementById('addCart').addEventListener('click', async (event) => {
    event.currentTarget.disabled = true;
    await NLS.addToCart(product.id, State.quantity);
    event.currentTarget.disabled = false;
  });

  document.getElementById('favoriteToggle').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const favorited = await NLS.toggleFavorite(product.id);
    if (favorited === null) return;

    button.classList.toggle('on', favorited);
    button.innerHTML = `<i class="fa-${favorited ? 'solid' : 'regular'} fa-heart"></i>`;
  });

  document.getElementById('buyNow').addEventListener('click', () => {
    if (!NLS.requireAuth()) return;
    openCheckout();
  });
}

// Checkout

function checkoutBody(product, quantity) {
  const user = NLS.getUser() || { balance: 0 };
  const installments = Settings.InstallmentRates.map((rate, index) => {
    const count = index + 1;
    const fee = rate ? ` (+${NLS.formatMoney(rate)} de juros)` : ' sem juros';
    return `<option value="${count}">${count}x${fee}</option>`;
  }).join('');

  return `
    <div class="modal-product">
      <img src="${escape(NLS.imagePath(product.image))}" alt="">
      <div><strong>${escape(product.title)}</strong><div class="muted" style="font-size:12px">${quantity}x ${NLS.formatMoney(product.price)} · vendido por ${escape(product.sellerName)}</div></div>
    </div>
    <div class="field">
      <span class="field-label">Forma de pagamento</span>
      <div class="pay-options">
        <button type="button" class="pay-option" data-method="saldo"><i class="fa-solid fa-wallet"></i>Saldo NLS<small>${NLS.formatMoney(user.balance)}</small></button>
        <button type="button" class="pay-option active" data-method="pix"><i class="fa-brands fa-pix"></i>Pix<small>aprovação imediata</small></button>
        <button type="button" class="pay-option" data-method="cartao"><i class="fa-regular fa-credit-card"></i>Cartão<small>até 5x</small></button>
      </div>
    </div>
    <div class="field hidden" id="installmentField">
      <label for="installmentSelect">Parcelas</label>
      <select id="installmentSelect">${installments}</select>
    </div>
    <div class="field">
      <label for="couponInput">Cupom de desconto (opcional)</label>
      <div class="coupon-row">
        <input class="input" id="couponInput" placeholder="Ex.: NLS10" maxlength="40">
        <button type="button" class="btn btn-secondary btn-sm" id="couponApply">Aplicar</button>
      </div>
    </div>
    <div class="summary-lines" id="summaryLines"></div>
    <small class="muted"><i class="fa-solid fa-lock"></i> Pagamento simulado para o TCC. O valor fica protegido até você confirmar o recebimento.</small>`;
}

function openCheckout() {
  const product = State.product;
  const quantity = State.quantity;
  const subtotal = Number((product.price * quantity).toFixed(2));
  const checkout = {
    method: 'pix',
    installments: 1,
    coupon: '',
    discount: 0,
  };

  function totals() {
    const fee = checkout.method === 'cartao' ? Settings.InstallmentRates[checkout.installments - 1] : 0;
    return { fee, total: Math.max(0, Number((subtotal - checkout.discount + fee).toFixed(2))) };
  }

  function renderSummary(root) {
    const { fee, total } = totals();
    const user = NLS.getUser() || { balance: 0 };
    const lowBalance = checkout.method === 'saldo' && Number(user.balance) < total;

    root.querySelector('#summaryLines').innerHTML = `
      <div><span>Subtotal (${quantity} ${quantity > 1 ? 'itens' : 'item'})</span><strong>${NLS.formatMoney(subtotal)}</strong></div>
      ${checkout.discount ? `<div class="discount"><span>Cupom ${escape(checkout.coupon)}</span><strong>- ${NLS.formatMoney(checkout.discount)}</strong></div>` : ''}
      ${fee ? `<div><span>Juros do parcelamento</span><strong>${NLS.formatMoney(fee)}</strong></div>` : ''}
      <div><span>Taxa da plataforma</span><strong>Paga pelo vendedor</strong></div>
      <div class="total"><span>Total a pagar</span><strong>${NLS.formatMoney(total)}</strong></div>
      ${checkout.method === 'cartao' && checkout.installments > 1 ? `<div><span>Parcelas</span><strong>${checkout.installments}x de ${NLS.formatMoney(total / checkout.installments)}</strong></div>` : ''}
      ${lowBalance ? `<div style="color:var(--danger)"><span style="color:inherit">Saldo insuficiente</span><a href="conta.html" class="link-more">Recarregar</a></div>` : ''}`;

    root.querySelector('[data-action="confirm"]').disabled = lowBalance;
  }

  function onOpen(root) {
    renderSummary(root);

    root.querySelectorAll('[data-method]').forEach((button) => {
      button.addEventListener('click', () => {
        checkout.method = button.dataset.method;
        root.querySelectorAll('[data-method]').forEach((item) => item.classList.toggle('active', item === button));
        root.querySelector('#installmentField').classList.toggle('hidden', checkout.method !== 'cartao');
        if (checkout.method !== 'cartao') checkout.installments = 1;
        root.querySelector('#installmentSelect').value = String(checkout.installments);
        renderSummary(root);
      });
    });

    root.querySelector('#installmentSelect').addEventListener('change', (event) => {
      checkout.installments = Number(event.target.value);
      renderSummary(root);
    });

    root.querySelector('#couponApply').addEventListener('click', async () => {
      const code = root.querySelector('#couponInput').value.trim();

      if (!code) {
        checkout.coupon = '';
        checkout.discount = 0;
        renderSummary(root);
        return;
      }

      try {
        const data = await NLS.request('/api/checkout/coupon', { method: 'POST', body: { code, subtotal } });
        checkout.coupon = data.code;
        checkout.discount = data.discount;
        NLS.toast(`Cupom aplicado: ${data.label}.`, 'success');
      } catch (error) {
        checkout.coupon = '';
        checkout.discount = 0;
        NLS.toast(error.message, 'error');
      }

      renderSummary(root);
    });
  }

  async function onConfirm() {
    const { fee } = totals();

    try {
      const data = await NLS.request('/api/checkout', {
        method: 'POST',
        body: {
          items: [{ productId: product.id, quantity }],
          paymentMethod: checkout.method,
          installments: checkout.installments,
          installmentFee: fee,
          coupon: checkout.coupon,
        },
      });

      NLS.updateUser(data.user);
      return data.order.code;
    } catch (error) {
      NLS.toast(error.message, 'error');
      return false;
    }
  }

  NLS.modal({
    title: 'Finalizar compra',
    body: checkoutBody(product, quantity),
    confirmText: 'Pagar e finalizar',
    variant: 'promo',
    onOpen,
    onConfirm,
  }).then((code) => {
    if (typeof code !== 'string') return;

    NLS.toast('Compra realizada! Acompanhe a entrega no pedido.', 'success');
    window.location.href = `pedido.html?code=${encodeURIComponent(code)}`;
  });
}

// Core

async function init() {
  if (!ProductId) {
    ProductRoot.innerHTML = errorState('Anúncio não informado', 'Volte para a busca e escolha um anúncio.');
    return;
  }

  try {
    const { product } = await NLS.request(`/api/products/${ProductId}`);
    State.product = product;
  } catch (error) {
    ProductRoot.innerHTML = errorState('Anúncio indisponível', error.message);
    return;
  }

  const product = State.product;
  renderProduct(product);
  renderQuestionForm(product);
  bindAnswers(product);
  NLS.bindProductCards(MoreGrid);

  loadSeller(product);
  loadQuestions(product);
  loadReviews(product);
  loadMoreFromSeller(product);

  if (window.location.hash === '#perguntas') setTimeout(() => document.getElementById('perguntas').scrollIntoView({ behavior: 'smooth' }), 300);
}

init();
