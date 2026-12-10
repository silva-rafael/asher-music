-- ============================================================================
-- Unlimited Escola de Música — Atualização v3 (Exclusão de Alunos)
-- Execute este script no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- Função segura para o professor/admin excluir um aluno completamente
-- (remove de auth.users e, por cascata, de profiles e pagamentos)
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
