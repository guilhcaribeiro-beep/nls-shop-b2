// Settings

const Settings = {
  PhotoMaxSize: 400,
  PhotoQuality: 0.85,
  ReviewsLimit: 10,
  NotificationsLimit: 8,
  NotificationIcons: {
    venda: 'fa-store',
    pedido: 'fa-bag-shopping',
    pergunta: 'fa-circle-question',
    disputa: 'fa-scale-balanced',
    avaliacao: 'fa-star',
  },
};

// Elements

const ProfilePhoto = document.getElementById('profilePhoto');
const AvatarButton = document.getElementById('avatarButton');
const PhotoInput = document.getElementById('photoInput');
const ProfileDisplayName = document.getElementById('profileDisplayName');
const ProfileFullName = document.getElementById('profileFullName');
const ProfileMeta = document.getElementById('profileMeta');
const VerifiedBadge = document.getElementById('verifiedBadge');
const PublicProfileLink = document.getElementById('publicProfileLink');
const BalanceValue = document.getElementById('balanceValue');
const WithdrawableValue = document.getElementById('withdrawableValue');
const RetainedValue = document.getElementById('retainedValue');
const AdsCount = document.getElementById('adsCount');
const Reputation = document.getElementById('reputation');
const ReviewList = document.getElementById('reviewList');
const NotificationList = document.getElementById('notificationList');
const EmailInfo = document.getElementById('emailInfo');
const ThemeSwitch = document.getElementById('themeSwitch');

// State

const State = {
  user: null,
};

// Helpers

function emptyState(icon, title, text) {
  return `<div class="empty-state"><i class="fa-solid ${icon}"></i><strong>${title}</strong><span>${text}</span></div>`;
}

function validAmount(value) {
  const amount = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(amount) || amount <= 0) return 'Informe um valor maior que zero.';
  if (amount > 1000000) return 'O valor máximo é R$ 1.000.000,00.';

  return '';
}

function parseAmount(value) {
  return Number(Number(String(value).replace(',', '.')).toFixed(2));
}

