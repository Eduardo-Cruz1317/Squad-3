import { findActiveRewards as defaultFindActiveRewards } from '../../../persistence/repositories/rewards/rewards.repository.js';
import { redemptionsRepository as defaultRedemptionsRepository } from '../../../persistence/repositories/rewards/redemptions.repository.js';
import { computeWeeklyLimitState, getWeeklyWindow } from '../../domain/rewards/weekly-limit.js';

export function createWeeklyLimitService({
  rewardsRepository = { findActiveRewards: defaultFindActiveRewards },
  redemptionsRepository = defaultRedemptionsRepository,
  now = () => new Date(),
} = {}) {
  return {
    async listWeeklyLimits(userId) {
      const { weekStart, nextResetAt } = getWeeklyWindow(now());
      const [rewards, counts] = await Promise.all([
        rewardsRepository.findActiveRewards(),
        redemptionsRepository.countByUserSince(userId, weekStart),
      ]);

      return rewards
        .filter((reward) => reward.limiteSemanal !== null && reward.limiteSemanal !== undefined)
        .map((reward) => ({
          rewardId: reward.id,
          ...computeWeeklyLimitState({
            limit: reward.limiteSemanal,
            used: counts[reward.id] ?? 0,
            nextResetAt,
          }),
        }));
    },
  };
}

export const weeklyLimitService = createWeeklyLimitService();
