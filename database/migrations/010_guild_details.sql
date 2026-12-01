-- =====================================================================
-- CAMADA 4 — DADOS | Squad 3 (Domínio Social)
-- Detalhes públicos da guilda e publicações vinculadas.
-- Espelhado em supabase/migrations/20261201000200_guild_details.sql.
-- A tabela publications é compartilhada com a implementação do feed.
-- =====================================================================

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.publications (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  guild_id   BIGINT REFERENCES public.guilds (id) ON DELETE CASCADE,
  author_id  BIGINT NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  content    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS publications_guild_created_idx
  ON public.publications (guild_id, created_at DESC, id DESC)
  WHERE guild_id IS NOT NULL;

ALTER TABLE public.publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.publications FROM anon, authenticated;
