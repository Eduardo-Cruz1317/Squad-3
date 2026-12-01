-- =====================================================================
-- CAMADA 4 — DADOS | Squad 3 (Domínio Social) | Supabase (PostgreSQL)
-- Espelho de database/migrations/009_feed.sql para o CLI do
-- Supabase (`supabase db push`, que só lê esta pasta).
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.publications (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id  BIGINT NOT NULL,
  guild_id   BIGINT NULL,
  content    TEXT   NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT publications_author_id_fkey
    FOREIGN KEY (author_id) REFERENCES public.users (id) ON DELETE CASCADE,
  CONSTRAINT publications_guild_id_fkey
    FOREIGN KEY (guild_id) REFERENCES public.guilds (id) ON DELETE CASCADE
);

-- Consulta do feed: "publicações destes autores" e "publicações destas guildas",
-- sempre da mais recente para a mais antiga (desempate estável por id).
CREATE INDEX IF NOT EXISTS publications_author_created_idx
  ON public.publications (author_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS publications_guild_created_idx
  ON public.publications (guild_id, created_at DESC, id DESC)
  WHERE guild_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS publications_created_idx
  ON public.publications (created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS public.user_follows (
  follower_id BIGINT NOT NULL,
  followed_id BIGINT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT user_follows_pkey PRIMARY KEY (follower_id, followed_id),
  CONSTRAINT user_follows_follower_id_fkey
    FOREIGN KEY (follower_id) REFERENCES public.users (id) ON DELETE CASCADE,
  CONSTRAINT user_follows_followed_id_fkey
    FOREIGN KEY (followed_id) REFERENCES public.users (id) ON DELETE CASCADE,
  CONSTRAINT user_follows_not_self_check CHECK (follower_id <> followed_id)
);

-- A PK já cobre "quem eu sigo" (follower_id primeiro); este cobre "quem me segue".
CREATE INDEX IF NOT EXISTS user_follows_followed_id_idx ON public.user_follows (followed_id);

-- Mesmo padrão de segurança das demais tabelas: a aplicação usa a role do pooler;
-- a Data API (anon/authenticated) fica bloqueada.
ALTER TABLE public.publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.publications, public.user_follows FROM anon, authenticated;
