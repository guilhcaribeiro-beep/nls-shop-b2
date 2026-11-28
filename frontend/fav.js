// Settings

const Settings = {
  UndoMs: 6000,
  CategoryLabels: {
    Conta: 'Contas',
    Moeda: 'Moedas',
    Item: 'Itens',
    Skin: 'Skins',
    Serviço: 'Serviços',
  },
};

// Elements

const FavCount = document.getElementById('favCount');
const FavPromos = document.getElementById('favPromos');
const FavTotal = document.getElementById('favTotal');
const FavFilters = document.getElementById('favFilters');
const FavGrid = document.getElementById('favGrid');
const UndoBar = document.getElementById('undoBar');
const UndoText = document.getElementById('undoText');
const UndoButton = document.getElementById('undoButton');

// State

const State = {
  products: [],
  filter: 'Todos',
  lastRemoved: null,
  undoTimer: null,
};

// Rendering

function renderStats() {
  const products = State.products;

  FavCount.textContent = products.length;
  FavPromos.textContent = products.filter((product) => product.discountPercent > 0 && product.originalPrice).length;
  FavTotal.textContent = NLS.formatMoney(products.reduce((sum, product) => sum + product.price, 0));
}

function renderFilters() {
  const categories = [...new Set(State.products.map((product) => product.category))];
  if (State.filter !== 'Todos' && !categories.includes(State.filter)) State.filter = 'Todos';

  const pills = ['Todos', ...categories].map((category) => {
    const count = category === 'Todos' ? State.products.length : State.products.filter((product) => product.category === category).length;
    const label = category === 'Todos' ? 'Todos' : Settings.CategoryLabels[category] || category;

    return `<button type="button" class="pill ${State.filter === category ? 'active' : ''}" data-filter="${NLS.escapeHtml(category)}">${NLS.escapeHtml(label)} <small>${count}</small></button>`;
  });

  FavFilters.innerHTML = State.products.length ? pills.join('') : '';
}

function renderGrid() {
  if (!State.products.length) {
    FavGrid.innerHTML = `
      <div class="empty-state">
        <i class="fa-regular fa-heart"></i>
        <strong>Sua lista de favoritos está vazia</strong>
        <span>Toque no coração de qualquer anúncio para salvar e acompanhar o preço.</span>
        <a class="btn btn-primary" href="busca.html"><i class="fa-solid fa-magnifying-glass"></i> Explorar anúncios</a>
      </div>`;
    return;
  }

  const visible = State.filter === 'Todos' ? State.products : State.products.filter((product) => product.category === State.filter);
  FavGrid.innerHTML = visible.map(NLS.productCard).join('');
}

function render() {
  renderStats();
  renderFilters();
  renderGrid();
}

// Undo

function showUndo(product) {
  State.lastRemoved = product;
  UndoText.textContent = `"${product.title}" saiu dos favoritos.`;
  UndoBar.classList.add('show');

  clearTimeout(State.undoTimer);
  State.undoTimer = setTimeout(() => {
    UndoBar.classList.remove('show');
    State.lastRemoved = null;
  }, Settings.UndoMs);
}

async function undoRemove() {
  const product = State.lastRemoved;
  if (!product) return;

  clearTimeout(State.undoTimer);
  UndoBar.classList.remove('show');
  State.lastRemoved = null;

  try {
    await NLS.request(`/api/favorites/${product.id}`, { method: 'POST' });
    await loadFavorites();
    NLS.toast('Favorito restaurado.', 'success');
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

// Actions

async function removeFavorite(button) {
  const id = Number(button.dataset.favorite);
  const product = State.products.find((item) => item.id === id);
  const card = button.closest('.product-card');
  if (!product) return;

  button.disabled = true;

  try {
    await NLS.request(`/api/favorites/${id}`, { method: 'POST' });
    card.classList.add('removing');
    setTimeout(() => {
      State.products = State.products.filter((item) => item.id !== id);
      render();
    }, 250);
    showUndo(product);
  } catch (error) {
    button.disabled = false;
    NLS.toast(error.message, 'error');
  }
}

function bindEvents() {
  FavGrid.addEventListener('click', async (event) => {
    const favoriteButton = event.target.closest('[data-favorite]');
    const cartButton = event.target.closest('[data-add-cart]');
    if (!favoriteButton && !cartButton) return;

    event.preventDefault();
    event.stopPropagation();

    if (favoriteButton) {
      removeFavorite(favoriteButton);
      return;
    }

    cartButton.disabled = true;
    await NLS.addToCart(Number(cartButton.dataset.addCart));
    cartButton.disabled = false;
  });

  FavFilters.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-filter]');
    if (!pill) return;

    State.filter = pill.dataset.filter;
    renderFilters();
    renderGrid();
  });

  UndoButton.addEventListener('click', undoRemove);
}

// Core

async function loadFavorites() {
  try {
    const data = await NLS.request('/api/favorites');
    State.products = data.products;
    render();
  } catch (error) {
    FavGrid.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i><strong>Não foi possível carregar</strong><span>${NLS.escapeHtml(error.message)}</span></div>`;
  }
}

if (NLS.requireAuth()) {
  FavGrid.innerHTML = NLS.skeletonCards(4);
  bindEvents();
  loadFavorites();
}
