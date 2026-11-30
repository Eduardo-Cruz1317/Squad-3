-- Registro durável e idempotente de XP. Uma linha por ação/origem.
-- Aplicar depois de 002_quests.sql e 003_social.sql.
CREATE TABLE IF NOT EXISTS public.quest_completions (
  quest_id BIGINT PRIMARY KEY REFERENCES public.quests(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.xp_ledger (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  guild_id BIGINT REFERENCES public.guilds(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL,
  source_id BIGINT NOT NULL,
  points INTEGER NOT NULL CHECK (points > 0),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT xp_ledger_source_unique UNIQUE (source_type, source_id),
  CONSTRAINT xp_ledger_source_check CHECK (length(trim(source_type)) > 0)
);
CREATE INDEX IF NOT EXISTS xp_ledger_user_created_idx ON public.xp_ledger(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS xp_ledger_guild_created_idx ON public.xp_ledger(guild_id, created_at DESC);
ALTER TABLE public.quest_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.quest_completions, public.xp_ledger FROM anon, authenticated;
