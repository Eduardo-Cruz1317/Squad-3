-- =====================================================================
-- CAMADA 4 — DADOS | Squad 3 (Domínio Social) | Supabase (PostgreSQL)
-- 009_guild_membership_history.sql: histórico de vínculo aluno–guilda.
--
-- Pré-requisito: 003_social.sql e 005_guild_join.sql (coluna `status`).
-- Não altera tabelas existentes nem o código das camadas 1–3. Idempotente.
-- Espelho de database/migrations/009_guild_membership_history.sql para o CLI do Supabase (`supabase db push`).
--
-- MODELO: uma linha por PERÍODO em que o aluno esteve ATIVO na guilda.
--   started_at = entrada (ou reingresso) · ended_at = saída (NULL = período aberto)
--   role       = papel durante o período (promoção a admin fecha o período e abre outro)
-- `guild_memberships` continua sendo a fonte do vínculo ATUAL; esta tabela é a
-- fonte do vínculo EM UMA DATA (rankings históricos).
--
-- COMO É MANTIDA: trigger em guild_memberships. É registro estrutural (log),
-- não regra de negócio; assim cobre createGuild, joinGuild, leaveGuild e qualquer
-- escrita futura, na MESMA transação do vínculo (commit/rollback juntos).
--
-- guild_id SEM FK de propósito (igual a quests.guild_id): se uma guilda for
-- apagada, o histórico de pontos já ganhos continua resolvível.
--
-- Consulta "guilda do aluno na data :t" (Squad 6, somente leitura):
--   SELECT guild_id FROM guild_membership_history
--    WHERE user_id = :u AND started_at <= :t AND (ended_at IS NULL OR :t < ended_at);
--
-- LIMITE: períodos anteriores a esta migration não existem. O backfill abre
-- um período por vínculo ATIVO, com started_at = guild_memberships.joined_at.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.guild_membership_history (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  guild_id   BIGINT NOT NULL,
  user_id    BIGINT NOT NULL,
  role       TEXT   NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at   TIMESTAMPTZ,
  CONSTRAINT guild_membership_history_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users (id) ON DELETE CASCADE,
  CONSTRAINT guild_membership_history_role_check CHECK (role IN ('admin', 'member')),
  CONSTRAINT guild_membership_history_period_check CHECK (ended_at IS NULL OR ended_at >= started_at)
);

-- No máximo um período aberto por (guilda, aluno).
CREATE UNIQUE INDEX IF NOT EXISTS guild_membership_history_open_uidx
  ON public.guild_membership_history (guild_id, user_id) WHERE ended_at IS NULL;

-- "Em que guilda o aluno estava na data t?"
CREATE INDEX IF NOT EXISTS guild_membership_history_user_period_idx
  ON public.guild_membership_history (user_id, started_at, ended_at);

-- "Quem estava na guilda na data t?" (ranking por guilda)
CREATE INDEX IF NOT EXISTS guild_membership_history_guild_period_idx
  ON public.guild_membership_history (guild_id, started_at, ended_at);

-- Trigger: abre/fecha períodos conforme o vínculo muda.
CREATE OR REPLACE FUNCTION public.guild_membership_history_track() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'ATIVO' THEN
      INSERT INTO public.guild_membership_history (guild_id, user_id, role, started_at)
      VALUES (NEW.guild_id, NEW.user_id, NEW.role, NOW())
      ON CONFLICT (guild_id, user_id) WHERE ended_at IS NULL DO NOTHING;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'ATIVO' THEN
      UPDATE public.guild_membership_history SET ended_at = NOW()
       WHERE guild_id = OLD.guild_id AND user_id = OLD.user_id AND ended_at IS NULL;
    END IF;
    RETURN OLD;
  END IF;

  -- UPDATE (status e/ou role)
  IF OLD.status = 'ATIVO' AND (NEW.status <> 'ATIVO' OR NEW.role IS DISTINCT FROM OLD.role) THEN
    UPDATE public.guild_membership_history SET ended_at = NOW()
     WHERE guild_id = OLD.guild_id AND user_id = OLD.user_id AND ended_at IS NULL;
  END IF;
  IF NEW.status = 'ATIVO' AND (OLD.status <> 'ATIVO' OR NEW.role IS DISTINCT FROM OLD.role) THEN
    INSERT INTO public.guild_membership_history (guild_id, user_id, role, started_at)
    VALUES (NEW.guild_id, NEW.user_id, NEW.role, NOW())
    ON CONFLICT (guild_id, user_id) WHERE ended_at IS NULL DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guild_memberships_history_trg ON public.guild_memberships;
CREATE TRIGGER guild_memberships_history_trg
  AFTER INSERT OR UPDATE OF status, role OR DELETE ON public.guild_memberships
  FOR EACH ROW EXECUTE FUNCTION public.guild_membership_history_track();

-- Backfill: vínculos ATIVOS que ainda não têm período aberto.
INSERT INTO public.guild_membership_history (guild_id, user_id, role, started_at)
SELECT m.guild_id, m.user_id, m.role, m.joined_at
  FROM public.guild_memberships m
 WHERE m.status = 'ATIVO'
   AND NOT EXISTS (
     SELECT 1 FROM public.guild_membership_history h
      WHERE h.guild_id = m.guild_id AND h.user_id = m.user_id AND h.ended_at IS NULL
   );

-- Segurança do Supabase (mesmo padrão das demais tabelas).
ALTER TABLE public.guild_membership_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.guild_membership_history FROM anon, authenticated;
