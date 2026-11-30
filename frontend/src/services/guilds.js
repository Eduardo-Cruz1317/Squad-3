import { myGuilds } from '@/mocks/guilds';
import { apiGet, apiPost } from './http';
import { mockList } from './mock-utils';

/** Tamanho da página de Explorar (o backend aceita no máximo 20). */
export const GUILDS_PAGE_SIZE = 20;

// TODO(api): trocar por GET /api/v1/guilds?member=me (ordenado por atividade recente)
export async function listMyGuilds() {
  const guilds = await mockList(myGuilds);
  return guilds.sort((a, b) => new Date(b.lastActivityAt) - new Date(a.lastActivityAt));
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
    createdAt: guild.createdAt,
  };
}

/**
 * GET /api/v1/guilds (API real): guildas ativas e públicas, mais recentes primeiro.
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
export function createGuild({ name, categoryId }) {
  // TODO(api): enviar `description` quando o backend aceitar o campo.
  return apiPost('/api/v1/guilds', { name, categoryId });
}
