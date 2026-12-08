import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { createRedemptionService } from '../../../src/business/application/rewards/redemption.service.js';

const REWARD_ID = 'b99f70c1-3ae5-4e16-b25b-8fc0485d1b94';
const reward = {
  id: REWARD_ID,
  codigo: 'prazo-extra',
  nome: 'Prazo extra',
  custoGold: 100,
  ativa: true,
  limiteSemanal: 2,
};

function createHarness({
  rewardRecord = reward,
  balance = 150,
  finalBalance = 50,
  previous = null,
  weeklyRedemptions = 0,
} = {}) {
  const calls = [];
  const service = createRedemptionService({
    rewardsRepository: {
      async lockUser(...args) {
        calls.push(['lockUser', ...args]);
        return true;
      },
      async lockRewardForRedemption(...args) {
        calls.push(['lockRewardForRedemption', ...args]);
        return rewardRecord;
      },
    },
    goldLedgerRepository: {
      async findBalanceByUserId(...args) {
        calls.push(['findBalanceByUserId', ...args]);
        return calls.filter(([name]) => name === 'findBalanceByUserId').length === 1
          ? balance
          : finalBalance;
      },
      async createDebit(...args) {
        calls.push(['createDebit', ...args]);
        return { id: 33 };
      },
    },
    redemptionsRepository: {
      async findByIdempotencyKey(...args) {
        calls.push(['findByIdempotencyKey', ...args]);
        return previous;
      },
      async countSince(...args) {
        calls.push(['countSince', ...args]);
        return weeklyRedemptions;
      },
      async create(...args) {
        calls.push(['create', ...args]);
        return {
          id: 33,
          userId: 12,
          rewardId: REWARD_ID,
          pricePaid: 100,
          createdAt: new Date('2026-11-27T14:00:00.000Z'),
        };
      },
    },
    transaction: async (work) => work({ transaction: true }),
    now: () => new Date('2026-12-01T12:00:00.000Z'),
  });
  return { service, calls };
}

test('efetiva resgate respeitando o limite semanal e debitando Gold', async () => {
  const { service, calls } = createHarness();

  const result = await service.redeemReward(12, REWARD_ID, 'request-key-0001');

  assert.equal(result.pricePaid, reward.custoGold);
  assert.equal(result.balance, 50);
  assert.equal(result.idempotent, false);
  assert.equal(result.weeklyLimit, 2);
  assert.equal(result.weeklyUsed, 1);
  assert.equal(result.weeklyRemaining, 1);
  assert.equal(result.weeklyResetsAt, '2026-12-07T03:00:00.000Z');
  assert.deepEqual(calls.map(([name]) => name), [
    'lockUser',
    'findByIdempotencyKey',
    'lockRewardForRedemption',
    'countSince',
    'findBalanceByUserId',
    'create',
    'createDebit',
    'findBalanceByUserId',
  ]);
  assert.deepEqual(calls.find(([name]) => name === 'createDebit')[1], {
    userId: 12,
    amount: 100,
    sourceEventId: 'reward-redemption:33',
    description: 'Resgate da recompensa: Prazo extra',
  });
});

test('rejeita Gold insuficiente sem registrar resgate ou débito', async () => {
  const { service, calls } = createHarness({ balance: 99 });

  await assert.rejects(service.redeemReward(12, REWARD_ID, 'request-key-0001'), {
    code: 'INSUFFICIENT_GOLD',
  });
  assert.equal(calls.some(([name]) => name === 'create'), false);
  assert.equal(calls.some(([name]) => name === 'createDebit'), false);
});

test('rejeita recompensa inativa antes de consultar saldo ou gravar', async () => {
  const { service, calls } = createHarness({ rewardRecord: { ...reward, ativa: false } });

  await assert.rejects(service.redeemReward(12, REWARD_ID, 'request-key-0001'), {
    code: 'REWARD_UNAVAILABLE',
  });
  assert.equal(calls.some(([name]) => name === 'findBalanceByUserId'), false);
  assert.equal(calls.some(([name]) => name === 'countSince'), false);
  assert.equal(calls.some(([name]) => name === 'create'), false);
});

test('rejeita resgate quando aluno atinge o limite semanal', async () => {
  const { service, calls } = createHarness({ weeklyRedemptions: 2 });

  await assert.rejects(service.redeemReward(12, REWARD_ID, 'request-key-0001'), {
    code: 'WEEKLY_LIMIT_REACHED',
  });

  assert.equal(calls.some(([name]) => name === 'countSince'), true);
  assert.equal(calls.some(([name]) => name === 'findBalanceByUserId'), false);
  assert.equal(calls.some(([name]) => name === 'create'), false);
  assert.equal(calls.some(([name]) => name === 'createDebit'), false);
});

test('revalida a disponibilidade da recompensa no momento do resgate', async () => {
  const { service, calls } = createHarness({
    rewardRecord: { ...reward, ativa: false },
  });

  await assert.rejects(service.redeemReward(12, REWARD_ID, 'request-key-0001'), {
    code: 'REWARD_UNAVAILABLE',
  });

  assert.equal(calls.some(([name]) => name === 'create'), false);
  assert.equal(calls.some(([name]) => name === 'createDebit'), false);
});

test('retorna o resgate anterior sem registrar nova compra ou débito', async () => {
  const previous = {
    id: 33,
    userId: 12,
    rewardId: REWARD_ID,
    pricePaid: 100,
  };

  const { service, calls } = createHarness({
    previous,
    rewardRecord: null,
  });

  const result = await service.redeemReward(12, REWARD_ID, 'request-key-0001');

  assert.deepEqual(result, {
    ...previous,
    balance: 150,
    idempotent: true,
    weeklyLimit: null,
    weeklyUsed: 0,
    weeklyRemaining: null,
    weeklyResetsAt: null,
  });

  assert.deepEqual(calls.map(([name]) => name), [
    'lockUser',
    'findByIdempotencyKey',
    'lockRewardForRedemption',
    'countSince',
    'findBalanceByUserId',
  ]);
  assert.equal(calls.some(([name]) => name === 'create'), false);
  assert.equal(calls.some(([name]) => name === 'createDebit'), false);
});

test('mostra o limite restante zerado após o último resgate da semana', async () => {
  const { service } = createHarness({ weeklyRedemptions: 1 });

  const result = await service.redeemReward(12, REWARD_ID, 'request-key-0001');

  assert.equal(result.weeklyUsed, 2);
  assert.equal(result.weeklyRemaining, 0);
  assert.equal(result.weeklyResetsAt, '2026-12-07T03:00:00.000Z');
});

test('não permite reutilizar a mesma chave para outra recompensa', async () => {
  const previous = { id: 33, rewardId: '742718c5-e989-46f2-a761-b47b8cab1a06' };
  const { service, calls } = createHarness({ previous });

  await assert.rejects(service.redeemReward(12, REWARD_ID, 'request-key-0001'), {
    code: 'IDEMPOTENCY_KEY_REUSED',
  });
  assert.equal(calls.some(([name]) => name === 'createDebit'), false);
});

test('rejeita tentativa de débito sem chave de idempotência válida', async () => {
  const { service, calls } = createHarness();

  await assert.rejects(service.redeemReward(12, REWARD_ID, 'short'), {
    code: 'VALIDATION_ERROR',
  });
  assert.equal(calls.length, 0);
});
