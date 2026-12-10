-- ============================================================================
-- Unlimited Escola de Música — Schema SQL Completo (Supabase PostgreSQL)
-- Execute este script no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- Extensão para geração de UUIDs
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABELAS
-- ============================================================================

-- 1.1. Perfis de Usuários (Alunos e Professor)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nome text NOT NULL,
  email text,
  telefone text,
  instrumento text NOT NULL DEFAULT 'Canto',
  dia_aula text,
  horario_aula text,
  valor_mensalidade numeric(10, 2) NOT NULL DEFAULT 150.00,
  ativo boolean NOT NULL DEFAULT true,
  role text NOT NULL DEFAULT 'aluno' CHECK (role IN ('aluno', 'professor')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Garante compatibilidade caso a tabela já exista sem a coluna ativo
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS ativo boolean NOT NULL DEFAULT true;

-- 1.2. Pagamentos / Mensalidades
CREATE TABLE IF NOT EXISTS public.pagamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aluno_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mes_referencia text NOT NULL,
  valor numeric(10, 2) NOT NULL DEFAULT 150.00,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'em_analise', 'pago')),
  comprovante_path text,
  observacao text,
  data_envio timestamptz,
  data_confirmacao timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (aluno_id, mes_referencia)
);

-- 1.3. Acervo de Aulas / Exercícios e Arquivos (Google Drive, YouTube + Supabase Storage)
CREATE TABLE IF NOT EXISTS public.materiais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  descricao text,
  instrumento text NOT NULL DEFAULT 'Todos',
  origem text NOT NULL DEFAULT 'drive' CHECK (origem IN ('drive', 'storage')),
  tipo_arquivo text NOT NULL DEFAULT 'video' CHECK (tipo_arquivo IN ('video', 'pdf', 'audio', 'outro')),
  drive_url text,
  video_path text,
  aluno_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT materiais_origem_valida CHECK (video_path IS NOT NULL OR drive_url IS NOT NULL)
);

-- Índices para performance
CREATE INDEX IF NOT EXISTS idx_pagamentos_aluno_id ON public.pagamentos(aluno_id);
CREATE INDEX IF NOT EXISTS idx_pagamentos_status ON public.pagamentos(status);
CREATE INDEX IF NOT EXISTS idx_pagamentos_mes ON public.pagamentos(mes_referencia);
CREATE INDEX IF NOT EXISTS idx_materiais_instrumento ON public.materiais(instrumento);
CREATE INDEX IF NOT EXISTS idx_materiais_aluno_id ON public.materiais(aluno_id);

-- ============================================================================
-- 2. FUNÇÕES AUXILIARES E TRIGGERS
-- ============================================================================

-- Verifica se o usuário autenticado é professor (SECURITY DEFINER evita recursão no RLS)
CREATE OR REPLACE FUNCTION public.is_professor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'professor'
  );
$$;

-- Atualiza updated_at automaticamente
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Impede que um usuário não-professor altere colunas administrativas no próprio perfil
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_professor() THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.instrumento IS DISTINCT FROM OLD.instrumento
       OR NEW.dia_aula IS DISTINCT FROM OLD.dia_aula
       OR NEW.horario_aula IS DISTINCT FROM OLD.horario_aula
       OR NEW.valor_mensalidade IS DISTINCT FROM OLD.valor_mensalidade
       OR NEW.ativo IS DISTINCT FROM OLD.ativo THEN
      RAISE EXCEPTION 'Apenas o professor pode alterar dados administrativos da matrícula.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_role_escalation();

-- Impede que um aluno altere valor, mês de referência, aluno_id ou data_confirmacao em pagamentos
CREATE OR REPLACE FUNCTION public.prevent_pagamento_tampering()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_professor() THEN
    IF NEW.aluno_id IS DISTINCT FROM OLD.aluno_id
       OR NEW.mes_referencia IS DISTINCT FROM OLD.mes_referencia
       OR NEW.valor IS DISTINCT FROM OLD.valor
       OR NEW.data_confirmacao IS DISTINCT FROM OLD.data_confirmacao THEN
      RAISE EXCEPTION 'Apenas o professor pode alterar valor, referência ou confirmação do pagamento.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_pagamento_tampering ON public.pagamentos;
CREATE TRIGGER trg_prevent_pagamento_tampering
  BEFORE UPDATE ON public.pagamentos
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_pagamento_tampering();

