
import { test, expect } from '@jest/globals';

import { createWalletService } from '../../../src/business/application/rewards/wallet.service.js';

test('retorna o saldo calculado pelo repositório', async () => {
  const service = createWalletService({
    repository: {
      async findBalanceByUserId() {
        return 120;
      },
    },
  });

  expect(await service.getBalance(7)).toEqual({
    userId: 7,
    balance: 120,
  });
});

test('lista movimentações do próprio usuário', async () => {
  const movements = [{ id: 1, type: 'CREDIT', amount: 30 }];

  const service = createWalletService({
    repository: {
      async findByUserId(userId, limit) {
        expect(userId).toBe(7);
        expect(limit).toBe(20);
        return movements;
      },
    },
  });

  expect(await service.listMovements(7, 20)).toBe(movements);
});

test('não credita novamente um evento já processado', async () => {
  const movement = {
    id: 1,
    user_id: 7,
    type: 'CREDIT',
    amount: 30,
    source_event_id: 'quest-9',
  };

  const service = createWalletService({
    transaction: (work) => work({}),
    repository: {
      async findBySourceEventId() {
        return movement;
      },
      async findBalanceByUserId() {
        return 80;
      },
    },
  });

  const result = await service.creditForActivity({
    userId: 7,
    amount: 30,
    sourceEventId: 'quest-9',
  });

  expect(result.credited).toBe(false);
  expect(result.duplicated).toBe(true);
  expect(result.balance).toBe(80);
});

test('credita Gold por atividade concluída com sucesso', async () => {
  const tx = { id: 'transaction-activity' };
  const movement = {
    id: 10,
    user_id: 7,
    type: 'CREDIT',
    amount: 50,
    source_event_id: 'quest-10',
  };

  let transactionCount = 0;
  let creditCount = 0;

  const service = createWalletService({
    transaction: async (work) => {
      transactionCount++;
      return work(tx);
    },

    repository: {
      async findBySourceEventId(sourceEventId, receivedTx) {
        expect(sourceEventId).toBe('quest-10');
        expect(receivedTx).toBe(tx);
        return null;
      },

      async createCredit(data, receivedTx) {
        expect(data.userId).toBe(7);
        expect(data.amount).toBe(50);
        expect(data.sourceEventId).toBe('quest-10');
        expect(receivedTx).toBe(tx);

        creditCount++;
        return movement;
      },

      async findBalanceByUserId(userId, receivedTx) {
        expect(userId).toBe(7);
        expect(receivedTx).toBe(tx);
        return 150;
      },
    },
  });

  const result = await service.creditForActivity({
    userId: 7,
    amount: 50,
    sourceEventId: 'quest-10',
  });

  expect(result.credited).toBe(true);
  expect(result.duplicated).toBe(false);
  expect(result.balance).toBe(150);
  expect(result.movement).toBe(movement);

  expect(transactionCount).toBe(1);
  expect(creditCount).toBe(1);
});

