-- Squad 4 - Controle de estoque das recompensas.

ALTER TABLE public.rewards
  ADD COLUMN IF NOT EXISTS estoque INTEGER NOT NULL DEFAULT 0
  CHECK (estoque >= 0);
