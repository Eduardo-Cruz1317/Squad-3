CREATE INDEX IF NOT EXISTS redemptions_user_reward_created_idx
  ON public.redemptions (user_id, reward_id, created_at DESC);
