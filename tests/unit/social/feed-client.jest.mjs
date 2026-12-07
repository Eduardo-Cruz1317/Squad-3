import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { getFeed, mergeNewItems, publishPost } from '../../../frontend/src/services/feed.js';

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;

function respond(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('Cliente de API do feed', () => {
  beforeEach(() => {
    globalThis.window = { localStorage: { getItem: () => 'feed-test-token' } };
    globalThis.fetch = jest.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  });

  test('getFeed serializa cursores e transforma publicações e recomendações', async () => {
    globalThis.fetch.mockResolvedValue(respond({
      items: [{
        id: 8,
        content: 'Revisão pronta',
        createdAt: '2026-11-30T12:00:00.000Z',
        author: { id: 2, name: 'Ana Silva' },
        guild: { id: 4, name: 'Cálculo I' },
      }],
      recommendations: {
        users: [{ id: 9, name: 'Bruno Lima' }],
        guilds: [{ id: 10, name: 'Física', categoryName: 'Exatas', memberCount: 6 }],
      },
      serverTime: '2026-11-30T12:30:00.000Z',
      hasMore: true,
    }));

    const result = await getFeed({ since: '2026-11-30T12:00:00Z' });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/v1/feed?since=2026-11-30T12%3A00%3A00Z',
      { headers: { Authorization: 'Bearer feed-test-token' } },
    );
    expect(result.items[0]).toMatchObject({
      id: '8',
      type: 'post',
      author: { id: 2, name: 'Ana Silva', initials: 'AS' },
      action: 'publicou em Cálculo I',
      guild: { id: 4, name: 'Cálculo I' },
      text: 'Revisão pronta',
    });
    expect(result.recommendations.users[0]).toMatchObject({ id: 9, initials: 'BL' });
    expect(result.recommendations.guilds[0]).toEqual({
      id: 10, name: 'Física', category: 'Exatas', memberCount: 6,
    });
    expect(result).toMatchObject({ serverTime: '2026-11-30T12:30:00.000Z', hasMore: true });
  });

  test('publishPost envia conteúdo e guildId opcionais e mapeia o post retornado', async () => {
    globalThis.fetch.mockResolvedValue(respond({
      id: 15,
      content: 'Resumo da aula',
      createdAt: '2026-11-30T12:00:00.000Z',
      author: { id: 3, name: 'Carla Dias' },
      guild: { id: 4, name: 'Cálculo I' },
    }, 201));

    const item = await publishPost({ text: 'Resumo da aula', guildId: 4 });

    expect(globalThis.fetch).toHaveBeenCalledWith('/api/v1/feed/posts', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer feed-test-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content: 'Resumo da aula', guildId: 4 }),
    });
    expect(item).toMatchObject({ id: '15', action: 'publicou em Cálculo I', text: 'Resumo da aula' });
  });

  test('propaga erros HTTP da API e mescla novidades sem duplicar ids já exibidos', async () => {
    globalThis.fetch.mockResolvedValue(respond({
      code: 'GUILD_MEMBERSHIP_REQUIRED',
      message: 'Você não participa desta guilda.',
    }, 403));

    await expect(publishPost({ text: 'Oi', guildId: 99 })).rejects.toMatchObject({
      status: 403,
      code: 'GUILD_MEMBERSHIP_REQUIRED',
    });
    expect(mergeNewItems(
      [{ id: '2' }, { id: '1' }],
      [{ id: '3' }, { id: '2' }],
    )).toEqual({ items: [{ id: '3' }, { id: '2' }, { id: '1' }], added: 1 });
  });
});
