import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

// ============================================================================
// CONFIGURAÇÃO DO SUPABASE
// Substitua os valores abaixo pelas credenciais do seu projeto em:
// Supabase Dashboard -> Project Settings -> API
// ============================================================================
export const SUPABASE_URL = 'https://nmudiqjtsgjrlvwteyva.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_NU3ySBJzBFILkooLciH8cQ_8Pt8teM3';

// ============================================================================
// CONFIGURAÇÃO PADRÃO DE PIX (Fallback caso a tabela `configuracoes` ainda não exista)
// A chave oficial agora é gerenciada pelo professor no painel administrativo.
// ============================================================================
export const PIX_CONFIG = {
  chave: '32998083600',
  beneficiario: 'Unlimited Escola de Música',
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/**
 * Busca a chave PIX e beneficiário configurados no Supabase.
 * Faz fallback para PIX_CONFIG caso a tabela `configuracoes` ainda não exista.
 */
export async function getPixConfig() {
  const { data, error } = await supabase
    .from('configuracoes')
    .select('pix_chave, pix_beneficiario')
    .eq('id', 'geral')
    .maybeSingle();

  if (error) {
    return {
      chave: PIX_CONFIG.chave || '',
      beneficiario: PIX_CONFIG.beneficiario || 'Unlimited Escola de Música',
      fromFallback: true,
    };
  }

  return {
    chave: data?.pix_chave?.trim() || '',
    beneficiario: data?.pix_beneficiario?.trim() || 'Unlimited Escola de Música',
    fromFallback: false,
  };
}

/**
 * Salva/atualiza a chave PIX e beneficiário no Supabase (apenas professor/admin).
 */
export async function savePixConfig({ chave, beneficiario }) {
  const payload = {
    id: 'geral',
    pix_chave: (chave || '').trim() || null,
    pix_beneficiario: (beneficiario || '').trim() || 'Unlimited Escola de Música',
  };

  const { data, error } = await supabase
    .from('configuracoes')
    .upsert(payload, { onConflict: 'id' })
    .select('pix_chave, pix_beneficiario')
    .single();

  if (error) throw error;

  return {
    chave: data?.pix_chave?.trim() || '',
    beneficiario: data?.pix_beneficiario?.trim() || 'Unlimited Escola de Música',
  };
}

/**
 * Cliente secundário sem persistência de sessão.
 * Usado pelo professor para cadastrar novos alunos via Auth.signUp
 * sem desconectar a própria sessão de administrador.
 */
export function createEphemeralClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Exibe notificações flutuantes (Toast)
 */
export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-6px)';
    toast.style.transition = 'all 180ms ease-in';
    setTimeout(() => toast.remove(), 200);
  }, 3600);
}

/**
 * Formata valores monetários em Real (BRL)
 */
export function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number(value || 0));
}

/**
 * Formata data ISO para padrão brasileiro
 */
export function formatDate(isoString) {
  if (!isoString) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(isoString));
}

/**
 * Escape seguro contra XSS em strings renderizadas no DOM
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Valida se uma URL usa protocolo HTTP/HTTPS seguro
 */
export function isValidHttpUrl(rawUrl) {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Controle do Modal genérico em dashboard.html
 */
export function openModal(title, contentHtmlOrElement) {
  const modal = document.getElementById('app-modal');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');
  if (!modal || !titleEl || !bodyEl) return;

  titleEl.textContent = title;
  bodyEl.innerHTML = '';

  if (typeof contentHtmlOrElement === 'string') {
    bodyEl.innerHTML = contentHtmlOrElement;
  } else if (contentHtmlOrElement instanceof HTMLElement) {
    bodyEl.appendChild(contentHtmlOrElement);
  }

  modal.classList.remove('hidden');
  document.getElementById('modal-close-btn')?.focus();
}

export function closeModal() {
  const modal = document.getElementById('app-modal');
  const bodyEl = document.getElementById('modal-body');
  if (!modal) return;
  modal.classList.add('hidden');
  if (bodyEl) bodyEl.innerHTML = '';
}
