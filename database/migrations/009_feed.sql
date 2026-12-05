-- =====================================================================
-- CAMADA 4 — DADOS | Squad 3 (Domínio Social) | Supabase (PostgreSQL)
-- 009_feed.sql: Issue "Criar feed de atividades no sistema".
--   * publications: publicação de um autor (users), opcionalmente em uma guilda.
--   * user_follows: quem segue quem (dependência mínima de esquema para o feed;
--     o fluxo de seguir/deixar de seguir é outra entrega).
--
-- Não sobrescreve 003_social.sql: só cria tabelas e índices novos (IF NOT EXISTS).
--
-- Fonte original em database/migrations; espelhado em
-- supabase/migrations/20261201000000_feed.sql para o CLI aplicar com
-- `supabase db push`.
--
-- ESCOPO DESTA CAMADA: apenas integridade estrutural. As regras ficam fora daqui:
--   * conteúdo obrigatório e até 500 caracteres -> src/business/domain/social/feed-policy.js
--   * só publica em guilda quem é membro         -> src/business/application/social/feed.service.js
--   * quais publicações entram no feed           -> src/persistence/repositories/social/feed.repository.js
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
