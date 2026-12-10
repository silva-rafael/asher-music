import {
  supabase,
  createEphemeralClient,
  showToast,
  formatCurrency,
  escapeHtml,
  openModal,
  closeModal,
} from './supabase-client.js';

let alunosCache = [];

export function initAlunosModule(profile) {
  if (profile.role === 'aluno') {
    renderAlunoCard(profile);
    return;
  }

  // Perfil Professor
  loadAlunos();

  document.getElementById('busca-alunos-input')?.addEventListener('input', (e) => {
    renderAlunosList(e.target.value);
  });

  document.getElementById('btn-novo-aluno')?.addEventListener('click', () => {
    openAlunoFormModal();
  });

  document.getElementById('btn-gerar-cobrancas-lote')?.addEventListener('click', () => {
    openGerarCobrancaModal();
  });

  document.getElementById('prof-alunos-list')?.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-aluno]');
    if (editBtn) {
      const aluno = alunosCache.find((a) => a.id === editBtn.dataset.editAluno);
      if (aluno) openAlunoFormModal(aluno);
      return;
    }

    const cobrancaBtn = e.target.closest('[data-cobrar-aluno]');
    if (cobrancaBtn) {
      const aluno = alunosCache.find((a) => a.id === cobrancaBtn.dataset.cobrarAluno);
      if (aluno) openGerarCobrancaModal(aluno);
      return;
    }

    const deleteBtn = e.target.closest('[data-delete-aluno]');
    if (deleteBtn) {
      const aluno = alunosCache.find((a) => a.id === deleteBtn.dataset.deleteAluno);
      if (aluno) openDeleteAlunoModal(aluno);
    }
  });
}

function renderAlunoCard(profile) {
  const nomeEl = document.getElementById('aluno-nome-title');
  const infoEl = document.getElementById('aluno-aula-info');
  const valorEl = document.getElementById('aluno-valor-base');

  if (nomeEl) nomeEl.textContent = `Olá, ${profile.nome}`;
  if (infoEl) {
    const dia = profile.dia_aula || 'Dia a definir';
    const hora = profile.horario_aula || 'Horário a definir';
    infoEl.textContent = `${profile.instrumento} • ${dia} às ${hora}`;
  }
  if (valorEl) valorEl.textContent = formatCurrency(profile.valor_mensalidade);
}

export async function loadAlunos() {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('role', 'aluno')
    .order('ativo', { ascending: false })
    .order('nome', { ascending: true });

  if (error) {
    showToast('Erro ao carregar alunos.', 'error');
    return;
  }

  alunosCache = data || [];
  const ativos = alunosCache.filter((a) => a.ativo !== false).length;
  const inativos = alunosCache.length - ativos;

  const kpiTotal = document.getElementById('kpi-total-alunos');
  const kpiInativos = document.getElementById('kpi-alunos-inativos');
  if (kpiTotal) kpiTotal.textContent = String(ativos);
  if (kpiInativos) {
    kpiInativos.textContent = inativos > 0 ? `${inativos} inativo(s)` : 'Todos ativos';
  }

  populateMaterialAlunoSelect(alunosCache.filter((a) => a.ativo !== false));
  renderAlunosList(document.getElementById('busca-alunos-input')?.value || '');
}

