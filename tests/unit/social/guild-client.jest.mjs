import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { listGuilds, listMyGuilds } from '../../../frontend/src/services/guilds.js';

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;

function respond(body) {
  return { ok: true, status: 200, json: async () => body };
}

describe('Cliente de API das guildas', () => {
  beforeEach(() => {
    globalThis.window = { localStorage: { getItem: () => 'guild-test-token' } };
    globalThis.fetch = jest.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  });

  test('listGuilds normaliza a busca, preserva a paginação e transforma cards da API', async () => {
    globalThis.fetch.mockResolvedValue(respond({
      guilds: [{
        id: 12,
        name: 'Física',
        categoryName: 'Exatas',
        memberCount: 4,
        isMember: true,
        createdAt: '2026-11-30T12:00:00.000Z',
      }],
      hasMore: true,
    }));

    const result = await listGuilds({ search: '  Física  ', offset: 20, limit: 10 });

    const [url, options] = globalThis.fetch.mock.calls[0];
    expect(new URL(url, 'http://localhost').pathname).toBe('/api/v1/guilds');
    expect(Object.fromEntries(new URL(url, 'http://localhost').searchParams)).toEqual({
      limit: '10',
      offset: '20',
      search: 'Física',
    });
    expect(options.headers).toEqual({ Authorization: 'Bearer guild-test-token' });
    expect(result).toEqual({
      guilds: [{
        id: 12,
        name: 'Física',
        category: 'Exatas',
        memberCount: 4,
        isMember: true,
        createdAt: '2026-11-30T12:00:00.000Z',
      }],
      hasMore: true,
    });
  });

  test('listMyGuilds usa o filtro member=me e prepara os avatares do preview', async () => {
    globalThis.fetch.mockResolvedValue(respond({
      guilds: [{
        id: 7,
        name: 'Grupo de Estudos',
        memberCount: 8,
        members: [{ name: 'Ana Silva' }, { name: 'Bruno Lima' }, { name: 'Carla Dias' }],
      }],
    }));

    await expect(listMyGuilds()).resolves.toEqual([{
      id: 7,
      name: 'Grupo de Estudos',
      memberCount: 8,
      members: [
        { initials: 'AS', tone: 'white' },
        { initials: 'BL', tone: 'success' },
        { initials: 'CD', tone: 'gold' },
      ],
      unread: 0,
    }]);

    const [url] = globalThis.fetch.mock.calls[0];
    expect(Object.fromEntries(new URL(url, 'http://localhost').searchParams)).toEqual({
      member: 'me',
      limit: '3',
    });
  });
});
