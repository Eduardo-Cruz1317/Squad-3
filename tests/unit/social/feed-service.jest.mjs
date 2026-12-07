import { describe, test, expect, jest } from '@jest/globals';
import { createFeedService } from '../../../src/business/application/social/feed.service.js';
import {
  ForbiddenError,
  ForeignKeyViolationError,
  UnauthenticatedError,
  ValidationError,
} from '../../../src/shared/errors.js';
import { FEED_PAGE_LIMIT, POST_CONTENT_MAX_LENGTH } from '../../../src/business/domain/social/feed-policy.js';

const SERVER_TIME = new Date('2026-11-30T15:00:00.000Z');
const USER_ID = 1;

const PROFILES = {
  1: { id: 1, name: 'Ana Souza' },
  2: { id: 2, name: 'Bruno Lima' },
  3: { id: 3, name: 'Carla Dias' },
  4: { id: 4, name: 'Diego Reis' },
  9: { id: 9, name: 'Eva Prado' },
};

const publication = (id, authorId, createdAt, guild = null) => ({
  id,
  authorId,
  guild,
  content: `Publicação ${id}`,
  createdAt: new Date(createdAt),
});

/**
 * Dados de um "banco" em memória: o usuário 1 segue 2, 3 e 4 e participa da guilda 10.
 * O repositório falso reproduz a regra da consulta (próprias + seguidos + guildas, `since`,
 * ordem decrescente e limite) para os testes de composição do feed.
 */
function memoryFeedRepository({ publications = [], follows = { 1: [2, 3, 4] }, memberships = { 1: [10] } } = {}) {
  return {
    findFeedPublications: jest.fn(async ({ userId, since, beforeId, limit }) => {
      const followed = follows[userId] ?? [];
      const guilds = memberships[userId] ?? [];
      const boundary = beforeId === null ? null : publications.find((post) => post.id === beforeId);
      const items = publications
        .filter((post) => post.authorId === userId
          || followed.includes(post.authorId)
          || (post.guild && guilds.includes(post.guild.id)))
        .filter((post) => since === null || post.createdAt.getTime() > new Date(since).getTime())
        .filter((post) => !boundary
          || post.createdAt < boundary.createdAt
          || (post.createdAt.getTime() === boundary.createdAt.getTime() && post.id < boundary.id))
        .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)
        .slice(0, limit);
      return { publications: items, serverTime: SERVER_TIME };
    }),
    findFollowedUserIds: jest.fn(async (userId) => follows[userId] ?? []),
    isGuildMember: jest.fn(async ({ userId, guildId }) => (memberships[userId] ?? []).includes(guildId)),
    createPublication: jest.fn(async ({ authorId, content, guildId }) => ({
      id: 500,
      authorId,
      content,
      guild: guildId ? { id: guildId, name: 'Cálculo I' } : null,
      createdAt: new Date('2026-11-30T15:05:00.000Z'),
    })),
  };
}

function makeService(overrides = {}) {
  const feedRepository = overrides.feedRepository ?? memoryFeedRepository();
  const guildsRepository = overrides.guildsRepository ?? {
    findSuggestedGuilds: jest.fn().mockResolvedValue([
      { id: 20, name: 'Física Básica', categoryId: 1, categoryName: 'Exatas', memberCount: 12, createdAt: new Date() },
    ]),
  };
  const userDirectory = overrides.userDirectory ?? {
    getPublicProfiles: jest.fn(async (ids) => new Map(ids.filter((id) => PROFILES[id]).map((id) => [id, PROFILES[id]]))),
    suggestUsers: jest.fn().mockResolvedValue([{ id: 9, name: 'Eva Prado' }]),
  };
  return {
    service: createFeedService({ feedRepository, guildsRepository, userDirectory }),
    feedRepository,
    guildsRepository,
    userDirectory,
  };
}

