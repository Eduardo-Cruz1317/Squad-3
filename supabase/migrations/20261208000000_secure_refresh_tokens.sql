DROP TABLE IF EXISTS public.sessions;

CREATE TABLE IF NOT EXISTS public.refresh_token_families (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.refresh_tokens (
  id UUID PRIMARY KEY,
  family_id UUID NOT NULL REFERENCES public.refresh_token_families(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS refresh_token_families_user_id_idx
  ON public.refresh_token_families(user_id);
CREATE INDEX IF NOT EXISTS refresh_tokens_family_id_idx
  ON public.refresh_tokens(family_id);

ALTER TABLE public.refresh_token_families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refresh_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.refresh_token_families, public.refresh_tokens FROM anon, authenticated;
