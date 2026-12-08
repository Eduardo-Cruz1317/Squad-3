const test = require('node:test');
const assert = require('node:assert/strict');

async function createRoute(options) {
  const { createActivityHistoryRoute } = await import(
    '../../../src/presentation/http/activity-history-route.js'
  );
  return createActivityHistoryRoute({
    redemptionsRepository: { findByUserId: async () => [] },
    ...options,
  });
}

test('GET autenticado deve retornar o histórico', async () => {
  const route = await createRoute({
    requireUser: async () => 42,
    service: {
      getActivityHistory: async (userId) => ({
        xp: [],
        gold: [{ id: 1, userId, amount: 100, type: 'CREDIT' }],
      }),
    },
  });

  const result = await route.getHistory({
    method: 'GET',
    headers: {},
  });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body.gold[0], {
    id: 1,
    userId: 42,
    amount: 100,
    type: 'CREDIT',
  });
});

test('deve rejeitar métodos diferentes de GET', async () => {
  const route = await createRoute({
    requireUser: async () => 42,
    service: { getActivityHistory: async () => ({ xp: [], gold: [] }) },
  });

  const result = await route.getHistory({ method: 'POST', headers: {} });

  assert.equal(result.status, 405);
  assert.equal(result.body.code, 'METHOD_NOT_ALLOWED');
});

test('deve retornar 401 quando usuário não está autenticado', async () => {
  const route = await createRoute({
    requireUser: async () => {
      throw Object.assign(new Error('Não autenticado'), {
        code: 'UNAUTHENTICATED',
      });
    },
    service: { getActivityHistory: async () => ({ xp: [], gold: [] }) },
  });

  const result = await route.getHistory({ method: 'GET', headers: {} });

  assert.equal(result.status, 401);
  assert.equal(result.body.code, 'UNAUTHENTICATED');
});

test('deve retornar 500 quando serviço falha inesperadamente', async () => {
  const route = await createRoute({
    requireUser: async () => 42,
    service: {
      getActivityHistory: async () => {
        throw new Error('Falha simulada');
      },
    },
  });

  const result = await route.getHistory({ method: 'GET', headers: {} });

  assert.equal(result.status, 500);
  assert.equal(result.body.code, 'INTERNAL_ERROR');
});


test('GET deve incluir compras do usuário autenticado', async () => {
  const purchases = [
    { id: 9, rewardName: 'Recompensa', pricePaid: 50, createdAt: '2026-01-01' },
  ];
  let requestedUserId;
  let requestedLimit;

  const route = await createRoute({
    requireUser: async () => 42,
    service: { getActivityHistory: async () => ({ xp: [], gold: [] }) },
    redemptionsRepository: {
      findByUserId: async (userId, limit) => {
        requestedUserId = userId;
        requestedLimit = limit;
        return purchases;
      },
    },
  });

  const result = await route.getHistory({ method: 'GET', headers: {} });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body.purchases, purchases);
  assert.equal(requestedUserId, 42);
  assert.equal(requestedLimit, 100);
});
