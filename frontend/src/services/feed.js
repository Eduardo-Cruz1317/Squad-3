import { apiGet, apiPost } from './http';
import { mockResponse } from './mock-utils';
import { initialsFromName } from './user';

/** Mesmo limite do backend (src/business/domain/social/feed-policy.js). */
export const POST_MAX_LENGTH = 500;

const AUTHOR_TONES = ['primary', 'success', 'primary-dark', 'gold'];
// Cor estável por autor (o mesmo id sempre tem a mesma cor).
const toneFor = (id) => AUTHOR_TONES[Math.abs(Number(id) || 0) % AUTHOR_TONES.length];

/** Publicação da API -> item do ActivityFeed. */
export function toActivity(post) {
  return {
    id: String(post.id),
    type: 'post',
    author: {
      id: post.author?.id,
      name: post.author?.name ?? 'Usuário',
      initials: initialsFromName(post.author?.name ?? ''),
      tone: toneFor(post.author?.id),
    },
    action: post.guild ? `publicou em ${post.guild.name}` : 'publicou',
    createdAt: post.createdAt,
    text: post.content,
    tags: [],
    guild: post.guild ?? null,
  };
}

function toRecommendations(recommendations) {
  if (!recommendations) return null;
  return {
    users: (recommendations.users ?? []).map((user, index) => ({
      id: user.id,
      name: user.name,
      initials: initialsFromName(user.name),
      tone: AUTHOR_TONES[index % AUTHOR_TONES.length],
    })),
    guilds: (recommendations.guilds ?? []).map((guild) => ({
      id: guild.id,
      name: guild.name,
      category: guild.categoryName ?? '',
      memberCount: guild.memberCount ?? 0,
    })),
  };
}

/**
 * GET /api/v1/feed (API real): publicações do usuário, de quem ele segue e das guildas
 * dele, da mais recente para a mais antiga. Com `since` (o `serverTime` da última
 * consulta), traz só as novidades. `beforeId` pagina publicações mais antigas, usando
 * o último item já exibido como cursor. Retorna `{ items, recommendations, serverTime, hasMore }`;
 * `recommendations` só vem no feed vazio (usuário novo).
 */
export async function getFeed({ since, beforeId } = {}) {
  const params = new URLSearchParams();
  if (since) params.set('since', since);
  if (beforeId) params.set('beforeId', beforeId);
  const query = params.size > 0 ? `?${params}` : '';
  const data = await apiGet(`/api/v1/feed${query}`);
  return {
    items: (data.items ?? []).map(toActivity),
    recommendations: toRecommendations(data.recommendations),
    serverTime: data.serverTime ?? null,
    hasMore: data.hasMore ?? false,
  };
}

/**
 * POST /api/v1/feed/posts (API real). Respostas: 201 (publicação), 400 com `fields`
 * (texto vazio ou acima de 500 caracteres), 401 e 403 (guilda sem vínculo).
 */
export async function publishPost({ text, guildId }) {
  const payload = { content: text };
  if (guildId) payload.guildId = guildId;
  return toActivity(await apiPost('/api/v1/feed/posts', payload));
}

/** Coloca `incoming` no topo de `current`, sem repetir ids, mantendo a ordem do mais recente. */
export function mergeNewItems(current, incoming) {
  const known = new Set(current.map((item) => item.id));
  const fresh = incoming.filter((item) => !known.has(item.id));
  return { items: [...fresh, ...current], added: fresh.length };
}

// TODO(api): trocar por POST/DELETE /api/v1/feed/:id/like (ainda sem backend; a curtida não
// aparece nos posts reais — ver ActivityFeed).
export function setLiked(id, liked) {
  return mockResponse({ id, liked }, 150);
}

// TODO(api): trocar por POST /api/v1/feed/:id/comments (ainda sem backend).
export function addComment(id, text) {
  return mockResponse({ id, text }, 200);
}

// TODO(api): trocar por POST /api/v1/challenges/:id/accept (desafios ainda não chegam pelo feed).
export function acceptChallenge(id) {
  return mockResponse({ id, accepted: true }, 300);
}