test('rejeita quantidade de Gold inválida', async () => {
  const service = createWalletService();

  await expect(service.creditForActivity({
      userId: 7,
      amount: -1,
      sourceEventId: 'quest-9',
    })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
});

// Testes do crédito de Gold por conclusão de Quest

test('credita Gold usando a transação recebida', async () => {
  const tx = { id: 'transaction-1' };
  const receivedTransactions = [];

  const movement = {
    id: 2,
    user_id: 7,
    amount: 50,
    source_event_id: 'conclusion-15',
  };

  const service = createWalletService({
    transaction: async () => {
      throw new Error('Não deveria abrir uma nova transação.');
    },
    repository: {
      async findBySourceEventId(sourceEventId, receivedTx) {
        expect(sourceEventId).toBe('conclusion-15');
        receivedTransactions.push(receivedTx);
        return null;
      },

      async createCredit(data, receivedTx) {
        expect(data.userId).toBe(7);
        expect(data.amount).toBe(50);
        expect(data.sourceEventId).toBe('conclusion-15');

        receivedTransactions.push(receivedTx);
        return movement;
      },

      async findBalanceByUserId(userId, receivedTx) {
        expect(userId).toBe(7);
        receivedTransactions.push(receivedTx);
        return 150;
      },
    },
  });

  const result = await service.creditGoldForQuest({
    userId: 7,
    amount: 50,
    conclusionId: 'conclusion-15',
    tx,
  });

  expect(result.credited).toBe(true);
  expect(result.duplicated).toBe(false);
  expect(result.balance).toBe(150);
  expect(result.movement).toBe(movement);

  expect(receivedTransactions.length).toBe(3);
  expect(receivedTransactions.every((receivedTx) => receivedTx === tx)).toBe(true);
});

test('rejeita crédito de Quest sem transação', async () => {
  const service = createWalletService();

  await expect(service.creditGoldForQuest({
      userId: 7,
      amount: 50,
      conclusionId: 'conclusion-15',
    })).rejects.toMatchObject({ code: 'TRANSACTION_REQUIRED' });
});

test('não credita novamente uma conclusão já processada', async () => {
  const tx = { id: 'transaction-2' };

  const movement = {
    id: 3,
    user_id: 7,
    type: 'CREDIT',
    amount: 50,
    source_event_id: 'conclusion-15',
  };

  let createCreditCalled = false;

  const service = createWalletService({
    repository: {
      async findBySourceEventId(sourceEventId, receivedTx) {
        expect(sourceEventId).toBe('conclusion-15');
        expect(receivedTx).toBe(tx);
        return movement;
      },

      async createCredit() {
        createCreditCalled = true;
      },

      async findBalanceByUserId(userId, receivedTx) {
        expect(userId).toBe(7);
        expect(receivedTx).toBe(tx);
        return 150;
      },
    },
  });

  const result = await service.creditGoldForQuest({
    userId: 7,
    amount: 50,
    conclusionId: 'conclusion-15',
    tx,
  });

  expect(result.credited).toBe(false);
  expect(result.duplicated).toBe(true);
  expect(result.balance).toBe(150);
  expect(createCreditCalled).toBe(false);
});

test('rejeita conclusão já processada com informações diferentes', async () => {
  const tx = { id: 'transaction-3' };

  const movement = {
    id: 4,
    user_id: 7,
    amount: 30,
    source_event_id: 'conclusion-15',
  };

  const service = createWalletService({
    repository: {
      async findBySourceEventId() {
        return movement;
      },
    },
  });

  await expect(service.creditGoldForQuest({
      userId: 7,
      amount: 50,
      conclusionId: 'conclusion-15',
      tx,
    })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
});

test('rejeita conclusão já creditada para outro usuário', async () => {
  const tx = { id: 'transaction-4' };

  const movement = {
    id: 5,
    user_id: 7,
    type: 'CREDIT',
    amount: 50,
    source_event_id: 'conclusion-15',
  };

  const service = createWalletService({
    repository: {
      async findBySourceEventId() {
        return movement;
      },
    },
  });

  await expect(service.creditGoldForQuest({
      userId: 8,
      amount: 50,
      conclusionId: 'conclusion-15',
      tx,
    })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
});

test('reconhece evento duplicado após conflito na inserção', async () => {
  const tx = { id: 'transaction-5' };

  const movement = {
    id: 6,
    user_id: 7,
    type: 'CREDIT',
    amount: 50,
    source_event_id: 'conclusion-15',
  };

  let searchCount = 0;

  const service = createWalletService({
    repository: {
      async findBySourceEventId(sourceEventId, receivedTx) {
        expect(sourceEventId).toBe('conclusion-15');
        expect(receivedTx).toBe(tx);

        searchCount++;

        return searchCount === 1 ? null : movement;
      },

      async createCredit(data, receivedTx) {
        expect(data.userId).toBe(7);
        expect(data.amount).toBe(50);
        expect(receivedTx).toBe(tx);

        return null;
      },

      async findBalanceByUserId(userId, receivedTx) {
        expect(userId).toBe(7);
        expect(receivedTx).toBe(tx);

        return 150;
      },
    },
  });

  const result = await service.creditGoldForQuest({
    userId: 7,
    amount: 50,
    conclusionId: 'conclusion-15',
    tx,
  });

  expect(result.credited).toBe(false);
  expect(result.duplicated).toBe(true);
  expect(result.balance).toBe(150);
  expect(result.movement).toBe(movement);
  expect(searchCount).toBe(2);
});

test('rejeita identificadores de usuário inválidos', async () => {
  const service = createWalletService();

  const invalidUserIds = [
    0,
    -1,
    1.5,
    NaN,
    null,
    undefined,
    '7',
  ];

  for (const userId of invalidUserIds) {
    await expect(service.getBalance(userId)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  }
});

test('rejeita limites inválidos no histórico de Gold', async () => {
  const service = createWalletService();

  const invalidLimits = [0, -1, 101, 1.5, NaN, null, '20'];

  for (const limit of invalidLimits) {
    await expect(service.listMovements(7, limit)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  }
});

test('rejeita débito existente como crédito duplicado', async () => {
  const service = createWalletService({
    transaction: (work) => work({}),
    repository: {
      async findBySourceEventId() {
        return {
          user_id: 7,
          amount: 50,
          type: 'DEBIT',
          source_event_id: 'evento-123',
        };
      },
      async findBalanceByUserId() {
        return 100;
      },
    },
  });

  await expect(service.creditForActivity({
      userId: 7,
      amount: 50,
      sourceEventId: 'evento-123',
    })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
});

test('rejeita débito encontrado após conflito na inserção de crédito', async () => {
  const tx = { id: 'transaction-debit-conflict' };
  let searchCount = 0;

  const service = createWalletService({
    repository: {
      async findBySourceEventId() {
        searchCount++;
        return searchCount === 1 ? null : {
          user_id: 7,
          amount: 50,
          type: 'DEBIT',
          source_event_id: 'conclusion-debit-conflict',
        };
      },
      async createCredit() {
        return null;
      },
      async findBalanceByUserId() {
        return 100;
      },
    },
  });

  await expect(service.creditGoldForQuest({
      userId: 7,
      amount: 50,
      conclusionId: 'conclusion-debit-conflict',
      tx,
    })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });

  expect(searchCount).toBe(2);
});
