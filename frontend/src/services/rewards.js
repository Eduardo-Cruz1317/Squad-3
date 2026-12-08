import { apiGet, apiPost } from './http';

export async function getRewardCatalog() {
  const data = await apiGet('/api/v1/rewards');
  return data.rewards;
}

export function validateRewardRedemption(rewardId) {
  return apiPost(`/api/v1/rewards/${encodeURIComponent(rewardId)}/validate`, {});
}

export function redeemReward(rewardId, idempotencyKey) {
  return apiPost(
    `/api/v1/rewards/${encodeURIComponent(rewardId)}/redeem`,
    {},
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
}

export async function getWalletBalance() {
  return apiGet('/api/v1/wallet');
}

export async function getWalletMovements() {
  const data = await apiGet('/api/v1/activity-history');
  return (data.gold ?? []).map((movement) => ({
    id: movement.id ?? movement.sourceEventId ?? movement.date,
    type: movement.type,
    amount: Math.abs(Number(movement.amount) || 0),
    sourceEventId: movement.sourceEventId,
    description: movement.description ?? 'Movimentação de Gold',
    createdAt: movement.createdAt ?? movement.date,
  }));
  const data = await apiGet('/api/v1/wallet/movements?limit=100');
  return data.movements;
}

export async function getPurchasesHistory() {
  const data = await apiGet('/api/v1/activity-history');
  return data.purchases;
}
