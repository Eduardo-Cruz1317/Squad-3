import { apiGet } from './http';

export async function getRanking(periodo = 'mensal') {
  const data = await apiGet(`/api/v1/ranking?periodo=${encodeURIComponent(periodo)}`);
  return data.ranking;
}
