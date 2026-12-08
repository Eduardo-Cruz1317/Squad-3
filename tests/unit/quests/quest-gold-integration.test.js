import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createIntegrations } from '../../../src/business/application/quests/integrations.js';

test('credita 70% do XP na mesma transação da conclusão', async () => {
  const calls = [];
  const tx = { transaction: true };
  const integrations = createIntegrations({
    wallet: {
      async creditGoldForQuest(args) {
        calls.push(args);
        return { credited: true, duplicated: false, balance: 105, movement: { id: 1 } };
      },
    },
  });

  const result = await integrations.creditGoldForQuest(
    { conclusionId: 42, userId: 7, xpAwarded: 150 },
    tx,
  );

  assert.deepEqual(result, {
    credited: true,
    duplicated: false,
    balance: 105,
    movement: { id: 1 },
    amount: 105,
  });
  assert.deepEqual(calls, [{
    userId: 7,
    amount: 105,
    conclusionId: 'quest-completed:42',
    tx,
    description: 'Gold recebido por conclusão de Quest (70% do XP)',
  }]);
});

test('não chama a carteira quando a conversão gera 0 Gold', async () => {
  let called = false;
  const integrations = createIntegrations({
    wallet: {
      async creditGoldForQuest() {
        called = true;
      },
    },
  });

  const result = await integrations.creditGoldForQuest(
    { conclusionId: 43, userId: 7, xpAwarded: 1 },
    { transaction: true },
  );

  assert.equal(called, false);
  assert.deepEqual(result, { amount: 0, credited: false, duplicated: false, balance: null });
});
