// Settings

const Settings = {
  PageSize: 24,
  PageWindow: 2,
  FilterKeys: ['q', 'game', 'category', 'minPrice', 'maxPrice', 'delivery', 'sort', 'page'],
  CategoryLabels: {
    Conta: 'Contas',
    Moeda: 'Moedas',
    Item: 'Itens',
    Skin: 'Skins',
    Serviço: 'Serviços',
  },
  CategoryIcons: {
    Conta: 'fa-user-shield',
    Moeda: 'fa-coins',
    Item: 'fa-cube',
    Skin: 'fa-wand-magic-sparkles',
    Serviço: 'fa-handshake',
  },
  DeliveryLabels: {
    automatica: 'Entrega automática',
    manual: 'Entrega manual',
  },
  SortLabels: {
    relevance: 'Mais relevantes',
    best_selling: 'Mais vendidos',
    price_asc: 'Menor preço',
    price_desc: 'Maior preço',
    rating: 'Melhor avaliados',
    recent: 'Mais recentes',
  },
};

// Elements

const Breadcrumb = document.getElementById('breadcrumb');
const GameCover = document.getElementById('gameCover');
const ResultTitle = document.getElementById('resultTitle');
const ResultCount = document.getElementById('resultCount');
const SortSelect = document.getElementById('sortSelect');
const ActiveFilters = document.getElementById('activeFilters');
const FiltersPanel = document.getElementById('filtersPanel');
const FiltersBackdrop = document.getElementById('filtersBackdrop');
const FilterToggle = document.getElementById('filterToggle');
const FilterCount = document.getElementById('filterCount');
const GameList = document.getElementById('gameList');
const CategoryList = document.getElementById('categoryList');
const DeliveryList = document.getElementById('deliveryList');
const PriceForm = document.getElementById('priceForm');
const MinPrice = document.getElementById('minPrice');
const MaxPrice = document.getElementById('maxPrice');
const ResultGrid = document.getElementById('resultGrid');
const Pagination = document.getElementById('pagination');

// State

const State = {
  filters: {},
  catalog: null,
  requestId: 0,
};

// Helpers

function readFilters() {
  const params = new URLSearchParams(window.location.search);
  const filters = {};

  for (const key of Settings.FilterKeys) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }

  return filters;
}

function filtersToQuery(filters) {
  const params = new URLSearchParams();

  for (const key of Settings.FilterKeys) {
    if (filters[key]) params.set(key, filters[key]);
  }

  return params.toString();
}

function setFilters(changes, keepPage = false) {
  const next = { ...State.filters, ...changes };
  if (!keepPage) delete next.page;

  for (const key of Object.keys(next)) {
    if (!next[key]) delete next[key];
  }

  State.filters = next;
  const query = filtersToQuery(next);
  history.pushState(null, '', query ? `busca.html?${query}` : 'busca.html');

  closeFilters();
  render();
}

function categoryLabel(name) {
  return Settings.CategoryLabels[name] || name;
}

function activeCount() {
  return ['q', 'game', 'category', 'minPrice', 'maxPrice', 'delivery'].filter((key) => State.filters[key]).length;
}

// Filters Panel

function openFilters() {
  document.body.classList.add('filters-open');
  FiltersPanel.classList.add('open');
  FiltersBackdrop.classList.add('open');
}

function closeFilters() {
  document.body.classList.remove('filters-open');
  FiltersPanel.classList.remove('open');
  FiltersBackdrop.classList.remove('open');
}

function renderGameList() {
  if (!State.catalog) return;

  const current = State.filters.game || '';
  const options = [`<button type="button" class="filter-option ${current ? '' : 'active'}" data-game=""><span><i class="fa-solid fa-layer-group"></i> Todos os jogos</span><small>${State.catalog.total}</small></button>`];

  for (const game of State.catalog.games) {
    options.push(`
      <button type="button" class="filter-option ${current === game.name ? 'active' : ''}" data-game="${NLS.escapeHtml(game.name)}">
        <span><img src="${NLS.escapeHtml(NLS.imagePath(game.cover))}" alt="">${NLS.escapeHtml(game.name)}</span>
        <small>${game.count}</small>
      </button>`);
  }

  GameList.innerHTML = options.join('');
}

