import {
  supabase,
  showToast,
  formatDate,
  escapeHtml,
  isValidHttpUrl,
} from './supabase-client.js';

let currentProfile = null;
let materiaisCache = [];
let alunoTipoFiltro = 'todos';
let profBuscaQuery = '';
let profInstrumentoFiltro = 'todos';

const TIPO_LABELS = {
  video: '🎬 Vídeo',
  pdf: '📄 PDF / Cifra',
  audio: '🎵 Áudio',
  outro: '📁 Arquivo',
};

export function initMateriaisModule(profile) {
  currentProfile = profile;
  loadMateriais();
  window.addEventListener('materiais:refresh', loadMateriais);

  if (profile.role === 'professor') {
    const origemSelect = document.getElementById('material-origem');
    const driveGroup = document.getElementById('material-drive-group');
    const storageGroup = document.getElementById('material-storage-group');

    origemSelect?.addEventListener('change', () => {
      const isDrive = origemSelect.value === 'drive';
      driveGroup?.classList.toggle('hidden', !isDrive);
      storageGroup?.classList.toggle('hidden', isDrive);
    });

    document
      .getElementById('material-upload-form')
      ?.addEventListener('submit', handleMaterialSubmit);

    document
      .getElementById('prof-materiais-list')
      ?.addEventListener('click', handleDeleteMaterialClick);

    document
      .getElementById('busca-materiais-input')
      ?.addEventListener('input', (e) => {
        profBuscaQuery = e.target.value;
        renderMateriaisList();
      });

    document
      .getElementById('prof-materiais-instrumento')
      ?.addEventListener('change', (e) => {
        profInstrumentoFiltro = e.target.value;
        renderMateriaisList();
      });
  } else {
    document
      .getElementById('aluno-refresh-materiais')
      ?.addEventListener('click', loadMateriais);

    document
      .getElementById('aluno-materiais-filtros')
      ?.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-tipo]');
        if (!chip) return;
        alunoTipoFiltro = chip.dataset.tipo;
        document
          .querySelectorAll('#aluno-materiais-filtros .chip')
          .forEach((c) => c.classList.toggle('is-active', c === chip));
        renderMateriaisList();
      });
  }
}

/**
 * Extrai ID e URL de embed para Google Drive e YouTube
 */
function parseExternalMediaUrl(rawUrl) {
  if (!isValidHttpUrl(rawUrl)) return null;
  const url = rawUrl.trim();

  // YouTube (watch, youtu.be, shorts)
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch) {
    const id = ytMatch[1];
    return {
      provider: 'youtube',
      isFolder: false,
      id,
      viewUrl: `https://www.youtube.com/watch?v=${id}`,
      previewUrl: `https://www.youtube.com/embed/${id}?rel=0`,
    };
  }

  // Google Drive pasta: /drive/folders/ID
  const folderMatch = url.match(/\/drive\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) {
    return {
      provider: 'drive',
      isFolder: true,
      id: folderMatch[1],
      viewUrl: url,
      previewUrl: null,
    };
  }

  // Google Drive arquivo: /file/d/ID ou /document/d/ID ou ?id=ID
  const fileMatch =
    url.match(/\/(?:file|document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)/) ||
    url.match(/[?&]id=([a-zA-Z0-9_-]+)/);

  if (fileMatch) {
    const id = fileMatch[1];
    return {
      provider: 'drive',
      isFolder: false,
      id,
      viewUrl: `https://drive.google.com/file/d/${id}/view`,
      previewUrl: `https://drive.google.com/file/d/${id}/preview`,
    };
  }

  return {
    provider: 'link',
    isFolder: false,
    id: null,
    viewUrl: url,
    previewUrl: null,
  };
}

