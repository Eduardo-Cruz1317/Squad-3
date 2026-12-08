import { requireUser as defaultRequireUser } from '../../security/require-user.js';
import { redemptionValidationService as defaultService } from '../../business/application/rewards/redemption-validation.service.js';
import { isSameOrigin } from './quests-route.js';

const STATUS_BY_CODE = Object.freeze({
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  REWARD_NOT_FOUND: 404,
  REWARD_UNAVAILABLE: 409,
  INSUFFICIENT_GOLD: 409,
  WEEKLY_LIMIT_REACHED: 409,
});

const json = (status, body, headers) => ({ status, body, ...(headers ? { headers } : {}) });

export function createRedemptionValidationRoute({
  requireUser = defaultRequireUser,
  service = defaultService,
} = {}) {
  async function validate({ method, headers, rewardId } = {}) {
    if (method !== 'POST') {
      return json(405, { code: 'METHOD_NOT_ALLOWED' }, { Allow: 'POST' });
    }

    try {
      const userId = await requireUser(headers);
      if (!isSameOrigin(headers)) {
        return json(403, { code: 'FORBIDDEN_ORIGIN', message: 'Origem da requisição não permitida.' });
      }

      return json(200, await service.validateRequest(userId, rewardId));
    } catch (error) {
      const status = STATUS_BY_CODE[error?.code];
      if (!status) {
        console.error('Reward redemption validation failed:', error);
        return json(500, { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' });
      }
      const body = { code: error.code, message: error.message };
      if (error.fields) body.fields = error.fields;
      return json(status, body);
    }
  }

  return { validate };
}
