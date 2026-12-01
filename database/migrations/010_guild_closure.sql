-- =====================================================================
-- CAMADA 4 — DADOS | Squad 3 (Domínio Social) | Supabase (PostgreSQL)
-- 010_guild_closure.sql: Issue "Apagar guilda na plataforma".
--
-- Não sobrescreve 003_social.sql: só garante a coluna `closed_at`.
-- Encerramento LÓGICO: a linha de `guilds` não é excluída, preservando
-- publicações e referências. NULL = guilda ativa; preenchida = encerrada.
-- Idempotente (IF NOT EXISTS): seguro se a coluna já existir no banco ou se a
-- migration da issue "Visualizar detalhes da guilda" também a criar.
-- Espelhado em supabase/migrations/20261201000200_guild_closure.sql.
-- =====================================================================

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ NULL;