async function renderCategoryList() {
  const game = State.filters.game || '';
  const current = State.filters.category || '';

  try {
    const data = await NLS.request(`/api/catalog${game ? `?game=${encodeURIComponent(game)}` : ''}`);
    const total = data.categories.reduce((sum, category) => sum + category.count, 0);
    const options = [`<button type="button" class="filter-option ${current ? '' : 'active'}" data-category=""><span><i class="fa-solid fa-border-all"></i> Todas</span><small>${total}</small></button>`];

    for (const category of data.categories) {
      options.push(`
        <button type="button" class="filter-option ${current === category.name ? 'active' : ''}" data-category="${NLS.escapeHtml(category.name)}">
          <span><i class="fa-solid ${Settings.CategoryIcons[category.name] || 'fa-tag'}"></i>${NLS.escapeHtml(categoryLabel(category.name))}</span>
          <small>${category.count}</small>
        </button>`);
    }

    CategoryList.innerHTML = options.join('');
  } catch {
    CategoryList.innerHTML = '<span class="muted">Não foi possível carregar as categorias.</span>';
  }
}

function renderDeliveryList() {
  const current = State.filters.delivery || '';
  DeliveryList.querySelectorAll('[data-delivery]').forEach((button) => {
    button.classList.toggle('active', button.dataset.delivery === current);
  });
}

function renderActiveFilters() {
  const filters = State.filters;
  const chips = [];

  if (filters.q) chips.push(['q', `"${filters.q}"`]);
  if (filters.game) chips.push(['game', filters.game]);
  if (filters.category) chips.push(['category', categoryLabel(filters.category)]);
  if (filters.minPrice) chips.push(['minPrice', `A partir de ${NLS.formatMoney(filters.minPrice)}`]);
  if (filters.maxPrice) chips.push(['maxPrice', `Até ${NLS.formatMoney(filters.maxPrice)}`]);
  if (filters.delivery) chips.push(['delivery', Settings.DeliveryLabels[filters.delivery] || filters.delivery]);

  ActiveFilters.innerHTML = chips.length
    ? chips.map(([key, label]) => `<button type="button" class="chip removable" data-remove="${key}" title="Remover filtro">${NLS.escapeHtml(label)} <i class="fa-solid fa-xmark"></i></button>`).join('') +
      '<button type="button" class="clear-link" data-clear>Limpar filtros</button>'
    : '';

  FilterCount.textContent = activeCount();
  FilterCount.hidden = !activeCount();
}

function renderHeading(data) {
  const filters = State.filters;
  const game = filters.game;
  const category = filters.category ? categoryLabel(filters.category) : '';
  const gameInfo = game && State.catalog ? State.catalog.games.find((item) => item.name === game) : null;

  let title = 'Todos os anúncios';
  if (game && category) title = `${category} de ${game}`;
  else if (game) title = game;
  else if (category) title = category;
  if (filters.q) title = `Resultados para "${filters.q}"`;

  ResultTitle.textContent = title;
  document.title = `${title} | NLS Shop`;

  GameCover.classList.toggle('hidden', !gameInfo);
  if (gameInfo) GameCover.src = NLS.imagePath(gameInfo.cover);

  const crumbs = ['<a href="home.html">Início</a>', '<a href="busca.html">Anúncios</a>'];
  if (game) crumbs.push(`<a href="busca.html?game=${encodeURIComponent(game)}">${NLS.escapeHtml(game)}</a>`);
  if (category) crumbs.push(`<span>${NLS.escapeHtml(category)}</span>`);
  if (!game && !category) crumbs[crumbs.length - 1] = '<span>Anúncios</span>';
  Breadcrumb.innerHTML = crumbs.join('<i class="fa-solid fa-chevron-right"></i>');

  if (!data) return;

  ResultCount.innerHTML = data.total
    ? `<strong>${data.total}</strong> anúncio${data.total > 1 ? 's' : ''} a partir de <strong>${NLS.formatMoney(data.minPrice)}</strong>`
    : 'Nenhum anúncio encontrado';
}

// Results

function emptyResults() {
  const games = State.catalog ? State.catalog.games.slice(0, 5) : [];

  return `
    <div class="empty-state">
      <i class="fa-solid fa-magnifying-glass"></i>
      <strong>Não encontramos anúncios com esses filtros</strong>
      <span>Tente remover algum filtro, buscar por outro termo ou explorar um destes jogos:</span>
      <div class="suggestions">
        ${games.map((game) => `<a class="pill" href="busca.html?game=${encodeURIComponent(game.name)}"><img src="${NLS.escapeHtml(NLS.imagePath(game.cover))}" alt="">${NLS.escapeHtml(game.name)}</a>`).join('')}
      </div>
      <button type="button" class="btn btn-secondary" data-clear><i class="fa-solid fa-eraser"></i> Limpar filtros</button>
    </div>`;
}

function pageButton(page, label, current, disabled = false) {
  return `<button type="button" class="page-btn ${page === current ? 'active' : ''}" data-page="${page}" ${disabled ? 'disabled' : ''} aria-label="Página ${page}">${label}</button>`;
}

