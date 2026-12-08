import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { createRedemptionValidationService } from '../../../src/business/application/rewards/redemption-validation.service.js';

const REWARD_ID = 'b99f70c1-3ae5-4e16-b25b-8fc0485d1b94';
const reward = {
  id: REWARD_ID,
  codigo: 'prazo-extra',
  nome: 'Prazo extra',
  custoGold: 100,
  ativa: true,
  limiteSemanal: 2,
};

function createHarness({ rewardRecord = reward, balance = 150, weeklyRedemptions = 0 } = {}) {
  const calls = [];
  const service = createRedemptionValidationService({
    repository: {
      async findRewardForValidation(...args) {
        calls.push(['findRewardForValidation', ...args]);
        return rewardRecord;
      },
      async lockUser(...args) {
        calls.push(['lockUser', ...args]);
        return true;
      },
    },
    redemptionsRepository: {
      async countSince(...args) {
        calls.push(['countSince', ...args]);
        return weeklyRedemptions;
      },
    },
    goldLedgerRepository: {
      async findBalanceByUserId(...args) {
        calls.push(['findBalanceByUserId', ...args]);
        return balance;
      },
    },
    transaction: async (work) => work({ transaction: true }),
    now: () => new Date('2026-12-01T12:00:00.000Z'),
  });
  return { service, calls };
}

test('aprova quando aluno tem Gold suficiente e recompensa ativa', async () => {
  const { service, calls } = createHarness();

  const result = await service.validateRequest(12, REWARD_ID);

  assert.equal(result.approved, true);
  assert.equal(result.balance, 150);
  assert.equal(result.reward.custoGold, 100);
  assert.equal(result.weeklyLimit, 2);
  assert.equal(result.weeklyUsed, 0);
  assert.equal(result.weeklyRemaining, 2);
  assert.equal(result.weeklyResetsAt, '2026-12-07T03:00:00.000Z');
  assert.deepEqual(calls.map(([name]) => name), [
    'lockUser',
    'findRewardForValidation',
    'countSince',
    'findBalanceByUserId',
  ]);
});

test('rejeita Gold insuficiente sem executar operações de escrita', async () => {
  const { service, calls } = createHarness({ balance: 99 });

  await assert.rejects(service.validateRequest(12, REWARD_ID), { code: 'INSUFFICIENT_GOLD' });
  assert.deepEqual(calls.map(([name]) => name), [
    'lockUser',
    'findRewardForValidation',
    'countSince',
    'findBalanceByUserId',
  ]);
});

test('rejeita quando o limite semanal já foi atingido', async () => {
  const { service, calls } = createHarness({ weeklyRedemptions: 2 });

  await assert.rejects(service.validateRequest(12, REWARD_ID), { code: 'WEEKLY_LIMIT_REACHED' });
  assert.equal(calls.some(([name]) => name === 'findBalanceByUserId'), false);
});

test('rejeita recompensa inativa sem consultar o saldo nem alterar dados', async () => {
  const { service, calls } = createHarness({ rewardRecord: { ...reward, ativa: false } });

  await assert.rejects(service.validateRequest(12, REWARD_ID), { code: 'REWARD_UNAVAILABLE' });
  assert.deepEqual(calls.map(([name]) => name), ['lockUser', 'findRewardForValidation']);
});

test('rejeita recompensa inexistente sem consultar o saldo nem alterar dados', async () => {
  const { service, calls } = createHarness({ rewardRecord: null });

  await assert.rejects(service.validateRequest(12, REWARD_ID), {
    code: 'REWARD_NOT_FOUND',
  });

  assert.deepEqual(calls.map(([name]) => name), [
    'lockUser',
    'findRewardForValidation',
  ]);
});

test('rejeita identificador inválido antes de abrir transação', async () => {
  const { service, calls } = createHarness();

  await assert.rejects(service.validateRequest(12, '8'), { code: 'VALIDATION_ERROR' });
  assert.equal(calls.length, 0);
});