-- Cria perfil automaticamente ao cadastrar usuário no Supabase Auth
-- Força role = 'aluno' no auto-cadastro por segurança
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    nome,
    email,
    telefone,
    instrumento,
    dia_aula,
    horario_aula,
    valor_mensalidade,
    ativo,
    role
  )
  VALUES (
    NEW.id,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'nome'), ''), split_part(NEW.email, '@', 1)),
    NEW.email,
    NULLIF(TRIM(NEW.raw_user_meta_data->>'telefone'), ''),
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'instrumento'), ''), 'Canto'),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'dia_aula'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'horario_aula'), ''),
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'valor_mensalidade'), '')::numeric, 150.00),
    true,
    'aluno'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 3. ROW LEVEL SECURITY (RLS) NAS TABELAS
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais ENABLE ROW LEVEL SECURITY;

-- --- Políticas: profiles ---
DROP POLICY IF EXISTS "profiles_select_own_or_prof" ON public.profiles;
CREATE POLICY "profiles_select_own_or_prof"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_professor());

DROP POLICY IF EXISTS "profiles_insert_own_aluno_or_prof" ON public.profiles;
CREATE POLICY "profiles_insert_own_aluno_or_prof"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK ((auth.uid() = id AND role = 'aluno') OR public.is_professor());

DROP POLICY IF EXISTS "profiles_update_own_or_prof" ON public.profiles;
CREATE POLICY "profiles_update_own_or_prof"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id OR public.is_professor())
  WITH CHECK (auth.uid() = id OR public.is_professor());

DROP POLICY IF EXISTS "profiles_delete_prof_only" ON public.profiles;
CREATE POLICY "profiles_delete_prof_only"
  ON public.profiles FOR DELETE
  TO authenticated
  USING (public.is_professor());

-- --- Políticas: pagamentos ---
DROP POLICY IF EXISTS "pagamentos_select_own_or_prof" ON public.pagamentos;
CREATE POLICY "pagamentos_select_own_or_prof"
  ON public.pagamentos FOR SELECT
  TO authenticated
  USING (aluno_id = auth.uid() OR public.is_professor());

DROP POLICY IF EXISTS "pagamentos_insert_prof_only" ON public.pagamentos;
CREATE POLICY "pagamentos_insert_prof_only"
  ON public.pagamentos FOR INSERT
  TO authenticated
  WITH CHECK (public.is_professor());

-- Aluno só pode atualizar o próprio pagamento para 'em_analise' (nunca para 'pago')
DROP POLICY IF EXISTS "pagamentos_update_aluno_em_analise" ON public.pagamentos;
CREATE POLICY "pagamentos_update_aluno_em_analise"
  ON public.pagamentos FOR UPDATE
  TO authenticated
  USING (aluno_id = auth.uid() AND status IN ('pendente', 'em_analise'))
  WITH CHECK (aluno_id = auth.uid() AND status = 'em_analise');

-- Professor pode aprovar ('pago'), recusar ('pendente') ou editar qualquer pagamento
DROP POLICY IF EXISTS "pagamentos_update_prof_all" ON public.pagamentos;
CREATE POLICY "pagamentos_update_prof_all"
  ON public.pagamentos FOR UPDATE
  TO authenticated
  USING (public.is_professor())
  WITH CHECK (public.is_professor());

DROP POLICY IF EXISTS "pagamentos_delete_prof_only" ON public.pagamentos;
CREATE POLICY "pagamentos_delete_prof_only"
  ON public.pagamentos FOR DELETE
  TO authenticated
  USING (public.is_professor());

-- --- Políticas: materiais ---
DROP POLICY IF EXISTS "materiais_select_authorized" ON public.materiais;
CREATE POLICY "materiais_select_authorized"
  ON public.materiais FOR SELECT
  TO authenticated
  USING (
    public.is_professor()
    OR aluno_id = auth.uid()
    OR (
      aluno_id IS NULL
      AND (
        lower(trim(instrumento)) = 'todos'
        OR lower(trim(instrumento)) = lower(trim((SELECT p.instrumento FROM public.profiles p WHERE p.id = auth.uid())))
      )
    )
  );

DROP POLICY IF EXISTS "materiais_insert_prof_only" ON public.materiais;
CREATE POLICY "materiais_insert_prof_only"
  ON public.materiais FOR INSERT
  TO authenticated
  WITH CHECK (public.is_professor());

