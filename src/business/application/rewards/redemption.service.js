import { ConflictError, UnauthenticatedError, ValidationError } from '../../../shared/errors.js';
import { withTransaction as defaultWithTransaction } from '../../../persistence/postgres/transaction.js';
import { goldLedgerRepository as defaultGoldLedgerRepository } from '../../../persistence/repositories/rewards/gold-ledger.repository.js';
import { redemptionsRepository as defaultRedemptionsRepository } from '../../../persistence/repositories/rewards/redemptions.repository.js';
import { redemptionValidationRepository as defaultRewardsRepository } from '../../../persistence/repositories/rewards/redemption-validation.repository.js';
import {
  assertRewardAvailable,
  assertSufficientGold,
  assertWithinWeeklyLimit,
  parseIdempotencyKey,
  parseRewardId,
  REDEMPTION_MESSAGES,
} from '../../domain/rewards/redemption-policy.js';
import { computeWeeklyLimitState, getWeeklyWindow } from '../../domain/rewards/weekly-limit.js';

export function createRedemptionService({
  rewardsRepository = defaultRewardsRepository,
  goldLedgerRepository = defaultGoldLedgerRepository,
  redemptionsRepository = defaultRedemptionsRepository,
  transaction = defaultWithTransaction,
  now = () => new Date(),
} = {}) {
  return {
    async redeemReward(userId, rawRewardId, rawIdempotencyKey) {
      if (!Number.isSafeInteger(userId) || userId <= 0) throw new UnauthenticatedError();

      const rewardId = parseRewardId(rawRewardId);
      const idempotencyKey = parseIdempotencyKey(rawIdempotencyKey);
      const errors = {};
      if (!rewardId) errors.rewardId = REDEMPTION_MESSAGES.REWARD_ID_INVALID;
      if (!idempotencyKey) errors.idempotencyKey = REDEMPTION_MESSAGES.IDEMPOTENCY_KEY_INVALID;
      if (Object.keys(errors).length) throw new ValidationError(errors);

      return transaction(async (tx) => {
        if (!(await rewardsRepository.lockUser(userId, tx))) throw new UnauthenticatedError();

        const { weekStart, nextResetAt } = getWeeklyWindow(now());
        const previous = await redemptionsRepository.findByIdempotencyKey(userId, idempotencyKey, tx);
        if (previous) {
          if (previous.rewardId !== rewardId) {
            throw new ConflictError('IDEMPOTENCY_KEY_REUSED', REDEMPTION_MESSAGES.IDEMPOTENCY_KEY_REUSED);
          }

          const previousReward = await rewardsRepository.lockRewardForRedemption(rewardId, tx);
          const usados = await redemptionsRepository.countSince(userId, rewardId, weekStart, tx);

          return {
            ...previous,
            balance: await goldLedgerRepository.findBalanceByUserId(userId, tx),
            idempotent: true,
            ...computeWeeklyLimitState({
              limit: previousReward?.limiteSemanal,
              used: usados,
              nextResetAt,
            }),
          };
        }

        const reward = await rewardsRepository.lockRewardForRedemption(rewardId, tx);
        assertRewardAvailable(reward);

        const usados = await redemptionsRepository.countSince(userId, rewardId, weekStart, tx);
        assertWithinWeeklyLimit(reward.limiteSemanal, usados);

        const balance = await goldLedgerRepository.findBalanceByUserId(userId, tx);
        assertSufficientGold(balance, reward.custoGold);

        const redemption = await redemptionsRepository.create({
          userId,
          reward,
          pricePaid: reward.custoGold,
          idempotencyKey,
        }, tx);

        const movement = await goldLedgerRepository.createDebit({
          userId,
          amount: reward.custoGold,
          sourceEventId: `reward-redemption:${redemption.id}`,
          description: `Resgate da recompensa: ${reward.nome}`,
        }, tx);
        if (!movement) {
          throw new ConflictError('IDEMPOTENCY_KEY_REUSED', REDEMPTION_MESSAGES.IDEMPOTENCY_KEY_REUSED);
        }

        return {
          ...redemption,
          balance: await goldLedgerRepository.findBalanceByUserId(userId, tx),
          idempotent: false,
          ...computeWeeklyLimitState({
            limit: reward.limiteSemanal,
            used: usados + 1,
            nextResetAt,
          }),
        };
      });
    },
  };
}

export const redemptionService = createRedemptionService();