function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
      image.onload = () => {
        const scale = Math.min(1, Settings.PhotoMaxSize / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', Settings.PhotoQuality));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Profile

function renderProfile(user) {
  State.user = user;

  ProfilePhoto.src = NLS.imagePath(user.photo);
  ProfileDisplayName.textContent = user.displayName;
  ProfileFullName.textContent = user.name;
  EmailInfo.textContent = user.email;
  PublicProfileLink.href = `vendedor.html?id=${user.id}`;

  VerifiedBadge.innerHTML = user.verified
    ? '<span class="chip green"><i class="fa-solid fa-circle-check"></i> Conta verificada</span>'
    : '<button type="button" class="btn btn-secondary btn-sm" id="verifyButton"><i class="fa-solid fa-shield-halved"></i> Verificar conta</button>';
  document.getElementById('verifyButton')?.addEventListener('click', verifyAccount);

  const roles = { buyer: 'Comprador', seller: 'Vendedor', admin: 'Administrador' };
  ProfileMeta.innerHTML = `
    <span class="chip blue"><i class="fa-regular fa-envelope"></i> ${NLS.escapeHtml(user.email)}</span>
    <span class="chip blue"><i class="fa-regular fa-calendar"></i> Membro desde ${NLS.formatDate(user.createdAt)}</span>
    <span class="chip"><i class="fa-solid fa-user-tag"></i> ${roles[user.role] || 'Usuário'}</span>`;

  BalanceValue.textContent = NLS.formatMoney(user.balance);
  WithdrawableValue.textContent = NLS.formatMoney(user.withdrawable);

  const total = user.positiveReviews + user.negativeReviews;
  const percent = total ? Math.round((user.positiveReviews / total) * 100) : null;
  Reputation.innerHTML = `
    <div class="good"><strong>${user.positiveReviews}</strong><span>positivas</span></div>
    <div class="bad"><strong>${user.negativeReviews}</strong><span>negativas</span></div>
    <div><strong>${percent === null ? '-' : `${percent}%`}</strong><span>aprovação</span></div>`;
}

async function loadProfile() {
  const user = await NLS.refreshMe();
  if (!user) return NLS.requireAuth();

  renderProfile(user);
  loadReviews(user.id);
}

async function saveProfile(body, message) {
  const data = await NLS.request('/api/profile', { method: 'PATCH', body });
  NLS.updateUser(data.user);
  renderProfile(data.user);
  NLS.toast(message, 'success');
  return data.user;
}

async function onPhotoSelected() {
  const file = PhotoInput.files[0];
  PhotoInput.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) return NLS.toast('Escolha um arquivo de imagem.', 'error');

  try {
    await saveProfile({ photo: await resizeImage(file) }, 'Foto atualizada.');
    window.location.reload();
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

function editProfile() {
  const user = State.user;

  NLS.modal({
    title: 'Dados da conta',
    confirmText: 'Salvar',
    body: `
      <div class="field"><label for="editDisplayName">Nome de exibição</label><input id="editDisplayName" maxlength="80" value="${NLS.escapeHtml(user.displayName)}"><small>É o nome que compradores e vendedores veem.</small></div>
      <div class="field"><label for="editName">Nome completo</label><input id="editName" maxlength="120" value="${NLS.escapeHtml(user.name)}"></div>
      <div class="field-row">
        <div class="field"><label for="editPhone">Telefone</label><input id="editPhone" maxlength="30" placeholder="(18) 99999-9999" value="${NLS.escapeHtml(user.phone)}"></div>
        <div class="field"><label for="editBirth">Nascimento</label><input id="editBirth" type="date" value="${NLS.escapeHtml(user.birthDate)}"></div>
      </div>`,
    async onConfirm(root) {
      const displayName = root.querySelector('#editDisplayName').value.trim();
      const name = root.querySelector('#editName').value.trim();
      if (!displayName || !name) {
        NLS.toast('Nome e nome de exibição são obrigatórios.', 'error');
        return false;
      }

      try {
        await saveProfile({
          displayName,
          name,
          phone: root.querySelector('#editPhone').value.trim(),
          birthDate: root.querySelector('#editBirth').value,
        }, 'Dados atualizados.');
        NLSLayout.refreshBalance();
        return true;
      } catch (error) {
        NLS.toast(error.message, 'error');
        return false;
      }
    },
  });
}

async function verifyAccount() {
  const confirmed = await NLS.confirm('Vamos validar seu telefone cadastrado para liberar o selo de conta verificada (simulado).', { title: 'Verificar conta', confirmText: 'Verificar agora' });
  if (!confirmed) return;

  try {
    const data = await NLS.request('/api/profile/verify', { method: 'POST' });
    NLS.updateUser(data.user);
    renderProfile(data.user);
    NLS.toast('Conta verificada!', 'success');
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

// Wallet

async function loadWallet() {
  try {
    const data = await NLS.request('/api/transactions');
    BalanceValue.textContent = NLS.formatMoney(data.summary.balance);
    WithdrawableValue.textContent = NLS.formatMoney(data.summary.withdrawable);
    RetainedValue.textContent = NLS.formatMoney(data.summary.retained);
  } catch {
    RetainedValue.textContent = '-';
  }
}

async function walletAction(kind) {
  const recharge = kind === 'recharge';
  const available = State.user ? State.user.withdrawable : 0;
  if (!recharge && available <= 0) return NLS.toast('Você ainda não tem valor disponível para saque.', 'error');

  const value = await NLS.prompt({
    title: recharge ? 'Recarregar saldo' : 'Sacar via Pix',
    label: 'Valor (R$)',
    type: 'number',
    value: recharge ? '50' : String(available),
    hint: recharge ? 'Pagamento via Pix simulado, o saldo cai na hora.' : `Disponível para saque: ${NLS.formatMoney(available)}. Transferência simulada.`,
    confirmText: recharge ? 'Recarregar' : 'Sacar',
    validate: (input) => validAmount(input) || (!recharge && parseAmount(input) > available ? 'Valor maior que o disponível para saque.' : ''),
  });
  if (value === null) return;

  try {
    const data = await NLS.request(`/api/wallet/${recharge ? 'recharge' : 'withdraw'}`, { method: 'POST', body: { amount: parseAmount(value) } });
    NLS.updateUser(data.user);
    renderProfile(data.user);
    NLSLayout.setBalance(data.user.balance);
    loadWallet();
    NLS.toast(data.message, 'success');
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

// Lists

async function loadReviews(userId) {
  try {
    const data = await NLS.request(`/api/users/${userId}/reviews`);
    ReviewList.innerHTML = data.reviews.length
      ? data.reviews.slice(0, Settings.ReviewsLimit).map((review) => `
        <article class="review-item">
          <header><strong>${NLS.escapeHtml(review.reviewerName)}</strong><small>${NLS.timeAgo(review.createdAt)}</small></header>
          ${NLS.stars(review.rating)}
          <p>${NLS.escapeHtml(review.comment)}</p>
          ${review.productId ? `<a href="produto.html?id=${review.productId}">${NLS.escapeHtml(review.productTitle || 'Ver anúncio')}</a>` : ''}
        </article>`).join('')
      : emptyState('fa-star', 'Nenhuma avaliação ainda', 'Quando você vender, as avaliações dos compradores aparecem aqui.');
  } catch (error) {
    ReviewList.innerHTML = emptyState('fa-triangle-exclamation', 'Erro ao carregar avaliações', NLS.escapeHtml(error.message));
  }
}

async function loadNotifications() {
  try {
    const data = await NLS.request('/api/notifications');
    NotificationList.innerHTML = data.notifications.length
      ? data.notifications.slice(0, Settings.NotificationsLimit).map((item) => `
        <a class="notification-row ${item.read ? '' : 'unread'}" href="${NLS.escapeHtml(item.link || 'home.html')}">
          <i class="fa-solid ${Settings.NotificationIcons[item.type] || 'fa-bell'}"></i>
          <span>${NLS.escapeHtml(item.title)}<small>${NLS.timeAgo(item.createdAt)}</small></span>
        </a>`).join('')
      : emptyState('fa-bell', 'Tudo tranquilo por aqui', 'Novas vendas, entregas e respostas aparecem nesta lista.');
  } catch {
    NotificationList.innerHTML = '';
  }
}

async function loadAds() {
  try {
    const data = await NLS.request('/api/my/products');
    const active = data.products.filter((product) => product.status === 'Ativo').length;
    AdsCount.textContent = data.products.length ? `${active} ativo${active === 1 ? '' : 's'} de ${data.products.length}` : 'Crie seu primeiro anúncio';
  } catch {
    AdsCount.textContent = 'Gerencie seus anúncios';
  }
}

// Settings Actions

function changePassword() {
  NLS.modal({
    title: 'Alterar senha',
    confirmText: 'Alterar senha',
    body: `
      <div class="field"><label for="currentPassword">Senha atual</label><input id="currentPassword" type="password" autocomplete="current-password"></div>
      <div class="field"><label for="newPassword">Nova senha</label><input id="newPassword" type="password" autocomplete="new-password"><small>${NLS.escapeHtml(NLS.passwordPolicyMessage())}</small></div>
      <div class="field"><label for="confirmPassword">Confirmar nova senha</label><input id="confirmPassword" type="password" autocomplete="new-password"></div>`,
    async onConfirm(root) {
      const currentPassword = root.querySelector('#currentPassword').value;
      const newPassword = root.querySelector('#newPassword').value;
      const confirmation = root.querySelector('#confirmPassword').value;

      if (!currentPassword) return NLS.toast('Informe a senha atual.', 'error'), false;
      if (!NLS.validatePasswordPolicy(newPassword)) return NLS.toast(NLS.passwordPolicyMessage(), 'error'), false;
      if (newPassword !== confirmation) return NLS.toast('As senhas não conferem.', 'error'), false;

      try {
        await NLS.request('/api/profile/password', { method: 'POST', body: { currentPassword, newPassword } });
        NLS.toast('Senha alterada. Entre novamente.', 'success');
        NLS.clearSession();
        setTimeout(() => { window.location.href = 'index.html'; }, 1200);
        return true;
      } catch (error) {
        NLS.toast(error.message, 'error');
        return false;
      }
    },
  });
}

async function changeEmail() {
  const newEmail = await NLS.prompt({
    title: 'Alterar e-mail',
    label: 'Novo e-mail',
    type: 'email',
    placeholder: 'novo@email.com',
    hint: 'Enviaremos um link de confirmação para o novo endereço (simulado).',
    confirmText: 'Enviar confirmação',
    validate: (input) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input) ? '' : 'Informe um e-mail válido.'),
  });
  if (newEmail === null) return;

  try {
    const data = await NLS.request('/api/profile/email-request', { method: 'POST', body: { newEmail } });
    NLS.toast(data.message, 'success');
  } catch (error) {
    NLS.toast(error.message, 'error');
  }
}

function applyTheme(theme) {
  localStorage.setItem('nls-theme', theme);
  document.body.classList.toggle('theme-light', theme === 'light');
  document.body.classList.toggle('theme-dark', theme !== 'light');
  ThemeSwitch.querySelectorAll('[data-theme]').forEach((button) => button.classList.toggle('active', button.dataset.theme === theme));
}

async function logout() {
  const confirmed = await NLS.confirm('Deseja sair da sua conta neste navegador?', { title: 'Sair', confirmText: 'Sair', variant: 'danger' });
  if (!confirmed) return;

  NLS.clearSession();
  window.location.href = 'index.html';
}

// Core

function bindEvents() {
  AvatarButton.addEventListener('click', () => PhotoInput.click());
  PhotoInput.addEventListener('change', onPhotoSelected);
  document.getElementById('editProfileButton').addEventListener('click', editProfile);
  document.getElementById('accountDataButton').addEventListener('click', editProfile);
  document.getElementById('rechargeButton').addEventListener('click', () => walletAction('recharge'));
  document.getElementById('withdrawButton').addEventListener('click', () => walletAction('withdraw'));
  document.getElementById('passwordButton').addEventListener('click', changePassword);
  document.getElementById('emailButton').addEventListener('click', changeEmail);
  document.getElementById('logoutButton').addEventListener('click', logout);
  ThemeSwitch.addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme]');
    if (button) applyTheme(button.dataset.theme);
  });
}

if (NLS.requireAuth()) {
  bindEvents();
  applyTheme(localStorage.getItem('nls-theme') || 'dark');
  loadProfile();
  loadWallet();
  loadAds();
  loadNotifications();
}
