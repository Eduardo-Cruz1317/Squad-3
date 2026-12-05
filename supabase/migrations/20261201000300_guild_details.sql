-- Espelho de database/migrations/011_guild_details.sql para o CLI do Supabase.

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
