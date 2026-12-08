// Squad 2 — chamadas de quests compartilham o cliente autenticado da aplicação.
import { apiRequest, getAccessToken, ApiError } from '@/services/http';

export { ApiError };
export const getToken = getAccessToken;

const request = (path, { method = 'GET', body, headers } = {}) =>
  apiRequest(path, { method, payload: body, headers });

// A API devolve o XP do modelo como `defaultXp`; a tela usa `xp` (o mesmo nome dos modelos de exemplo).
export const listQuestTemplates = () =>
  request('/api/v1/quest-modelos').then((data) => data.templates.map((t) => ({ ...t, xp: t.defaultXp })));

export const listQuests = (categoryId) => {
  const query = categoryId ? `?categoria=${encodeURIComponent(categoryId)}` : '';
  return request(`/api/v1/quests${query}`).then((data) => data.quests);
};

export const listCompletedQuests = (userId) => {
  const query = new URLSearchParams({ rota: 'concluidas' });
  if (userId !== undefined && userId !== null) query.set('usuario', String(userId));
  return request(`/api/v1/quests?${query}`).then((data) => data.quests);
};

export const createQuest = (quest) => request('/api/v1/quests', { method: 'POST', body: quest });

// Validação por monitor: fila de quests aguardando e decisão (aprovar / recusar com motivo).
export const listPendingValidations = () => request('/api/v1/quest-validacoes').then((data) => data.quests);

export const decideValidation = ({ questId, decisao, motivo }) =>
  request('/api/v1/quest-validacoes', { method: 'POST', body: { questId, decisao, motivo } }).then((data) => data.quest);

// Uma Idempotency-Key nova a cada clique.
export const completeQuest = (questId) =>
  request(`/api/v1/quests/${encodeURIComponent(questId)}/concluir`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': crypto.randomUUID() },
  });
