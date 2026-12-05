-- =====================================================================
-- CAMADA 4 — DADOS | Squad 3 (Domínio Social) | Supabase (PostgreSQL)
-- 005_guild_join.sql: Issue "Ingressar estudante na guilda".
--
-- Não sobrescreve 003_social.sql nem 004_guild_discovery.sql (que já criou
-- `guilds.active`). Idempotente: pode ser reaplicada.
-- Espelho de database/migrations/005_guild_join.sql para o CLI do Supabase (`supabase db push`).
--
-- VERSÃO 20261201000050: antes ocupava 20261201000000, o mesmo prefixo de
-- 20261201000000_feed.sql (o CLI exige versão única). Precisa rodar ANTES de
-- 20261201000100_guild_membership_history.sql, que depende de `status`.
--
-- ESCOPO DESTA CAMADA: apenas estrutura. As regras (limite de vagas, papel
-- 'member', reativação) ficam em src/business/{domain,application}/social/.
--
-- A restrição única em (guild_id, user_id) já existe: é a PRIMARY KEY
-- `guild_memberships_pkey` da 003. Nada a recriar.
--
-- Task "Sair da guilda": NÃO precisa de migration. Remove o vínculo com DELETE
-- em guild_memberships por (guild_id, user_id).
-- =====================================================================

-- 1) Limite de membros ativos por guilda.
ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS max_members INTEGER NOT NULL DEFAULT 20;

ALTER TABLE public.guilds DROP CONSTRAINT IF EXISTS guilds_max_members_check;
ALTER TABLE public.guilds ADD CONSTRAINT guilds_max_members_check CHECK (max_members > 0);

-- 2) Estado do vínculo: ATIVO | INATIVO (INATIVO permite reingresso).
ALTER TABLE public.guild_memberships
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ATIVO';

ALTER TABLE public.guild_memberships DROP CONSTRAINT IF EXISTS guild_memberships_status_check;
ALTER TABLE public.guild_memberships ADD CONSTRAINT guild_memberships_status_check
  CHECK (status IN ('ATIVO', 'INATIVO'));

-- 3) Vínculos administrativos já existentes ficam ATIVOS.
UPDATE public.guild_memberships
   SET status = 'ATIVO'
 WHERE role = 'admin' AND status IS DISTINCT FROM 'ATIVO';

-- 4) Índice da contagem de membros ativos por guilda.
CREATE INDEX IF NOT EXISTS guild_memberships_guild_status_idx
  ON public.guild_memberships (guild_id, status);