function populateMaterialAlunoSelect(alunos) {
  const select = document.getElementById('material-aluno');
  if (!select) return;
  const current = select.value;
  select.innerHTML = '<option value="">Público (todos desse instrumento)</option>';
  alunos.forEach((a) => {
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${a.nome} (${a.instrumento})`;
    select.appendChild(opt);
  });
  if (current) select.value = current;
}

function renderAlunosList(query = '') {
  const container = document.getElementById('prof-alunos-list');
  if (!container) return;

  const q = query.trim().toLowerCase();
  const filtered = alunosCache.filter(
    (a) =>
      a.nome.toLowerCase().includes(q) ||
      (a.instrumento || '').toLowerCase().includes(q)
  );

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p class="font-semibold">Nenhum aluno encontrado</p>
        <p class="text-sm mt-1">Cadastre um novo aluno clicando em "+ Novo Aluno".</p>
      </div>`;
    return;
  }

  container.innerHTML = filtered
    .map((a) => {
      const isAtivo = a.ativo !== false;
      return `
      <article class="card card--hover flex flex-col justify-between gap-3" style="${isAtivo ? '' : 'opacity: 0.72;'}">
        <div>
          <div class="flex items-start justify-between gap-2">
            <h3 class="font-bold text-base text-brand">${escapeHtml(a.nome)}</h3>
            <div class="flex flex-wrap gap-1" style="justify-content: flex-end;">
              <span class="badge badge-brand">${escapeHtml(a.instrumento)}</span>
              ${!isAtivo ? '<span class="badge badge-pendente">Inativo</span>' : ''}
            </div>
          </div>
          <p class="text-sm text-muted mt-2">
            📅 ${escapeHtml(a.dia_aula || 'Dia não definido')} • ⏰ ${escapeHtml(a.horario_aula || '--:--')}
          </p>
          <p class="text-sm text-muted mt-1">
            📱 ${escapeHtml(a.telefone || 'Sem telefone')}
          </p>
          <p class="text-sm font-semibold mt-2">
            Mensalidade: ${formatCurrency(a.valor_mensalidade)}
          </p>
        </div>

        <div class="flex gap-2 mt-2">
          <button type="button" class="btn btn-secondary btn-sm flex-1" data-edit-aluno="${a.id}">
            Editar
          </button>
          <button type="button" class="btn btn-primary btn-sm flex-1" data-cobrar-aluno="${a.id}">
            Cobrança
          </button>
          <button
            type="button"
            class="btn btn-danger btn-sm"
            data-delete-aluno="${a.id}"
            title="Excluir aluno"
            aria-label="Excluir aluno ${escapeHtml(a.nome)}"
          >
            🗑️
          </button>
        </div>
      </article>`;
    })
    .join('');
}

function openAlunoFormModal(aluno = null) {
  const isEdit = Boolean(aluno);
  const dias = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
  const instrumentos = ['Canto', 'Violão', 'Guitarra', 'Piano/Teclado', 'Bateria', 'Baixo', 'Outro'];

  const form = document.createElement('form');
  form.innerHTML = `
    <div class="form-group">
      <label class="form-label" for="m-aluno-nome">Nome completo</label>
      <input id="m-aluno-nome" type="text" class="form-input" value="${escapeHtml(aluno?.nome || '')}" required />
    </div>

    ${
      !isEdit
        ? `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="form-group">
          <label class="form-label" for="m-aluno-email">E-mail de acesso</label>
          <input id="m-aluno-email" type="email" class="form-input" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="m-aluno-senha">Senha inicial</label>
          <input id="m-aluno-senha" type="password" class="form-input" minlength="6" placeholder="Mín. 6 dígitos" required />
        </div>
      </div>`
        : ''
    }

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="form-group">
        <label class="form-label" for="m-aluno-tel">WhatsApp / Telefone</label>
        <input id="m-aluno-tel" type="tel" class="form-input" value="${escapeHtml(aluno?.telefone || '')}" />
      </div>
      <div class="form-group">
        <label class="form-label" for="m-aluno-inst">Instrumento</label>
        <select id="m-aluno-inst" class="form-select">
          ${instrumentos
            .map(
              (inst) =>
                `<option value="${inst}" ${aluno?.instrumento === inst ? 'selected' : ''}>${inst}</option>`
            )
            .join('')}
        </select>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div class="form-group">
        <label class="form-label" for="m-aluno-dia">Dia da aula</label>
        <select id="m-aluno-dia" class="form-select">
          <option value="">Selecionar...</option>
          ${dias
            .map((d) => `<option value="${d}" ${aluno?.dia_aula === d ? 'selected' : ''}>${d}</option>`)
            .join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="m-aluno-hora">Horário</label>
        <input id="m-aluno-hora" type="time" class="form-input" value="${escapeHtml(aluno?.horario_aula || '')}" />
      </div>
      <div class="form-group">
        <label class="form-label" for="m-aluno-valor">Mensalidade (R$)</label>
        <input id="m-aluno-valor" type="number" step="0.01" min="0" class="form-input" value="${aluno?.valor_mensalidade ?? 150}" required />
      </div>
    </div>

    ${
      isEdit
        ? `
      <div class="form-group">
        <label class="flex items-center gap-2 text-sm font-semibold" style="cursor: pointer;">
          <input id="m-aluno-ativo" type="checkbox" ${aluno?.ativo !== false ? 'checked' : ''} />
          <span>Aluno ativo (incluir na geração de cobranças em lote)</span>
        </label>
      </div>`
        : ''
    }

    <button type="submit" class="btn btn-primary w-full mt-2">
      ${isEdit ? 'Salvar Alterações' : 'Cadastrar Aluno'}
    </button>
    ${
      isEdit
        ? `
      <button type="button" id="m-btn-excluir-aluno" class="btn btn-danger w-full mt-2">
        Excluir Aluno
      </button>`
        : ''
    }
  `;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      nome: form.querySelector('#m-aluno-nome').value.trim(),
      telefone: form.querySelector('#m-aluno-tel').value.trim(),
      instrumento: form.querySelector('#m-aluno-inst').value,
      dia_aula: form.querySelector('#m-aluno-dia').value,
      horario_aula: form.querySelector('#m-aluno-hora').value,
      valor_mensalidade: Number(form.querySelector('#m-aluno-valor').value || 150),
    };

    if (isEdit) {
      payload.ativo = form.querySelector('#m-aluno-ativo').checked;
    }

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Salvando...';

    if (isEdit) {
      const { error } = await supabase.from('profiles').update(payload).eq('id', aluno.id);
      if (error) {
        showToast(error.message || 'Erro ao atualizar aluno.', 'error');
        btn.disabled = false;
        btn.textContent = 'Salvar Alterações';
        return;
      }
      showToast('Dados do aluno atualizados!', 'success');
    } else {
      const email = form.querySelector('#m-aluno-email').value.trim();
      const password = form.querySelector('#m-aluno-senha').value;
      const ephemeral = createEphemeralClient();
      const { error } = await ephemeral.auth.signUp({
        email,
        password,
        options: { data: payload },
      });

      if (error) {
        showToast(error.message || 'Erro ao cadastrar aluno.', 'error');
        btn.disabled = false;
        btn.textContent = 'Cadastrar Aluno';
        return;
      }
      showToast('Aluno cadastrado com sucesso!', 'success');
    }

    closeModal();
    await loadAlunos();
  });

  if (isEdit) {
    form.querySelector('#m-btn-excluir-aluno')?.addEventListener('click', () => {
      openDeleteAlunoModal(aluno);
    });
  }

  openModal(isEdit ? `Editar: ${aluno.nome}` : 'Cadastrar Novo Aluno', form);
}

