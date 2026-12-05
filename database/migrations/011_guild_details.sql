-- =====================================================================
-- CAMADA 4 — DADOS | Squad 3 (Domínio Social)
-- Detalhes da guilda: descrição. Reutiliza publications da migration 009_feed.sql
-- e closed_at da migration 010_guild_closure.sql.
-- =====================================================================

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
