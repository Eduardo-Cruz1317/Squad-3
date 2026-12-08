import { requireUser as defaultRequireUser } from '../../security/require-user.js';
import activityHistoryModule from '../../business/application/activity-history/activity-history.service.js';
import { redemptionsRepository as defaultRedemptionsRepository } from '../../persistence/repositories/rewards/redemptions.repository.js';

const defaultService = activityHistoryModule;

const json = (status, body) => ({ status, body });

export function createActivityHistoryRoute({
  requireUser = defaultRequireUser,
  service = defaultService,
  redemptionsRepository = defaultRedemptionsRepository,
} = {}) {
  async function getHistory({ method, headers } = {}) {
    if (method !== 'GET') {
      return json(405, { code: 'METHOD_NOT_ALLOWED' });
    }

    try {
      const userId = await requireUser(headers);
      const history = await service.getActivityHistory(userId);
      const purchases = await redemptionsRepository.findByUserId(userId, 100);

      return json(200, { ...history, purchases });
    } catch (error) {
      if (error?.code === 'UNAUTHENTICATED') {
        return json(401, { code: error.code, message: error.message });
      }

      if (error?.code === 'VALIDATION_ERROR') {
        return json(400, { code: error.code, message: error.message });
      }

      console.error('Activity history request failed:', error);

      return json(500, {
        code: 'INTERNAL_ERROR',
        message: 'Erro interno do servidor.',
      });
    }
  }

  return { getHistory };
}