function openGerarCobrancaModal(singleAluno = null) {
  const now = new Date();
  const defaultMes = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const activeAlunos = alunosCache.filter((a) => a.ativo !== false);

  if (!singleAluno && activeAlunos.length === 0) {
    showToast('Não há alunos ativos para gerar cobrança em lote.', 'info');
    return;
  }

  const form = document.createElement('form');
  form.innerHTML = `
    <p class="text-sm text-muted mb-4">
      ${
        singleAluno
          ? `Gerar cobrança mensal para <strong>${escapeHtml(singleAluno.nome)}</strong>.`
          : `Gerar cobrança mensal para <strong>todos os ${activeAlunos.length} alunos ativos</strong> (duplicidades no mesmo mês são ignoradas).`
      }
    </p>
    <div class="form-group">
      <label class="form-label" for="m-cobranca-mes">Mês de referência (AAAA-MM)</label>
      <input id="m-cobranca-mes" type="month" class="form-input" value="${defaultMes}" required />
    </div>
    ${
      singleAluno
        ? `
      <div class="form-group">
        <label class="form-label" for="m-cobranca-valor">Valor (R$)</label>
        <input id="m-cobranca-valor" type="number" step="0.01" min="0" class="form-input" value="${singleAluno.valor_mensalidade}" required />
      </div>`
        : ''
    }
    <button type="submit" class="btn btn-primary w-full mt-2">Confirmar Cobrança</button>
  `;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const mes = form.querySelector('#m-cobranca-mes').value;
    if (!mes) return;

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Gerando...';

    const targets = singleAluno ? [singleAluno] : activeAlunos;
    const rows = targets.map((a) => ({
      aluno_id: a.id,
      mes_referencia: mes,
      valor: singleAluno
        ? Number(form.querySelector('#m-cobranca-valor').value)
        : Number(a.valor_mensalidade || 150),
      status: 'pendente',
    }));

    const { error } = await supabase
      .from('pagamentos')
      .upsert(rows, { onConflict: 'aluno_id,mes_referencia', ignoreDuplicates: true });

    if (error) {
      showToast(error.message || 'Erro ao gerar cobranças.', 'error');
      btn.disabled = false;
      btn.textContent = 'Confirmar Cobrança';
      return;
    }

    showToast('Cobrança(s) gerada(s) com sucesso!', 'success');
    closeModal();
    window.dispatchEvent(new CustomEvent('pagamentos:updated'));
  });

  openModal(singleAluno ? 'Gerar Cobrança Individual' : 'Gerar Cobranças do Mês', form);
}

