// CAMADA 2 — Negócio / subcamada Aplicação | Squad 3
// Casos de uso do feed de atividades. Não conhece HTTP, DOM nem SQL.
//
// Regra de negócio: o feed junta as publicações do próprio usuário, de quem ele segue e das
// guildas de que participa (a consulta fica na Camada 3). Dados públicos dos autores e as
// sugestões de pessoas vêm da interface do domínio de usuários (Squad 1).
import {
  ForbiddenError,
  ForeignKeyViolationError,
  UnauthenticatedError,
  ValidationError,
} from '../../../shared/errors.js';
import { parsePositiveId } from '../../domain/social/guild-policy.js';
import {
  FEED_ERROR_CODES,
  FEED_MESSAGES,
  FEED_PAGE_LIMIT,
  FEED_RECOMMENDATIONS_LIMIT,
  normalizePostContent,
  parseSince,
  validatePostContent,
} from '../../domain/social/feed-policy.js';
import * as defaultFeedRepository from '../../../persistence/repositories/social/feed.repository.js';
import * as defaultGuildsRepository from '../../../persistence/repositories/social/guilds.repository.js';
import * as defaultUserDirectory from '../users/user-directory.service.js';

const toIsoString = (value) => (value instanceof Date ? value.toISOString() : value ?? null);

const membershipRequired = () =>
  new ForbiddenError(FEED_MESSAGES.GUILD_MEMBERSHIP_REQUIRED, FEED_ERROR_CODES.GUILD_MEMBERSHIP_REQUIRED);

// Autor sem perfil (ex.: conta removida entre a consulta e a leitura) não quebra o feed.
const FALLBACK_AUTHOR_NAME = 'Usuário';

/** Fábrica com dependências injetáveis (permite testar sem banco). */
export function createFeedService({ feedRepository, guildsRepository, userDirectory }) {
  function requireUserId(userId) {
    const id = parsePositiveId(userId);
    if (id === null) throw new UnauthenticatedError();
    return id;
  }

  async function toFeedItems(publications) {
    const profiles = await userDirectory.getPublicProfiles(publications.map((post) => post.authorId));
    return publications.map((post) => ({
      id: post.id,
      content: post.content,
      createdAt: toIsoString(post.createdAt),
      author: {
        id: post.authorId,
        name: profiles.get(post.authorId)?.name ?? FALLBACK_AUTHOR_NAME,
      },
      guild: post.guild ? { id: post.guild.id, name: post.guild.name } : null,
    }));
  }

  async function buildRecommendations(userId) {
    const followedIds = await feedRepository.findFollowedUserIds(userId);
    const [users, guilds] = await Promise.all([
      userDirectory.suggestUsers({ excludeIds: [userId, ...followedIds], limit: FEED_RECOMMENDATIONS_LIMIT }),
      guildsRepository.findSuggestedGuilds(FEED_RECOMMENDATIONS_LIMIT, { excludeMemberId: userId }),
    ]);
    return {
      users: users.map((user) => ({ id: user.id, name: user.name })),
      guilds: guilds.map((guild) => ({
        id: guild.id,
        name: guild.name,
        categoryName: guild.categoryName,
        memberCount: guild.memberCount,
      })),
    };
  }

  /**
   * Feed do usuário, da publicação mais recente para a mais antiga.
   * - `since` (ISO 8601): só o que foi publicado depois desse instante (atualização incremental).
   * - `beforeId`: pagina publicações mais antigas que a publicação de referência.
   * - Sem `since` e sem publicações: devolve `recommendations` (pessoas e guildas) para o usuário novo.
   * `hasMore` indica se há outra página; `serverTime` é o próximo `since` do cliente.
   */
  async function getFeed(userId, { since, beforeId } = {}) {
    const authenticatedUserId = requireUserId(userId);

    const parsedSince = parseSince(since);
    if (parsedSince.error) throw new ValidationError({ since: parsedSince.error });

    const hasBeforeId = beforeId !== undefined && beforeId !== null && beforeId !== '';
    const parsedBeforeId = hasBeforeId ? parsePositiveId(beforeId) : null;
    if (hasBeforeId && parsedBeforeId === null) {
      throw new ValidationError({ beforeId: FEED_MESSAGES.BEFORE_ID_INVALID });
    }
    if (parsedSince.value !== null && parsedBeforeId !== null) {
      throw new ValidationError({
        since: 'Não combine since e beforeId na mesma consulta.',
        beforeId: 'Não combine since e beforeId na mesma consulta.',
      });
    }

    const { publications: page, serverTime } = await feedRepository.findFeedPublications({
      userId: authenticatedUserId,
      since: parsedSince.value,
      beforeId: parsedBeforeId,
      limit: FEED_PAGE_LIMIT + 1,
    });

    const hasMore = page.length > FEED_PAGE_LIMIT;
    const publications = page.slice(0, FEED_PAGE_LIMIT);
    const items = await toFeedItems(publications);
    const recommendations = parsedSince.value === null && items.length === 0
      && parsedBeforeId === null
      ? await buildRecommendations(authenticatedUserId)
      : null;

    return { items, recommendations, serverTime: toIsoString(serverTime), hasMore };
  }

  /** Publica no feed. Em guilda, exige vínculo do autor com ela. */
  async function createPost(userId, payload) {
    const authenticatedUserId = requireUserId(userId);
    const input = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};

    const errors = {};
    const contentError = validatePostContent(input.content);
    if (contentError) errors.content = contentError;

    let guildId = null;
    if (input.guildId !== undefined && input.guildId !== null && input.guildId !== '') {
      guildId = parsePositiveId(input.guildId);
      if (guildId === null) errors.guildId = FEED_MESSAGES.GUILD_INVALID;
    }
    if (Object.keys(errors).length > 0) throw new ValidationError(errors);

    if (guildId !== null) {
      const member = await feedRepository.isGuildMember({ userId: authenticatedUserId, guildId });
      if (!member) throw membershipRequired();
    }

    try {
      const publication = await feedRepository.createPublication({
        authorId: authenticatedUserId,
        content: normalizePostContent(input.content),
        guildId,
      });
      const [item] = await toFeedItems([publication]);
      return item;
    } catch (error) {
      if (error instanceof ForeignKeyViolationError && error.field === 'authorId') throw new UnauthenticatedError();
      if (error instanceof ForeignKeyViolationError && error.field === 'guildId') {
        throw new ValidationError({ guildId: FEED_MESSAGES.GUILD_INVALID });
      }
      throw error;
    }
  }

  return { getFeed, createPost };
}

const defaultService = createFeedService({
  feedRepository: defaultFeedRepository,
  guildsRepository: defaultGuildsRepository,
  userDirectory: defaultUserDirectory,
});

export const getFeed = defaultService.getFeed;
export const createPost = defaultService.createPost;
