import { test, expect } from '@jest/globals';

import { createRewardsCatalogRoute } from '../../src/presentation/http/rewards-catalog-route.js';

test('GET retorna o catálogo de recompensas', async () => {
  const rewards = [{ id: 'reward-1', nome: 'XP em dobro', estoque: 4 }];
  const route = createRewardsCatalogRoute({ listCatalog: async () => rewards });

  const result = await route.list({ method: 'GET' });

  expect(result.status).toBe(200);
  expect(result.body).toEqual({ rewards });
});

test('métodos diferentes de GET não consultam o catálogo', async () => {
  const route = createRewardsCatalogRoute({
    listCatalog: async () => { throw new Error('não deveria consultar'); },
  });

  const result = await route.list({ method: 'POST' });

  expect(result.status).toBe(405);
  expect(result.headers.Allow).toBe('GET');
});
