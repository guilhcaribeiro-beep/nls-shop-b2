// Settings

const Settings = {
  DefaultNext: 'home.html',
  SafeNextPattern: /^[a-z0-9][\w\-./]*\.html(?:[?#][^\s]*)?$/i,
};

// Elements

const Tabs = document.querySelectorAll('.auth-tab');
const Forms = document.querySelectorAll('.auth-form');
const LoginForm = document.getElementById('loginForm');
const RegisterForm = document.getElementById('registerForm');
const ForgotForm = document.getElementById('forgotForm');
const PasswordRules = document.getElementById('passwordRules');
const Params = new URLSearchParams(window.location.search);

// Helpers

function safeNext() {
  const next = Params.get('next') || '';
  if (!next || next.includes('//') || next.includes(':') || next.includes('index.html')) return Settings.DefaultNext;

  return Settings.SafeNextPattern.test(next) ? next : Settings.DefaultNext;
}

function showView(view) {
  Forms.forEach((form) => form.classList.toggle('active', form.dataset.view === view));
  Tabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.view === view));
  document.querySelector(`.auth-form[data-view="${view}"] input`)?.focus();
}

function setError(id, message) {
  document.getElementById(id).textContent = message || '';
}

function setBusy(form, busy, label) {
  const button = form.querySelector('button[type="submit"]');
  if (!button.dataset.label) button.dataset.label = button.textContent;

  button.disabled = busy;
  button.textContent = busy ? label : button.dataset.label;
}

function finishLogin(data) {
  NLS.setSession(data.token, data.user);
  window.location.href = safeNext();
}

function passwordChecks(password) {
  return {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9\s]/.test(password),
  };
}

// Login

async function onLogin(event) {
  event.preventDefault();
  setError('loginError');

  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  if (!email || !password) return setError('loginError', 'Informe e-mail e senha.');

  setBusy(LoginForm, true, 'Entrando...');
  try {
    finishLogin(await NLS.request('/api/auth/login', { method: 'POST', body: { email, password } }));
  } catch (error) {
    setError('loginError', error.message);
    setBusy(LoginForm, false);
  }
}

// Register

async function onRegister(event) {
  event.preventDefault();
  setError('registerError');

  const name = document.getElementById('registerName').value.trim();
  const email = document.getElementById('registerEmail').value.trim();
  const password = document.getElementById('registerPassword').value;
  const confirm = document.getElementById('registerConfirm').value;
  const terms = document.getElementById('registerTerms').checked;

  if (name.length < 3) return setError('registerError', 'Informe seu nome completo.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError('registerError', 'Informe um e-mail válido.');
  if (!NLS.validatePasswordPolicy(password)) return setError('registerError', NLS.passwordPolicyMessage());
  if (password !== confirm) return setError('registerError', 'As senhas não conferem.');
  if (!terms) return setError('registerError', 'Aceite os termos de uso para continuar.');

  setBusy(RegisterForm, true, 'Criando conta...');
  try {
    const data = await NLS.request('/api/auth/register', { method: 'POST', body: { name, email, password } });
    NLS.toast('Conta criada! Bem-vindo à NLS Shop.', 'success');
    finishLogin(data);
  } catch (error) {
    setError('registerError', error.message);
    setBusy(RegisterForm, false);
  }
}

function updateRules() {
  const checks = passwordChecks(document.getElementById('registerPassword').value);
  PasswordRules.querySelectorAll('[data-rule]').forEach((rule) => rule.classList.toggle('ok', checks[rule.dataset.rule]));
}

// Forgot

async function onForgot(event) {
  event.preventDefault();
  setError('forgotError');

  const email = document.getElementById('forgotEmail').value.trim();
  if (!email) return setError('forgotError', 'Informe seu e-mail.');

  setBusy(ForgotForm, true, 'Enviando...');
  try {
    const data = await NLS.request('/api/auth/forgot', { method: 'POST', body: { email } });
    NLS.toast(data.message, 'success');
    showView('login');
  } catch (error) {
    setError('forgotError', error.message);
  } finally {
    setBusy(ForgotForm, false);
  }
}

// Core

function init() {
  if (NLS.getToken()) {
    window.location.href = safeNext();
    return;
  }

  Tabs.forEach((tab) => tab.addEventListener('click', () => showView(tab.dataset.view)));
  document.querySelectorAll('[data-view-link]').forEach((link) => link.addEventListener('click', () => showView(link.dataset.viewLink)));

  document.querySelectorAll('[data-toggle]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.getElementById(button.dataset.toggle);
      const visible = input.type === 'text';
      input.type = visible ? 'password' : 'text';
      button.innerHTML = `<i class="fa-regular fa-eye${visible ? '' : '-slash'}"></i>`;
    });
  });

  document.querySelectorAll('[data-demo]').forEach((button) => {
    button.addEventListener('click', () => {
      document.getElementById('loginEmail').value = button.dataset.demo;
      document.getElementById('loginPassword').value = '123456';
      document.getElementById('loginPassword').focus();
    });
  });

  LoginForm.addEventListener('submit', onLogin);
  RegisterForm.addEventListener('submit', onRegister);
  ForgotForm.addEventListener('submit', onForgot);
  document.getElementById('registerPassword').addEventListener('input', updateRules);

  if (Params.get('cadastro') === '1') showView('register');
}

init();
