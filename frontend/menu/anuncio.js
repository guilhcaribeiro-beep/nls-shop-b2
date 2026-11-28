// Settings

const Settings = {
  Categories: ['Conta', 'Moeda', 'Item', 'Skin', 'Serviço'],
  ItemTypes: ['Arma', 'Roupa', 'Acessório', 'Personagem', 'Veículo', 'Moeda do jogo', 'Outro'],
  Rarities: ['Comum', 'Incomum', 'Rara', 'Épica', 'Lendária'],
  MaxSynopsis: 160,
  ImageMaxWidth: 1000,
  ImageQuality: 0.85,
  LowStock: 2,
  OtherGame: '__outro__',
};

// Elements

const AdsGrid = document.getElementById('adsGrid');
const StatusFilter = document.getElementById('statusFilter');
const StatActive = document.getElementById('statActive');
const StatViews = document.getElementById('statViews');
const StatSales = document.getElementById('statSales');
const StatPending = document.getElementById('statPending');

// State

const State = {
  products: [],
  filter: '',
  games: [],
};

// Helpers

function emptyState(icon, title, text, action = '') {
  return `<div class="empty-state"><i class="fa-solid ${icon}"></i><strong>${title}</strong><span>${text}</span>${action}</div>`;
}

function findProduct(id) {
  return State.products.find((product) => product.id === id);
}

