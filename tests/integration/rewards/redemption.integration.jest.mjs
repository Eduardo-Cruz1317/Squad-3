import { randomUUID } from 'node:crypto';
import { describe, test, expect, afterAll } from '@jest/globals';

import { getPool } from '../../../src/persistence/postgres/pool.js';
import { withTransaction } from '../../../src/persistence/postgres/transaction.js';
import { goldLedgerRepository } from '../../../src/persistence/repositories/rewards/gold-ledger.repository.js';
import { redemptionsRepository } from '../../../src/persistence/repositories/rewards/redemptions.repository.js';
import { redemptionValidationRepository } from '../../../src/persistence/repositories/rewards/redemption-validation.repository.js';
import { createRedemptionService } from '../../../src/business/application/rewards/redemption.service.js';

const databaseUrl = process.env.REWARDS_TEST_DATABASE_URL;
if (databaseUrl) {
  process.env.SUPABASE_DB_URL = databaseUrl;
  process.env.DATABASE_URL = databaseUrl;
}

async function createFixture({ price = 100, weeklyLimit = null, userCount = 1, balance = 500 } = {}) {
  const suffix = randomUUID();
  const users = [];
  let reward;

  await withTransaction(async (tx) => {
    for (let index = 0; index < userCount; index += 1) {
      const rows = await tx.unsafe(
        `INSERT INTO public.users (name, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [`Resgate ${index}`, `resgate-${suffix}-${index}@example.test`, 'test-only-password-hash'],
      );
      const user = { id: Number(rows[0].id) };
      users.push(user);
      if (balance > 0) {
        await goldLedgerRepository.createCredit({
          userId: user.id,
          amount: balance,
          sourceEventId: `fixture:${suffix}:${index}`,
          description: 'Crédito para teste de integração',
        }, tx);
      }
    }

    const rewardRows = await tx.unsafe(
      `INSERT INTO public.rewards
         (codigo, nome, descricao, custo_gold, categoria, tipo_beneficio,
          limite_semanal, ativa)
       VALUES ($1, $2, $3, $4, 'teste', 'teste', $5, TRUE)
       RETURNING id, codigo, nome, custo_gold, ativa, limite_semanal`,
      [`resgate-${suffix}`, 'Recompensa de teste', 'Fixture de integração', price, weeklyLimit],
    );
    reward = {
      id: rewardRows[0].id,
      codigo: rewardRows[0].codigo,
      nome: rewardRows[0].nome,
      custoGold: Number(rewardRows[0].custo_gold),
      ativa: rewardRows[0].ativa,
      limiteSemanal: rewardRows[0].limite_semanal,
    };
  });

  return {
    users,
    reward,
    service: createRedemptionService({
      rewardsRepository: redemptionValidationRepository,
      goldLedgerRepository,
      redemptionsRepository,
      transaction: withTransaction,
    }),
    async readState() {
      const rows = await getPool().unsafe(
        `SELECT u.id,
                COALESCE(SUM(CASE WHEN l.type = 'CREDIT' THEN l.amount ELSE -l.amount END), 0) AS balance,
                (SELECT COUNT(*) FROM public.redemptions d
                  WHERE d.user_id = u.id AND d.reward_id = $2) AS redemption_count
           FROM public.users u
           LEFT JOIN public.gold_ledger l ON l.user_id = u.id
          WHERE u.id = ANY($1::bigint[])
          GROUP BY u.id
          ORDER BY u.id`,
        [users.map(({ id }) => id), reward.id],
      );
      return rows.map((row) => ({
        userId: Number(row.id),
        balance: Number(row.balance),
        redemptionCount: Number(row.redemption_count),
      }));
    },
    async cleanup() {
      await withTransaction(async (tx) => {
        const ids = users.map(({ id }) => id);
        await tx.unsafe('DELETE FROM public.redemptions WHERE user_id = ANY($1::bigint[])', [ids]);
        await tx.unsafe('DELETE FROM public.gold_ledger WHERE user_id = ANY($1::bigint[])', [ids]);
        await tx.unsafe('DELETE FROM public.rewards WHERE id = $1', [reward.id]);
        await tx.unsafe('DELETE FROM public.users WHERE id = ANY($1::bigint[])', [ids]);
      });
    },
  };
}

(databaseUrl ? describe : describe.skip)('resgate transacional no PostgreSQL', () => {
  afterAll(async () => getPool().end());

  test('debita preço atual e grava preço e data', async () => {
    const fixture = await createFixture({ price: 125 });
    try {
      const result = await fixture.service.redeemReward(
        fixture.users[0].id,
        fixture.reward.id,
        `success-${randomUUID()}`,
      );
      const [state] = await fixture.readState();

      expect(result.pricePaid).toBe(125);
      expect(result.createdAt).toBeInstanceOf(Date);
      expect(state.balance).toBe(375);
      expect(state.redemptionCount).toBe(1);
    } finally {
      await fixture.cleanup();
    }
  });

  test('reverte histórico se falhar ao gravar o débito', async () => {
    const fixture = await createFixture();
    const initial = await fixture.readState();
    const failingService = createRedemptionService({
      rewardsRepository: redemptionValidationRepository,
      redemptionsRepository,
      transaction: withTransaction,
      goldLedgerRepository: {
        ...goldLedgerRepository,
        async createDebit(args, tx) {
          await goldLedgerRepository.createDebit(args, tx);
          throw new Error('Falha simulada ao gravar o débito.');
        },
      },
    });

    try {
      await expect(failingService.redeemReward(
          fixture.users[0].id,
          fixture.reward.id,
          `rollback-${randomUUID()}`,
        )).rejects.toThrow(/Falha simulada/);
      expect(await fixture.readState()).toEqual(initial);
    } finally {
      await fixture.cleanup();
    }
  });

  test('resgates concorrentes do mesmo aluno respeitam o limite semanal', async () => {
    const fixture = await createFixture({ weeklyLimit: 1 });
    try {
      const userId = fixture.users[0].id;
      const results = await Promise.allSettled([
        fixture.service.redeemReward(userId, fixture.reward.id, `race-a-${randomUUID()}`),
        fixture.service.redeemReward(userId, fixture.reward.id, `race-b-${randomUUID()}`),
      ]);
      const state = await fixture.readState();
      const successes = results.filter((result) => result.status === 'fulfilled');
      const failures = results.filter((result) => result.status === 'rejected');

      expect(successes.length).toBe(1);
      expect(failures.length).toBe(1);
      expect(failures[0].reason.code).toBe('WEEKLY_LIMIT_REACHED');
      expect(successes[0].value.weeklyUsed).toBe(1);
      expect(successes[0].value.weeklyRemaining).toBe(0);
      expect(state[0].balance).toBe(400);
      expect(state[0].redemptionCount).toBe(1);
    } finally {
      await fixture.cleanup();
    }
  });

  test('duas requisições com a mesma chave só debitam uma vez', async () => {
    const fixture = await createFixture({ weeklyLimit: 2 });
    try {
      const userId = fixture.users[0].id;
      const key = `duplicate-${randomUUID()}`;
      const results = await Promise.all([
        fixture.service.redeemReward(userId, fixture.reward.id, key),
        fixture.service.redeemReward(userId, fixture.reward.id, key),
      ]);
      const [state] = await fixture.readState();

      expect(results.filter(({ idempotent }) => !idempotent)).toHaveLength(1);
      expect(results.filter(({ idempotent }) => idempotent)).toHaveLength(1);
      expect(state.balance).toBe(400);
      expect(state.redemptionCount).toBe(1);
    } finally {
      await fixture.cleanup();
    }
  });

  test('revalida recompensa desativada e saldo após validação inicial', async () => {
    const fixture = await createFixture();
    const userId = fixture.users[0].id;
    try {
      await getPool().unsafe('UPDATE public.rewards SET ativa = FALSE WHERE id = $1', [fixture.reward.id]);
      await expect(fixture.service.redeemReward(userId, fixture.reward.id, `inactive-${randomUUID()}`)).rejects.toMatchObject({ code: 'REWARD_UNAVAILABLE' });

      await getPool().unsafe('UPDATE public.rewards SET ativa = TRUE WHERE id = $1', [fixture.reward.id]);
      await getPool().unsafe(
        `INSERT INTO public.gold_ledger (user_id, type, amount, source_event_id, description)
         VALUES ($1, 'DEBIT', 450, $2, 'Débito de fixture')`,
        [userId, `fixture-debit:${randomUUID()}`],
      );
      const before = await fixture.readState();
      await expect(fixture.service.redeemReward(userId, fixture.reward.id, `balance-${randomUUID()}`)).rejects.toMatchObject({ code: 'INSUFFICIENT_GOLD' });
      expect(await fixture.readState()).toEqual(before);
    } finally {
      await fixture.cleanup();
    }
  });

  test('resgate de semana anterior não consome o limite semanal atual', async () => {
    const fixture = await createFixture({ weeklyLimit: 1 });
    const userId = fixture.users[0].id;
    try {
      await getPool().unsafe(
        `INSERT INTO public.redemptions
           (user_id, reward_id, reward_name, price_paid, idempotency_key, created_at)
         VALUES ($1, $2, $3, $4, $5, NOW() - INTERVAL '14 days')`,
        [userId, fixture.reward.id, fixture.reward.nome, fixture.reward.custoGold, `old-${randomUUID()}`],
      );

      const result = await fixture.service.redeemReward(
        userId,
        fixture.reward.id,
        `current-week-${randomUUID()}`,
      );
      expect(result.weeklyUsed).toBe(1);
      expect(result.weeklyRemaining).toBe(0);

      await expect(fixture.service.redeemReward(userId, fixture.reward.id, `blocked-${randomUUID()}`)).rejects.toMatchObject({ code: 'WEEKLY_LIMIT_REACHED' });
    } finally {
      await fixture.cleanup();
    }
  });
});