function openDeleteAlunoModal(aluno) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = `
    <p class="text-sm mb-3">
      Tem certeza que deseja excluir permanentemente o aluno
      <strong>${escapeHtml(aluno.nome)}</strong>?
    </p>
    <p class="text-xs text-muted mb-4">
      Esta ação removerá o cadastro, o acesso ao aplicativo e todo o histórico de mensalidades e comprovantes deste aluno. Não pode ser desfeita.
    </p>
    <div class="flex gap-2">
      <button type="button" id="m-cancelar-exclusao" class="btn btn-secondary flex-1">
        Cancelar
      </button>
      <button type="button" id="m-confirmar-exclusao" class="btn btn-danger flex-1">
        Sim, Excluir
      </button>
    </div>
  `;

  wrapper.querySelector('#m-cancelar-exclusao')?.addEventListener('click', closeModal);

  wrapper.querySelector('#m-confirmar-exclusao')?.addEventListener('click', async (e) => {
    const confirmBtn = e.currentTarget;
    const cancelBtn = wrapper.querySelector('#m-cancelar-exclusao');
    confirmBtn.disabled = true;
    if (cancelBtn) cancelBtn.disabled = true;
    confirmBtn.textContent = 'Excluindo...';

    try {
      const { data: pags } = await supabase
        .from('pagamentos')
        .select('comprovante_path')
        .eq('aluno_id', aluno.id)
        .not('comprovante_path', 'is', null);

      const paths = (pags || []).map((p) => p.comprovante_path).filter(Boolean);
      if (paths.length > 0) {
        await supabase.storage.from('comprovantes').remove(paths);
      }
    } catch {
      // Ignora falha na limpeza de arquivos para não bloquear a exclusão do cadastro
    }

    const { error } = await supabase.rpc('admin_delete_aluno', {
      target_aluno_id: aluno.id,
    });

    if (error) {
      const msg = String(error.message || '');
      if (error.code === 'PGRST202' || msg.includes('admin_delete_aluno')) {
        showToast(
          'Execute o script supabase/update-v3.sql no SQL Editor do Supabase para habilitar a exclusão.',
          'error'
        );
      } else {
        showToast(msg || 'Erro ao excluir aluno.', 'error');
      }
      confirmBtn.disabled = false;
      if (cancelBtn) cancelBtn.disabled = false;
      confirmBtn.textContent = 'Sim, Excluir';
      return;
    }

    showToast('Aluno excluído com sucesso!', 'success');
    closeModal();
    await loadAlunos();
    window.dispatchEvent(new CustomEvent('pagamentos:updated'));
  });

  openModal('Excluir Aluno', wrapper);
}
