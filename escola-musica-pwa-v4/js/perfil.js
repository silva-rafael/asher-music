import {
  supabase,
  showToast,
  formatCurrency,
  escapeHtml,
} from './supabase-client.js';

let currentProfile = null;

export function initPerfilModule(profile) {
  currentProfile = profile;
  renderPerfilDados(profile);
  bindPerfilEvents();
}

function renderPerfilDados(profile) {
  const roleBadge = document.getElementById('perfil-role-badge');
  const emailInput = document.getElementById('perfil-email');
  const nomeInput = document.getElementById('perfil-nome');
  const telInput = document.getElementById('perfil-telefone');
  const matriculaBox = document.getElementById('perfil-aluno-matricula');

  if (roleBadge) {
    roleBadge.textContent =
      profile.role === 'professor' ? 'Professor / Admin' : 'Aluno';
  }
  if (emailInput) emailInput.value = profile.email || '';
  if (nomeInput) nomeInput.value = profile.nome || '';
  if (telInput) telInput.value = profile.telefone || '';

  if (matriculaBox) {
    if (profile.role === 'aluno') {
      const dia = escapeHtml(profile.dia_aula || 'A definir');
      const hora = escapeHtml(profile.horario_aula || '--:--');
      const instrumento = escapeHtml(profile.instrumento || 'Canto');
      const valor = formatCurrency(profile.valor_mensalidade);

      matriculaBox.classList.remove('hidden');
      matriculaBox.innerHTML = `
        <div class="text-xs font-semibold text-brand mb-2" style="text-transform: uppercase; letter-spacing: 0.04em;">
          Dados da Matrícula
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
          <div><span class="text-muted">Instrumento:</span> <strong>${instrumento}</strong></div>
          <div><span class="text-muted">Aula:</span> <strong>${dia} • ${hora}</strong></div>
          <div><span class="text-muted">Mensalidade:</span> <strong>${valor}</strong></div>
        </div>
        <p class="text-xs text-muted mt-2">
          Para alterar instrumento, horário ou mensalidade, fale com o professor.
        </p>
      `;
    } else {
      matriculaBox.classList.add('hidden');
      matriculaBox.innerHTML = '';
    }
  }
}

function bindPerfilEvents() {
  const dadosForm = document.getElementById('perfil-dados-form');
  const senhaForm = document.getElementById('perfil-senha-form');
  const toggleSenhaCheckbox = document.getElementById('perfil-mostrar-senhas');

  toggleSenhaCheckbox?.addEventListener('change', (e) => {
    const type = e.target.checked ? 'text' : 'password';
    const novaInput = document.getElementById('perfil-nova-senha');
    const confInput = document.getElementById('perfil-confirmar-senha');
    if (novaInput) novaInput.type = type;
    if (confInput) confInput.type = type;
  });

  dadosForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentProfile) return;

    const nome = document.getElementById('perfil-nome')?.value.trim() || '';
    const telefone = document.getElementById('perfil-telefone')?.value.trim() || '';
    const btn = document.getElementById('perfil-dados-btn');

    if (!nome) {
      showToast('O nome não pode ficar em branco.', 'error');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Salvando...';

    const { error } = await supabase
      .from('profiles')
      .update({ nome, telefone: telefone || null })
      .eq('id', currentProfile.id);

    btn.disabled = false;
    btn.textContent = 'Salvar Dados';

    if (error) {
      showToast(error.message || 'Não foi possível atualizar seus dados.', 'error');
      return;
    }

    currentProfile.nome = nome;
    currentProfile.telefone = telefone;

    const headerName = document.getElementById('header-user-name');
    if (headerName) headerName.textContent = nome;

    const alunoTitle = document.getElementById('aluno-nome-title');
    if (alunoTitle && currentProfile.role === 'aluno') {
      alunoTitle.textContent = `Olá, ${nome}`;
    }

    showToast('Dados do perfil atualizados!', 'success');
  });

  senhaForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const novaSenha = document.getElementById('perfil-nova-senha')?.value || '';
    const confirmarSenha = document.getElementById('perfil-confirmar-senha')?.value || '';
    const btn = document.getElementById('perfil-senha-btn');

    if (novaSenha.length < 6) {
      showToast('A nova senha deve ter pelo menos 6 caracteres.', 'error');
      return;
    }

    if (novaSenha !== confirmarSenha) {
      showToast('As senhas digitadas não coincidem.', 'error');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Alterando...';

    const { error } = await supabase.auth.updateUser({ password: novaSenha });

    btn.disabled = false;
    btn.textContent = 'Alterar Senha';

    if (error) {
      showToast(error.message || 'Erro ao alterar a senha.', 'error');
      return;
    }

    senhaForm.reset();
    if (toggleSenhaCheckbox) {
      toggleSenhaCheckbox.checked = false;
      const novaInput = document.getElementById('perfil-nova-senha');
      const confInput = document.getElementById('perfil-confirmar-senha');
      if (novaInput) novaInput.type = 'password';
      if (confInput) confInput.type = 'password';
    }

    showToast('Senha alterada com sucesso!', 'success');
  });
}