export async function loadMateriais() {
  if (!currentProfile) return;

  const selectQuery =
    currentProfile.role === 'professor' ? '*, profiles:aluno_id (nome)' : '*';

  const { data, error } = await supabase
    .from('materiais')
    .select(selectQuery)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao carregar materiais:', error);
    showToast('Erro ao carregar acervo de materiais.', 'error');
    return;
  }

  const rawList = data || [];
  const storagePaths = rawList
    .filter((m) => m.origem === 'storage' && m.video_path)
    .map((m) => m.video_path);

  const signedMap = new Map();
  if (storagePaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from('aulas-videos')
      .createSignedUrls(storagePaths, 3600);

    (signedList || []).forEach((item) => {
      if (item.path && item.signedUrl) {
        signedMap.set(item.path, item.signedUrl);
      }
    });
  }

  materiaisCache = rawList.map((m) => ({
    ...m,
    signedUrl: m.origem === 'storage' && m.video_path ? signedMap.get(m.video_path) || '' : '',
  }));

  renderMateriaisList();
}

function renderMateriaisList() {
  const isProf = currentProfile.role === 'professor';
  const targetId = isProf ? 'prof-materiais-list' : 'aluno-materiais-list';
  const container = document.getElementById(targetId);
  if (!container) return;

  let list = materiaisCache;

  if (isProf) {
    const q = profBuscaQuery.trim().toLowerCase();
    list = list.filter((m) => {
      const matchQuery =
        !q ||
        m.titulo.toLowerCase().includes(q) ||
        (m.descricao || '').toLowerCase().includes(q);
      const matchInst =
        profInstrumentoFiltro === 'todos' || m.instrumento === profInstrumentoFiltro;
      return matchQuery && matchInst;
    });
  } else if (alunoTipoFiltro !== 'todos') {
    list = list.filter((m) => m.tipo_arquivo === alunoTipoFiltro);
  }

  if (list.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p class="font-semibold">Nenhum material encontrado</p>
        <p class="text-sm mt-1">Os vídeos, PDFs e áudios publicados pelo professor aparecerão aqui.</p>
      </div>`;
    return;
  }

  container.innerHTML = list
    .map((m) => {
      const isExclusivo = Boolean(m.aluno_id);
      const destinatario = isExclusivo
        ? `Exclusivo: ${escapeHtml(m.profiles?.nome || 'Aluno')}`
        : `Público • ${escapeHtml(m.instrumento)}`;
      const tipoLabel = TIPO_LABELS[m.tipo_arquivo] || '📁 Arquivo';

      let mediaBlock = '';
      if (m.origem === 'drive' || m.drive_url) {
        const parsed = parseExternalMediaUrl(m.drive_url);
        if (parsed?.previewUrl) {
          const btnLabel =
            parsed.provider === 'youtube' ? 'Abrir no YouTube ↗' : 'Abrir no Google Drive ↗';
          mediaBlock = `
            <div class="video-frame mb-2">
              <iframe
                src="${parsed.previewUrl}"
                title="${escapeHtml(m.titulo)}"
                style="width: 100%; height: 100%; border: 0;"
                allow="autoplay; encrypted-media; picture-in-picture"
                allowfullscreen
                loading="lazy"
              ></iframe>
            </div>
            <a href="${escapeHtml(parsed.viewUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm w-full mb-3">
              ${btnLabel}
            </a>`;
        } else if (parsed?.viewUrl) {
          mediaBlock = `
            <div class="upload-box mb-3" style="padding: 1.5rem 1rem;">
              <p class="text-sm font-semibold text-brand mb-2">${tipoLabel}</p>
              <a href="${escapeHtml(parsed.viewUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
                Abrir Material ↗
              </a>
            </div>`;
        }
      } else {
        mediaBlock = `
          <div class="video-frame mb-3">
            ${
              m.signedUrl
                ? `<video controls playsinline preload="metadata" src="${m.signedUrl}"></video>`
                : `<div class="flex items-center justify-center h-full text-sm text-white">Vídeo indisponível</div>`
            }
          </div>`;
      }

      return `
        <article class="card flex flex-col justify-between gap-3">
          <div>
            ${mediaBlock}

            <div class="flex flex-wrap items-center gap-2 mb-2">
              <span class="badge badge-brand">${tipoLabel}</span>
              <span class="badge ${isExclusivo ? 'badge-em_analise' : 'badge-pago'}">
                ${destinatario}
              </span>
            </div>

            <h3 class="font-bold text-base text-brand">${escapeHtml(m.titulo)}</h3>

            ${
              m.descricao
                ? `<p class="text-sm text-muted mt-1">${escapeHtml(m.descricao)}</p>`
                : ''
            }
          </div>

          <div class="flex items-center justify-between text-xs text-muted pt-2" style="border-top: 1px solid var(--slate-100);">
            <span>Publicado em ${formatDate(m.created_at)}</span>
            ${
              isProf
                ? `<button type="button" class="btn btn-danger btn-sm" data-delete-material="${m.id}" data-origem="${escapeHtml(m.origem || 'drive')}" data-video-path="${escapeHtml(m.video_path || '')}">
                    Excluir
                  </button>`
                : ''
            }
          </div>
        </article>`;
    })
    .join('');
}

async function handleMaterialSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const titulo = document.getElementById('material-titulo').value.trim();
  const descricao = document.getElementById('material-descricao').value.trim();
  const instrumento = document.getElementById('material-instrumento').value;
  const tipoArquivo = document.getElementById('material-tipo').value;
  const alunoId = document.getElementById('material-aluno').value || null;
  const origem = document.getElementById('material-origem').value;
  const driveUrl = document.getElementById('material-drive-url').value.trim();
  const fileInput = document.getElementById('material-video');
  const file = fileInput.files?.[0];
  const submitBtn = document.getElementById('material-submit-btn');

  if (!titulo) {
    showToast('Informe o título do material.', 'error');
    return;
  }

  if (origem === 'drive') {
    if (!driveUrl || !isValidHttpUrl(driveUrl)) {
      showToast('Informe um link válido (https://...) do Google Drive ou YouTube.', 'error');
      return;
    }
  }

  if (origem === 'storage' && !file) {
    showToast('Selecione ou grave um vídeo para enviar.', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = origem === 'drive' ? 'Salvando link...' : 'Enviando vídeo...';

  try {
    let videoPath = null;

    if (origem === 'storage' && file) {
      const ext = file.name.split('.').pop() || 'mp4';
      videoPath = `${instrumento.toLowerCase().replace(/[^a-z0-9]/g, '-')}/${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('aulas-videos')
        .upload(videoPath, file, {
          contentType: file.type || 'video/mp4',
          upsert: false,
        });

      if (uploadError) throw uploadError;
    }

    const { error: insertError } = await supabase.from('materiais').insert({
      titulo,
      descricao: descricao || null,
      instrumento,
      origem,
      tipo_arquivo: tipoArquivo,
      drive_url: origem === 'drive' ? driveUrl : null,
      video_path: videoPath,
      aluno_id: alunoId,
      created_by: currentProfile.id,
    });

    if (insertError) throw insertError;

    showToast('Material publicado no acervo!', 'success');
    form.reset();
    document.getElementById('material-drive-group')?.classList.remove('hidden');
    document.getElementById('material-storage-group')?.classList.add('hidden');
    await loadMateriais();
  } catch (err) {
    showToast(err.message || 'Erro ao publicar material.', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Publicar no Acervo';
  }
}

async function handleDeleteMaterialClick(e) {
  const btn = e.target.closest('[data-delete-material]');
  if (!btn) return;

  if (!window.confirm('Deseja realmente excluir este material do acervo?')) return;

  const id = btn.dataset.deleteMaterial;
  const origem = btn.dataset.origem;
  const videoPath = btn.dataset.videoPath;

  const { error: dbError } = await supabase.from('materiais').delete().eq('id', id);
  if (dbError) {
    showToast('Erro ao excluir material.', 'error');
    return;
  }

  if (origem === 'storage' && videoPath) {
    await supabase.storage.from('aulas-videos').remove([videoPath]);
  }

  showToast('Material removido do acervo.', 'info');
  await loadMateriais();
}
