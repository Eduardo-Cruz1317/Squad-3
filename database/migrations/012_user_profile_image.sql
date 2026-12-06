-- =====================================================================
-- CAMADA 4 — DADOS | Meu perfil | Supabase (PostgreSQL)
-- 012_user_profile_image.sql: garante users.image, a foto de perfil.
-- A coluna já é criada pela migração de login com Google do Squad 1
-- (supabase/migrations/20261130000200_better_auth_google.sql); esta só garante
-- que ela exista mesmo onde aquela ainda não foi aplicada. Não altera dados.
-- Idempotente. Espelhada em supabase/migrations/20261206000000_user_profile_image.sql.
-- =====================================================================
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS image TEXT;
