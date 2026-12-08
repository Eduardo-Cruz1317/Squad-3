import { walletService as defaultWalletService } from '../rewards/wallet.service.js';
import { GOLD_FROM_XP_PERCENT, xpToGold } from '../../domain/rewards/xp-to-gold-policy.js';

export function createIntegrations({ wallet = defaultWalletService } = {}) {
  async function creditGoldForQuest({ conclusionId, userId, xpAwarded }, tx) {
    const amount = xpToGold(xpAwarded);
    if (amount <= 0) {
      return { amount: 0, credited: false, duplicated: false, balance: null };
    }

    const result = await wallet.creditGoldForQuest({
      userId,
      amount,
      conclusionId: `quest-completed:${conclusionId}`,
      tx,
      description: `Gold recebido por conclusão de Quest (${GOLD_FROM_XP_PERCENT}% do XP)`,
    });

    return { ...result, amount };
  }

  async function registrarAtividade(_payload, _tx) {
    // sem efeito até o Squad 6 entregar o serviço
  }

  async function isActiveMember(_userId, _guildId) {
    return ['development', 'test'].includes(process.env.NODE_ENV);
  }

  return { creditGoldForQuest, registrarAtividade, isActiveMember };
}

const defaultIntegrations = createIntegrations();

export const creditGoldForQuest = defaultIntegrations.creditGoldForQuest;
export const registrarAtividade = defaultIntegrations.registrarAtividade;
export const isActiveMember = defaultIntegrations.isActiveMember;
