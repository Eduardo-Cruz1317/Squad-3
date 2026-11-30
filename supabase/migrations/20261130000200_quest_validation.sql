-- =====================================================================
-- CAMADA 4 — DADOS | Squad 2 (Quests) | Supabase (PostgreSQL)
-- 008_quest_validation.sql: validação de quests por monitor.
--   * users.role: papel da conta ('aluno' | 'monitor' | 'admin'), padrão 'aluno'.
--     Enquanto o Squad 1 não tem tela de papéis, o monitor é definido por SQL:
--       UPDATE public.users SET role = 'monitor' WHERE email = '<email do monitor>';
--   * quests.validated_by / validated_at / validation_note: quem decidiu, quando e o motivo
--     (obrigatório ao recusar).
-- Não apaga nem altera dados existentes. Idempotente: pode ser reaplicada.
-- Espelho de database/migrations/008_quest_validation.sql (fonte original).
-- As regras (quem pode validar, o que bloqueia a conclusão) moram em
-- src/business/domain/quests/validation-policy.js.
-- =====================================================================

-- 1) Papel da conta.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'aluno';
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check CHECK (role IN ('aluno', 'monitor', 'admin'));

-- 2) Decisão da validação na quest.
ALTER TABLE public.quests ADD COLUMN IF NOT EXISTS validated_by BIGINT;
ALTER TABLE public.quests ADD COLUMN IF NOT EXISTS validated_at TIMESTAMPTZ;
ALTER TABLE public.quests ADD COLUMN IF NOT EXISTS validation_note TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'quests_validated_by_fkey' AND conrelid = 'public.quests'::regclass) THEN
    ALTER TABLE public.quests ADD CONSTRAINT quests_validated_by_fkey
      FOREIGN KEY (validated_by) REFERENCES public.users (id) ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE public.quests DROP CONSTRAINT IF EXISTS quests_validation_note_check;
ALTER TABLE public.quests ADD CONSTRAINT quests_validation_note_check
  CHECK (validation_note IS NULL OR char_length(validation_note) <= 500);

-- 3) Fila do monitor: quests pendentes aguardando validação, mais antigas primeiro.
CREATE INDEX IF NOT EXISTS quests_awaiting_validation_idx
  ON public.quests (created_at) WHERE validation_status = 'aguardando' AND status = 'pendente';