function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
      image.onload = () => {
        const scale = Math.min(1, Settings.ImageMaxWidth / image.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', Settings.ImageQuality));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function loadGames() {
  const catalog = NLSLayout.getCatalog() || await NLS.request('/api/catalog').catch(() => ({ games: [] }));
  State.games = catalog.games.map((game) => game.name);
}

// Rendering

function renderStats() {
  const active = State.products.filter((product) => product.status === 'Ativo');

  StatActive.textContent = active.length;
  StatViews.textContent = State.products.reduce((sum, product) => sum + product.views, 0).toLocaleString('pt-BR');
  StatSales.textContent = State.products.reduce((sum, product) => sum + product.salesCount, 0).toLocaleString('pt-BR');
  StatPending.textContent = State.products.reduce((sum, product) => sum + (product.pendingOrders || 0), 0);
}

function adTemplate(product) {
  const active = product.status === 'Ativo';
  const discount = product.originalPrice && product.discountPercent
    ? `<span class="discount-tag">-${product.discountPercent}%</span>`
    : '<span></span>';
  const discountInfo = product.discountUntil
    ? `<span class="ad-discount-info"><i class="fa-regular fa-clock"></i> Desconto até ${NLS.formatDate(product.discountUntil, true)}</span>`
    : '';
  const pending = product.pendingOrders
    ? `<a class="ad-pending" href="../pedidos.html?tab=vendas"><i class="fa-solid fa-truck-fast"></i> ${product.pendingOrders} pedido(s) aguardando entrega</a>`
    : '';

  return `
    <article class="ad-card ${active ? '' : 'paused'}" data-id="${product.id}">
      <div class="ad-media">
        <img src="${NLS.escapeHtml(NLS.imagePath(product.image))}" alt="" loading="lazy">
        <div class="ad-badges">
          ${discount}
          <span class="ad-status ${active ? 'on' : 'off'}">${active ? 'Ativo' : 'Pausado'}</span>
        </div>
      </div>
      <div class="ad-body">
        <div class="pill-group">
          <span class="chip blue">${NLS.escapeHtml(product.game || 'Outros')}</span>
          <span class="chip">${NLS.escapeHtml(product.category)}</span>
          ${product.deliveryType === 'automatica' ? '<span class="chip green"><i class="fa-solid fa-bolt"></i> Automática</span>' : ''}
        </div>
        <h3>${NLS.escapeHtml(product.title)}</h3>
        <div class="ad-price">
          <strong>${NLS.formatMoney(product.price)}</strong>
          ${product.originalPrice ? `<small>${NLS.formatMoney(product.originalPrice)}</small>` : ''}
        </div>
        ${discountInfo}
        <div class="ad-numbers">
          <span class="${product.stock <= Settings.LowStock ? 'low' : ''}"><b>${product.stock}</b>estoque</span>
          <span><b>${product.salesCount}</b>vendas</span>
          <span><b>${product.views}</b>views</span>
          <span><b>${product.favoritesCount}</b>favs</span>
        </div>
        ${pending}
        <div class="ad-actions">
          <button type="button" class="icon-btn" data-action="edit" title="Editar" aria-label="Editar"><i class="fa-regular fa-pen-to-square"></i></button>
          <button type="button" class="icon-btn" data-action="discount" title="Desconto" aria-label="Desconto"><i class="fa-solid fa-percent"></i></button>
          <button type="button" class="icon-btn" data-action="toggle" title="${active ? 'Pausar' : 'Ativar'}" aria-label="${active ? 'Pausar' : 'Ativar'}"><i class="fa-solid fa-${active ? 'pause' : 'play'}"></i></button>
          <a class="icon-btn" href="../produto.html?id=${product.id}" title="Ver anúncio" aria-label="Ver anúncio"><i class="fa-regular fa-eye"></i></a>
          <button type="button" class="icon-btn danger" data-action="delete" title="Excluir" aria-label="Excluir"><i class="fa-regular fa-trash-can"></i></button>
        </div>
      </div>
    </article>`;
}

function renderGrid() {
  const filtered = State.products.filter((product) => {
    if (!State.filter) return true;
    if (State.filter === 'esgotado') return product.stock <= 0;

    return product.status === State.filter;
  });

  if (!State.products.length) {
    AdsGrid.innerHTML = emptyState('fa-tags', 'Você ainda não tem anúncios', 'Crie seu primeiro anúncio em menos de 2 minutos. É grátis.', '<button type="button" class="btn btn-primary" data-create><i class="fa-solid fa-plus"></i> Criar anúncio</button>');
    return;
  }

  AdsGrid.innerHTML = filtered.length
    ? filtered.map(adTemplate).join('')
    : emptyState('fa-filter', 'Nenhum anúncio neste filtro', 'Escolha outro filtro para ver seus anúncios.');
}

async function loadProducts() {
  try {
    const data = await NLS.request('/api/my/products');
    State.products = data.products;
    renderStats();
    renderGrid();
  } catch (error) {
    AdsGrid.innerHTML = emptyState('fa-triangle-exclamation', 'Não foi possível carregar', NLS.escapeHtml(error.message));
  }
}

// Product Form

function formBody(product) {
  const game = product ? product.game : '';
  const knownGame = !game || State.games.includes(game);
  const gameOptions = State.games.map((name) => `<option value="${NLS.escapeHtml(name)}" ${name === game ? 'selected' : ''}>${NLS.escapeHtml(name)}</option>`).join('');
  const categoryOptions = Settings.Categories.map((name) => `<option value="${name}" ${product && product.category === name ? 'selected' : ''}>${name}</option>`).join('');
  const automatic = product && product.deliveryType === 'automatica';
  const typeOptions = Settings.ItemTypes.map((name) => `<option value="${name}" ${product && product.itemType === name ? 'selected' : ''}>${name}</option>`).join('');
  const rarityOptions = Settings.Rarities.map((name) => `<option value="${name}" ${product && product.rarity === name ? 'selected' : ''}>${name}</option>`).join('');

  return `
    <div class="field"><label for="formTitle">Título</label><input id="formTitle" maxlength="200" placeholder="Ex.: Conta Valorant Prata com 12 skins" value="${NLS.escapeHtml(product ? product.title : '')}"></div>
    <div class="field-row">
      <div class="field"><label for="formGame">Jogo</label>
        <select id="formGame">
          <option value="">Selecione o jogo</option>
          ${gameOptions}
          <option value="${Settings.OtherGame}" ${knownGame ? '' : 'selected'}>Outro jogo</option>
        </select>
      </div>
      <div class="field"><label for="formCategory">Categoria</label><select id="formCategory">${categoryOptions}</select></div>
    </div>
    <div class="field ${knownGame ? 'hidden' : ''}" id="otherGameField"><label for="formOtherGame">Nome do jogo</label><input id="formOtherGame" maxlength="80" value="${knownGame ? '' : NLS.escapeHtml(game)}"></div>
    <div class="field-row">
      <div class="field"><label for="formItemType">Tipo do item <small class="muted">(opcional)</small></label><select id="formItemType"><option value="">Não se aplica</option>${typeOptions}</select></div>
      <div class="field"><label for="formRarity">Raridade <small class="muted">(opcional)</small></label><select id="formRarity"><option value="">Não se aplica</option>${rarityOptions}</select></div>
    </div>
    <div class="field-row three">
      <div class="field"><label for="formPrice">Preço (R$)</label><input id="formPrice" type="number" min="0.01" step="0.01" value="${product ? (product.originalPrice || product.price) : ''}"><small>Você recebe 90% de cada venda.</small></div>
      <div class="field"><label for="formMarketPrice">Valor de mercado</label><input id="formMarketPrice" type="number" min="0.01" step="0.01" value="${product && product.marketPrice ? product.marketPrice : ''}"><small>Opcional. Preço médio fora da NLS.</small></div>
      <div class="field"><label for="formStock">Estoque</label><input id="formStock" type="number" min="0" max="9999" step="1" value="${product ? product.stock : 1}"><small>Unidades à venda.</small></div>
    </div>
    <div class="field"><label for="formSynopsis">Sinopse</label><input id="formSynopsis" maxlength="${Settings.MaxSynopsis}" placeholder="Resumo em uma frase do que você está vendendo" value="${NLS.escapeHtml(product ? product.synopsis || '' : '')}"><small>Aparece logo abaixo do título. Máximo de ${Settings.MaxSynopsis} caracteres.</small></div>
    <div class="field"><label for="formDescription">Descrição</label><textarea id="formDescription" maxlength="5000" placeholder="Conte o que o comprador recebe, como é a entrega e qualquer detalhe importante.">${NLS.escapeHtml(product ? product.description : '')}</textarea></div>
    <div class="field">
      <span class="field-label">Tipo de entrega</span>
      <div class="delivery-choice">
        <label><input type="radio" name="formDelivery" value="manual" ${automatic ? '' : 'checked'}><span><strong>Manual</strong>Você entrega pelo chat do pedido em até 48h.</span></label>
        <label><input type="radio" name="formDelivery" value="automatica" ${automatic ? 'checked' : ''}><span><strong>Automática</strong>O conteúdo abaixo é enviado no chat assim que o pagamento é aprovado.</span></label>
      </div>
    </div>
    <div class="field ${automatic ? '' : 'hidden'}" id="deliveryContentField"><label for="formDeliveryContent">Conteúdo da entrega automática</label><textarea id="formDeliveryContent" maxlength="2000" placeholder="Ex.: Login: usuario | Senha: ... ou o código de resgate">${NLS.escapeHtml(product ? product.deliveryContent || '' : '')}</textarea><small>Só o comprador vê este conteúdo, depois de pagar.</small></div>
    <div class="field">
      <span class="field-label">Imagem do anúncio</span>
      <div class="image-picker">
        <img id="formPreview" src="${NLS.escapeHtml(NLS.imagePath(product ? product.image : 'img/icone.png'))}" alt="Pré-visualização">
        <div>
          <input type="file" id="formImage" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
          <button type="button" class="btn btn-secondary btn-sm" id="formImageButton"><i class="fa-regular fa-image"></i> ${product ? 'Trocar imagem' : 'Escolher imagem'}</button>
          <small class="muted">JPG, PNG ou WEBP. Imagens largas ficam melhores.</small>
        </div>
      </div>
    </div>`;
}

function bindForm(root, state) {
  const gameSelect = root.querySelector('#formGame');
  const otherField = root.querySelector('#otherGameField');
  const contentField = root.querySelector('#deliveryContentField');
  const imageInput = root.querySelector('#formImage');

  gameSelect.addEventListener('change', () => otherField.classList.toggle('hidden', gameSelect.value !== Settings.OtherGame));

  root.querySelectorAll('input[name="formDelivery"]').forEach((radio) => {
    radio.addEventListener('change', () => contentField.classList.toggle('hidden', radio.value !== 'automatica' || !radio.checked));
  });

  root.querySelector('#formImageButton').addEventListener('click', () => imageInput.click());
  imageInput.addEventListener('change', async () => {
    const file = imageInput.files[0];
    if (!file) return;

    try {
      state.image = await resizeImage(file);
      root.querySelector('#formPreview').src = state.image;
    } catch (error) {
      NLS.toast(error.message, 'error');
    }
  });
}

function readForm(root, state, product) {
  const gameValue = root.querySelector('#formGame').value;
  const game = gameValue === Settings.OtherGame ? root.querySelector('#formOtherGame').value.trim() : gameValue;
  const deliveryType = root.querySelector('input[name="formDelivery"]:checked').value;
  const values = {
    title: root.querySelector('#formTitle').value.trim(),
    game,
    category: root.querySelector('#formCategory').value,
    price: Number(root.querySelector('#formPrice').value),
    stock: Number(root.querySelector('#formStock').value),
    synopsis: root.querySelector('#formSynopsis').value.trim(),
    description: root.querySelector('#formDescription').value.trim(),
    itemType: root.querySelector('#formItemType').value,
    rarity: root.querySelector('#formRarity').value,
    marketPrice: root.querySelector('#formMarketPrice').value === '' ? '' : Number(root.querySelector('#formMarketPrice').value),
    deliveryType,
    deliveryContent: root.querySelector('#formDeliveryContent').value.trim(),
  };

  if (state.image) values.image = state.image;
  if (!product && !state.image) values.image = 'img/icone.png';

  if (values.title.length < 5) return { error: 'Escreva um título com pelo menos 5 caracteres.' };
  if (!values.game) return { error: 'Escolha o jogo do anúncio.' };
  if (!Number.isFinite(values.price) || values.price < 0.01) return { error: 'Informe um preço válido.' };
  if (!Number.isInteger(values.stock) || values.stock < 0 || values.stock > 9999) return { error: 'O estoque deve ser um número inteiro entre 0 e 9999.' };
  if (values.marketPrice !== '' && (!Number.isFinite(values.marketPrice) || values.marketPrice < 0.01)) return { error: 'Informe um valor de mercado válido ou deixe em branco.' };
  if (values.synopsis.length < 5) return { error: 'Escreva uma sinopse com pelo menos 5 caracteres.' };
  if (values.description.length < 10) return { error: 'Escreva uma descrição com pelo menos 10 caracteres.' };
  if (deliveryType === 'automatica' && !values.deliveryContent) return { error: 'Na entrega automática, informe o conteúdo que será entregue.' };

  return { values };
}

async function openForm(product = null) {
  if (!State.games.length) await loadGames();
  const state = { image: null };

  NLS.modal({
    title: product ? 'Editar anúncio' : 'Novo anúncio',
    confirmText: product ? 'Salvar alterações' : 'Publicar anúncio',
    wide: true,
    body: formBody(product),
    onOpen: (root) => bindForm(root, state),
    async onConfirm(root) {
      const { values, error } = readForm(root, state, product);
      if (error) return NLS.toast(error, 'error'), false;

      if (product && product.originalPrice && values.price === product.originalPrice) values.price = product.price;

      try {
        await NLS.request(product ? `/api/products/${product.id}` : '/api/products', { method: product ? 'PUT' : 'POST', body: values });
        NLS.toast(product ? 'Anúncio atualizado.' : 'Anúncio publicado!', 'success');
        await loadProducts();
        return true;
      } catch (failure) {
        NLS.toast(failure.message, 'error');
        return false;
      }
    },
  });
}

// Actions

function openDiscount(product) {
  const base = product.originalPrice || product.price;
  const removeButton = product.originalPrice ? '<button type="button" class="btn btn-danger btn-sm" id="removeDiscount"><i class="fa-solid fa-xmark"></i> Remover desconto atual</button>' : '';

  NLS.modal({
    title: 'Aplicar desconto',
    confirmText: 'Aplicar desconto',
    body: `
      <p>Preço original: <strong>${NLS.formatMoney(base)}</strong>. Anúncios com desconto aparecem na seção de promoções da home.</p>
      <div class="field-row">
        <div class="field"><label for="discountPercent">Desconto (%)</label><input id="discountPercent" type="number" min="1" max="90" step="1" value="${product.discountPercent || 10}"></div>
        <div class="field"><label for="discountDays">Duração (dias)</label><input id="discountDays" type="number" min="1" max="365" step="1" value="${product.discountDays || 3}"></div>
      </div>
      <div class="discount-preview" id="discountPreview"></div>
      ${removeButton}`,
    onOpen(root) {
      const update = () => {
        const percent = Number(root.querySelector('#discountPercent').value) || 0;
        root.querySelector('#discountPreview').innerHTML = `Novo preço: <strong>${NLS.formatMoney(Math.max(0.01, base * (1 - percent / 100)))}</strong>`;
      };

      root.querySelector('#discountPercent').addEventListener('input', update);
      update();

      root.querySelector('#removeDiscount')?.addEventListener('click', async () => {
        await applyDiscount(product.id, 0, 0);
        root.querySelector('.nls-modal-close').click();
      });
    },
    async onConfirm(root) {
      const percent = Number(root.querySelector('#discountPercent').value);
      const days = Number(root.querySelector('#discountDays').value);
      if (!Number.isInteger(percent) || percent < 1 || percent > 90) return NLS.toast('O desconto deve ser entre 1% e 90%.', 'error'), false;
      if (!Number.isInteger(days) || days < 1 || days > 365) return NLS.toast('A duração deve ser entre 1 e 365 dias.', 'error'), false;

      return applyDiscount(product.id, percent, days);
    },
  });
}

async function applyDiscount(id, percent, days) {
  try {
    await NLS.request(`/api/products/${id}/discount`, { method: 'POST', body: { percent, days } });
    NLS.toast(percent ? `Desconto de ${percent}% aplicado.` : 'Desconto removido.', 'success');
    await loadProducts();
    return true;
  } catch (error) {
    NLS.toast(error.message, 'error');
    return false;
  }
}

async function toggleStatus(product) {
  const status = product.status === 'Ativo' ? 'Pausado' : 'Ativo';

  try {
    await NLS.request(`/api/products/${product.id}`, { method: 'PUT', body: { status } });
    NLS.toast(status === 'Ativo' ? 'Anúncio ativado.' : 'Anúncio pausado. Ele não aparece mais na busca.', 'success');
    await loadProducts();
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

async function deleteProduct(product) {
  const confirmed = await NLS.confirm(`Excluir "${product.title}"? Essa ação não pode ser desfeita.`, { title: 'Excluir anúncio', confirmText: 'Excluir', variant: 'danger' });
  if (!confirmed) return;

  try {
    await NLS.request(`/api/products/${product.id}`, { method: 'DELETE' });
    NLS.toast('Anúncio excluído.', 'success');
    await loadProducts();
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

// Core

function bindEvents() {
  document.getElementById('createButton').addEventListener('click', () => openForm());

  AdsGrid.addEventListener('click', (event) => {
    if (event.target.closest('[data-create]')) return openForm();

    const button = event.target.closest('[data-action]');
    if (!button) return;

    const product = findProduct(Number(button.closest('.ad-card').dataset.id));
    const actions = { edit: openForm, discount: openDiscount, toggle: toggleStatus, delete: deleteProduct };
    actions[button.dataset.action](product);
  });

  StatusFilter.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-status]');
    if (!pill) return;

    State.filter = pill.dataset.status;
    StatusFilter.querySelectorAll('.pill').forEach((item) => item.classList.toggle('active', item === pill));
    renderGrid();
  });
}

async function init() {
  if (!NLS.requireAuth()) return;

  bindEvents();
  await loadProducts();

  if (new URLSearchParams(window.location.search).get('novo') === '1') {
    history.replaceState(null, '', 'anuncio.html');
    openForm();
  }
}

init();