function renderPagination(page, pages) {
  if (pages <= 1) {
    Pagination.innerHTML = '';
    return;
  }

  const buttons = [pageButton(page - 1, '<i class="fa-solid fa-chevron-left"></i>', page, page <= 1)];
  const start = Math.max(1, page - Settings.PageWindow);
  const end = Math.min(pages, page + Settings.PageWindow);

  if (start > 1) buttons.push(pageButton(1, '1', page));
  if (start > 2) buttons.push('<span class="page-gap">…</span>');

  for (let index = start; index <= end; index += 1) buttons.push(pageButton(index, String(index), page));

  if (end < pages - 1) buttons.push('<span class="page-gap">…</span>');
  if (end < pages) buttons.push(pageButton(pages, String(pages), page));

  buttons.push(pageButton(page + 1, '<i class="fa-solid fa-chevron-right"></i>', page, page >= pages));
  Pagination.innerHTML = buttons.join('');
}

async function loadResults() {
  const requestId = ++State.requestId;
  const query = filtersToQuery({ ...State.filters, sort: State.filters.sort || 'relevance' });

  ResultGrid.innerHTML = NLS.skeletonCards(8);
  Pagination.innerHTML = '';

  try {
    const data = await NLS.request(`/api/products?${query}&limit=${Settings.PageSize}`);
    if (requestId !== State.requestId) return;

    renderHeading(data);
    ResultGrid.innerHTML = data.products.length ? data.products.map(NLS.productCard).join('') : emptyResults();
    renderPagination(data.page, data.pages);
  } catch (error) {
    if (requestId !== State.requestId) return;

    ResultCount.textContent = 'Não foi possível carregar os anúncios.';
    ResultGrid.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i><strong>Algo deu errado</strong><span>${NLS.escapeHtml(error.message)}</span></div>`;
  }
}

function render() {
  SortSelect.value = State.filters.sort || 'relevance';
  MinPrice.value = State.filters.minPrice || '';
  MaxPrice.value = State.filters.maxPrice || '';

  renderGameList();
  renderCategoryList();
  renderDeliveryList();
  renderActiveFilters();
  renderHeading(null);
  loadResults();
}

// Events

function bindEvents() {
  NLS.bindProductCards(ResultGrid);

  SortSelect.addEventListener('change', () => setFilters({ sort: SortSelect.value === 'relevance' ? '' : SortSelect.value }));

  GameList.addEventListener('click', (event) => {
    const option = event.target.closest('[data-game]');
    if (!option) return;

    setFilters({ game: option.dataset.game, category: '' });
  });

  CategoryList.addEventListener('click', (event) => {
    const option = event.target.closest('[data-category]');
    if (option) setFilters({ category: option.dataset.category });
  });

  DeliveryList.addEventListener('click', (event) => {
    const option = event.target.closest('[data-delivery]');
    if (option) setFilters({ delivery: option.dataset.delivery });
  });

  PriceForm.addEventListener('submit', (event) => {
    event.preventDefault();

    const min = MinPrice.value ? Number(MinPrice.value) : '';
    const max = MaxPrice.value ? Number(MaxPrice.value) : '';
    if (min !== '' && max !== '' && min > max) {
      NLS.toast('O preço mínimo não pode ser maior que o máximo.', 'error');
      return;
    }

    setFilters({ minPrice: min === '' ? '' : String(min), maxPrice: max === '' ? '' : String(max) });
  });

  ActiveFilters.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-remove]');
    if (chip) setFilters({ [chip.dataset.remove]: '' });
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-clear]')) setFilters({ q: '', game: '', category: '', minPrice: '', maxPrice: '', delivery: '' });
  });

  Pagination.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]');
    if (!button || button.disabled) return;

    setFilters({ page: button.dataset.page === '1' ? '' : button.dataset.page }, true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.getElementById('clearAll').addEventListener('click', () => setFilters({ q: '', game: '', category: '', minPrice: '', maxPrice: '', delivery: '' }));
  FilterToggle.addEventListener('click', openFilters);
  FiltersBackdrop.addEventListener('click', closeFilters);
  document.getElementById('filtersClose').addEventListener('click', closeFilters);

  window.addEventListener('popstate', () => {
    State.filters = readFilters();
    render();
  });

  document.addEventListener('nls:catalog', (event) => {
    State.catalog = event.detail;
    renderGameList();
    renderHeading(null);
  });
}

// Core

State.filters = readFilters();
State.catalog = NLSLayout.getCatalog();
bindEvents();
render();
