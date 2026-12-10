import { supabase, showToast, closeModal } from './supabase-client.js';
import { initAlunosModule } from './alunos.js';
import { initPagamentosModule } from './pagamentos.js';
import { initMateriaisModule } from './materiais.js';
import { initPerfilModule } from './perfil.js';

const isDashboardPage = Boolean(document.getElementById('aluno-view'));
const isAuthPage = Boolean(document.getElementById('login-form'));

if (isAuthPage) {
  initAuthPage();
}

if (isDashboardPage) {
  initDashboardPage();
}

/* ==========================================================================
   TELA DE LOGIN E RECUPERAÇÃO DE SENHA (index.html)
   ========================================================================== */
async function initAuthPage() {
  const loginView = document.getElementById('login-view');
  const resetView = document.getElementById('reset-view');
  const newPasswordView = document.getElementById('new-password-view');

  const showAuthView = (view) => {
    loginView?.classList.toggle('hidden', view !== 'login');
    resetView?.classList.toggle('hidden', view !== 'reset');
    newPasswordView?.classList.toggle('hidden', view !== 'new-password');
  };

  // Detecta link de recuperação de senha na URL
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const isRecoveryFlow = hashParams.get('type') === 'recovery';

  supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      showAuthView('new-password');
    }
  });

  if (isRecoveryFlow) {
    showAuthView('new-password');
  } else {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      window.location.replace('./dashboard.html');
      return;
    }
  }

  document.getElementById('btn-show-reset')?.addEventListener('click', () => {
    const typedEmail = document.getElementById('login-email')?.value.trim();
    if (typedEmail) {
      document.getElementById('reset-email').value = typedEmail;
    }
    showAuthView('reset');
  });

  document.getElementById('btn-back-login')?.addEventListener('click', () => {
    showAuthView('login');
  });

  // Login
  const loginForm = document.getElementById('login-form');
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const submitBtn = document.getElementById('login-submit-btn');

    if (!email || !password) {
      showToast('Preencha e-mail e senha.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Entrando...';

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      showToast('E-mail ou senha inválidos.', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Entrar no Aplicativo';
      return;
    }

    window.location.replace('./dashboard.html');
  });

  // Solicitação de redefinição de senha
  const resetForm = document.getElementById('reset-form');
  resetForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('reset-email').value.trim();
    const submitBtn = document.getElementById('reset-submit-btn');

    if (!email) {
      showToast('Informe seu e-mail cadastrado.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Enviando...';

    const redirectUrl = new URL('./index.html', window.location.href).href;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: redirectUrl,
    });

    submitBtn.disabled = false;
    submitBtn.textContent = 'Enviar Link de Recuperação';

    if (error) {
      showToast(error.message || 'Não foi possível enviar o e-mail.', 'error');
      return;
    }

    showToast('Se o e-mail existir, enviamos o link de recuperação!', 'success');
    showAuthView('login');
  });

  // Salvar nova senha no fluxo de recuperação
  const newPasswordForm = document.getElementById('new-password-form');
  newPasswordForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const newPassword = document.getElementById('new-password-input').value;
    const submitBtn = document.getElementById('new-password-btn');

    if (!newPassword || newPassword.length < 6) {
      showToast('A nova senha deve ter pelo menos 6 caracteres.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Salvando...';

    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      showToast(error.message || 'Erro ao atualizar senha.', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Salvar Nova Senha';
      return;
    }

    showToast('Senha atualizada com sucesso!', 'success');
    window.location.replace('./dashboard.html');
  });
}

/* ==========================================================================
   PAINEL PRINCIPAL (dashboard.html)
   ========================================================================== */
async function initDashboardPage() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    window.location.replace('./index.html');
    return;
  }

  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
  document.getElementById('app-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'app-modal') closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    window.location.replace('./index.html');
  });

  // Busca perfil com .maybeSingle() para evitar erro 406 caso ainda não exista
  let { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', session.user.id)
    .maybeSingle();

  if (!error && !profile) {
    const meta = session.user.user_metadata || {};
    const { data: created, error: insertError } = await supabase
      .from('profiles')
      .insert({
        id: session.user.id,
        nome: meta.nome || session.user.email.split('@')[0],
        email: session.user.email,
        telefone: meta.telefone || null,
        instrumento: meta.instrumento || 'Canto',
        role: 'aluno',
      })
      .select('*')
      .single();

    profile = created;
    error = insertError;
  }

  if (error || !profile) {
    showToast('Não foi possível carregar seu perfil.', 'error');
    return;
  }

  document.getElementById('header-user-name').textContent = profile.nome;
  document.getElementById('header-user-role').textContent =
    profile.role === 'professor' ? 'Professor / Admin' : `Aluno • ${profile.instrumento}`;

  setupNavigationAndViews(profile);
}

function setupNavigationAndViews(profile) {
  const isProf = profile.role === 'professor';
  const alunoView = document.getElementById('aluno-view');
  const profView = document.getElementById('professor-view');
  const desktopTabs = document.getElementById('desktop-tabs');
  const mobileNav = document.getElementById('mobile-nav');

  alunoView.classList.toggle('hidden', isProf);
  profView.classList.toggle('hidden', !isProf);

  const tabs = isProf
    ? [
        { id: 'prof-tab-financeiro', label: 'Financeiro', icon: '💳' },
        { id: 'prof-tab-alunos', label: 'Alunos', icon: '🎸' },
        { id: 'prof-tab-acervo', label: 'Acervo', icon: '🎬' },
        { id: 'tab-perfil', label: 'Perfil', icon: '👤' },
      ]
    : [
        { id: 'aluno-tab-inicio', label: 'Mensalidades', icon: '💳' },
        { id: 'aluno-tab-acervo', label: 'Exercícios', icon: '🎬' },
        { id: 'tab-perfil', label: 'Perfil', icon: '👤' },
      ];

  const perfilPanel = document.getElementById('tab-perfil');

  const activateTab = (tabId) => {
    const scope = isProf ? profView : alunoView;
    scope.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== tabId);
    });
    perfilPanel?.classList.toggle('hidden', tabId !== 'tab-perfil');

    desktopTabs.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tabId);
    });

    mobileNav.querySelectorAll('.mobile-nav__btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tabId);
    });

    if (tabId === 'aluno-tab-acervo' || tabId === 'prof-tab-acervo') {
      window.dispatchEvent(new CustomEvent('materiais:refresh'));
    }
  };

  desktopTabs.innerHTML = tabs
    .map(
      (t, idx) => `
      <button type="button" class="nav-tab ${idx === 0 ? 'is-active' : ''}" data-tab="${t.id}">
        <span>${t.icon}</span>
        <span>${t.label}</span>
      </button>`
    )
    .join('');

  mobileNav.innerHTML = tabs
    .map(
      (t, idx) => `
      <button type="button" class="mobile-nav__btn ${idx === 0 ? 'is-active' : ''}" data-tab="${t.id}">
        <span style="font-size: 1.15rem;">${t.icon}</span>
        <span>${t.label}</span>
      </button>`
    )
    .join('');

  desktopTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) activateTab(btn.dataset.tab);
  });

  mobileNav.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) activateTab(btn.dataset.tab);
  });

  activateTab(tabs[0].id);

  initAlunosModule(profile);
  initPagamentosModule(profile);
  initMateriaisModule(profile);
  initPerfilModule(profile);
}
