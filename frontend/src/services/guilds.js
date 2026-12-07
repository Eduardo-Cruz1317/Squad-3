import { apiDelete, apiGet, apiPost } from './http';
import { initialsFromName } from './user';

/** Tamanho da página de Explorar (o backend aceita no máximo 20). */
export const GUILDS_PAGE_SIZE = 20;

/** Quantas guildas "Suas guildas" mostra no Início (como no Figma). */
export const MY_GUILDS_LIMIT = 3;

// Cores dos avatares no card azul, na ordem do Figma.
const MEMBER_TONES = ['white', 'success', 'gold'];

/**
 * GET /api/v1/guilds?member=me (API real): guildas de que o usuário participa (inclusive
 * as que criou), da entrada mais recente para a mais antiga, no formato do card do Início.
 * TODO(api): preencher `unread` quando existir o chat da guilda.
 */
export async function listMyGuilds({ limit = MY_GUILDS_LIMIT } = {}) {
  const params = new URLSearchParams({ member: 'me', limit: String(limit) });
  const data = await apiGet(`/api/v1/guilds?${params}`);
  return data.guilds.map((guild) => ({
    id: guild.id,
    name: guild.name,
    memberCount: guild.memberCount ?? 1,
    members: (guild.members ?? []).map((member, index) => ({
      initials: initialsFromName(member.name),
      tone: MEMBER_TONES[index % MEMBER_TONES.length],
    })),
    unread: 0,
  }));
}

/**
 * Converte a guilda da API para o formato dos cards. `categoryName` vem da listagem;
 * na criação (POST) a tela informa o nome da categoria escolhida.
 */
export function toGuildCard(guild) {
  return {
    id: guild.id,
    name: guild.name,
    category: guild.categoryName ?? '',
    memberCount: guild.memberCount ?? 1,
    isMember: guild.isMember ?? Boolean(guild.membership),
    createdAt: guild.createdAt,
  };
}

/**
 * GET /api/v1/guilds (API real): guildas ativas e públicas, na ordem de prioridade do
 * servidor: as que o usuário participa (mais recentes primeiro), as que já participou e
 * saiu, e as que nunca participou (mais membros primeiro).
 * `search` filtra pelo nome no servidor. Retorna `{ guilds, hasMore }`.
 */
export async function listGuilds({ search = '', offset = 0, limit = GUILDS_PAGE_SIZE } = {}) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const term = search.trim();
  if (term) params.set('search', term);

  const data = await apiGet(`/api/v1/guilds?${params}`);
  return { guilds: data.guilds.map(toGuildCard), hasMore: data.hasMore };
}

/** GET /api/v1/guild-categories (API real) → [{ id, name }] */
export async function fetchCategories() {
  const data = await apiGet('/api/v1/guild-categories');
  return data.categories;
}

/**
 * POST /api/v1/guilds (API real). Respostas: 201 (guilda), 400 com `fields`,
 * 401 e 409 (nome em uso) — o erro lançado traz `status`, `code` e `fields`.
 * A descrição não é enviada: o backend ainda não aceita o campo.
 */
export function createGuild({ name, categoryId, description = '' }) {
  return apiPost('/api/v1/guilds', { name, categoryId, description });
}

/** GET /api/v1/guilds/:id: detalhes públicos e publicações apenas para membros ativos. */
export function getGuildDetails(guildId) {
  return apiGet(`/api/v1/guilds/${encodeURIComponent(guildId)}`);
}

/** POST /api/v1/guilds/:id/members: ingressa na guilda usando a sessão atual. */
export function joinGuild(guildId) {
  return apiPost(`/api/v1/guilds/${encodeURIComponent(guildId)}/members`, {});
}

/** GET /api/v1/guilds/:id/members: lista os participantes ativos. */
export async function getGuildMembers(guildId) {
  const data = await apiGet(`/api/v1/guilds/${encodeURIComponent(guildId)}/members`);
  return data.members;
}

/** POST /api/v1/guilds/:id/leave: sai e, para admin, transfere antes a administração. */
export function leaveGuild(guildId, newAdminId) {
  return apiPost(`/api/v1/guilds/${encodeURIComponent(guildId)}/leave`, {
    ...(newAdminId ? { newAdminId } : {}),
  });
}

/** DELETE /api/v1/guilds/:id: encerra a guilda (somente para admin). */
export function deleteGuild(guildId) {
  return apiDelete(`/api/v1/guilds/${encodeURIComponent(guildId)}`);
}
