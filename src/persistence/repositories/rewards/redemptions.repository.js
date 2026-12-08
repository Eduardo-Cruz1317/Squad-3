import { getPool } from '../../postgres/pool.js';

function executor(tx) {
  return tx ?? getPool();
}

function toRedemption(row) {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    rewardId: row.reward_id,
    rewardName: row.reward_name,
    pricePaid: Number(row.price_paid),
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at,
  };
}

export const redemptionsRepository = {
  async findByIdempotencyKey(userId, idempotencyKey, tx) {
    const rows = await executor(tx).unsafe(
      `SELECT id, user_id, reward_id, reward_name, price_paid, idempotency_key, created_at
         FROM public.redemptions
        WHERE user_id = $1 AND idempotency_key = $2`,
      [userId, idempotencyKey],
    );
    return rows[0] ? toRedemption(rows[0]) : null;
  },

  async findByUserId(userId, limit = 100) {
    const rows = await executor().unsafe(
      `SELECT id, user_id, reward_id, reward_name, price_paid, idempotency_key, created_at
         FROM public.redemptions
        WHERE user_id = $1
        ORDER BY created_at DESC, id DESC
        LIMIT $2`,
      [userId, limit],
    );
    return rows.map(toRedemption);
  },

  async create({ userId, reward, pricePaid, idempotencyKey }, tx) {
    const rows = await executor(tx).unsafe(
      `INSERT INTO public.redemptions
         (user_id, reward_id, reward_name, price_paid, idempotency_key)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, reward_id, reward_name, price_paid, idempotency_key, created_at`,
      [userId, reward.id, reward.nome, pricePaid, idempotencyKey],
    );
    return toRedemption(rows[0]);
  },

  async countSince(userId, rewardId, since, tx) {
    const rows = await executor(tx).unsafe(
      `SELECT count(*)::int AS total
         FROM public.redemptions
        WHERE user_id = $1
          AND reward_id = $2
          AND created_at >= $3`,
      [userId, rewardId, since],
    );
    return rows[0].total;
  },

  async countByUserSince(userId, since, tx) {
    const rows = await executor(tx).unsafe(
      `SELECT reward_id, count(*)::int AS total
         FROM public.redemptions
        WHERE user_id = $1
          AND created_at >= $2
        GROUP BY reward_id`,
      [userId, since],
    );
    return Object.fromEntries(rows.map((row) => [row.reward_id, Number(row.total)]));
  },
};
