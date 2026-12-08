import { requireUser as defaultRequireUser } from '../../security/require-user.js';
import { redemptionService as defaultService } from '../../business/application/rewards/redemption.service.js';
import { isSameOrigin } from './quests-route.js';

const STATUS_BY_CODE = Object.freeze({
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  REWARD_NOT_FOUND: 404,
  REWARD_UNAVAILABLE: 409,
  INSUFFICIENT_GOLD: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  WEEKLY_LIMIT_REACHED: 409,
});

const json = (status, body, headers) => ({ status, body, ...(headers ? { headers } : {}) });

export function createRedemptionRoute({
  requireUser = defaultRequireUser,
  service = defaultService,
} = {}) {
  async function redeem({ method, headers, rewardId } = {}) {
    if (method !== 'POST') {
      return json(405, { code: 'METHOD_NOT_ALLOWED' }, { Allow: 'POST' });
    }

    try {
      const userId = await requireUser(headers);
      if (!isSameOrigin(headers)) {
        return json(403, { code: 'FORBIDDEN_ORIGIN', message: 'Origem da requisição não permitida.' });
      }

      const idempotencyKey = headers?.['idempotency-key'] ?? headers?.['Idempotency-Key'];
      const result = await service.redeemReward(userId, rewardId, idempotencyKey);
      return json(result.idempotent ? 200 : 201, result);
    } catch (error) {
      const status = STATUS_BY_CODE[error?.code];
      if (!status) {
        console.error('Reward redemption failed:', error);
        return json(500, { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' });
      }
      const body = { code: error.code, message: error.message };
      if (error.fields) body.fields = error.fields;
      return json(status, body);
    }
  }

  return { redeem };
}
