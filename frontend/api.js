const NLS = (() => {
  // Settings

  const Settings = {
    TokenKey: 'nls-token',
    UserKey: 'nls-user',
    ToastMs: 3400,
    StatusClasses: {
      'Aguardando entrega': 'status-waiting',
      'Entregue': 'status-delivered',
      'Concluída': 'status-done',
      'Em disputa': 'status-dispute',
      'Reembolsada': 'status-closed',
      'Cancelada': 'status-closed',
    },
  };

  const Base = window.location.pathname.includes('/menu/') ? '../' : '';

  // Session

  function getToken() {
    return localStorage.getItem(Settings.TokenKey) || '';
  }

  function getUser() {
    try {
      return JSON.parse(localStorage.getItem(Settings.UserKey) || 'null');
    } catch {
      return null;
    }
  }

  function setSession(token, user) {
    if (token) localStorage.setItem(Settings.TokenKey, token);
    if (user) localStorage.setItem(Settings.UserKey, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(Settings.TokenKey);
    localStorage.removeItem(Settings.UserKey);
  }

  function updateUser(user) {
    if (user) localStorage.setItem(Settings.UserKey, JSON.stringify(user));
  }

  function requireAuth(redirectTo = `${Base}index.html`) {
    if (getToken()) return true;

    const page = window.location.pathname.split('/').pop();
    const next = encodeURIComponent(`${Base ? 'menu/' : ''}${page}${window.location.search}`);
    window.location.href = `${redirectTo}?next=${next}`;
    return false;
  }

  async function refreshMe() {
    if (!getToken()) return null;

    try {
      const data = await request('/api/auth/me');
      updateUser(data.user);
      return data.user;
    } catch {
      clearSession();
      return null;
    }
  }

  // Requests

  async function request(path, options = {}) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(path, {
      ...options,
      headers,
      body: options.body != null ? JSON.stringify(options.body) : undefined,
    });

    let data = null;
    const text = await response.text();
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { error: text || 'Resposta inválida do servidor.' };
    }

    if (response.status === 401 && token) clearSession();

    if (!response.ok) {
      const error = new Error((data && data.error) || 'Falha na requisição.');
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data;
  }

  // Formatting

  function formatMoney(value) {
    return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[character]));
  }

  function parseDate(value) {
    if (!value) return null;

    const text = String(value);
    const normalized = text.includes('T') ? text : text.replace(' ', 'T');
    const date = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(normalized) ? normalized : `${normalized}Z`);

    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatDate(value, withTime = false) {
    const date = parseDate(value);
    if (!date) return '';

    const options = withTime
      ? { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { day: '2-digit', month: '2-digit', year: 'numeric' };

    return date.toLocaleString('pt-BR', options);
  }

  function timeAgo(value) {
    const date = parseDate(value);
    if (!date) return '';

    const seconds = Math.round((Date.now() - date.getTime()) / 1000);
    if (seconds < 60) return 'agora mesmo';

    const steps = [
      [60, 'minuto', 'minutos'],
      [24, 'hora', 'horas'],
      [30, 'dia', 'dias'],
      [12, 'mês', 'meses'],
      [Infinity, 'ano', 'anos'],
    ];

    let amount = seconds / 60;
    for (const [limit, singular, plural] of steps) {
      if (amount < limit) {
        const rounded = Math.floor(amount);
        return `há ${rounded} ${rounded === 1 ? singular : plural}`;
      }
      amount /= limit;
    }

    return formatDate(value);
  }

  function timeLeft(value) {
    const date = parseDate(value);
    if (!date) return '';

    const minutes = Math.round((date.getTime() - Date.now()) / 60000);
    if (minutes <= 0) return 'prazo encerrado';
    if (minutes < 60) return `${minutes} min`;

    const hours = Math.floor(minutes / 60);
    if (hours < 48) return `${hours}h ${minutes % 60}min`;

    return `${Math.floor(hours / 24)} dias e ${hours % 24}h`;
  }

  function stars(rating, total = 5) {
    const rounded = Math.round(Number(rating) || 0);
    let html = '<span class="stars" aria-label="Nota ' + (Number(rating) || 0).toFixed(1) + ' de 5">';

    for (let index = 1; index <= total; index += 1) {
      html += `<i class="fa-solid fa-star${index <= rounded ? '' : ' empty'}"></i>`;
    }

    return `${html}</span>`;
  }

  function rarityChip(rarity) {
    if (!rarity) return '';

    const slug = rarity.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return `<span class="chip rarity-${escapeHtml(slug)}"><i class="fa-solid fa-gem"></i> ${escapeHtml(rarity)}</span>`;
  }

  function statusBadge(status) {
    const css = Settings.StatusClasses[status] || 'status-closed';
    return `<span class="status-badge ${css}">${escapeHtml(status)}</span>`;
  }

  // Images

  function isSafeImageSource(src) {
    const value = String(src ?? '').trim();
    if (!value) return false;
    if (/^data:image\/(?:bmp|gif|jpeg|jpg|png|webp);base64,/i.test(value)) return true;

    if (/^https:\/\//i.test(value)) {
      try {
        new URL(value);
        return true;
      } catch {
        return false;
      }
    }

    return /^(?:\.\.\/)?img\/[\p{L}\p{M}\p{N} _().%+~\/-]+$/u.test(value);
  }

  function imagePath(src) {
    const value = String(src ?? '').trim();
    const fallback = `${Base}img/icone.png`;

    if (!isSafeImageSource(value)) return fallback;
    if (value.startsWith('http') || value.startsWith('data:') || value.startsWith('../')) return value;
    if (value.startsWith('img/')) return `${Base}${value}`;

    return fallback;
  }

  // Passwords

  function utf8ByteLength(value) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).length;

    try {
      return encodeURIComponent(value).replace(/%[0-9A-F]{2}/gi, 'x').length;
    } catch {
      return Infinity;
    }
  }

  function validatePasswordPolicy(password) {
    return typeof password === 'string' &&
      password.length >= 8 &&
      utf8ByteLength(password) <= 72 &&
      /[A-Z]/.test(password) &&
      /[0-9]/.test(password) &&
      /[^A-Za-z0-9\s]/.test(password);
  }

  function passwordPolicyMessage() {
    return 'A senha precisa ter entre 8 e 72 bytes, com letra maiúscula (A-Z), número (0-9) e caractere especial, sem espaço.';
  }

  // Toast

  function toast(message, type = 'info') {
    let element = document.getElementById('nls-toast');

    if (!element) {
      element = document.createElement('div');
      element.id = 'nls-toast';
      element.setAttribute('role', 'status');
      document.body.appendChild(element);
    }

    element.className = `nls-toast ${type}`;
    element.textContent = message;
    requestAnimationFrame(() => element.classList.add('show'));

    clearTimeout(element.hideTimer);
    element.hideTimer = setTimeout(() => element.classList.remove('show'), Settings.ToastMs);
  }

  // Modal

  function modal({ title, body = '', confirmText = 'Confirmar', cancelText = 'Cancelar', variant = 'primary', wide = false, onOpen, onConfirm }) {
    return new Promise((resolve) => {
      const backdrop = document.createElement('div');
      backdrop.className = 'nls-modal-backdrop';
      backdrop.innerHTML = `
        <div class="nls-modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
          <div class="nls-modal-head">
            <h3>${escapeHtml(title)}</h3>
            <button type="button" class="nls-modal-close" aria-label="Fechar"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div class="nls-modal-body">${body}</div>
          <div class="nls-modal-actions">
            ${cancelText ? `<button type="button" class="btn btn-ghost" data-action="cancel">${escapeHtml(cancelText)}</button>` : ''}
            <button type="button" class="btn btn-${variant}" data-action="confirm">${escapeHtml(confirmText)}</button>
          </div>
        </div>`;

      const confirmButton = backdrop.querySelector('[data-action="confirm"]');

      function close(result) {
        backdrop.classList.remove('show');
        document.removeEventListener('keydown', onKey);
        setTimeout(() => backdrop.remove(), 200);
        resolve(result);
      }

      function onKey(event) {
        if (event.key === 'Escape') close(null);
      }

      async function confirm() {
        if (!onConfirm) return close(true);

        confirmButton.disabled = true;
        try {
          const result = await onConfirm(backdrop);
          if (result === false) return;
          close(result === undefined ? true : result);
        } finally {
          confirmButton.disabled = false;
        }
      }

      backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop) close(null);
      });
      backdrop.querySelector('.nls-modal-close').addEventListener('click', () => close(null));
      backdrop.querySelector('[data-action="cancel"]')?.addEventListener('click', () => close(null));
      confirmButton.addEventListener('click', confirm);
      document.addEventListener('keydown', onKey);

      document.body.appendChild(backdrop);
      setTimeout(() => backdrop.classList.add('show'), 0);
      if (onOpen) onOpen(backdrop);

      const firstField = backdrop.querySelector('input, textarea, select');
      (firstField || confirmButton).focus();
    });
  }

  function confirmDialog(message, { title = 'Confirmar ação', confirmText = 'Confirmar', variant = 'primary' } = {}) {
    return modal({ title, body: `<p>${escapeHtml(message)}</p>`, confirmText, variant }).then(Boolean);
  }

  function promptDialog({ title, label, type = 'text', value = '', placeholder = '', hint = '', confirmText = 'Confirmar', validate }) {
    const field = type === 'textarea'
      ? `<textarea id="nlsPromptInput" placeholder="${escapeHtml(placeholder)}">${escapeHtml(value)}</textarea>`
      : `<input id="nlsPromptInput" type="${type}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" ${type === 'number' ? 'step="0.01" min="0"' : ''}>`;

    return modal({
      title,
      confirmText,
      body: `<div class="field"><label for="nlsPromptInput">${escapeHtml(label)}</label>${field}${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</div>`,
      onOpen(root) {
        root.querySelector('#nlsPromptInput').addEventListener('keydown', (event) => {
          if (event.key === 'Enter' && type !== 'textarea') root.querySelector('[data-action="confirm"]').click();
        });
      },
      onConfirm(root) {
        const input = root.querySelector('#nlsPromptInput').value.trim();
        const error = validate ? validate(input) : '';
        if (error) {
          toast(error, 'error');
          return false;
        }
        return input;
      },
    }).then((result) => (typeof result === 'string' ? result : null));
  }

  // Products

  function productCard(product) {
    const discount = product.originalPrice && product.discountPercent > 0
      ? `<span class="discount-tag">-${product.discountPercent}%</span>`
      : '<span></span>';
    const delivery = product.deliveryType === 'automatica'
      ? '<span class="delivery-tag"><i class="fa-solid fa-bolt"></i> Automática</span>'
      : '';
    const rating = product.reviewsCount
      ? `<span class="rating-line"><i class="fa-solid fa-star"></i> ${Number(product.rating).toFixed(1)} (${product.reviewsCount})</span>`
      : '<span class="rating-line">Novo</span>';
    const seller = product.sellerName
      ? `<div class="product-card-seller">${product.sellerPhoto ? `<img src="${escapeHtml(imagePath(product.sellerPhoto))}" alt="">` : ''}
          <span>${escapeHtml(product.sellerName)}</span>${product.sellerVerified ? '<i class="fa-solid fa-circle-check verified-badge" title="Vendedor verificado"></i>' : ''}
        </div>`
      : '';

    return `
      <a class="product-card" href="${Base}produto.html?id=${product.id}" data-product-id="${product.id}">
        <div class="product-card-media">
          <img src="${escapeHtml(imagePath(product.image))}" alt="${escapeHtml(product.title)}" loading="lazy">
          <div class="product-card-tags">${discount}${delivery}</div>
          <button type="button" class="favorite-btn ${product.favorited ? 'on' : ''}" data-favorite="${product.id}" aria-label="Favoritar">
            <i class="fa-${product.favorited ? 'solid' : 'regular'} fa-heart"></i>
          </button>
        </div>
        <div class="product-card-body">
          <div class="product-card-game"><i class="fa-solid fa-gamepad"></i> ${escapeHtml(product.game || 'Outros')} · ${escapeHtml(product.category)}</div>
          <div class="product-card-title">${escapeHtml(product.title)}</div>
          ${product.rarity ? `<div class="product-card-rarity">${rarityChip(product.rarity)}</div>` : ''}
          ${seller}
          ${rating}
          <div class="product-card-footer">
            <div class="product-price">
              ${product.originalPrice ? `<small>${formatMoney(product.originalPrice)}</small>` : ''}
              <strong>${formatMoney(product.price)}</strong>
            </div>
            <button type="button" class="cart-btn" data-add-cart="${product.id}" aria-label="Adicionar ao carrinho" title="Adicionar ao carrinho">
              <i class="fa-solid fa-cart-plus"></i>
            </button>
          </div>
        </div>
      </a>`;
  }

  function skeletonCards(count = 8) {
    return Array.from({ length: count }, () => '<div class="skeleton skeleton-card"></div>').join('');
  }

  async function addToCart(productId, quantity = 1) {
    if (!requireAuth()) return false;

    try {
      await request('/api/cart', { method: 'POST', body: { productId, quantity } });
      toast('Item adicionado ao carrinho.', 'success');
      if (window.NLSLayout) window.NLSLayout.refreshCart();
      return true;
    } catch (error) {
      toast(error.message, 'error');
      return false;
    }
  }

  async function toggleFavorite(productId) {
    if (!requireAuth()) return null;

    try {
      const data = await request(`/api/favorites/${productId}`, { method: 'POST' });
      toast(data.favorited ? 'Adicionado aos favoritos.' : 'Removido dos favoritos.', 'success');
      return data.favorited;
    } catch (error) {
      toast(error.message, 'error');
      return null;
    }
  }

  function bindProductCards(container) {
    container.addEventListener('click', async (event) => {
      const cartButton = event.target.closest('[data-add-cart]');
      const favoriteButton = event.target.closest('[data-favorite]');
      if (!cartButton && !favoriteButton) return;

      event.preventDefault();
      event.stopPropagation();

      if (cartButton) {
        cartButton.disabled = true;
        await addToCart(Number(cartButton.dataset.addCart));
        cartButton.disabled = false;
        return;
      }

      const favorited = await toggleFavorite(Number(favoriteButton.dataset.favorite));
      if (favorited === null) return;

      favoriteButton.classList.toggle('on', favorited);
      favoriteButton.innerHTML = `<i class="fa-${favorited ? 'solid' : 'regular'} fa-heart"></i>`;
    });
  }

  return {
    Base,
    getToken,
    getUser,
    setSession,
    clearSession,
    updateUser,
    request,
    formatMoney,
    escapeHtml,
    parseDate,
    formatDate,
    timeAgo,
    timeLeft,
    stars,
    rarityChip,
    statusBadge,
    isSafeImageSource,
    requireAuth,
    refreshMe,
    imagePath,
    validatePasswordPolicy,
    passwordPolicyMessage,
    toast,
    modal,
    confirm: confirmDialog,
    prompt: promptDialog,
    productCard,
    skeletonCards,
    addToCart,
    toggleFavorite,
    bindProductCards,
  };
})();
