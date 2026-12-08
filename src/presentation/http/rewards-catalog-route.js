import { listCatalog as defaultListCatalog } from '../../business/application/rewards/reward.service.js';

const json = (status, body, headers = {}) => ({ status, body, headers });

export function createRewardsCatalogRoute({ listCatalog = defaultListCatalog } = {}) {
  async function list({ method } = {}) {
    if (method !== 'GET') {
      return json(405, { code: 'METHOD_NOT_ALLOWED' }, { Allow: 'GET' });
    }

    try {
      return json(200, { rewards: await listCatalog() });
    } catch (error) {
      console.error('Reward catalog request failed:', error);
      return json(500, {
        code: 'INTERNAL_ERROR',
        message: 'Não foi possível carregar as recompensas.',
      });
    }
  }

  return { list };
}
