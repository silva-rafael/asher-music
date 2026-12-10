# Unlimited Escola de Música — PWA

Aplicativo Web Progressivo (PWA) para gestão de alunos, validação de comprovantes de mensalidade e acervo de vídeos e materiais de exercícios musicais.

## Estrutura do Projeto

- `supabase/schema.sql` — Tabelas (`profiles`, `pagamentos`, `materiais`), triggers de segurança e auditoria, buckets privados (`comprovantes` e `aulas-videos`) e políticas RLS.
- `index.html` — Tela de login e recuperação de senha.
- `dashboard.html` — Painel dinâmico adaptado ao perfil (`aluno` ou `professor`).
- `manifest.json` e `sw.js` — Configuração PWA instalável no celular.
- `css/global.css` e `css/components.css` — Design responsivo mobile-first inspirado no Tailwind CSS com identidade visual da **Unlimited Escola de Música** (`#1d2150` e `#ffffff`).
- `js/supabase-client.js` — Conexão com Supabase, configuração opcional de chave PIX e utilitários.
- `js/auth.js` — Autenticação, recuperação de senha, controle de sessão e proteção de rotas.
- `js/alunos.js` — Gestão de alunos (ativos/inativos) e geração de cobranças mensais.
- `js/pagamentos.js` — Envio de comprovantes com compressão `<canvas>`, limpeza de arquivos antigos, chave PIX copiável, conferência e aprovação/recusa via modal.
- `js/materiais.js` — Compartilhamento via Google Drive, YouTube ou upload direto da câmera/galeria, com filtros e busca.

## Configuração Rápida

1. **Banco de dados e Storage (Supabase):**
   - Crie um projeto no Supabase.
   - Abra o **SQL Editor**, cole todo o conteúdo de `supabase/schema.sql` e execute.
2. **Credenciais do Frontend e PIX:**
   - Abra `js/supabase-client.js` e confira `SUPABASE_URL` e `SUPABASE_ANON_KEY`. A chave PIX agora é configurada diretamente pelo painel administrativo (**Financeiro → Configurar Chave PIX**).
3. **Criar o primeiro Professor (Administrador):**
   - Cadastre sua conta pelo menu **Authentication → Users** no painel do Supabase (com *Auto Confirm User* marcado).
   - No **SQL Editor** do Supabase, promova o seu usuário para professor:
     ```sql
     UPDATE public.profiles
     SET role = 'professor'
     WHERE email = 'seu-email@exemplo.com';
     ```
4. **Publicação (HTTPS obrigatório para PWA):**
   - Suba a pasta para **Netlify**, **Vercel** ou **GitHub Pages** (ou teste localmente com `npx serve .`).
