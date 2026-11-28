// Settings

const Settings = {
  PromoLimit: 4,
  BestLimit: 8,
  AutoLimit: 4,
  PopularGames: 6,
  TimerIntervalMs: 1000,
};

// Elements

const PopularGames = document.getElementById('popularGames');
const DailyDeal = document.getElementById('dailyDeal');
const HeroStats = document.getElementById('heroStats');
const GameGrid = document.getElementById('gameGrid');
const PromoSection = document.getElementById('promoSection');
const PromoGrid = document.getElementById('promoGrid');
const BestGrid = document.getElementById('bestGrid');
const BestMore = document.getElementById('bestMore');
const CategoryPills = document.getElementById('categoryPills');
const AutoGrid = document.getElementById('autoGrid');
const ReviewStrip = document.getElementById('reviewStrip');

// Helpers

function emptyState(icon, title, text) {
  return `<div class="empty-state"><i class="fa-solid ${icon}"></i><strong>${title}</strong><span>${text}</span></div>`;
}

async function loadProducts(query, grid, limit) {
  grid.innerHTML = NLS.skeletonCards(limit);

  try {
    const data = await NLS.request(`/api/products?${query}&limit=${limit}`);
    grid.innerHTML = data.products.length
      ? data.products.map(NLS.productCard).join('')
      : emptyState('fa-box-open', 'Nada por aqui ainda', 'Assim que novos anúncios chegarem, eles aparecem aqui.');
    return data.products;
  } catch (error) {
    grid.innerHTML = emptyState('fa-triangle-exclamation', 'Não foi possível carregar', error.message);
    return [];
  }
}

// Catalog

function renderCatalog(catalog) {
  PopularGames.innerHTML = catalog.games.slice(0, Settings.PopularGames).map((game) => `
    <a class="pill" href="busca.html?game=${encodeURIComponent(game.name)}">
      <img src="${NLS.escapeHtml(NLS.imagePath(game.cover))}" alt="">${NLS.escapeHtml(game.name)}
    </a>`).join('');

  GameGrid.innerHTML = catalog.games.length
    ? catalog.games.map((game) => `
      <a class="game-card" href="busca.html?game=${encodeURIComponent(game.name)}">
        <img src="${NLS.escapeHtml(NLS.imagePath(game.cover))}" alt="${NLS.escapeHtml(game.name)}" loading="lazy">
        <div class="game-card-info">
          <strong>${NLS.escapeHtml(game.name)}</strong>
          <span>${game.count} anúncio${game.count > 1 ? 's' : ''} · a partir de ${NLS.formatMoney(game.minPrice)}</span>
        </div>
      </a>`).join('')
    : emptyState('fa-gamepad', 'Nenhum jogo com anúncios', 'Seja o primeiro a anunciar.');

  HeroStats.querySelector('[data-stat="products"]').textContent = catalog.total;
  HeroStats.querySelector('[data-stat="games"]').textContent = catalog.games.length;
  HeroStats.querySelector('[data-stat="price"]').textContent = catalog.minPrice === null ? '-' : NLS.formatMoney(catalog.minPrice);
}

// Daily Deal

function startDealTimer(card, until) {
  const timer = card.querySelector('[data-deal-timer]');
  if (!timer || !until) return;

  const tick = () => {
    timer.innerHTML = `<i class="fa-regular fa-clock"></i> termina em ${NLS.timeLeft(until)}`;
  };

  tick();
  setInterval(tick, Settings.TimerIntervalMs * 30);
}

function renderDeal(products) {
  const deal = [...products].sort((a, b) => b.discountPercent - a.discountPercent)[0];

  if (!deal) {
    DailyDeal.outerHTML = '<div class="daily-deal"><span class="deal-label">Ofertas</span><h3>Nenhuma promoção ativa agora.</h3><p>Volte mais tarde ou veja os mais vendidos.</p></div>';
    return;
  }

  const link = document.createElement('a');
  link.className = 'daily-deal';
  link.href = `produto.html?id=${deal.id}`;
  link.innerHTML = `
    <span class="deal-label">-${deal.discountPercent}% hoje</span>
    <div class="deal-image"><img src="${NLS.escapeHtml(NLS.imagePath(deal.image))}" alt=""></div>
    <h3>${NLS.escapeHtml(deal.title)}</h3>
    <div class="deal-footer">
      <div class="deal-price">
        <small>${NLS.formatMoney(deal.originalPrice)}</small>
        <strong>${NLS.formatMoney(deal.price)}</strong>
      </div>
      <span class="deal-timer" data-deal-timer></span>
    </div>`;
  DailyDeal.replaceWith(link);

  startDealTimer(link, deal.discountUntil);
}

// Reviews

async function loadReviews() {
  try {
    const data = await NLS.request('/api/reviews/recent');
    ReviewStrip.innerHTML = data.reviews.length
      ? data.reviews.map((review) => `
        <article class="review-card">
          <header>
            <img src="${NLS.escapeHtml(NLS.imagePath(review.reviewerPhoto))}" alt="">
            <div><strong>${NLS.escapeHtml(review.reviewerName)}</strong><small>${NLS.timeAgo(review.createdAt)}</small></div>
          </header>
          ${NLS.stars(review.rating)}
          <p>${NLS.escapeHtml(review.comment)}</p>
          ${review.productId ? `<a href="produto.html?id=${review.productId}">${NLS.escapeHtml(review.productTitle || 'Ver anúncio')} · ${NLS.escapeHtml(review.targetName)}</a>` : ''}
        </article>`).join('')
      : emptyState('fa-star', 'Ainda sem avaliações', 'As primeiras avaliações aparecem aqui.');
  } catch {
    ReviewStrip.innerHTML = '';
  }
}

// Best Sellers

function bindCategoryPills() {
  CategoryPills.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-category]');
    if (!pill) return;

    CategoryPills.querySelectorAll('.pill').forEach((item) => item.classList.toggle('active', item === pill));

    const category = pill.dataset.category;
    const filter = category ? `&category=${encodeURIComponent(category)}` : '';
    BestMore.href = `busca.html?sort=best_selling${filter}`;
    loadProducts(`sort=best_selling${filter}`, BestGrid, Settings.BestLimit);
  });
}

// Core

async function init() {
  [PromoGrid, BestGrid, AutoGrid].forEach(NLS.bindProductCards);
  bindCategoryPills();

  document.addEventListener('nls:catalog', (event) => renderCatalog(event.detail));
  if (NLSLayout.getCatalog()) renderCatalog(NLSLayout.getCatalog());

  const promos = await loadProductsWithDiscount();
  renderDeal(promos);

  loadProducts('sort=best_selling', BestGrid, Settings.BestLimit);
  loadProducts('delivery=automatica&sort=best_selling', AutoGrid, Settings.AutoLimit);
  loadReviews();
}

async function loadProductsWithDiscount() {
  PromoGrid.innerHTML = NLS.skeletonCards(Settings.PromoLimit);

  try {
    const data = await NLS.request('/api/products?sort=relevance&limit=60');
    const promos = data.products.filter((product) => product.discountPercent > 0 && product.originalPrice);

    if (!promos.length) {
      PromoSection.hidden = true;
      return [];
    }

    PromoGrid.innerHTML = promos.slice(0, Settings.PromoLimit).map(NLS.productCard).join('');
    return promos;
  } catch (error) {
    PromoGrid.innerHTML = emptyState('fa-triangle-exclamation', 'Não foi possível carregar', error.message);
    return [];
  }
}

init();
