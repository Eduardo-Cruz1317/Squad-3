// Squad 2 — chamadas da tela de quests à API (/api/v1). O token (chave da Squad 1) vem do login.
import { ACCESS_TOKEN_KEY } from '@/services/http';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || `Erro da API (HTTP ${status}).`);
    this.status = status;
    this.code = body?.code;
    this.fields = body?.fields || null;
  }
}

export const getToken = () => {
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
};

async function request(path, { method = 'GET', body, headers: extra } = {}) {
  const token = getToken();
  const response = await fetch(path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(extra || {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    // resposta sem JSON: tratada abaixo pelo status
  }
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}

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
