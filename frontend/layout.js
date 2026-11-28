const NLSLayout = (() => {
  // Settings

  const Settings = {
    SuggestDelayMs: 220,
    PresenceIntervalMs: 30000,
    NotificationsIntervalMs: 45000,
    MaxMenuGames: 10,
  };

  const Base = NLS.Base;
  const Page = document.body.dataset.page || '';
  const State = {
    catalog: null,
    user: NLS.getUser(),
    suggestTimer: null,
  };

  function link(path) {
    return `${Base}${path}`;
  }

  // Templates

  function headerTemplate() {
    const user = State.user;
    const query = new URLSearchParams(window.location.search).get('q') || '';
    const account = user
      ? `
        <a class="header-balance" href="${link('transacoes.html')}" title="Ver carteira">
          <small>Saldo</small>
          <strong data-layout-balance>${NLS.formatMoney(user.balance)}</strong>
        </a>
        <a class="icon-btn ${Page === 'chat' ? 'active' : ''}" href="${link('chat.html')}" aria-label="Conversas" title="Conversas">
          <i class="fa-regular fa-comments"></i>
        </a>
        <div class="header-dropdown">
          <button type="button" class="icon-btn" data-dropdown="notifications" aria-expanded="false" aria-label="Notificações" title="Notificações">
            <i class="fa-regular fa-bell"></i>
            <span class="count-badge alert" data-layout-notifications hidden>0</span>
          </button>
          <div class="dropdown-menu notifications-menu" data-menu="notifications">
            <div class="suggest-empty">Carregando...</div>
          </div>
        </div>
        <a class="icon-btn ${Page === 'carrinho' ? 'active' : ''}" href="${link('shop.html')}" aria-label="Carrinho" title="Carrinho">
          <i class="fa-solid fa-cart-shopping"></i>
          <span class="count-badge" data-layout-cart hidden>0</span>
        </a>
        <div class="header-dropdown">
          <button type="button" class="header-avatar" data-dropdown="account" aria-expanded="false" aria-label="Minha conta">
            <img src="${NLS.escapeHtml(NLS.imagePath(user.photo))}" alt="">
          </button>
          <div class="dropdown-menu" data-menu="account">
            <div class="menu-head">
              <strong>${NLS.escapeHtml(user.displayName)}</strong>
              <small>${NLS.escapeHtml(user.email)}</small>
            </div>
            <hr>
            <a href="${link('conta.html')}"><i class="fa-regular fa-user"></i> Minha conta</a>
            <a href="${link('pedidos.html')}"><i class="fa-solid fa-bag-shopping"></i> Minhas compras</a>
            <a href="${link('pedidos.html?tab=vendas')}"><i class="fa-solid fa-store"></i> Minhas vendas</a>
            <a href="${link('menu/anuncio.html')}"><i class="fa-solid fa-tags"></i> Meus anúncios</a>
            <a href="${link('fav.html')}"><i class="fa-regular fa-heart"></i> Favoritos</a>
            <a href="${link('transacoes.html')}"><i class="fa-solid fa-wallet"></i> Carteira</a>
            ${user.role === 'admin' ? `<a href="${link('admin.html')}"><i class="fa-solid fa-scale-balanced"></i> Painel admin</a>` : ''}
            <hr>
            <a href="${link('ajuda.html')}"><i class="fa-regular fa-circle-question"></i> Central de ajuda</a>
            <button type="button" class="menu-item" data-logout><i class="fa-solid fa-arrow-right-from-bracket"></i> Sair</button>
          </div>
        </div>`
      : `
        <a class="btn btn-ghost btn-sm" href="${link('index.html')}">Entrar</a>
        <a class="btn btn-primary btn-sm" href="${link('index.html?cadastro=1')}">Criar conta</a>`;

    return `
      <div class="app-header-inner">
        <a class="header-brand" href="${link('home.html')}" aria-label="Página inicial da NLS Shop">
          <img src="${link('img/logo.png')}" alt="NLS Shop">
        </a>
        <div class="header-search">
          <form action="${link('busca.html')}" method="get" role="search" autocomplete="off">
            <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
            <input type="search" name="q" value="${NLS.escapeHtml(query)}" placeholder="Buscar jogo, conta, moeda, skin ou vendedor" aria-label="Buscar anúncios">
            <button type="submit" aria-label="Buscar"><i class="fa-solid fa-arrow-right"></i></button>
          </form>
          <div class="search-suggest" data-suggest></div>
        </div>
        <button type="button" class="icon-btn menu-toggle" data-menu-toggle aria-label="Abrir menu"><i class="fa-solid fa-bars"></i></button>
        <nav class="header-nav" aria-label="Navegação principal">
          <div class="header-dropdown">
            <button type="button" class="header-link" data-dropdown="categories" aria-expanded="false">
              <i class="fa-solid fa-gamepad"></i><span class="label">Jogos</span><i class="fa-solid fa-chevron-down" style="font-size:11px"></i>
            </button>
            <div class="dropdown-menu left categories-menu" data-menu="categories">
              <div class="suggest-empty">Carregando jogos...</div>
            </div>
          </div>
          <a class="header-link" href="${link(user ? 'menu/anuncio.html?novo=1' : 'index.html?next=menu/anuncio.html%3Fnovo%3D1')}">
            <i class="fa-solid fa-bullhorn"></i><span class="label">Anunciar</span>
          </a>
          ${account}
        </nav>
      </div>`;
  }

  function footerTemplate() {
    return `
      <div class="app-footer-inner">
        <div>
          <img src="${link('img/logo.png')}" alt="NLS Shop">
          <p>Marketplace de contas, moedas, skins e serviços de jogos com intermediação: seu dinheiro fica protegido até você confirmar que recebeu.</p>
        </div>
        <div>
          <h4>Comprar</h4>
          <a href="${link('busca.html')}">Todos os anúncios</a>
          <a href="${link('busca.html?delivery=automatica')}">Entrega automática</a>
          <a href="${link('busca.html?sort=best_selling')}">Mais vendidos</a>
        </div>
        <div>
          <h4>Vender</h4>
          <a href="${link('menu/anuncio.html?novo=1')}">Criar anúncio</a>
          <a href="${link('pedidos.html?tab=vendas')}">Minhas vendas</a>
          <a href="${link('ajuda.html#taxas')}">Taxas e prazos</a>
        </div>
        <div>
          <h4>Ajuda</h4>
          <a href="${link('ajuda.html')}">Como funciona</a>
          <a href="${link('ajuda.html#disputas')}">Problemas com compra</a>
          <a href="${link('ajuda.html#termos')}">Termos de uso</a>
        </div>
      </div>
      <div class="footer-bottom">NLS Shop · TCC TDS-2026-99 · Pagamentos simulados para fins acadêmicos</div>`;
  }

  // Dropdowns

  function closeMenus(except) {
    document.querySelectorAll('[data-menu].open').forEach((menu) => {
      if (menu.dataset.menu === except) return;
      menu.classList.remove('open');
      document.querySelector(`[data-dropdown="${menu.dataset.menu}"]`)?.setAttribute('aria-expanded', 'false');
    });
  }

  function toggleMenu(name) {
    const menu = document.querySelector(`[data-menu="${name}"]`);
    const trigger = document.querySelector(`[data-dropdown="${name}"]`);
    const open = !menu.classList.contains('open');

    closeMenus(name);
    menu.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', String(open));

    if (open && name === 'notifications') loadNotifications();
  }

  // Catalog Menu

  async function loadCatalog() {
    try {
      State.catalog = await NLS.request('/api/catalog');
    } catch {
      State.catalog = { games: [], categories: [] };
    }

    const menu = document.querySelector('[data-menu="categories"]');
    const games = State.catalog.games.slice(0, Settings.MaxMenuGames);

    menu.innerHTML = games.map((game) => `
      <a href="${link(`busca.html?game=${encodeURIComponent(game.name)}`)}">
        <img src="${NLS.escapeHtml(NLS.imagePath(game.cover))}" alt="">
        <span>${NLS.escapeHtml(game.name)}</span>
        <small>${game.count}</small>
      </a>`).join('') + `<a class="all-link" href="${link('busca.html')}">Ver todos os anúncios <i class="fa-solid fa-arrow-right"></i></a>`;

    document.dispatchEvent(new CustomEvent('nls:catalog', { detail: State.catalog }));
  }

  function getCatalog() {
    return State.catalog;
  }

  // Search Suggestions

  function renderSuggest(data, query) {
    const box = document.querySelector('[data-suggest]');
    const groups = [];

    if (data.games.length) {
      groups.push('<div class="suggest-group-title">Jogos</div>' + data.games.map((game) => `
        <a class="suggest-item" href="${link(`busca.html?game=${encodeURIComponent(game.name)}`)}">
          <img src="${NLS.escapeHtml(NLS.imagePath(game.cover))}" alt="">
          <span class="suggest-text"><strong>${NLS.escapeHtml(game.name)}</strong><small>${game.count} anúncios</small></span>
        </a>`).join(''));
    }

    if (data.products.length) {
      groups.push('<div class="suggest-group-title">Anúncios</div>' + data.products.map((product) => `
        <a class="suggest-item" href="${link(`produto.html?id=${product.id}`)}">
          <img src="${NLS.escapeHtml(NLS.imagePath(product.image))}" alt="">
          <span class="suggest-text"><strong>${NLS.escapeHtml(product.title)}</strong><small>${NLS.escapeHtml(product.game)} · ${NLS.formatMoney(product.price)}</small></span>
        </a>`).join(''));
    }

    if (data.sellers.length) {
      groups.push('<div class="suggest-group-title">Vendedores</div>' + data.sellers.map((seller) => `
        <a class="suggest-item" href="${link(`vendedor.html?id=${seller.id}`)}">
          <img src="${NLS.escapeHtml(NLS.imagePath(seller.photo))}" alt="" style="border-radius:50%">
          <span class="suggest-text"><strong>${NLS.escapeHtml(seller.displayName)} ${seller.verified ? '<i class="fa-solid fa-circle-check verified-badge"></i>' : ''}</strong><small>Ver perfil</small></span>
        </a>`).join(''));
    }

    box.innerHTML = groups.length
      ? groups.join('') + `<a class="suggest-item" href="${link(`busca.html?q=${encodeURIComponent(query)}`)}"><i class="fa-solid fa-magnifying-glass"></i> Ver todos os resultados para "${NLS.escapeHtml(query)}"</a>`
      : `<div class="suggest-empty">Nada encontrado para "${NLS.escapeHtml(query)}". Tente o nome do jogo.</div>`;
    box.classList.add('open');
  }

  function bindSearch() {
    const input = document.querySelector('.header-search input');
    const box = document.querySelector('[data-suggest]');

    input.addEventListener('input', () => {
      clearTimeout(State.suggestTimer);
      const query = input.value.trim();

      if (query.length < 2) {
        box.classList.remove('open');
        return;
      }

      State.suggestTimer = setTimeout(async () => {
        try {
          renderSuggest(await NLS.request(`/api/catalog/suggest?q=${encodeURIComponent(query)}`), query);
        } catch {
          box.classList.remove('open');
        }
      }, Settings.SuggestDelayMs);
    });

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') box.classList.remove('open');
    });

    document.addEventListener('click', (event) => {
      if (!event.target.closest('.header-search')) box.classList.remove('open');
    });
  }

  // Counters

  async function refreshCart() {
    const badge = document.querySelector('[data-layout-cart]');
    if (!badge || !NLS.getToken()) return;

    try {
      const data = await NLS.request('/api/cart');
      badge.textContent = data.count;
      badge.hidden = !data.count;
    } catch {
      badge.hidden = true;
    }
  }

  function setBalance(value) {
    const element = document.querySelector('[data-layout-balance]');
    if (element) element.textContent = NLS.formatMoney(value);
  }

  async function refreshBalance() {
    const user = await NLS.refreshMe();
    if (!user) return;

    State.user = user;
    setBalance(user.balance);
  }

  // Notifications

  async function loadNotifications(markRead = false) {
    const badge = document.querySelector('[data-layout-notifications]');
    const menu = document.querySelector('[data-menu="notifications"]');
    if (!badge || !NLS.getToken()) return;

    try {
      const data = await NLS.request('/api/notifications');
      badge.textContent = data.unread > 9 ? '9+' : data.unread;
      badge.hidden = !data.unread;

      if (!menu.classList.contains('open') && !markRead) return;

      menu.innerHTML = `
        <div class="menu-head" style="flex-direction:row;align-items:center;justify-content:space-between">
          <strong>Notificações</strong>
          ${data.unread ? '<button type="button" class="btn btn-ghost btn-sm" data-read-all>Marcar como lidas</button>' : ''}
        </div>
        <hr>
        ${data.notifications.length ? data.notifications.map((item) => `
          <a class="notification-item ${item.read ? 'read' : ''}" href="${link(item.link || 'home.html')}">
            <span class="dot"></span>
            <span class="notification-text"><span>${NLS.escapeHtml(item.title)}</span><small>${NLS.timeAgo(item.createdAt)}</small></span>
          </a>`).join('') : '<div class="suggest-empty">Você não tem notificações ainda.</div>'}`;

      menu.querySelector('[data-read-all]')?.addEventListener('click', async (event) => {
        event.stopPropagation();
        await NLS.request('/api/notifications/read', { method: 'POST' });
        loadNotifications(true);
      });
    } catch {
      badge.hidden = true;
    }
  }

  // Core

  function mount() {
    const header = document.createElement('header');
    header.className = 'app-header';
    header.innerHTML = headerTemplate();
    document.body.prepend(header);

    const footer = document.createElement('footer');
    footer.className = 'app-footer';
    footer.innerHTML = footerTemplate();
    document.body.appendChild(footer);

    header.addEventListener('click', (event) => {
      const trigger = event.target.closest('[data-dropdown]');
      if (trigger) {
        event.stopPropagation();
        toggleMenu(trigger.dataset.dropdown);
        return;
      }

      if (event.target.closest('[data-menu-toggle]')) header.classList.toggle('open');

      if (event.target.closest('[data-logout]')) {
        NLS.clearSession();
        window.location.href = link('index.html');
      }
    });

    document.addEventListener('click', (event) => {
      if (!event.target.closest('.header-dropdown')) closeMenus();
    });

    bindSearch();
    loadCatalog();

    if (!NLS.getToken()) return;

    refreshCart();
    refreshBalance();
    loadNotifications();
    NLS.request('/api/conversations/presence', { method: 'POST', body: { online: true } }).catch(() => {});

    setInterval(() => {
      if (document.hidden) return;
      NLS.request('/api/conversations/presence', { method: 'POST', body: { online: true } }).catch(() => {});
    }, Settings.PresenceIntervalMs);

    setInterval(() => {
      if (!document.hidden) loadNotifications();
    }, Settings.NotificationsIntervalMs);
  }

  mount();

  return {
    refreshCart,
    refreshBalance,
    setBalance,
    getCatalog,
  };
})();

window.NLSLayout = NLSLayout;
