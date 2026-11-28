// Settings

const Settings = {
  ProductLimit: 60,
};

// Elements

const Breadcrumb = document.getElementById('breadcrumb');
const ProfileHero = document.getElementById('profileHero');
const ProductsCount = document.getElementById('productsCount');
const ReviewsCount = document.getElementById('reviewsCount');
const SortSelect = document.getElementById('sortSelect');
const ProductGrid = document.getElementById('productGrid');
const RatingOverview = document.getElementById('ratingOverview');
const ReviewList = document.getElementById('reviewList');
const Tabs = document.querySelectorAll('[data-tab]');

// State

const SellerId = Number(new URLSearchParams(window.location.search).get('id'));

// Helpers

function escape(value) {
  return NLS.escapeHtml(value);
}

function plural(count, singular, pluralWord) {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

function memberSince(value) {
  const date = NLS.parseDate(value);
  if (!date) return '-';

  return date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

function emptyState(icon, title, text) {
  return `<div class="empty-state"><i class="fa-solid ${icon}"></i><strong>${escape(title)}</strong><span>${escape(text)}</span></div>`;
}

// Profile

function renderProfile(user) {
  document.title = `${user.displayName} | NLS Shop`;
  Breadcrumb.innerHTML = `<a href="home.html">Início</a><i class="fa-solid fa-chevron-right"></i><a href="busca.html">Anúncios</a><i class="fa-solid fa-chevron-right"></i><span>${escape(user.displayName)}</span>`;

  ProfileHero.innerHTML = `
    <div class="profile-photo">
      <img src="${escape(NLS.imagePath(user.photo))}" alt="Foto de ${escape(user.displayName)}">
      <span class="online-dot ${user.online ? 'on' : ''}" title="${user.online ? 'Online' : 'Offline'}"></span>
    </div>
    <div class="profile-info">
      <h1>${escape(user.displayName)} ${user.verified ? '<i class="fa-solid fa-circle-check verified-badge" title="Identidade verificada"></i>' : ''}</h1>
      <div class="profile-meta">
        <span class="chip ${user.online ? 'green' : 'blue'}"><i class="fa-solid fa-circle" style="font-size:8px"></i> ${user.online ? 'Online agora' : 'Offline'}</span>
        <span class="chip blue"><i class="fa-regular fa-calendar"></i> Membro desde ${escape(memberSince(user.createdAt))}</span>
        ${user.verified ? '<span class="chip green"><i class="fa-solid fa-id-card"></i> Identidade verificada</span>' : '<span class="chip blue"><i class="fa-regular fa-id-card"></i> Identidade não verificada</span>'}
      </div>
      <div class="profile-stats">
        <div class="profile-stat"><strong>${user.salesCount}</strong><span>vendas</span></div>
        <div class="profile-stat"><strong>${user.positivePercent === null ? '-' : `${user.positivePercent}%`}</strong><span>avaliações positivas</span></div>
        <div class="profile-stat"><strong>${user.rating === null ? '-' : user.rating.toFixed(1)}</strong><span>nota média (${plural(user.reviewsCount, 'avaliação', 'avaliações')})</span></div>
        <div class="profile-stat"><strong>${user.productsCount}</strong><span>anúncios ativos</span></div>
      </div>
    </div>`;

  ProductsCount.textContent = user.productsCount;
  ReviewsCount.textContent = user.reviewsCount;
}

// Products

async function loadProducts() {
  ProductGrid.innerHTML = NLS.skeletonCards(4);

  try {
    const data = await NLS.request(`/api/products?sellerId=${SellerId}&sort=${SortSelect.value}&limit=${Settings.ProductLimit}`);
    ProductGrid.innerHTML = data.products.length
      ? data.products.map(NLS.productCard).join('')
      : emptyState('fa-store-slash', 'Nenhum anúncio ativo', 'Este vendedor não tem anúncios disponíveis no momento.');
  } catch (error) {
    ProductGrid.innerHTML = emptyState('fa-triangle-exclamation', 'Não foi possível carregar', error.message);
  }
}

// Reviews

function renderOverview(reviews) {
  if (!reviews.length) {
    RatingOverview.innerHTML = '';
    return;
  }

  const average = reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
  const bars = [5, 4, 3, 2, 1].map((stars) => {
    const count = reviews.filter((review) => review.rating === stars).length;
    const percent = Math.round((count / reviews.length) * 100);

    return `<div class="rating-bar"><span>${stars} <i class="fa-solid fa-star" style="color:var(--accent)"></i></span><div class="track"><div class="fill" style="width:${percent}%"></div></div><span>${count}</span></div>`;
  }).join('');

  RatingOverview.innerHTML = `
    <div class="rating-score">
      <strong>${average.toFixed(1)}</strong>
      ${NLS.stars(average)}
      <small>${plural(reviews.length, 'avaliação', 'avaliações')}</small>
    </div>
    <div class="rating-bars">${bars}</div>`;
}

async function loadReviews() {
  try {
    const data = await NLS.request(`/api/users/${SellerId}/reviews`);
    renderOverview(data.reviews);

    ReviewList.innerHTML = data.reviews.length
      ? data.reviews.map((review) => `
        <article class="seller-review">
          <header>
            <img src="${escape(NLS.imagePath(review.reviewerPhoto))}" alt="">
            <div><strong>${escape(review.reviewerName)}</strong><small>${NLS.timeAgo(review.createdAt)}</small></div>
          </header>
          ${NLS.stars(review.rating)}
          <p>${escape(review.comment)}</p>
          ${review.productId ? `<a href="produto.html?id=${review.productId}"><i class="fa-solid fa-tag"></i> ${escape(review.productTitle || 'Ver anúncio')}</a>` : ''}
        </article>`).join('')
      : emptyState('fa-star', 'Sem avaliações ainda', 'As avaliações aparecem depois que os compradores confirmam o recebimento.');
  } catch (error) {
    ReviewList.innerHTML = emptyState('fa-triangle-exclamation', 'Não foi possível carregar', error.message);
  }
}

// Tabs

function showTab(name) {
  Tabs.forEach((tab) => {
    const active = tab.dataset.tab === name;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    document.getElementById(`tab-${tab.dataset.tab}`).classList.toggle('hidden', !active);
  });

  history.replaceState(null, '', `vendedor.html?id=${SellerId}${name === 'avaliacoes' ? '#avaliacoes' : ''}`);
}

// Core

async function init() {
  if (!SellerId) {
    ProfileHero.innerHTML = emptyState('fa-user-slash', 'Vendedor não informado', 'Volte e escolha um vendedor.');
    return;
  }

  try {
    const { user } = await NLS.request(`/api/users/${SellerId}`);
    renderProfile(user);
  } catch (error) {
    ProfileHero.innerHTML = emptyState('fa-user-slash', 'Vendedor não encontrado', error.message);
    document.querySelector('.profile-tabs').classList.add('hidden');
    document.getElementById('tab-anuncios').classList.add('hidden');
    return;
  }

  NLS.bindProductCards(ProductGrid);
  Tabs.forEach((tab) => tab.addEventListener('click', () => showTab(tab.dataset.tab)));
  SortSelect.addEventListener('change', loadProducts);

  if (window.location.hash === '#avaliacoes') showTab('avaliacoes');

  loadProducts();
  loadReviews();
}

init();
