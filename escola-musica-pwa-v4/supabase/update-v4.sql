-- ============================================================================
-- Unlimited Escola de Música — Atualização v4 (Configuração da Chave PIX)
-- Execute este script no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- Tabela singleton para configurações globais do sistema (gerenciada pelo professor)
CREATE TABLE IF NOT EXISTS public.configuracoes (
  id text PRIMARY KEY DEFAULT 'geral' CHECK (id = 'geral'),
  pix_chave text,
  pix_beneficiario text NOT NULL DEFAULT 'Unlimited Escola de Música',
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_configuracoes_updated_at ON public.configuracoes;
CREATE TRIGGER trg_configuracoes_updated_at
  BEFORE UPDATE ON public.configuracoes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.configuracoes ENABLE ROW LEVEL SECURITY;

-- Todos os usuários autenticados (alunos e professor) podem ler a chave PIX
DROP POLICY IF EXISTS "configuracoes_select_authenticated" ON public.configuracoes;
CREATE POLICY "configuracoes_select_authenticated"
  ON public.configuracoes FOR SELECT
  TO authenticated
  USING (true);

-- Apenas o professor/admin pode inserir ou alterar as configurações
DROP POLICY IF EXISTS "configuracoes_insert_prof_only" ON public.configuracoes;
CREATE POLICY "configuracoes_insert_prof_only"
  ON public.configuracoes FOR INSERT
  TO authenticated
  WITH CHECK (public.is_professor());

DROP POLICY IF EXISTS "configuracoes_update_prof_only" ON public.configuracoes;
CREATE POLICY "configuracoes_update_prof_only"
  ON public.configuracoes FOR UPDATE
  TO authenticated
  USING (public.is_professor())
  WITH CHECK (public.is_professor());

-- Registro inicial padrão (mantém compatibilidade com a configuração anterior)
INSERT INTO public.configuracoes (id, pix_chave, pix_beneficiario)
VALUES ('geral', '32998083600', 'Unlimited Escola de Música')
ON CONFLICT (id) DO NOTHING;