DROP POLICY IF EXISTS "materiais_update_prof_only" ON public.materiais;
CREATE POLICY "materiais_update_prof_only"
  ON public.materiais FOR UPDATE
  TO authenticated
  USING (public.is_professor())
  WITH CHECK (public.is_professor());

DROP POLICY IF EXISTS "materiais_delete_prof_only" ON public.materiais;
CREATE POLICY "materiais_delete_prof_only"
  ON public.materiais FOR DELETE
  TO authenticated
  USING (public.is_professor());

-- ============================================================================
-- 4. STORAGE BUCKETS PRIVADOS E POLÍTICAS RLS
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'comprovantes',
    'comprovantes',
    false,
    10485760, -- 10 MB
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
  ),
  (
    'aulas-videos',
    'aulas-videos',
    false,
    104857600, -- 100 MB
    ARRAY['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/3gpp']
  )
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- --- Storage RLS: bucket 'comprovantes' ---
DROP POLICY IF EXISTS "comprovantes_select_own_or_prof" ON storage.objects;
CREATE POLICY "comprovantes_select_own_or_prof"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'comprovantes'
    AND (
      public.is_professor()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS "comprovantes_insert_own_or_prof" ON storage.objects;
CREATE POLICY "comprovantes_insert_own_or_prof"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'comprovantes'
    AND (
      public.is_professor()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS "comprovantes_update_own_or_prof" ON storage.objects;
CREATE POLICY "comprovantes_update_own_or_prof"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'comprovantes'
    AND (
      public.is_professor()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS "comprovantes_delete_own_or_prof" ON storage.objects;
CREATE POLICY "comprovantes_delete_own_or_prof"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'comprovantes'
    AND (
      public.is_professor()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

-- --- Storage RLS: bucket 'aulas-videos' ---
DROP POLICY IF EXISTS "aulas_videos_select_authorized" ON storage.objects;
CREATE POLICY "aulas_videos_select_authorized"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'aulas-videos'
    AND (
      public.is_professor()
      OR EXISTS (
        SELECT 1
        FROM public.materiais m
        WHERE m.video_path = name
          AND (
            m.aluno_id = auth.uid()
            OR (
              m.aluno_id IS NULL
              AND (
                lower(trim(m.instrumento)) = 'todos'
                OR lower(trim(m.instrumento)) = lower(trim((SELECT p.instrumento FROM public.profiles p WHERE p.id = auth.uid())))
              )
            )
          )
      )
    )
  );

DROP POLICY IF EXISTS "aulas_videos_insert_prof_only" ON storage.objects;
CREATE POLICY "aulas_videos_insert_prof_only"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'aulas-videos'
    AND public.is_professor()
  );

DROP POLICY IF EXISTS "aulas_videos_update_prof_only" ON storage.objects;
CREATE POLICY "aulas_videos_update_prof_only"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'aulas-videos'
    AND public.is_professor()
  );

DROP POLICY IF EXISTS "aulas_videos_delete_prof_only" ON storage.objects;
CREATE POLICY "aulas_videos_delete_prof_only"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'aulas-videos'
    AND public.is_professor()
  );

-- Exclui aluno completamente (auth.users -> cascata para profiles e pagamentos)
CREATE OR REPLACE FUNCTION public.admin_delete_aluno(target_aluno_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_professor() THEN
    RAISE EXCEPTION 'Apenas o professor pode excluir alunos.';
  END IF;

  IF target_aluno_id = auth.uid() THEN
    RAISE EXCEPTION 'Você não pode excluir sua própria conta de professor.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = target_aluno_id
      AND role = 'aluno'
  ) THEN
    RAISE EXCEPTION 'Aluno não encontrado.';
  END IF;

  DELETE FROM auth.users WHERE id = target_aluno_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_aluno(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_aluno(uuid) TO authenticated;

-- ============================================================================
-- 5. CONFIGURAÇÕES DO SISTEMA (CHAVE PIX)
-- ============================================================================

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

DROP POLICY IF EXISTS "configuracoes_select_authenticated" ON public.configuracoes;
CREATE POLICY "configuracoes_select_authenticated"
  ON public.configuracoes FOR SELECT
  TO authenticated
  USING (true);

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

INSERT INTO public.configuracoes (id, pix_chave, pix_beneficiario)
VALUES ('geral', '32998083600', 'Unlimited Escola de Música')
ON CONFLICT (id) DO NOTHING;
