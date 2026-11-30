import { apiGet } from './http';

export async function getRanking() {
  const data = await apiGet('/api/v1/ranking');
  return data.ranking;
}