describe('Serviço do feed (feed.service) — getFeed', () => {
  test('rejeita userId inválido com UnauthenticatedError, sem consultar o repositório', async () => {
    const { service, feedRepository } = makeService();
    for (const invalid of [null, undefined, 0, -3, 'abc', 1.5]) {
      await expect(service.getFeed(invalid)).rejects.toThrow(UnauthenticatedError);
    }
    expect(feedRepository.findFeedPublications).not.toHaveBeenCalled();
  });

  test.each([
    'ontem',
    '2026-11-30',
    '2026-11-30T12:00:00',
    '2026-13-40T99:00:00Z',
    '1700000000000',
  ])('rejeita since inválido (%s) com ValidationError no campo since', async (since) => {
    const { service, feedRepository } = makeService();
    await expect(service.getFeed(USER_ID, { since })).rejects.toMatchObject({
      name: 'ValidationError',
      fields: { since: expect.any(String) },
    });
    expect(feedRepository.findFeedPublications).not.toHaveBeenCalled();
  });

  test('compõe o feed com as próprias publicações, as de quem segue e as das guildas (Cenário 1)', async () => {
    const feedRepository = memoryFeedRepository({
      publications: [
        publication(1, 2, '2026-11-30T10:00:00Z'), // amigo 2
        publication(2, 3, '2026-11-30T12:00:00Z'), // amigo 3
        publication(3, 4, '2026-11-30T11:00:00Z'), // amigo 4
        publication(4, 9, '2026-11-30T13:00:00Z', { id: 10, name: 'Cálculo I' }), // guilda 10 (autor não seguido)
        publication(5, 1, '2026-11-30T09:00:00Z'), // o próprio usuário
        publication(6, 9, '2026-11-30T14:00:00Z'), // desconhecido, sem guilda: fica de fora
        publication(7, 9, '2026-11-30T14:30:00Z', { id: 99, name: 'Outra' }), // guilda alheia: fica de fora
      ],
    });
    const { service } = makeService({ feedRepository });

    const result = await service.getFeed(USER_ID);

    expect(feedRepository.findFeedPublications).toHaveBeenCalledWith({
      userId: 1, since: null, beforeId: null, limit: FEED_PAGE_LIMIT + 1,
    });
    expect(result.items.map((item) => item.id)).toEqual([4, 2, 3, 1, 5]);
    expect(result.items[0]).toEqual({
      id: 4,
      content: 'Publicação 4',
      createdAt: '2026-11-30T13:00:00.000Z',
      author: { id: 9, name: 'Eva Prado' },
      guild: { id: 10, name: 'Cálculo I' },
    });
    expect(result.items[1].guild).toBeNull();
    expect(result.recommendations).toBeNull();
    expect(result.serverTime).toBe('2026-11-30T15:00:00.000Z');
    expect(result.hasMore).toBe(false);
  });

  test('mantém a ordem decrescente por data (e por id no empate) devolvida pela consulta', async () => {
    const feedRepository = memoryFeedRepository({
      publications: [
        publication(10, 2, '2026-11-30T10:00:00Z'),
        publication(11, 2, '2026-11-30T10:00:00Z'),
        publication(12, 3, '2026-11-29T23:59:59Z'),
        publication(13, 4, '2026-12-01T00:00:00Z'),
      ],
    });
    const { service } = makeService({ feedRepository });

    const { items } = await service.getFeed(USER_ID);

    expect(items.map((item) => item.id)).toEqual([13, 11, 10, 12]);
    const times = items.map((item) => new Date(item.createdAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  test('com since, traz só as publicações posteriores e não monta recomendações (Cenário 3)', async () => {
    const feedRepository = memoryFeedRepository({
      publications: [
        publication(1, 2, '2026-11-30T10:00:00Z'),
        publication(2, 3, '2026-11-30T12:00:01Z'),
        publication(3, 4, '2026-11-30T12:30:00Z'),
      ],
    });
    const { service, userDirectory, guildsRepository } = makeService({ feedRepository });

    const result = await service.getFeed(USER_ID, { since: '2026-11-30T09:00:00-03:00' });

    expect(feedRepository.findFeedPublications).toHaveBeenCalledWith({
      userId: 1,
      since: '2026-11-30T12:00:00.000Z', // normalizado para UTC
      beforeId: null,
      limit: FEED_PAGE_LIMIT + 1,
    });
    expect(result.items.map((item) => item.id)).toEqual([3, 2]);
    expect(result.recommendations).toBeNull();
    expect(userDirectory.suggestUsers).not.toHaveBeenCalled();
    expect(guildsRepository.findSuggestedGuilds).not.toHaveBeenCalled();
  });

  test('com since e nenhuma novidade, devolve lista vazia sem recomendações', async () => {
    const { service, userDirectory } = makeService();
    const result = await service.getFeed(USER_ID, { since: '2026-11-30T12:00:00Z' });
    expect(result).toEqual({
      items: [], recommendations: null, serverTime: '2026-11-30T15:00:00.000Z', hasMore: false,
    });
    expect(userDirectory.suggestUsers).not.toHaveBeenCalled();
  });

  test('pagina por cursor sem repetir a publicação usada como limite', async () => {
    const publications = Array.from({ length: FEED_PAGE_LIMIT + 2 }, (_, index) =>
      publication(index + 1, 2, new Date(Date.UTC(2026, 10, 30, 14, 0, index)).toISOString()));
    const feedRepository = memoryFeedRepository({ publications });
    const { service } = makeService({ feedRepository });

    const firstPage = await service.getFeed(USER_ID);
    const secondPage = await service.getFeed(USER_ID, { beforeId: String(firstPage.items.at(-1).id) });

    expect(firstPage.items).toHaveLength(FEED_PAGE_LIMIT);
    expect(firstPage.hasMore).toBe(true);
    expect(secondPage.items.map((item) => item.id)).toEqual([2, 1]);
    expect(secondPage.hasMore).toBe(false);
    expect(feedRepository.findFeedPublications).toHaveBeenLastCalledWith({
      userId: 1, since: null, beforeId: firstPage.items.at(-1).id, limit: FEED_PAGE_LIMIT + 1,
    });
  });

  test('rejeita cursor inválido e não combina cursor com since', async () => {
    const { service, feedRepository } = makeService();

    await expect(service.getFeed(USER_ID, { beforeId: '0' })).rejects.toMatchObject({
      name: 'ValidationError',
      fields: { beforeId: expect.any(String) },
    });
    await expect(service.getFeed(USER_ID, { beforeId: '2', since: '2026-11-30T12:00:00Z' }))
      .rejects.toMatchObject({ name: 'ValidationError', fields: { beforeId: expect.any(String) } });
    expect(feedRepository.findFeedPublications).not.toHaveBeenCalled();
  });

  test('feed vazio do usuário novo: recomenda pessoas (serviço do Squad 1) e guildas (Cenário 2)', async () => {
    const feedRepository = memoryFeedRepository({ follows: { 7: [] }, memberships: { 7: [] } });
    const { service, userDirectory, guildsRepository } = makeService({ feedRepository });

    const result = await service.getFeed('7');

    expect(result.items).toEqual([]);
    expect(userDirectory.suggestUsers).toHaveBeenCalledWith({ excludeIds: [7], limit: 5 });
    expect(guildsRepository.findSuggestedGuilds).toHaveBeenCalledWith(5, { excludeMemberId: 7 });
    expect(result.recommendations).toEqual({
      users: [{ id: 9, name: 'Eva Prado' }],
      guilds: [{ id: 20, name: 'Física Básica', categoryName: 'Exatas', memberCount: 12 }],
    });
  });

  test('nas recomendações, exclui o próprio usuário e quem ele já segue', async () => {
    const feedRepository = memoryFeedRepository({ follows: { 1: [2, 3] }, memberships: { 1: [] } });
    const { service, userDirectory } = makeService({ feedRepository });

    await service.getFeed(USER_ID);

    expect(feedRepository.findFollowedUserIds).toHaveBeenCalledWith(1);
    expect(userDirectory.suggestUsers).toHaveBeenCalledWith({ excludeIds: [1, 2, 3], limit: 5 });
  });

  test('busca os autores em uma única chamada ao serviço de usuários e tolera autor sem perfil', async () => {
    const feedRepository = memoryFeedRepository({
      publications: [publication(1, 2, '2026-11-30T10:00:00Z'), publication(2, 4, '2026-11-30T11:00:00Z')],
    });
    const userDirectory = {
      getPublicProfiles: jest.fn().mockResolvedValue(new Map([[2, { id: 2, name: 'Bruno Lima' }]])),
      suggestUsers: jest.fn(),
    };
    const { service } = makeService({ feedRepository, userDirectory });

    const { items } = await service.getFeed(USER_ID);

    expect(userDirectory.getPublicProfiles).toHaveBeenCalledTimes(1);
    expect(userDirectory.getPublicProfiles).toHaveBeenCalledWith([4, 2]);
    expect(items.map((item) => item.author)).toEqual([
      { id: 4, name: 'Usuário' },
      { id: 2, name: 'Bruno Lima' },
    ]);
  });
});

describe('Serviço do feed (feed.service) — createPost', () => {
  test('cria a publicação com o texto normalizado e devolve o item com o autor', async () => {
    const { service, feedRepository } = makeService();

    const post = await service.createPost(USER_ID, { content: '   Terminei a lista 3!  ' });

    expect(feedRepository.createPublication).toHaveBeenCalledWith({ authorId: 1, content: 'Terminei a lista 3!', guildId: null });
    expect(feedRepository.isGuildMember).not.toHaveBeenCalled();
    expect(post).toEqual({
      id: 500,
      content: 'Terminei a lista 3!',
      createdAt: '2026-11-30T15:05:00.000Z',
      author: { id: 1, name: 'Ana Souza' },
      guild: null,
    });
  });

  test('rejeita userId inválido com UnauthenticatedError', async () => {
    const { service, feedRepository } = makeService();
    await expect(service.createPost(null, { content: 'Oi' })).rejects.toThrow(UnauthenticatedError);
    expect(feedRepository.createPublication).not.toHaveBeenCalled();
  });

  test.each([
    ['vazio', ''],
    ['só espaços', '    '],
    ['ausente', undefined],
    ['não texto', 42],
  ])('rejeita conteúdo %s com ValidationError', async (_label, content) => {
    const { service, feedRepository } = makeService();
    await expect(service.createPost(USER_ID, { content })).rejects.toMatchObject({
      name: 'ValidationError',
      fields: { content: 'Escreva algo antes de publicar.' },
    });
    expect(feedRepository.createPublication).not.toHaveBeenCalled();
  });

  test('aceita exatamente 500 caracteres e rejeita 501', async () => {
    const { service, feedRepository } = makeService();

    await expect(service.createPost(USER_ID, { content: 'a'.repeat(POST_CONTENT_MAX_LENGTH) })).resolves.toBeDefined();
    await expect(service.createPost(USER_ID, { content: 'a'.repeat(POST_CONTENT_MAX_LENGTH + 1) }))
      .rejects.toMatchObject({
        name: 'ValidationError',
        fields: { content: 'A publicação deve ter no máximo 500 caracteres.' },
      });
    expect(feedRepository.createPublication).toHaveBeenCalledTimes(1);
  });

  test('conta caracteres (code points), não unidades UTF-16: 500 emojis são aceitos', async () => {
    const { service } = makeService();
    await expect(service.createPost(USER_ID, { content: '📚'.repeat(500) })).resolves.toBeDefined();
  });

  test('publica em guilda quando o autor tem vínculo', async () => {
    const { service, feedRepository } = makeService();

    const post = await service.createPost(USER_ID, { content: 'Material da prova', guildId: '10' });

    expect(feedRepository.isGuildMember).toHaveBeenCalledWith({ userId: 1, guildId: 10 });
    expect(feedRepository.createPublication).toHaveBeenCalledWith({ authorId: 1, content: 'Material da prova', guildId: 10 });
    expect(post.guild).toEqual({ id: 10, name: 'Cálculo I' });
  });

  test('bloqueia publicação em guilda sem vínculo com ForbiddenError', async () => {
    const { service, feedRepository } = makeService();

    const attempt = service.createPost(USER_ID, { content: 'Oi, pessoal', guildId: 99 });

    await expect(attempt).rejects.toThrow(ForbiddenError);
    await expect(attempt).rejects.toMatchObject({ code: 'GUILD_MEMBERSHIP_REQUIRED' });
    expect(feedRepository.createPublication).not.toHaveBeenCalled();
  });

  test('rejeita guildId inválido com ValidationError, junto com o erro de conteúdo', async () => {
    const { service } = makeService();
    await expect(service.createPost(USER_ID, { content: '', guildId: 'abc' })).rejects.toMatchObject({
      name: 'ValidationError',
      fields: { content: expect.any(String), guildId: 'Guilda inválida.' },
    });
  });

  test('traduz FK de autor removido em UnauthenticatedError e FK de guilda em ValidationError', async () => {
    const feedRepository = memoryFeedRepository();
    const { service } = makeService({ feedRepository });

    feedRepository.createPublication.mockRejectedValueOnce(new ForeignKeyViolationError('authorId'));
    await expect(service.createPost(USER_ID, { content: 'Oi' })).rejects.toThrow(UnauthenticatedError);

    feedRepository.createPublication.mockRejectedValueOnce(new ForeignKeyViolationError('guildId'));
    await expect(service.createPost(USER_ID, { content: 'Oi', guildId: 10 })).rejects.toThrow(ValidationError);
  });
});
