import { UnauthenticatedError, ValidationError } from '../../../shared/errors.js';
import { withTransaction as defaultWithTransaction } from '../../../persistence/postgres/transaction.js';
import { goldLedgerRepository as defaultGoldLedgerRepository } from '../../../persistence/repositories/rewards/gold-ledger.repository.js';
import { redemptionValidationRepository as defaultRepository } from '../../../persistence/repositories/rewards/redemption-validation.repository.js';
import { redemptionsRepository as defaultRedemptionsRepository } from '../../../persistence/repositories/rewards/redemptions.repository.js';
import {
  assertRewardAvailable,
  assertSufficientGold,
  assertWithinWeeklyLimit,
  parseRewardId,
  REDEMPTION_MESSAGES,
} from '../../domain/rewards/redemption-policy.js';
import { computeWeeklyLimitState, getWeeklyWindow } from '../../domain/rewards/weekly-limit.js';

export function createRedemptionValidationService({
  repository = defaultRepository,
  goldLedgerRepository = defaultGoldLedgerRepository,
  redemptionsRepository = defaultRedemptionsRepository,
  transaction = defaultWithTransaction,
  now = () => new Date(),
} = {}) {
  return {
    async validateRequest(userId, rawRewardId) {
      if (!Number.isSafeInteger(userId) || userId <= 0) throw new UnauthenticatedError();

      const rewardId = parseRewardId(rawRewardId);
      if (!rewardId) {
        throw new ValidationError({ rewardId: REDEMPTION_MESSAGES.REWARD_ID_INVALID });
      }

      return transaction(async (tx) => {
        if (!(await repository.lockUser(userId, tx))) throw new UnauthenticatedError();
        const reward = await repository.findRewardForValidation(rewardId, tx);
        assertRewardAvailable(reward);

        const { weekStart, nextResetAt } = getWeeklyWindow(now());
        const usados = await redemptionsRepository.countSince(userId, rewardId, weekStart, tx);
        assertWithinWeeklyLimit(reward.limiteSemanal, usados);

        const balance = await goldLedgerRepository.findBalanceByUserId(userId, tx);
        assertSufficientGold(balance, reward.custoGold);

        return {
          approved: true,
          userId,
          reward: {
            id: reward.id,
            codigo: reward.codigo,
            nome: reward.nome,
            custoGold: reward.custoGold
          },
          balance,
          ...computeWeeklyLimitState({
            limit: reward.limiteSemanal,
            used: usados,
            nextResetAt,
          }),
        };
      });
    },
  };
}

export const redemptionValidationService = createRedemptionValidationService();
