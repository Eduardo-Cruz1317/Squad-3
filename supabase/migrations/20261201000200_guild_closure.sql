-- Espelho de database/migrations/010_guild_closure.sql para o CLI do Supabase
-- (`supabase db push` só lê esta pasta). Idempotente.

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ NULL;
